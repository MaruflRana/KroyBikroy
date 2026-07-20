import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient, type Prisma } from "@prisma/client";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";

const OTP_CODE = randomInt(100_000, 1_000_000).toString();
const WEB_ORIGIN = "http://localhost:3000";
const prisma = new PrismaClient();

function phoneFor(suffix: number): string {
  return `+8801701${suffix.toString().padStart(6, "0")}`;
}

function cookieValue(cookies: string[], name: string): string {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  const pair = cookie.split(";", 1)[0];
  if (!pair) throw new Error(`Malformed ${name} cookie`);
  return pair.slice(name.length + 1);
}

describe("guided listing draft API", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.WEB_ORIGIN = WEB_ORIGIN;
    process.env.AUTH_OTP_MODE = "acceptance";
    process.env.ACCEPTANCE_OTP_CODE = OTP_CODE;
    process.env.AUTH_OTP_HASH_SECRET = randomBytes(32).toString("hex");
    await prisma.otpChallenge.deleteMany({
      where: { phoneE164: { in: Array.from({ length: 20 }, (_, index) => phoneFor(index + 201)) } },
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function seller(
    suffix: number,
    path: "INDIVIDUAL_SELLER" | "PROFESSIONAL" = "INDIVIDUAL_SELLER",
  ) {
    const phone = phoneFor(suffix);
    const challenge = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone })
      .expect(201);
    const verified = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: challenge.body.challengeId, code: OTP_CODE })
      .expect(201);
    const cookies = verified.headers["set-cookie"] as unknown as string[];
    const headers = {
      Cookie: cookies.map((value) => value.split(";", 1)[0]).join("; "),
      Origin: WEB_ORIGIN,
      "x-csrf-token": cookieValue(cookies, "kb_csrf"),
    };
    const onboarded = await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(headers)
      .send({ displayName: `Synthetic seller ${suffix}`, preferredLocale: "EN", accountPath: path })
      .expect(200);
    return { headers, userId: onboarded.body.account.id as string };
  }

  function createDraft(headers: Record<string, string>, key = randomUUID()) {
    return request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(headers)
      .set("idempotency-key", key)
      .send({ intent: "RENT", categoryId: "cat-property-rent" });
  }

  async function completeDraft(
    headers: Record<string, string>,
    listingId: string,
    titleEn: string,
  ): Promise<number> {
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${listingId}`)
      .set(headers)
      .send({
        expectedVersion: 1,
        titleEn,
        descriptionEn: "A complete synthetic draft for idempotency binding verification.",
        priceAmountMinor: 2_000_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 1,
          sizeSqft: 850,
        },
      })
      .expect(200);
    return saved.body.version as number;
  }

  it("publishes only active, version-pinned posting configuration", async () => {
    const actor = await seller(201);
    const response = await request(app.getHttpServer())
      .get("/api/v1/posting/configuration")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(response.body.categories).toHaveLength(8);
    expect(response.body.categories[0]).toMatchObject({
      versionId: expect.any(String),
      attributeSchema: { version: 1, fields: expect.any(Array) },
    });
    expect(response.body.locations.length).toBeGreaterThan(0);
  });

  it("creates drafts idempotently and rejects unsupported category intent", async () => {
    const actor = await seller(202);
    const key = randomUUID();
    const first = await createDraft(actor.headers, key).expect(201);
    const repeated = await createDraft(actor.headers, key).expect(201);
    expect(repeated.body.id).toBe(first.body.id);

    await request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ intent: "BUY", categoryId: "cat-property-rent" })
      .expect(400);
  });

  it("scopes draft creation idempotency to the authenticated actor", async () => {
    const firstActor = await seller(209);
    const secondActor = await seller(210);
    const sharedKey = randomUUID();

    const first = await createDraft(firstActor.headers, sharedKey).expect(201);
    const second = await createDraft(secondActor.headers, sharedKey).expect(201);

    expect(second.body.id).not.toBe(first.body.id);
    expect(second.body.owner.id).toBe(secondActor.userId);
  });

  it("maps concurrent conflicting create-key reuse to a stable conflict", async () => {
    const actor = await seller(213);
    const key = randomUUID();
    const attempts = await Promise.all([
      createDraft(actor.headers, key),
      request(app.getHttpServer())
        .post("/api/v1/listing-drafts")
        .set(actor.headers)
        .set("idempotency-key", key)
        .send({ intent: "BUY", categoryId: "cat-property-sale" }),
    ]);

    expect(attempts.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 409)).toHaveLength(1);
  });

  it("rejects inactive categories and locations", async () => {
    const actor = await seller(203);
    const fixtureSuffix = randomUUID();
    const inactiveCategoryId = `cat-test-inactive-${fixtureSuffix}`;
    await prisma.category.create({
      data: {
        id: inactiveCategoryId,
        slug: `test-inactive-category-${fixtureSuffix}`,
        active: false,
        effectiveAt: new Date("2026-01-01T00:00:00.000Z"),
        versions: {
          create: {
            id: `catver-test-inactive-${fixtureSuffix}`,
            version: 1,
            labelEn: "Synthetic inactive category",
            labelBn: "নিষ্ক্রিয় পরীক্ষামূলক বিভাগ",
            descriptionEn: "A complete category version used only for inactive-reference tests.",
            descriptionBn: "নিষ্ক্রিয় রেফারেন্স পরীক্ষার জন্য সম্পূর্ণ বিভাগ সংস্করণ।",
            supportedModes: ["BUY"],
            riskTier: "LOW",
            publicAttributeSchema: { version: 1, fields: [] },
            active: true,
            effectiveAt: new Date("2026-01-01T00:00:00.000Z"),
          },
        },
      },
    });
    try {
      const response = await request(app.getHttpServer())
        .post("/api/v1/listing-drafts")
        .set(actor.headers)
        .set("idempotency-key", randomUUID())
        .send({ intent: "BUY", categoryId: inactiveCategoryId })
        .expect(400);
      expect(response.body.error.code).toBe("listing.category_inactive");
    } finally {
      await prisma.category.delete({ where: { id: inactiveCategoryId } });
    }

    const draft = await createDraft(actor.headers).expect(201);
    const inactiveLocationId = `loc-test-inactive-${fixtureSuffix}`;
    await prisma.locationNode.create({
      data: {
        id: inactiveLocationId,
        slug: `test-inactive-location-${fixtureSuffix}`,
        type: "AREA",
        canonicalNameEn: "Synthetic inactive area",
        canonicalNameBn: "নিষ্ক্রিয় পরীক্ষামূলক এলাকা",
        active: false,
        effectiveAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    try {
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/listing-drafts/${draft.body.id}`)
        .set(actor.headers)
        .send({ expectedVersion: 1, publicLocationId: inactiveLocationId })
        .expect(400);
      expect(response.body.error.code).toBe("listing.location_inactive");
    } finally {
      await prisma.locationNode.delete({ where: { id: inactiveLocationId } });
    }
  });

  it("validates bounded attributes, autosaves, resumes, and reports stale versions", async () => {
    const actor = await seller(204);
    const draft = await createDraft(actor.headers).expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, publicAttributes: { bedrooms: "3", unknownField: true } })
      .expect(400);
    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, publicAttributes: { propertyType: "Villa" } })
      .expect(400);

    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: 1,
        titleEn: "Synthetic apartment for rent",
        descriptionEn: "A synthetic acceptance listing used only for the guided posting journey.",
        priceAmountMinor: 2_500_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 3,
          bathrooms: 2,
          sizeSqft: 1200,
          furnished: false,
        },
      })
      .expect(200);
    expect(saved.body).toMatchObject({ version: 2, status: "DRAFT" });

    const conflict = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, titleEn: "Stale overwrite" })
      .expect(409);
    expect(conflict.body.error.currentVersion).toBe(2);

    const resumed = await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${draft.body.id}`)
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(resumed.body).toMatchObject({
      id: draft.body.id,
      version: 2,
      title: { en: "Synthetic apartment for rent" },
      publicLocation: { id: "loc-uttara", approximate: true },
    });

    const cleared = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: 2,
        priceAmountMinor: null,
        pricePeriod: null,
        publicLocationId: null,
      })
      .expect(200);
    expect(cleared.body).toMatchObject({ version: 3, price: null, publicLocation: null });

    const resumedAfterClear = await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${draft.body.id}`)
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(resumedAfterClear.body).toMatchObject({ price: null, publicLocation: null });
  });

  it("allows only one concurrent optimistic update for a draft version", async () => {
    const actor = await seller(211);
    const draft = await createDraft(actor.headers).expect(201);

    const attempts = await Promise.all(
      ["First concurrent edit", "Second concurrent edit"].map((titleEn) =>
        request(app.getHttpServer())
          .patch(`/api/v1/listing-drafts/${draft.body.id}`)
          .set(actor.headers)
          .send({ expectedVersion: 1, titleEn }),
      ),
    );
    expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 409)).toHaveLength(1);

    const versions = await prisma.listingVersion.findMany({
      where: { listingId: draft.body.id },
      select: { version: true },
    });
    expect(versions.map(({ version }) => version).sort()).toEqual([1, 2]);
  });

  it("prevents cross-account draft access", async () => {
    const owner = await seller(205);
    const other = await seller(206);
    const draft = await createDraft(owner.headers).expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${draft.body.id}`)
      .set("Cookie", other.headers.Cookie)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(other.headers)
      .send({ expectedVersion: 1, titleEn: "Not permitted" })
      .expect(404);
  });

  it("enforces organisation posting authority", async () => {
    const actor = await seller(207, "PROFESSIONAL");
    const organization = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set(actor.headers)
      .send({ name: "Synthetic Posting Authority Organisation" })
      .expect(201);
    const draft = await createDraft(actor.headers).expect(201);
    const membership = await prisma.organizationMembership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: organization.body.organization.id,
          userId: actor.userId,
        },
      },
    });
    await prisma.organizationMembership.update({
      where: { id: membership.id },
      data: { role: "VIEWER" },
    });
    await request(app.getHttpServer())
      .get(`/api/v1/listing-drafts/${draft.body.id}`)
      .set("Cookie", actor.headers.Cookie)
      .expect(404);
    const viewerList = await request(app.getHttpServer())
      .get("/api/v1/listing-drafts")
      .set("Cookie", actor.headers.Cookie)
      .expect(200);
    expect(viewerList.body.items).not.toContainEqual(
      expect.objectContaining({ id: draft.body.id }),
    );
    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, titleEn: "Denied organisation edit" })
      .expect(404);
    await prisma.organizationMembership.update({
      where: { id: membership.id },
      data: { role: "POSTER" },
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, titleEn: "Permitted organisation edit" })
      .expect(200);
  });

  it("denies draft creation when organisation authority is revoked during its lock", async () => {
    const actor = await seller(215, "PROFESSIONAL");
    const organization = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set(actor.headers)
      .send({ name: "Synthetic Concurrent Revocation Organisation" })
      .expect(201);
    const membership = await prisma.organizationMembership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: organization.body.organization.id as string,
          userId: actor.userId,
        },
      },
    });

    let releaseRevocation: () => void = () => undefined;
    let markRevocationWritten: () => void = () => undefined;
    const revocationWritten = new Promise<void>((resolve) => {
      markRevocationWritten = resolve;
    });
    const mayCommit = new Promise<void>((resolve) => {
      releaseRevocation = resolve;
    });
    const revocation = prisma.$transaction(
      async (transaction) => {
        await transaction.organizationMembership.update({
          where: { id: membership.id },
          data: { status: "REVOKED" },
        });
        markRevocationWritten();
        await mayCommit;
      },
      { timeout: 10_000 },
    );
    await revocationWritten;

    const creation = createDraft(actor.headers).then((response) => response);
    let waiting = false;
    try {
      for (let attempt = 0; attempt < 100 && !waiting; attempt += 1) {
        const rows = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (
            SELECT 1
            FROM pg_stat_activity
            WHERE wait_event_type = 'Lock'
              AND query LIKE '%OrganizationMembership%'
          ) AS waiting`;
        waiting = rows[0]?.waiting ?? false;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
    } finally {
      releaseRevocation();
      await revocation;
    }
    expect((await creation).status).toBe(403);
  });

  it("denies idempotency replays after organisation authority is revoked", async () => {
    const actor = await seller(212, "PROFESSIONAL");
    const organization = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set(actor.headers)
      .send({ name: "Synthetic Revocation Organisation" })
      .expect(201);
    const createKey = randomUUID();
    const draft = await createDraft(actor.headers, createKey).expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: 1,
        titleEn: "Synthetic revoked member submission",
        descriptionEn: "A complete synthetic draft used to verify authority revocation behavior.",
        priceAmountMinor: 2_000_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 1,
          sizeSqft: 850,
        },
      })
      .expect(200);
    const submitKey = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", submitKey)
      .send({ expectedVersion: saved.body.version })
      .expect(200);

    await prisma.organizationMembership.update({
      where: {
        organizationId_userId: {
          organizationId: organization.body.organization.id,
          userId: actor.userId,
        },
      },
      data: { status: "REVOKED" },
    });

    await createDraft(actor.headers, createKey).expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", submitKey)
      .send({ expectedVersion: saved.body.version })
      .expect(404);
  });

  it("rolls back a losing submission that reuses a command key for another listing", async () => {
    const actor = await seller(214);
    const drafts = await Promise.all([
      createDraft(actor.headers).expect(201),
      createDraft(actor.headers).expect(201),
    ]);
    const saved = await Promise.all(
      drafts.map((draft, index) =>
        request(app.getHttpServer())
          .patch(`/api/v1/listing-drafts/${draft.body.id}`)
          .set(actor.headers)
          .send({
            expectedVersion: 1,
            titleEn: `Synthetic command-key listing ${index + 1}`,
            descriptionEn: "A complete synthetic draft for conflicting idempotency verification.",
            priceAmountMinor: 2_000_000 + index,
            pricePeriod: "MONTH",
            publicLocationId: "loc-uttara",
            publicAttributes: {
              propertyType: "Apartment",
              bedrooms: 2,
              bathrooms: 1,
              sizeSqft: 850,
            },
          })
          .expect(200),
      ),
    );
    const key = randomUUID();
    const submissions = await Promise.all(
      drafts.map((draft, index) =>
        request(app.getHttpServer())
          .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
          .set(actor.headers)
          .set("idempotency-key", key)
          .send({ expectedVersion: saved[index]?.body.version }),
      ),
    );

    expect(submissions.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(submissions.filter(({ status }) => status === 409)).toHaveLength(1);
    const stored = await prisma.listing.findMany({
      where: { id: { in: drafts.map(({ body }) => body.id as string) } },
      select: { status: true },
    });
    expect(stored.filter(({ status }) => status === "SUBMITTED")).toHaveLength(1);
    expect(stored.filter(({ status }) => status === "DRAFT")).toHaveLength(1);
  });

  it("binds a new accepted submit key when a listing is already submitted", async () => {
    const actor = await seller(216);
    const first = await createDraft(actor.headers).expect(201);
    const second = await createDraft(actor.headers).expect(201);
    const firstVersion = await completeDraft(
      actor.headers,
      first.body.id as string,
      "Synthetic already submitted listing",
    );
    const secondVersion = await completeDraft(
      actor.headers,
      second.body.id as string,
      "Synthetic alternate listing",
    );
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${first.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", randomUUID())
      .send({ expectedVersion: firstVersion })
      .expect(200);

    const acceptedKey = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${first.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", acceptedKey)
      .send({ expectedVersion: firstVersion })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${second.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", acceptedKey)
      .send({ expectedVersion: secondVersion })
      .expect(409);
  });

  it("binds both keys accepted by concurrent submissions of one listing", async () => {
    const actor = await seller(217);
    const draft = await createDraft(actor.headers).expect(201);
    const version = await completeDraft(
      actor.headers,
      draft.body.id as string,
      "Synthetic concurrent submit-key listing",
    );
    const keys = [randomUUID(), randomUUID()];

    const submissions = await Promise.all(
      keys.map((key) =>
        request(app.getHttpServer())
          .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
          .set(actor.headers)
          .set("idempotency-key", key)
          .send({ expectedVersion: version }),
      ),
    );
    expect(submissions.map(({ status }) => status)).toEqual([200, 200]);
    expect(
      await prisma.idempotencyRecord.count({
        where: { userId: actor.userId, command: "SUBMIT_LISTING", idempotencyKey: { in: keys } },
      }),
    ).toBe(2);
  });

  it("hydrates preserved Slice 2 create and submit idempotency responses", async () => {
    const actor = await seller(220);
    const createKey = randomUUID();
    const created = await createDraft(actor.headers, createKey).expect(201);
    const submittedVersion = await completeDraft(
      actor.headers,
      created.body.id,
      `Synthetic legacy replay ${randomUUID()}`,
    );
    const submitKey = randomUUID();
    const submitted = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${created.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", submitKey)
      .send({ expectedVersion: submittedVersion })
      .expect(200);

    const slice3Fields = new Set([
      "currentCycleNumber",
      "permittedActions",
      "publicationProcessingState",
      "latestReviewNotice",
      "publicSlug",
      "appealAvailable",
    ]);
    const legacyCreate = Object.fromEntries(
      Object.entries(created.body).filter(([field]) => !slice3Fields.has(field)),
    );
    const legacySubmit = Object.fromEntries(
      Object.entries(submitted.body).filter(([field]) => !slice3Fields.has(field)),
    );
    await prisma.idempotencyRecord.update({
      where: {
        userId_command_idempotencyKey: {
          userId: actor.userId,
          command: "CREATE_LISTING_DRAFT",
          idempotencyKey: createKey,
        },
      },
      data: { responseBody: legacyCreate as Prisma.InputJsonValue },
    });
    await prisma.idempotencyRecord.update({
      where: {
        userId_command_idempotencyKey: {
          userId: actor.userId,
          command: "SUBMIT_LISTING",
          idempotencyKey: submitKey,
        },
      },
      data: { responseBody: legacySubmit as Prisma.InputJsonValue },
    });
    await prisma.listingReviewCase.updateMany({
      where: { listingId: created.body.id },
      data: { cycleNumber: 2 },
    });

    const replayedCreate = await createDraft(actor.headers, createKey).expect(201);
    expect(replayedCreate.body).toMatchObject({
      id: created.body.id,
      version: created.body.version,
      status: "DRAFT",
      currentCycleNumber: null,
      permittedActions: ["EDIT", "PREVIEW", "SUBMIT"],
      publicationProcessingState: "NOT_APPLICABLE",
      latestReviewNotice: null,
      publicSlug: null,
      appealAvailable: false,
    });

    const replayedSubmit = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${created.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", submitKey)
      .send({ expectedVersion: submittedVersion })
      .expect(200);
    expect(replayedSubmit.body).toMatchObject({
      id: created.body.id,
      version: submitted.body.version,
      status: "SUBMITTED",
      currentCycleNumber: 1,
      permittedActions: [],
      publicationProcessingState: "NOT_APPLICABLE",
      latestReviewNotice: null,
      publicSlug: null,
      appealAvailable: false,
    });
  });

  it("submits atomically and keeps DRAFT and SUBMITTED listings non-public", async () => {
    const actor = await seller(208);
    const draft = await createDraft(actor.headers).expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({
        expectedVersion: 1,
        titleEn: "Unique synthetic submission 7419",
        descriptionEn: "A complete synthetic property description for acceptance submission.",
        priceAmountMinor: 3_000_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-mirpur",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 2,
          sizeSqft: 950,
        },
      })
      .expect(200);

    const beforeSubmitSearch = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q: "Unique synthetic submission 7419" })
      .expect(200);
    expect(beforeSubmitSearch.body.items).not.toContainEqual(
      expect.objectContaining({ id: draft.body.id }),
    );

    const key = randomUUID();
    const submitted = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", key)
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    expect(submitted.body).toMatchObject({ status: "SUBMITTED", version: 3 });
    const repeated = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.body.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", key)
      .send({ expectedVersion: saved.body.version })
      .expect(200);
    expect(repeated.body).toEqual(submitted.body);

    await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 3, status: "PUBLISHED" })
      .expect(400);

    const [versions, outbox, search, sellerListings] = await Promise.all([
      prisma.listingVersion.findMany({
        where: { listingId: draft.body.id },
        orderBy: { version: "asc" },
      }),
      prisma.outboxEvent.findMany({ where: { listingId: draft.body.id } }),
      request(app.getHttpServer())
        .get("/api/v1/search")
        .query({ q: "Unique synthetic submission 7419" }),
      request(app.getHttpServer())
        .get("/api/v1/seller/listings")
        .set("Cookie", actor.headers.Cookie),
    ]);
    expect(versions.some((version) => version.kind === "SUBMISSION" && version.version === 3)).toBe(
      true,
    );
    const pinnedCategoryVersion = await prisma.categoryVersion.findUniqueOrThrow({
      where: { id: draft.body.category.versionId as string },
      select: { version: true },
    });
    for (const version of versions) {
      expect(version.snapshot).toMatchObject({
        categoryVersionId: draft.body.category.versionId,
        categorySchemaVersion: pinnedCategoryVersion.version,
        owner: { type: "INDIVIDUAL", id: actor.userId },
      });
    }
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ eventType: "listing.submitted.v1", status: "PENDING" });
    expect(search.body.items).not.toContainEqual(expect.objectContaining({ id: draft.body.id }));
    expect(sellerListings.body.items).toContainEqual(
      expect.objectContaining({ id: draft.body.id, status: "SUBMITTED" }),
    );

    const auditEvents = await prisma.auditEvent.findMany({ where: { actorId: actor.userId } });
    expect(auditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "LISTING_DRAFT_CREATED",
        "LISTING_DRAFT_UPDATED",
        "LISTING_SUBMITTED",
      ]),
    );
    const auditJson = JSON.stringify(auditEvents.map((event) => event.metadata));
    expect(auditJson).not.toContain("Unique synthetic submission 7419");
    expect(auditJson).not.toMatch(/phone|otp|sessionToken|tokenHash/iu);
    await request(app.getHttpServer())
      .delete(`/api/v1/audit-events/${auditEvents[0]?.id ?? "none"}`)
      .set(actor.headers)
      .expect(404);
  });
});
