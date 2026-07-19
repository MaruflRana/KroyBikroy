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

  it("rejects inactive categories and locations", async () => {
    const actor = await seller(203);
    await prisma.category.update({ where: { id: "cat-vehicle" }, data: { active: false } });
    try {
      await request(app.getHttpServer())
        .post("/api/v1/listing-drafts")
        .set(actor.headers)
        .set("idempotency-key", randomUUID())
        .send({ intent: "BUY", categoryId: "cat-vehicle" })
        .expect(400);
    } finally {
      await prisma.category.update({ where: { id: "cat-vehicle" }, data: { active: true } });
    }

    const draft = await createDraft(actor.headers).expect(201);
    await prisma.locationNode.update({ where: { id: "loc-uttara" }, data: { active: false } });
    try {
      await request(app.getHttpServer())
        .patch(`/api/v1/listing-drafts/${draft.body.id}`)
        .set(actor.headers)
        .send({ expectedVersion: 1, publicLocationId: "loc-uttara" })
        .expect(400);
    } finally {
      await prisma.locationNode.update({ where: { id: "loc-uttara" }, data: { active: true } });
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
      .patch(`/api/v1/listing-drafts/${draft.body.id}`)
      .set(actor.headers)
      .send({ expectedVersion: 1, titleEn: "Denied organisation edit" })
      .expect(403);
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
    expect(beforeSubmitSearch.body.items).toEqual([]);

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
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ eventType: "LISTING_SUBMITTED", status: "PENDING" });
    expect(search.body.items).toEqual([]);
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
