import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";

const OTP_CODE = randomInt(100_000, 1_000_000).toString();
const WEB_ORIGIN = "http://localhost:3000";
const prisma = new PrismaClient();
const phoneOffset = randomInt(10, 900) * 1_000;

function phoneFor(suffix: number): string {
  return `+8801703${(phoneOffset + suffix).toString().padStart(6, "0")}`;
}

function cookieValue(cookies: string[], name: string): string {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  return cookie.split(";", 1)[0]?.slice(name.length + 1) ?? "";
}

describe("listing submission review-cycle creation", () => {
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

  async function seller(suffix: number) {
    const challenge = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone: phoneFor(suffix) })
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
      .send({
        displayName: `Synthetic submission seller ${suffix}`,
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
      })
      .expect(200);
    return { headers, userId: onboarded.body.account.id as string };
  }

  async function completeDraft(headers: Record<string, string>, titleEn: string) {
    const created = await request(app.getHttpServer())
      .post("/api/v1/listing-drafts")
      .set(headers)
      .set("idempotency-key", randomUUID())
      .send({ intent: "RENT", categoryId: "cat-property-rent" })
      .expect(201);
    const saved = await request(app.getHttpServer())
      .patch(`/api/v1/listing-drafts/${created.body.id}`)
      .set(headers)
      .send({
        expectedVersion: created.body.version,
        titleEn,
        descriptionEn: "A complete synthetic listing submitted for exact-version review testing.",
        priceAmountMinor: 2_100_000,
        pricePeriod: "MONTH",
        publicLocationId: "loc-uttara",
        publicAttributes: {
          propertyType: "Apartment",
          bedrooms: 2,
          bathrooms: 1,
          sizeSqft: 900,
        },
      })
      .expect(200);
    return { id: created.body.id as string, version: saved.body.version as number };
  }

  it("submission creates exactly one review case bound to the exact submission version", async () => {
    const actor = await seller(351);
    const draft = await completeDraft(actor.headers, `Synthetic review case ${randomUUID()}`);
    const key = randomUUID();

    const first = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", key)
      .send({ expectedVersion: draft.version })
      .expect(200);
    const replay = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", key)
      .send({ expectedVersion: draft.version })
      .expect(200);

    expect(replay.body).toEqual(first.body);
    const reviewCases = await prisma.listingReviewCase.findMany({
      where: { listingId: draft.id },
      include: { submissionVersion: true },
    });
    expect(reviewCases).toHaveLength(1);
    const reviewCase = reviewCases[0];
    if (!reviewCase) throw new Error("Submission review case was not created.");
    expect(reviewCase).toMatchObject({
      cycleNumber: 1,
      status: "QUEUED",
      version: 1,
      assignedReviewerId: null,
    });
    expect(reviewCase.submissionVersion).toMatchObject({
      listingId: draft.id,
      version: first.body.version,
      kind: "SUBMISSION",
    });
    expect(
      await prisma.listingReviewCase.count({
        where: { submissionVersionId: reviewCase.submissionVersionId },
      }),
    ).toBe(1);
    expect(
      await prisma.outboxEvent.findUnique({
        where: {
          aggregateId_eventType: {
            aggregateId: reviewCase.submissionVersionId,
            eventType: "listing.submitted.v1",
          },
        },
      }),
    ).toMatchObject({ listingId: draft.id, status: "PENDING" });
    expect(
      await prisma.auditEvent.count({
        where: { objectType: "LISTING_REVIEW_CASE", objectId: reviewCase.id },
      }),
    ).toBe(1);
    expect(await prisma.listingSearchDocument.findUnique({ where: { listingId: draft.id } })).toBe(
      null,
    );

    const conflict = await request(app.getHttpServer())
      .post(`/api/v1/listing-drafts/${draft.id}/submit`)
      .set(actor.headers)
      .set("idempotency-key", key)
      .send({ expectedVersion: draft.version + 1 })
      .expect(409);
    expect(conflict.body.error.code).toBe("idempotency.payload_conflict");
  });
});
