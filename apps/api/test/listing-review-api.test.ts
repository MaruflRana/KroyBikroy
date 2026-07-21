import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient, type Prisma } from "@prisma/client";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";
import { processListingOutboxEvent } from "../../worker/src/outbox.processor.js";

const OTP_CODE = randomInt(100_000, 1_000_000).toString();
const WEB_ORIGIN = "http://localhost:3000";
const prisma = new PrismaClient();
const phoneOffset = randomInt(10, 900) * 1_000;

function phoneFor(suffix: number): string {
  return `+8801704${(phoneOffset + suffix).toString().padStart(6, "0")}`;
}

function cookieValue(cookies: string[], name: string): string {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  return cookie.split(";", 1)[0]?.slice(name.length + 1) ?? "";
}

describe("operations listing review API", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.WEB_ORIGIN = WEB_ORIGIN;
    process.env.AUTH_OTP_MODE = "acceptance";
    process.env.ACCEPTANCE_OTP_CODE = OTP_CODE;
    process.env.AUTH_OTP_HASH_SECRET = randomBytes(32).toString("hex");
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function signIn(phone: string) {
    const challenge = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone })
      .expect(201);
    const verified = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: challenge.body.challengeId, code: OTP_CODE })
      .expect(201);
    const cookies = verified.headers["set-cookie"] as unknown as string[];
    return {
      userId: verified.body.account.id as string,
      headers: {
        Cookie: cookies.map((value) => value.split(";", 1)[0]).join("; "),
        Origin: WEB_ORIGIN,
        "x-csrf-token": cookieValue(cookies, "kb_csrf"),
      },
    };
  }

  async function seller(suffix: number) {
    const actor = await signIn(phoneFor(suffix));
    await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(actor.headers)
      .send({
        displayName: `Synthetic review seller ${suffix}`,
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
      })
      .expect(200);
    return actor;
  }

  async function reviewer(suffix: number, status: "ACTIVE" | "REVOKED" = "ACTIVE") {
    const actor = await signIn(phoneFor(suffix));
    await prisma.operationalRoleAssignment.upsert({
      where: {
        userId_role: { userId: actor.userId, role: "LISTING_REVIEWER" },
      },
      create: {
        id: randomUUID(),
        userId: actor.userId,
        role: "LISTING_REVIEWER",
        status,
        revokedAt: status === "REVOKED" ? new Date() : null,
      },
      update: { status, revokedAt: status === "REVOKED" ? new Date() : null },
    });
    return actor;
  }

  async function operationsLead(suffix: number) {
    const actor = await signIn(phoneFor(suffix));
    await prisma.operationalRoleAssignment.upsert({
      where: {
        userId_role: { userId: actor.userId, role: "OPERATIONS_LEAD" },
      },
      create: {
        id: randomUUID(),
        userId: actor.userId,
        role: "OPERATIONS_LEAD",
        status: "ACTIVE",
      },
      update: { status: "ACTIVE", revokedAt: null },
    });
    return actor;
  }

  async function submitListing(suffix: number) {
    const actor = await seller(suffix);
    const created = await request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ intent: "RENT", categoryId: "cat-property-rent" })
      .expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${created.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: created.body.version,
        titleEn: `Synthetic operations review ${suffix} ${randomUUID()}`,
        descriptionEn: "A complete synthetic listing for operations review authorization tests.",
        priceAmountMinor: 2_300_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 1,
          sizeSqft: 910,
        },
      })
      .expect(200);
    const submitted = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${created.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    expect(submitted.body).toMatchObject({ status: "SUBMITTED" });
    expect(submitted.body).not.toHaveProperty("currentCycleNumber");
    const reviewCase = await prisma.listingReviewCase.findFirstOrThrow({
      where: { listingId: created.body.id },
    });
    return { seller: actor, listingId: created.body.id as string, reviewCase, submitted };
  }

  function claim(
    headers: Record<string, string>,
    caseId: string,
    version: number,
    key = randomUUID(),
  ) {
    return request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${caseId}/claim`)
      .set(headers)
      .set("idempotency-key", key)
      .send({ expectedCaseVersion: version });
  }

  async function startReview(sellerSuffix: number, reviewerSuffix: number) {
    const submitted = await submitListing(sellerSuffix);
    const actor = await reviewer(reviewerSuffix);
    const claimed = await claim(actor.headers, submitted.reviewCase.id, 1).expect(200);
    const started = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${submitted.reviewCase.id}/start`)
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: claimed.body.version })
      .expect(200);
    const reviewCase = await prisma.listingReviewCase.findUniqueOrThrow({
      where: { id: submitted.reviewCase.id },
    });
    return { ...submitted, reviewer: actor, started, reviewCase };
  }

  function decide(
    headers: Record<string, string>,
    caseId: string,
    body: Record<string, unknown>,
    key = randomUUID(),
  ) {
    return request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${caseId}/decisions`)
      .set(headers)
      .set("idempotency-key", key)
      .send(body);
  }

  it("denies normal and revoked users operations access immediately", async () => {
    const normal = await seller(401);
    const denied = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews")
      .set("Cookie", normal.headers.Cookie)
      .expect(403);
    expect(denied.body.error.code).toBe("review.role_required");

    const revoked = await reviewer(402, "REVOKED");
    const revokedDenied = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews")
      .set("Cookie", revoked.headers.Cookie)
      .expect(403);
    expect(revokedDenied.body.error.code).toBe("review.role_required");
    expect(
      await prisma.auditEvent.count({
        where: { actorId: { in: [normal.userId, revoked.userId] }, action: "REVIEW_ACCESS_DENIED" },
      }),
    ).toBeGreaterThanOrEqual(2);
  });

  it("paginates the review queue newest first with a stable ID tie-breaker", async () => {
    const older = await submitListing(435);
    const newer = await submitListing(436);
    const actor = await reviewer(437);
    await prisma.listingReviewCase.updateMany({
      where: { status: "CANCELLED" },
      data: { createdAt: new Date("2000-01-01T00:00:00.000Z") },
    });
    await prisma.listingReviewCase.update({
      where: { id: older.reviewCase.id },
      data: { status: "CANCELLED", createdAt: new Date("2100-01-01T00:00:00.000Z") },
    });
    await prisma.listingReviewCase.update({
      where: { id: newer.reviewCase.id },
      data: { status: "CANCELLED", createdAt: new Date("2100-01-01T00:00:00.000Z") },
    });
    const expectedOrder = [older.reviewCase.id, newer.reviewCase.id].sort().reverse();

    const firstPage = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?status=CANCELLED&limit=1")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(firstPage.body).toMatchObject({ hasMore: true, nextCursor: expect.any(String) });
    expect(firstPage.body.items).toHaveLength(1);
    expect(firstPage.body.items[0].id).toBe(expectedOrder[0]);

    const insertedAfterCursor = await submitListing(451);
    await prisma.listingReviewCase.update({
      where: { id: insertedAfterCursor.reviewCase.id },
      data: { status: "CANCELLED", createdAt: new Date("2200-01-01T00:00:00.000Z") },
    });
    const secondPage = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews")
      .query({ status: "CANCELLED", limit: 1, cursor: firstPage.body.nextCursor })
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(secondPage.body.items).toHaveLength(1);
    expect(secondPage.body.items[0].id).toBe(expectedOrder[1]);
    expect(secondPage.body.items[0].id).not.toBe(firstPage.body.items[0].id);
    expect(secondPage.body.items[0].id).not.toBe(insertedAfterCursor.reviewCase.id);
  });

  it("rejects invalid limits, malformed cursors, and cursor/filter mismatches", async () => {
    await submitListing(441);
    await submitListing(456);
    const actor = await reviewer(442);

    const defaultPage = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?status=QUEUED")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(defaultPage.body.items.length).toBeLessThanOrEqual(25);
    expect(defaultPage.body).toMatchObject({
      hasMore: expect.any(Boolean),
      nextCursor: defaultPage.body.hasMore ? expect.any(String) : null,
    });

    const maximumPage = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?status=QUEUED&limit=100")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(maximumPage.body.items.length).toBeLessThanOrEqual(100);

    const overMaximum = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?limit=101")
      .set("Cookie", actor.headers.Cookie)
      .expect(400);
    expect(overMaximum.body.error.code).toBe("review.limit_invalid");

    const malformed = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?cursor=not-an-opaque-cursor")
      .set("Cookie", actor.headers.Cookie)
      .expect(400);
    expect(malformed.body.error.code).toBe("review.cursor_invalid");

    const queued = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews?status=QUEUED&limit=1")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    const mismatch = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews")
      .query({ status: "APPROVED", limit: 1, cursor: queued.body.nextCursor })
      .set("Cookie", actor.headers.Cookie)
      .expect(400);
    expect(mismatch.body.error.code).toBe("review.cursor_filter_mismatch");
  });

  it("rejects cross-listing review bindings and duplicate submission or cycle inserts in PostgreSQL", async () => {
    const first = await submitListing(443);
    const second = await submitListing(444);
    const actor = await reviewer(445);
    const firstSubmission = await prisma.listingVersion.findUniqueOrThrow({
      where: { id: first.reviewCase.submissionVersionId },
    });
    const secondSubmission = await prisma.listingVersion.findUniqueOrThrow({
      where: { id: second.reviewCase.submissionVersionId },
    });
    const baseVersion = randomInt(10_000, 100_000);
    const validVersionId = randomUUID();
    const sameListingVersionId = randomUUID();
    const otherListingVersionId = randomUUID();
    const validCaseId = randomUUID();
    const validCycle = randomInt(10_000, 100_000);
    await prisma.listingVersion.createMany({
      data: [
        {
          id: validVersionId,
          listingId: first.listingId,
          version: baseVersion,
          kind: "SUBMISSION",
          categoryVersionId: firstSubmission.categoryVersionId,
          snapshot: firstSubmission.snapshot as Prisma.InputJsonValue,
          createdByUserId: first.seller.userId,
        },
        {
          id: sameListingVersionId,
          listingId: first.listingId,
          version: baseVersion + 1,
          kind: "SUBMISSION",
          categoryVersionId: firstSubmission.categoryVersionId,
          snapshot: firstSubmission.snapshot as Prisma.InputJsonValue,
          createdByUserId: first.seller.userId,
        },
        {
          id: otherListingVersionId,
          listingId: second.listingId,
          version: baseVersion,
          kind: "SUBMISSION",
          categoryVersionId: secondSubmission.categoryVersionId,
          snapshot: secondSubmission.snapshot as Prisma.InputJsonValue,
          createdByUserId: second.seller.userId,
        },
      ],
    });
    try {
      await expect(
        prisma.listingReviewCase.create({
          data: {
            id: randomUUID(),
            listingId: first.listingId,
            submissionVersionId: otherListingVersionId,
            cycleNumber: validCycle,
          },
        }),
      ).rejects.toMatchObject({ code: "P2003" });

      await prisma.listingReviewCase.create({
        data: {
          id: validCaseId,
          listingId: first.listingId,
          submissionVersionId: validVersionId,
          cycleNumber: validCycle,
        },
      });
      await expect(
        prisma.listingReviewCase.create({
          data: {
            id: randomUUID(),
            listingId: first.listingId,
            submissionVersionId: validVersionId,
            cycleNumber: validCycle + 1,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
      await expect(
        prisma.listingReviewCase.create({
          data: {
            id: randomUUID(),
            listingId: first.listingId,
            submissionVersionId: sameListingVersionId,
            cycleNumber: validCycle,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });

      const reason = await prisma.listingReviewReasonDefinition.findFirstOrThrow({
        where: { outcome: "APPROVED", active: true },
      });
      const decisionData = {
        listingId: first.listingId,
        caseId: validCaseId,
        decisionType: "APPROVED" as const,
        reasonDefinitionId: reason.id,
        reviewerId: actor.userId,
        userNoticeTitleEn: reason.titleEn,
        userNoticeTitleBn: reason.titleBn,
        userNoticeExplanationEn: reason.explanationEn,
        userNoticeExplanationBn: reason.explanationBn,
        policyVersion: "constraint-test:1",
      };
      await expect(
        prisma.listingReviewDecision.create({
          data: {
            id: randomUUID(),
            ...decisionData,
            reviewedSubmissionVersionId: otherListingVersionId,
          },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
      await expect(
        prisma.listingReviewDecision.create({
          data: {
            id: randomUUID(),
            ...decisionData,
            reviewedSubmissionVersionId: validVersionId,
            resultingListingVersionId: otherListingVersionId,
          },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    } finally {
      await prisma.listingReviewCase.deleteMany({ where: { id: validCaseId } });
      await prisma.listingVersion.deleteMany({
        where: { id: { in: [validVersionId, sameListingVersionId, otherListingVersionId] } },
      });
    }
  });

  it("keeps legacy draft reads within the DRAFT or SUBMITTED contract", async () => {
    const submitted = await submitListing(450);
    const legacySubmitted = await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${submitted.listingId}`)
      .set("Cookie", submitted.seller.headers.Cookie)
      .expect(200);
    expect(legacySubmitted.body.status).toBe("SUBMITTED");
    expect(legacySubmitted.body).not.toHaveProperty("currentCycleNumber");

    const review = await startReview(451, 452);
    const legacyList = await request(app.getHttpServer())
      .get("/api/v1/listing-drafts")
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(legacyList.body.items).not.toContainEqual(
      expect.objectContaining({ id: review.listingId }),
    );
    await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(404);
    const sellerListing = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(sellerListing.body).toMatchObject({
      status: "IN_REVIEW",
      currentCycleNumber: 1,
    });
  });

  it("rejects submission when the exact pinned category version is inactive", async () => {
    const actor = await seller(438);
    const created = await request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ intent: "RENT", categoryId: "cat-property-rent" })
      .expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${created.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: created.body.version,
        titleEn: `Synthetic retired category version ${randomUUID()}`,
        descriptionEn: "A complete synthetic listing pinned to a retired category version.",
        priceAmountMinor: 2_300_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 1,
          sizeSqft: 910,
        },
      })
      .expect(200);

    await prisma.categoryVersion.update({
      where: { id: saved.body.category.versionId as string },
      data: { active: false },
    });
    try {
      const denied = await request(app.getHttpServer())
        .post(`/api/v1/listing-drafts/${created.body.id}/submit`)
        .set(actor.headers)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: saved.body.version })
        .expect(400);
      expect(denied.body.error.code).toBe("listing.category_inactive");
      expect(
        await prisma.listing.findUniqueOrThrow({ where: { id: created.body.id as string } }),
      ).toMatchObject({ status: "DRAFT", version: saved.body.version });
      expect(
        await prisma.listingReviewCase.count({ where: { listingId: created.body.id as string } }),
      ).toBe(0);
    } finally {
      await prisma.categoryVersion.update({
        where: { id: saved.body.category.versionId as string },
        data: { active: true },
      });
    }
  });

  it("denies a reviewer from claiming their own listing", async () => {
    const submitted = await submitListing(403);
    await prisma.operationalRoleAssignment.create({
      data: {
        id: randomUUID(),
        userId: submitted.seller.userId,
        role: "LISTING_REVIEWER",
        status: "ACTIVE",
      },
    });

    const response = await claim(
      submitted.seller.headers,
      submitted.reviewCase.id,
      submitted.reviewCase.version,
    ).expect(403);
    expect(response.body.error.code).toBe("review.self_review_denied");
    expect(
      await prisma.listingReviewCase.findUniqueOrThrow({ where: { id: submitted.reviewCase.id } }),
    ).toMatchObject({ status: "QUEUED", assignedReviewerId: null, version: 1 });
    expect(
      await prisma.auditEvent.count({
        where: {
          actorId: submitted.seller.userId,
          action: "REVIEW_ACCESS_DENIED",
          objectType: "LISTING_REVIEW_CASE",
          objectId: submitted.reviewCase.id,
        },
      }),
    ).toBe(1);
  });

  it("denies a reviewer who is a member of the listing owner organisation", async () => {
    const owner = await signIn(phoneFor(417));
    await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(owner.headers)
      .send({
        displayName: "Synthetic professional review owner",
        preferredLocale: "EN",
        accountPath: "PROFESSIONAL",
      })
      .expect(200);
    const organization = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set(owner.headers)
      .send({ name: `Synthetic review organisation ${randomUUID()}` })
      .expect(201);
    const created = await request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(owner.headers)
      .set("idempotency-key", randomUUID())
      .send({ intent: "RENT", categoryId: "cat-property-rent" })
      .expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${created.body.id}`)
      .set(owner.headers)
      .send({
        expectedVersion: created.body.version,
        titleEn: `Synthetic organisation review ${randomUUID()}`,
        descriptionEn: "A complete synthetic organisation listing for reviewer eligibility tests.",
        priceAmountMinor: 2_400_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: { propertyType: "Apartment", bedrooms: 2, bathrooms: 1, sizeSqft: 920 },
      })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${created.body.id}/submit`)
      .set(owner.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    const reviewCase = await prisma.listingReviewCase.findFirstOrThrow({
      where: { listingId: created.body.id },
    });
    const memberReviewer = await reviewer(418);
    await prisma.organizationMembership.create({
      data: {
        id: randomUUID(),
        organizationId: organization.body.organization.id as string,
        userId: memberReviewer.userId,
        role: "VIEWER",
        status: "ACTIVE",
      },
    });

    const denied = await claim(memberReviewer.headers, reviewCase.id, reviewCase.version).expect(
      403,
    );
    expect(denied.body.error.code).toBe("review.self_review_denied");
    expect(
      await prisma.listingReviewCase.findUniqueOrThrow({ where: { id: reviewCase.id } }),
    ).toMatchObject({
      status: "QUEUED",
      assignedReviewerId: null,
    });
  });

  it("allows only one atomic claim and only the assigned reviewer can start", async () => {
    const submitted = await submitListing(404);
    const firstReviewer = await reviewer(405);
    const secondReviewer = await reviewer(406);
    const firstKey = randomUUID();
    const attempts = await Promise.all([
      claim(firstReviewer.headers, submitted.reviewCase.id, 1, firstKey),
      claim(secondReviewer.headers, submitted.reviewCase.id, 1),
    ]);
    expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 409)).toHaveLength(1);
    const claimed = await prisma.listingReviewCase.findUniqueOrThrow({
      where: { id: submitted.reviewCase.id },
    });
    expect(claimed).toMatchObject({ status: "CLAIMED", version: 2 });
    const assigned =
      claimed.assignedReviewerId === firstReviewer.userId ? firstReviewer : secondReviewer;
    const other = assigned.userId === firstReviewer.userId ? secondReviewer : firstReviewer;

    const deniedStart = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${claimed.id}/start`)
      .set(other.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: claimed.version })
      .expect(409);
    expect(deniedStart.body.error.code).toBe("review.assignment_conflict");

    const started = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${claimed.id}/start`)
      .set(assigned.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: claimed.version })
      .expect(200);
    expect(started.body).toMatchObject({ status: "IN_REVIEW", version: 3 });
    expect(
      await prisma.listing.findUniqueOrThrow({ where: { id: submitted.listingId } }),
    ).toMatchObject({ status: "IN_REVIEW" });
  });

  it("replays concurrent identical claims for the same reviewer and idempotency key", async () => {
    const submitted = await submitListing(429);
    const actor = await reviewer(430);
    const key = randomUUID();

    const attempts = await Promise.all([
      claim(actor.headers, submitted.reviewCase.id, submitted.reviewCase.version, key),
      claim(actor.headers, submitted.reviewCase.id, submitted.reviewCase.version, key),
    ]);

    expect(attempts.map(({ status }) => status)).toEqual([200, 200]);
    expect(attempts[0]?.body).toEqual(attempts[1]?.body);
    expect(
      await prisma.idempotencyRecord.count({
        where: {
          userId: actor.userId,
          command: "CLAIM_LISTING_REVIEW",
          idempotencyKey: key,
        },
      }),
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: { action: "REVIEW_CASE_CLAIMED", objectId: submitted.reviewCase.id },
      }),
    ).toBe(1);
  });

  it("rejects claiming a case whose submission no longer matches the listing", async () => {
    const submitted = await submitListing(431);
    const actor = await reviewer(432);
    await prisma.listing.update({
      where: { id: submitted.listingId },
      data: { version: { increment: 1 } },
    });

    const denied = await claim(
      actor.headers,
      submitted.reviewCase.id,
      submitted.reviewCase.version,
    ).expect(409);

    expect(denied.body.error.code).toBe("review.submission_changed");
    expect(
      await prisma.listingReviewCase.findUniqueOrThrow({ where: { id: submitted.reviewCase.id } }),
    ).toMatchObject({ status: "QUEUED", assignedReviewerId: null, version: 1 });
  });

  it("releases a claimed case and prevents the released reviewer from starting", async () => {
    const submitted = await submitListing(407);
    const actor = await reviewer(408);
    const claimed = await claim(actor.headers, submitted.reviewCase.id, 1).expect(200);
    const released = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${submitted.reviewCase.id}/release`)
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: claimed.body.version })
      .expect(200);
    expect(released.body).toMatchObject({ status: "QUEUED", version: 3 });

    const denied = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${submitted.reviewCase.id}/start`)
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: released.body.version })
      .expect(409);
    expect(denied.body.error.code).toBe("review.assignment_conflict");
  });

  it("denies a previously assigned reviewer immediately after role revocation", async () => {
    const review = await startReview(415, 416);
    await prisma.operationalRoleAssignment.update({
      where: {
        userId_role: { userId: review.reviewer.userId, role: "LISTING_REVIEWER" },
      },
      data: { status: "REVOKED", revokedAt: new Date() },
    });

    const deniedDecision = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "APPROVED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: "restricted checklist context",
    }).expect(403);
    expect(deniedDecision.body.error.code).toBe("review.reviewer_role_required");
    expect(
      await prisma.listingReviewDecision.count({ where: { caseId: review.reviewCase.id } }),
    ).toBe(0);
    expect(
      await prisma.listingReviewCase.findUniqueOrThrow({ where: { id: review.reviewCase.id } }),
    ).toMatchObject({ status: "IN_REVIEW", version: review.started.body.version });
    expect(
      await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } }),
    ).toMatchObject({
      status: "IN_REVIEW",
    });
    expect(
      await prisma.auditEvent.count({
        where: { actorId: review.reviewer.userId, action: "REVIEW_ACCESS_DENIED" },
      }),
    ).toBe(1);
  });

  it("does not replay a review mutation after the reviewer role is revoked", async () => {
    const submitted = await submitListing(421);
    const actor = await reviewer(422);
    const key = randomUUID();
    await claim(actor.headers, submitted.reviewCase.id, 1, key).expect(200);
    await prisma.operationalRoleAssignment.update({
      where: { userId_role: { userId: actor.userId, role: "LISTING_REVIEWER" } },
      data: { status: "REVOKED", revokedAt: new Date() },
    });

    const deniedReplay = await claim(actor.headers, submitted.reviewCase.id, 1, key).expect(403);
    expect(deniedReplay.body.error.code).toBe("review.reviewer_role_required");
  });

  it("does not replay a decision or its restricted note after the reviewer role is revoked", async () => {
    const review = await startReview(427, 428);
    const key = randomUUID();
    const body = {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: "Restricted replay context must stay inaccessible after revocation.",
    };
    await decide(review.reviewer.headers, review.reviewCase.id, body, key).expect(200);
    await prisma.operationalRoleAssignment.update({
      where: {
        userId_role: { userId: review.reviewer.userId, role: "LISTING_REVIEWER" },
      },
      data: { status: "REVOKED", revokedAt: new Date() },
    });

    const deniedReplay = await decide(
      review.reviewer.headers,
      review.reviewCase.id,
      body,
      key,
    ).expect(403);
    expect(deniedReplay.body.error.code).toBe("review.reviewer_role_required");
    expect(JSON.stringify(deniedReplay.body)).not.toContain(body.internalNote);
  });

  it("allows an operations lead to inspect and release but not perform reviewer actions", async () => {
    const claimedListing = await submitListing(423);
    const queuedListing = await submitListing(424);
    const actor = await reviewer(425);
    const claimed = await claim(actor.headers, claimedListing.reviewCase.id, 1).expect(200);
    const lead = await operationsLead(426);

    const queue = await request(app.getHttpServer())
      .get("/api/v1/ops/listing-reviews")
      .set("Cookie", lead.headers.Cookie)
      .expect(200);
    expect(queue.body.activeRole).toBe("OPERATIONS_LEAD");

    const deniedClaim = await claim(
      lead.headers,
      queuedListing.reviewCase.id,
      queuedListing.reviewCase.version,
    ).expect(403);
    expect(deniedClaim.body.error.code).toBe("review.reviewer_role_required");

    const leadAssignedCase = await prisma.listingReviewCase.update({
      where: { id: queuedListing.reviewCase.id },
      data: {
        status: "CLAIMED",
        assignedReviewerId: lead.userId,
        claimedAt: new Date(),
        version: { increment: 1 },
      },
    });
    const deniedStart = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${leadAssignedCase.id}/start`)
      .set(lead.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: leadAssignedCase.version })
      .expect(403);
    expect(deniedStart.body.error.code).toBe("review.reviewer_role_required");

    const leadAssignedInReview = await prisma.listingReviewCase.update({
      where: { id: leadAssignedCase.id },
      data: { status: "IN_REVIEW", startedAt: new Date(), version: { increment: 1 } },
    });
    await prisma.listing.update({
      where: { id: queuedListing.listingId },
      data: { status: "IN_REVIEW" },
    });
    const deniedDecision = await decide(lead.headers, leadAssignedInReview.id, {
      expectedCaseVersion: leadAssignedInReview.version,
      reviewedSubmissionVersionId: leadAssignedInReview.submissionVersionId,
      decisionType: "APPROVED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: "Restricted lead-only denial context.",
    }).expect(403);
    expect(deniedDecision.body.error.code).toBe("review.reviewer_role_required");

    const released = await request(app.getHttpServer())
      .post(`/api/v1/ops/listing-reviews/${claimedListing.reviewCase.id}/release`)
      .set(lead.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedCaseVersion: claimed.body.version })
      .expect(200);
    expect(released.body).toMatchObject({ status: "QUEUED", activeRole: "OPERATIONS_LEAD" });
  });

  it("validates governed decisions and preserves revision history through a new cycle", async () => {
    const review = await startReview(409, 410);

    const mismatched = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "REJECTED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: "restricted mismatch context",
    }).expect(400);
    expect(mismatched.body.error.code).toBe("review.reason_outcome_mismatch");

    const arbitraryWording = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: "restricted context",
      publicNotice: "Reviewer-authored public wording",
    }).expect(400);
    expect(arbitraryWording.body.error.code).toBe("review.decision_invalid");

    const wrongSubmission = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: randomUUID(),
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: "restricted mismatch context",
    }).expect(409);
    expect(wrongSubmission.body.error.code).toBe("review.submission_changed");

    const staleCase = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version - 1,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: "restricted stale context",
    }).expect(409);
    expect(staleCase.body.error).toMatchObject({
      code: "review.case_changed",
      currentVersion: review.started.body.version,
    });

    const inactiveReasonId = `inactive-review-reason-${randomUUID()}`;
    const inactiveReasonCode = `INACTIVE_${randomUUID()}`;
    await prisma.listingReviewReasonDefinition.create({
      data: {
        id: inactiveReasonId,
        code: inactiveReasonCode,
        version: 1,
        outcome: "NEEDS_REVISION",
        titleEn: "Inactive synthetic reason",
        titleBn: "নিষ্ক্রিয় সিনথেটিক কারণ",
        explanationEn: "This inactive reason must never be accepted.",
        explanationBn: "এই নিষ্ক্রিয় কারণটি কখনো গ্রহণ করা যাবে না।",
        active: false,
        effectiveAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    const inactive = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: inactiveReasonCode,
      internalNote: null,
    }).expect(400);
    expect(inactive.body.error.code).toBe("review.reason_inactive");

    const restrictedNote = "Restricted reviewer context must stay operations-only.";
    const decisionKey = randomUUID();
    const decisionBody = {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: restrictedNote,
    };
    const revision = await decide(
      review.reviewer.headers,
      review.reviewCase.id,
      decisionBody,
      decisionKey,
    ).expect(200);
    expect(revision.body).toMatchObject({ status: "NEEDS_REVISION", version: 4 });
    expect(JSON.stringify(revision.body)).toContain(restrictedNote);
    const repeatedDecision = await decide(
      review.reviewer.headers,
      review.reviewCase.id,
      decisionBody,
      decisionKey,
    ).expect(200);
    expect(repeatedDecision.body).toEqual(revision.body);
    const conflictingDecision = await decide(
      review.reviewer.headers,
      review.reviewCase.id,
      { ...decisionBody, internalNote: "another restricted note" },
      decisionKey,
    ).expect(409);
    expect(conflictingDecision.body.error.code).toBe("idempotency.payload_conflict");
    expect(
      await prisma.listingReviewDecision.count({ where: { caseId: review.reviewCase.id } }),
    ).toBe(1);

    const sellerListing = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(sellerListing.body).toMatchObject({
      status: "NEEDS_REVISION",
      currentCycleNumber: 1,
      permittedActions: expect.arrayContaining(["EDIT", "PREVIEW", "RESUBMIT"]),
      latestReviewNotice: {
        decisionType: "NEEDS_REVISION",
        reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      },
    });
    expect(JSON.stringify(sellerListing.body)).not.toContain(restrictedNote);
    expect(JSON.stringify(sellerListing.body)).not.toContain(review.reviewer.userId);

    const history = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}/review-history`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(history.body).toMatchObject({
      currentCycleNumber: 1,
      cycles: [{ cycleNumber: 1, status: "NEEDS_REVISION" }],
    });
    expect(JSON.stringify(history.body)).not.toContain(restrictedNote);

    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/seller/listings/${review.listingId}/revision`)
      .set(review.seller.headers)
      .send({
        expectedVersion: sellerListing.body.version,
        descriptionEn:
          "A revised complete synthetic listing that addresses the governed publication request.",
      })
      .expect(200);
    expect(saved.body).toMatchObject({ status: "NEEDS_REVISION", version: 4 });
    expect(
      await prisma.listingVersion.findFirst({
        where: { listingId: review.listingId, version: saved.body.version },
      }),
    ).toMatchObject({ kind: "REVISION_SAVE" });

    const resubmitKey = randomUUID();
    const resubmitted = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${review.listingId}/resubmit`)
      .set(review.seller.headers)
      .set("idempotency-key", resubmitKey)
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    expect(resubmitted.body).toMatchObject({
      status: "SUBMITTED",
      version: 5,
      currentCycleNumber: 2,
      latestReviewNotice: null,
    });
    const replayedResubmission = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${review.listingId}/resubmit`)
      .set(review.seller.headers)
      .set("idempotency-key", resubmitKey)
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    expect(replayedResubmission.body).toEqual(resubmitted.body);
    const cases = await prisma.listingReviewCase.findMany({
      where: { listingId: review.listingId },
      include: { decision: true, submissionVersion: true },
      orderBy: { cycleNumber: "asc" },
    });
    expect(cases).toHaveLength(2);
    expect(cases[0]).toMatchObject({ status: "NEEDS_REVISION", cycleNumber: 1 });
    expect(cases[0]?.decision).toMatchObject({ decisionType: "NEEDS_REVISION" });
    expect(cases[1]).toMatchObject({ status: "QUEUED", cycleNumber: 2 });
    expect(cases[1]?.submissionVersion).toMatchObject({ kind: "SUBMISSION", version: 5 });
  });

  it("replays concurrent identical review decisions for the same idempotency key", async () => {
    const review = await startReview(433, 434);
    const key = randomUUID();
    const body = {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "NEEDS_REVISION",
      reasonCode: "INCOMPLETE_REQUIRED_FACTS",
      internalNote: null,
    };

    const attempts = await Promise.all([
      decide(review.reviewer.headers, review.reviewCase.id, body, key),
      decide(review.reviewer.headers, review.reviewCase.id, body, key),
    ]);

    expect(attempts.map(({ status }) => status)).toEqual([200, 200]);
    expect(attempts[0]?.body).toEqual(attempts[1]?.body);
    expect(
      await prisma.listingReviewDecision.count({ where: { caseId: review.reviewCase.id } }),
    ).toBe(1);
    expect(
      await prisma.idempotencyRecord.count({
        where: {
          userId: review.reviewer.userId,
          command: "DECIDE_LISTING_REVIEW",
          idempotencyKey: key,
        },
      }),
    ).toBe(1);
  });

  it("approves only the exact reviewed version and pins requests to its publication context", async () => {
    const review = await startReview(411, 412);
    const approved = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "APPROVED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: "Restricted checklist completion context.",
    }).expect(200);
    expect(approved.body).toMatchObject({ status: "APPROVED", version: 4 });

    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } });
    expect(listing).toMatchObject({ status: "PUBLISHED", version: 4 });
    expect(listing.publishedAt).toBeInstanceOf(Date);
    const decision = await prisma.listingReviewDecision.findUniqueOrThrow({
      where: { caseId: review.reviewCase.id },
      include: { resultingListingVersion: true },
    });
    expect(decision).toMatchObject({
      decisionType: "APPROVED",
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
    });
    expect(decision.resultingListingVersion).toMatchObject({ kind: "REVIEW_APPROVAL", version: 4 });
    expect(
      await prisma.outboxEvent.findUnique({
        where: {
          aggregateId_eventType: {
            aggregateId: decision.resultingListingVersionId ?? "missing",
            eventType: "listing.published.v1",
          },
        },
      }),
    ).toMatchObject({ listingId: review.listingId, status: "PENDING" });
    expect(
      await prisma.listingSearchDocument.findUnique({ where: { listingId: review.listingId } }),
    ).toBeNull();

    const sellerListing = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(sellerListing.body).toMatchObject({
      status: "PUBLISHED",
      publicationProcessingState: "PREPARING_PUBLICATION",
      permittedActions: [],
    });
    await request(app.getHttpServer()).get(`/api/v1/listings/${listing.slug}`).expect(404);

    const publicationEvent = await prisma.outboxEvent.findUniqueOrThrow({
      where: {
        aggregateId_eventType: {
          aggregateId: decision.resultingListingVersionId ?? "missing",
          eventType: "listing.published.v1",
        },
      },
    });
    await prisma.outboxEvent.update({
      where: { id: publicationEvent.id },
      data: { status: "PROCESSING", attemptCount: { increment: 1 } },
    });
    await processListingOutboxEvent(prisma, publicationEvent.id, publicationEvent.attemptCount + 1);

    const projection = await prisma.listingSearchDocument.findUniqueOrThrow({
      where: { listingId: review.listingId },
    });
    expect(projection).toMatchObject({
      listingVersion: listing.version,
      publicationState: "PUBLISHED",
      categoryId: listing.categoryId,
      categoryVersionId: listing.categoryVersionId,
      canonicalLocationIds: [
        "loc-bangladesh",
        "loc-dhaka-division",
        "loc-dhaka-district",
        "loc-dhaka-city",
        "loc-uttara",
      ],
    });
    expect(
      JSON.stringify(projection, (_, value) => (typeof value === "bigint" ? String(value) : value)),
    ).not.toMatch(/reviewer|internalNote|reason|ownerUserId/iu);

    const publishedSellerListing = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(publishedSellerListing.body).toMatchObject({
      status: "PUBLISHED",
      publicationProcessingState: "PUBLISHED",
      publicSlug: listing.slug,
      permittedActions: ["VIEW_PUBLIC"],
    });
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/listings/${listing.slug}`)
      .expect(200);
    expect(detail.body).toMatchObject({ id: review.listingId, status: "PUBLISHED" });
    expect(JSON.stringify(detail.body)).not.toMatch(
      /reviewerId|reviewCaseId|ownerUserId|internalNote/iu,
    );

    const buyer = await signIn(phoneFor(499));
    const interaction = await request(app.getHttpServer())
      .post("/api/v1/interaction-requests")
      .set(buyer.headers)
      .set("idempotency-key", randomUUID())
      .send({ listingId: review.listingId, requestType: "CONTACT" })
      .expect(201);
    const pinnedRequest = await prisma.interactionRequest.findUniqueOrThrow({
      where: { id: interaction.body.id as string },
    });
    expect(pinnedRequest).toMatchObject({
      listingOrigin: "USER_CREATED",
      listingVersion: listing.version,
      approvedSubmissionVersionId: listing.approvedSubmissionVersionId,
      publicationDecisionId: listing.publicationDecisionId,
      publicationVersionId: listing.publicationVersionId,
      publicProjectionVersion: listing.publicProjectionVersion,
    });
    expect(interaction.body.listing).toMatchObject({
      titleEn: listing.titleEn,
      categoryVersionId: listing.categoryVersionId,
      publicLocationId: listing.publicLocationId,
    });

    await prisma.listing.update({
      where: { id: review.listingId },
      data: {
        titleEn: "MUTATED CURRENT TITLE",
        titleBn: "MUTATED CURRENT TITLE BN",
        descriptionEn: "MUTATED CURRENT DESCRIPTION",
        descriptionBn: "MUTATED CURRENT DESCRIPTION BN",
        priceAmountMinor: 999_999_999n,
        publicLocationId: "loc-mirpur",
        publicLocationEn: "Mutated current location",
        publicLocationBn: "Mutated current location BN",
        publicAttributes: {
          propertyType: "House",
          bedrooms: 19,
          bathrooms: 19,
          sizeSqft: 9999,
        },
      },
    });
    const detailAfterCurrentMutation = await request(app.getHttpServer())
      .get(`/api/v1/listings/${listing.slug}`)
      .expect(200);
    expect(detailAfterCurrentMutation.body).toMatchObject({
      title: { en: listing.titleEn, bn: listing.titleBn },
      description: { en: listing.descriptionEn, bn: listing.descriptionBn },
      price: { amountMinor: Number(listing.priceAmountMinor) },
      publicLocation: {
        id: listing.publicLocationId,
        label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
      },
      publicAttributes: listing.publicAttributes,
    });
    expect(JSON.stringify(detailAfterCurrentMutation.body)).not.toMatch(
      /MUTATED CURRENT|reviewer|internalNote|reason|audit|idempotency|outbox|session|phone|exact/iu,
    );
    const interactionAfterCurrentMutation = await request(app.getHttpServer())
      .get(`/api/v1/interaction-requests/${interaction.body.id}`)
      .set("Cookie", buyer.headers.Cookie)
      .expect(200);
    expect(interactionAfterCurrentMutation.body.listing).toEqual(interaction.body.listing);
    expect(JSON.stringify(interactionAfterCurrentMutation.body)).not.toMatch(/MUTATED CURRENT/iu);

    const search = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q: listing.titleEn })
      .expect(200);
    expect(search.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: review.listingId,
          title: { en: listing.titleEn, bn: listing.titleBn },
          description: { en: listing.descriptionEn, bn: listing.descriptionBn },
          price: expect.objectContaining({ amountMinor: Number(listing.priceAmountMinor) }),
          publicLocation: expect.objectContaining({ id: listing.publicLocationId }),
          publicAttributes: listing.publicAttributes,
        }),
      ]),
    );
    const parentLocationSearch = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q: listing.titleEn, location: "loc-dhaka-city" })
      .expect(200);
    expect(parentLocationSearch.body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: review.listingId })]),
    );

    await prisma.listingSearchDocument.update({
      where: { listingId: review.listingId },
      data: {
        approvedSubmissionVersionId: null,
        publicationDecisionId: null,
        publicationVersionId: null,
      },
    });
    const sellerListingWithUnboundProjection = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(sellerListingWithUnboundProjection.body).toMatchObject({
      status: "PUBLISHED",
      publicationProcessingState: "PREPARING_PUBLICATION",
      publicSlug: null,
      permittedActions: [],
    });

    await prisma.listingSearchDocument.update({
      where: { listingId: review.listingId },
      data: { listingVersion: listing.version + 50 },
    });
    await request(app.getHttpServer()).get(`/api/v1/listings/${listing.slug}`).expect(404);
    const mismatchedSearch = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q: listing.titleEn })
      .expect(200);
    expect(mismatchedSearch.body.items).not.toContainEqual(
      expect.objectContaining({ id: review.listingId }),
    );
  });

  it("fails closed and retains retryability when the approved snapshot is invalid", async () => {
    const review = await startReview(446, 447);
    await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "APPROVED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: null,
    }).expect(200);
    const decision = await prisma.listingReviewDecision.findUniqueOrThrow({
      where: { caseId: review.reviewCase.id },
    });
    const event = await prisma.outboxEvent.findUniqueOrThrow({
      where: {
        aggregateId_eventType: {
          aggregateId: decision.resultingListingVersionId ?? "missing",
          eventType: "listing.published.v1",
        },
      },
    });
    const submission = await prisma.listingVersion.findUniqueOrThrow({
      where: { id: review.reviewCase.submissionVersionId },
    });
    await prisma.listingVersion.update({
      where: { id: submission.id },
      data: { snapshot: "invalid synthetic approved snapshot" },
    });
    await prisma.outboxEvent.update({
      where: { id: event.id },
      data: { status: "PROCESSING", attemptCount: { increment: 1 } },
    });
    try {
      await expect(
        processListingOutboxEvent(prisma, event.id, event.attemptCount + 1),
      ).rejects.toThrow(/publication binding/iu);
      expect(
        await prisma.listingSearchDocument.findUnique({ where: { listingId: review.listingId } }),
      ).toBeNull();
      expect(await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).toMatchObject(
        {
          status: "PROCESSING",
          attemptCount: event.attemptCount + 1,
        },
      );
    } finally {
      await prisma.listingVersion.update({
        where: { id: submission.id },
        data: { snapshot: submission.snapshot as Prisma.InputJsonValue },
      });
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "PENDING", availableAt: new Date(), lastError: null },
      });
    }
  });

  it("prevents a publication rebind from relabelling stale projection content", async () => {
    const review = await startReview(453, 454);
    await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "APPROVED",
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      internalNote: null,
    }).expect(200);
    const originalDecision = await prisma.listingReviewDecision.findUniqueOrThrow({
      where: { caseId: review.reviewCase.id },
    });
    const publicationEvent = await prisma.outboxEvent.findUniqueOrThrow({
      where: {
        aggregateId_eventType: {
          aggregateId: originalDecision.resultingListingVersionId ?? "missing",
          eventType: "listing.published.v1",
        },
      },
    });
    await prisma.outboxEvent.update({
      where: { id: publicationEvent.id },
      data: { status: "PROCESSING", attemptCount: { increment: 1 } },
    });
    await processListingOutboxEvent(prisma, publicationEvent.id, publicationEvent.attemptCount + 1);

    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } });
    const projection = await prisma.listingSearchDocument.findUniqueOrThrow({
      where: { listingId: review.listingId },
    });
    const originalBinding = {
      approvedSubmissionVersionId: listing.approvedSubmissionVersionId,
      publicationDecisionId: listing.publicationDecisionId,
      publicationVersionId: listing.publicationVersionId,
      publicProjectionVersion: listing.publicProjectionVersion,
    };
    const nextSubmissionId = randomUUID();
    const nextPublicationId = randomUUID();
    const nextCaseId = randomUUID();
    const nextDecisionId = randomUUID();
    const nextSubmissionVersion = listing.version + randomInt(100, 1_000);
    const nextPublicationVersion = nextSubmissionVersion + 1;
    const submission = await prisma.listingVersion.findUniqueOrThrow({
      where: { id: review.reviewCase.submissionVersionId },
    });
    const reason = await prisma.listingReviewReasonDefinition.findFirstOrThrow({
      where: { outcome: "APPROVED", active: true },
    });
    await prisma.listingVersion.createMany({
      data: [
        {
          id: nextSubmissionId,
          listingId: review.listingId,
          version: nextSubmissionVersion,
          kind: "SUBMISSION",
          categoryVersionId: submission.categoryVersionId,
          snapshot: submission.snapshot as Prisma.InputJsonValue,
          createdByUserId: review.seller.userId,
        },
        {
          id: nextPublicationId,
          listingId: review.listingId,
          version: nextPublicationVersion,
          kind: "REVIEW_APPROVAL",
          categoryVersionId: submission.categoryVersionId,
          snapshot: submission.snapshot as Prisma.InputJsonValue,
          createdByUserId: review.reviewer.userId,
        },
      ],
    });
    await prisma.listingReviewCase.create({
      data: {
        id: nextCaseId,
        listingId: review.listingId,
        submissionVersionId: nextSubmissionId,
        cycleNumber: review.reviewCase.cycleNumber + 1,
        status: "APPROVED",
        assignedReviewerId: review.reviewer.userId,
        claimedAt: new Date(),
        startedAt: new Date(),
        completedAt: new Date(),
      },
    });
    await prisma.listingReviewDecision.create({
      data: {
        id: nextDecisionId,
        listingId: review.listingId,
        caseId: nextCaseId,
        reviewedSubmissionVersionId: nextSubmissionId,
        decisionType: "APPROVED",
        reasonDefinitionId: reason.id,
        reviewerId: review.reviewer.userId,
        userNoticeTitleEn: reason.titleEn,
        userNoticeTitleBn: reason.titleBn,
        userNoticeExplanationEn: reason.explanationEn,
        userNoticeExplanationBn: reason.explanationBn,
        policyVersion: "rebind-regression:1",
        resultingListingVersionId: nextPublicationId,
      },
    });
    try {
      await expect(
        prisma.listing.update({
          where: { id: review.listingId },
          data: {
            approvedSubmissionVersionId: nextSubmissionId,
            publicationDecisionId: nextDecisionId,
            publicationVersionId: nextPublicationId,
            publicProjectionVersion: nextPublicationVersion,
          },
        }),
      ).rejects.toMatchObject({ code: "P2003" });
      expect(
        await prisma.listingSearchDocument.findUniqueOrThrow({
          where: { listingId: review.listingId },
        }),
      ).toMatchObject({
        listingVersion: projection.listingVersion,
        titleEn: projection.titleEn,
        approvedSubmissionVersionId: projection.approvedSubmissionVersionId,
        publicationDecisionId: projection.publicationDecisionId,
        publicationVersionId: projection.publicationVersionId,
      });
    } finally {
      const current = await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } });
      if (current.publicationDecisionId === nextDecisionId) {
        await prisma.listing.update({ where: { id: review.listingId }, data: originalBinding });
      }
      await prisma.listingReviewDecision.deleteMany({ where: { id: nextDecisionId } });
      await prisma.listingReviewCase.deleteMany({ where: { id: nextCaseId } });
      await prisma.listingVersion.deleteMany({
        where: { id: { in: [nextSubmissionId, nextPublicationId] } },
      });
    }
  });

  it("refuses approval when the exact bound category version is inactive", async () => {
    const review = await startReview(439, 440);
    const listing = await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } });
    let denied: Awaited<ReturnType<typeof decide>>;
    await prisma.categoryVersion.update({
      where: { id: listing.categoryVersionId },
      data: { active: false },
    });
    try {
      denied = await decide(review.reviewer.headers, review.reviewCase.id, {
        expectedCaseVersion: review.started.body.version,
        reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
        decisionType: "APPROVED",
        reasonCode: "REVIEW_CHECKLIST_COMPLETED",
        internalNote: null,
      });
    } finally {
      await prisma.categoryVersion.update({
        where: { id: listing.categoryVersionId },
        data: { active: true },
      });
    }

    expect(denied.status).toBe(409);
    expect(denied.body.error.code).toBe("review.public_reference_inactive");
    expect(
      await prisma.listingReviewCase.findUniqueOrThrow({ where: { id: review.reviewCase.id } }),
    ).toMatchObject({ status: "IN_REVIEW", version: review.started.body.version });
    expect(
      await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } }),
    ).toMatchObject({ status: "IN_REVIEW", version: listing.version });
    expect(
      await prisma.listingReviewDecision.count({ where: { caseId: review.reviewCase.id } }),
    ).toBe(0);
    expect(
      await prisma.outboxEvent.count({
        where: { listingId: review.listingId, eventType: "listing.published.v1" },
      }),
    ).toBe(0);
  });

  it("rolls back approval atomically when the immutable publication version cannot be created", async () => {
    const review = await startReview(419, 420);
    const listingBefore = await prisma.listing.findUniqueOrThrow({
      where: { id: review.listingId },
    });
    const submissionBefore = await prisma.listingVersion.findUniqueOrThrow({
      where: { id: review.reviewCase.submissionVersionId },
    });
    await prisma.listingVersion.update({
      where: { id: review.reviewCase.submissionVersionId },
      data: { snapshot: "invalid synthetic submission snapshot" },
    });
    try {
      await decide(review.reviewer.headers, review.reviewCase.id, {
        expectedCaseVersion: review.started.body.version,
        reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
        decisionType: "APPROVED",
        reasonCode: "REVIEW_CHECKLIST_COMPLETED",
        internalNote: "Restricted synthetic rollback check.",
      }).expect(500);

      expect(
        await prisma.listingReviewCase.findUniqueOrThrow({
          where: { id: review.reviewCase.id },
        }),
      ).toMatchObject({ status: "IN_REVIEW", version: review.started.body.version });
      expect(
        await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } }),
      ).toMatchObject({ status: "IN_REVIEW", version: listingBefore.version });
      expect(
        await prisma.listingReviewDecision.count({ where: { caseId: review.reviewCase.id } }),
      ).toBe(0);
      expect(
        await prisma.outboxEvent.count({
          where: { listingId: review.listingId, eventType: "listing.published.v1" },
        }),
      ).toBe(0);
      expect(
        await prisma.idempotencyRecord.count({
          where: { reviewCaseId: review.reviewCase.id, command: "DECIDE_LISTING_REVIEW" },
        }),
      ).toBe(0);
    } finally {
      await prisma.listingVersion.update({
        where: { id: review.reviewCase.submissionVersionId },
        data: { snapshot: submissionBefore.snapshot as Prisma.InputJsonValue },
      });
    }
  });

  it("keeps a rejected listing private and hides the restricted note from its owner", async () => {
    const review = await startReview(413, 414);
    const restrictedNote = "Restricted rejection context for operations only.";
    const rejected = await decide(review.reviewer.headers, review.reviewCase.id, {
      expectedCaseVersion: review.started.body.version,
      reviewedSubmissionVersionId: review.reviewCase.submissionVersionId,
      decisionType: "REJECTED",
      reasonCode: "UNSUPPORTED_LISTING",
      internalNote: restrictedNote,
    }).expect(200);
    expect(rejected.body).toMatchObject({ status: "REJECTED", version: 4 });
    expect(
      await prisma.listing.findUniqueOrThrow({ where: { id: review.listingId } }),
    ).toMatchObject({ status: "REJECTED", version: 4 });

    const sellerListing = await request(app.getHttpServer())
      .get(`/api/v1/seller/listings/${review.listingId}`)
      .set("Cookie", review.seller.headers.Cookie)
      .expect(200);
    expect(sellerListing.body).toMatchObject({
      status: "REJECTED",
      permittedActions: [],
      latestReviewNotice: { reasonCode: "UNSUPPORTED_LISTING" },
      appealAvailable: false,
    });
    expect(JSON.stringify(sellerListing.body)).not.toContain(restrictedNote);
    expect(
      await prisma.listingSearchDocument.findUnique({ where: { listingId: review.listingId } }),
    ).toBeNull();
  });

  it("keeps every non-public lifecycle state absent from public search and detail", async () => {
    const submitted = await submitListing(438);
    const listing = await prisma.listing.findUniqueOrThrow({
      where: { id: submitted.listingId },
    });
    if (!listing.publicLocationId || !listing.priceAmountMinor || !listing.pricePeriod) {
      throw new Error("Expected a complete synthetic listing");
    }
    await prisma.listingSearchDocument.create({
      data: {
        listingId: listing.id,
        listingVersion: listing.version,
        categoryId: listing.categoryId,
        categoryVersionId: listing.categoryVersionId,
        canonicalLocationIds: [listing.publicLocationId],
        slug: listing.slug,
        titleEn: listing.titleEn,
        titleBn: listing.titleBn,
        descriptionEn: listing.descriptionEn,
        descriptionBn: listing.descriptionBn,
        publicLocationId: listing.publicLocationId,
        publicLocationEn: listing.publicLocationEn,
        publicLocationBn: listing.publicLocationBn,
        imagePath: listing.imagePath,
        normalizedTerms: listing.titleEn.toLocaleLowerCase("en").split(/\s+/u),
        publicAttributes: JSON.parse(
          JSON.stringify(listing.publicAttributes),
        ) as Prisma.InputJsonValue,
        priceAmountMinor: listing.priceAmountMinor,
        currency: listing.currency,
        pricePeriod: listing.pricePeriod,
        sellerType: listing.sellerType,
        freshnessAt: listing.freshnessAt,
        publishedAt: listing.publishedAt ?? new Date(),
        publicationState: "PUBLISHED",
        activationVersion: 1,
      },
    });

    for (const status of [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "REJECTED",
    ] as const) {
      await prisma.listing.update({
        where: { id: listing.id },
        data: { status, publishedAt: new Date() },
      });
      await request(app.getHttpServer()).get(`/api/v1/listings/${listing.slug}`).expect(404);
      const search = await request(app.getHttpServer())
        .get("/api/v1/search")
        .query({ q: listing.titleEn })
        .expect(200);
      expect(search.body.items, status).not.toContainEqual(
        expect.objectContaining({ id: listing.id }),
      );
    }
  });
});
