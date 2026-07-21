import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";
import {
  expireRequirements,
  processInteractionOutboxEvent,
} from "../../worker/src/interaction-notification.processor.js";

const OTP_CODE = randomInt(100_000, 1_000_000).toString();
const WEB_ORIGIN = "http://localhost:3000";
const prisma = new PrismaClient();

function uniqueSyntheticPhone(): string {
  return `+88019${randomInt(10_000_000, 100_000_000)}`;
}

function cookieValue(cookies: string[], name: string): string {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  const pair = cookie.split(";", 1)[0];
  if (!pair) throw new Error(`Malformed ${name} cookie`);
  return pair.slice(name.length + 1);
}

describe("marketplace interactions API", () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.WEB_ORIGIN = WEB_ORIGIN;
    process.env.AUTH_OTP_MODE = "acceptance";
    process.env.ACCEPTANCE_OTP_CODE = OTP_CODE;
    process.env.AUTH_OTP_HASH_SECRET = randomBytes(32).toString("hex");
    process.env.INTERACTION_CURSOR_SECRET = randomBytes(32).toString("hex");
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function authenticate(phone: string) {
    await prisma.otpChallenge.deleteMany({ where: { phoneE164: phone } });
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
      Cookie: cookies.map((value) => value.split(";", 1)[0]).join("; "),
      Origin: WEB_ORIGIN,
      "x-csrf-token": cookieValue(cookies, "kb_csrf"),
    };
  }

  describe("saved listings", () => {
    it("saves and removes a current public listing idempotently across sessions", async () => {
      const firstSession = await authenticate("+8801700000201");
      await prisma.savedListing.deleteMany({ where: { userId: "demo-account-individual" } });

      const first = await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-property-rent-uttara")
        .set(firstSession)
        .expect(200);
      const repeated = await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-property-rent-uttara")
        .set(firstSession)
        .expect(200);
      expect(repeated.body.id).toBe(first.body.id);

      const secondSession = await authenticate("+8801700000201");
      const persisted = await request(app.getHttpServer())
        .get("/api/v1/saved-listings")
        .set("Cookie", secondSession.Cookie)
        .expect(200);
      expect(persisted.body.items).toEqual([
        expect.objectContaining({
          listingId: "lst-demo-property-rent-uttara",
          availability: "AVAILABLE",
        }),
      ]);

      await request(app.getHttpServer())
        .delete("/api/v1/saved-listings/lst-demo-property-rent-uttara")
        .set(secondSession)
        .expect(204);
      await request(app.getHttpServer())
        .delete("/api/v1/saved-listings/lst-demo-property-rent-uttara")
        .set(secondSession)
        .expect(204);
    });

    it("keeps saved APIs user scoped and batches saved state", async () => {
      const first = await authenticate("+8801700000201");
      const second = await authenticate("+8801700999101");
      await prisma.savedListing.deleteMany({ where: { userId: "demo-account-individual" } });
      await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-mobile-mirpur")
        .set(first)
        .expect(200);

      const foreignList = await request(app.getHttpServer())
        .get("/api/v1/saved-listings")
        .set("Cookie", second.Cookie)
        .expect(200);
      expect(foreignList.body.items).toEqual([]);
      const status = await request(app.getHttpServer())
        .get(
          "/api/v1/saved-listings/status?listingIds=lst-demo-mobile-mirpur,lst-demo-property-rent-uttara",
        )
        .set("Cookie", first.Cookie)
        .expect(200);
      expect(status.body.items).toEqual([
        { listingId: "lst-demo-mobile-mirpur", saved: true },
        { listingId: "lst-demo-property-rent-uttara", saved: false },
      ]);
    });

    it("rejects saving an individually or organisation-owned listing", async () => {
      const individualSeller = await authenticate("+8801700000202");
      await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-property-rent-uttara")
        .set(individualSeller)
        .expect(409);

      const organisationSeller = await authenticate("+8801700000203");
      await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-property-sale-gulshan")
        .set(organisationSeller)
        .expect(409);
    });

    it("returns only an unavailable tombstone after unpublication", async () => {
      const buyer = await authenticate("+8801700999102");
      await request(app.getHttpServer())
        .put("/api/v1/saved-listings/lst-demo-service-agrabad")
        .set(buyer)
        .expect(200);
      await prisma.listing.update({
        where: { id: "lst-demo-service-agrabad" },
        data: { status: "CLOSED" },
      });
      try {
        const response = await request(app.getHttpServer())
          .get("/api/v1/saved-listings")
          .set("Cookie", buyer.Cookie)
          .expect(200);
        expect(response.body.items[0]).toEqual({
          id: expect.any(String),
          listingId: "lst-demo-service-agrabad",
          savedAt: expect.any(String),
          availability: "UNAVAILABLE",
          listing: null,
          testDataLabel: "Demonstration data",
        });
        expect(JSON.stringify(response.body)).not.toMatch(
          /description|owner|seller|review|phone|email|status/iu,
        );
      } finally {
        await prisma.listing.update({
          where: { id: "lst-demo-service-agrabad" },
          data: { status: "PUBLISHED" },
        });
      }
    });

    it("rejects new saves for non-public listings", async () => {
      const buyer = await authenticate("+8801700999103");
      await prisma.listing.update({
        where: { id: "lst-demo-job-gulshan" },
        data: { status: "CLOSED" },
      });
      try {
        await request(app.getHttpServer())
          .put("/api/v1/saved-listings/lst-demo-job-gulshan")
          .set(buyer)
          .expect(404);
      } finally {
        await prisma.listing.update({
          where: { id: "lst-demo-job-gulshan" },
          data: { status: "PUBLISHED" },
        });
      }
    });
  });

  describe("contextual interaction requests and seller leads", () => {
    it("creates one request, transition, conversation, audit, and outbox event idempotently", async () => {
      const buyer = await authenticate("+8801700999201");
      const key = randomUUID();
      const input = {
        listingId: "lst-demo-property-rent-uttara",
        requestType: "VISIT",
        note: "  Demonstration note kept private  ",
        requestedStartAt: "2026-08-01T04:00:00.000Z",
        requestedEndAt: "2026-08-01T05:00:00.000Z",
      };
      const first = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", key)
        .send(input)
        .expect(201);
      const repeated = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", key)
        .send(input)
        .expect(201);

      expect(repeated.body.id).toBe(first.body.id);
      expect(first.body).toMatchObject({
        requestType: "VISIT",
        state: "REQUESTED",
        version: 1,
        note: "Demonstration note kept private",
        conversationId: expect.any(String),
        listing: {
          listingId: "lst-demo-property-rent-uttara",
          categoryVersionId: "catver-property-rent-v1",
          titleEn: "Demo family apartment in Uttara",
        },
        transitions: [expect.objectContaining({ previousState: null, nextState: "REQUESTED" })],
      });
      const stored = await prisma.interactionRequest.findUniqueOrThrow({
        where: { id: first.body.id as string },
        include: { conversation: { include: { parties: true } }, transitions: true },
      });
      expect(stored.listingOrigin).toBe("SEEDED");
      expect(stored.publicationDecisionId).toBeNull();
      expect(stored.conversation?.parties).toHaveLength(2);
      expect(stored.transitions).toHaveLength(1);
      expect(
        await prisma.outboxEvent.count({
          where: { aggregateId: stored.id, eventType: "interaction.request.created.v1" },
        }),
      ).toBe(1);
      const outbox = await prisma.outboxEvent.findFirstOrThrow({
        where: { aggregateId: stored.id, eventType: "interaction.request.created.v1" },
      });
      expect(JSON.stringify(outbox.payload)).not.toContain("Demonstration note kept private");
    });

    it("uses category policy and rejects self, organisation-self, and non-public requests", async () => {
      const buyer = await authenticate("+8801700999202");
      await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-rent-uttara", requestType: "INSPECTION" })
        .expect(400);

      const seller = await authenticate("+8801700000202");
      await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(seller)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-rent-uttara", requestType: "CONTACT" })
        .expect(409);

      const professional = await authenticate("+8801700000203");
      await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(professional)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-sale-gulshan", requestType: "CONTACT" })
        .expect(409);

      await prisma.listing.update({
        where: { id: "lst-demo-mobile-mirpur" },
        data: { status: "CLOSED" },
      });
      try {
        await request(app.getHttpServer())
          .post("/api/v1/interaction-requests")
          .set(buyer)
          .set("idempotency-key", randomUUID())
          .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
          .expect(404);
      } finally {
        await prisma.listing.update({
          where: { id: "lst-demo-mobile-mirpur" },
          data: { status: "PUBLISHED" },
        });
      }
    });

    it("lets the seller propose and requester accept with stale-version protection", async () => {
      const buyer = await authenticate("+8801700999203");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-rent-uttara", requestType: "VISIT" })
        .expect(201);
      const seller = await authenticate("+8801700000202");
      const proposal = await request(app.getHttpServer())
        .post(`/api/v1/seller/leads/${created.body.id}/respond`)
        .set(seller)
        .set("idempotency-key", randomUUID())
        .send({
          action: "PROPOSE",
          expectedVersion: 1,
          proposedStartAt: "2026-08-02T04:00:00.000Z",
          proposedEndAt: "2026-08-02T05:00:00.000Z",
        })
        .expect(200);
      expect(proposal.body).toMatchObject({ state: "PROPOSED", version: 2 });

      await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.body.id}/respond`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ action: "ACCEPT", expectedVersion: 1 })
        .expect(409);
      const accepted = await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.body.id}/respond`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ action: "ACCEPT", expectedVersion: 2 })
        .expect(200);
      expect(accepted.body).toMatchObject({ state: "ACCEPTED", version: 3 });
      expect(accepted.body.transitions).toHaveLength(3);
    });

    it("lets only the requester cancel an active request idempotently", async () => {
      const buyer = await authenticate("+8801700999210");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
        .expect(201);
      const seller = await authenticate("+8801700000202");
      await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.body.id}/cancel`)
        .set(seller)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(404);

      const key = randomUUID();
      const cancelled = await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.body.id}/cancel`)
        .set(buyer)
        .set("idempotency-key", key)
        .send({ expectedVersion: 1, reasonCode: "NO_LONGER_NEEDED" })
        .expect(200);
      const repeated = await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.body.id}/cancel`)
        .set(buyer)
        .set("idempotency-key", key)
        .send({ expectedVersion: 1, reasonCode: "NO_LONGER_NEEDED" })
        .expect(200);
      expect(cancelled.body).toMatchObject({ state: "CANCELLED", version: 2 });
      expect(repeated.body).toEqual(cancelled.body);
    });

    it("allows only one concurrent seller response", async () => {
      const buyer = await authenticate("+8801700999204");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-mobile-mirpur", requestType: "INSPECTION" })
        .expect(201);
      const seller = await authenticate("+8801700000202");
      const attempts = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/seller/leads/${created.body.id}/respond`)
          .set(seller)
          .set("idempotency-key", randomUUID())
          .send({ action: "ACCEPT", expectedVersion: 1 }),
        request(app.getHttpServer())
          .post(`/api/v1/seller/leads/${created.body.id}/respond`)
          .set(seller)
          .set("idempotency-key", randomUUID())
          .send({ action: "DECLINE", expectedVersion: 1 }),
      ]);
      expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(attempts.filter(({ status }) => status === 409)).toHaveLength(1);
      expect(
        await prisma.interactionRequestTransition.count({
          where: { requestId: created.body.id as string },
        }),
      ).toBe(2);
    });

    it("revokes organisation seller lead access immediately and conceals cross-seller leads", async () => {
      const buyer = await authenticate("+8801700999205");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-sale-gulshan", requestType: "CONTACT" })
        .expect(201);
      const professional = await authenticate("+8801700000203");
      await request(app.getHttpServer())
        .get(`/api/v1/seller/leads/${created.body.id}`)
        .set("Cookie", professional.Cookie)
        .expect(200);

      await prisma.organizationMembership.update({
        where: { id: "demo-membership-professional" },
        data: { status: "REVOKED" },
      });
      try {
        await request(app.getHttpServer())
          .get(`/api/v1/seller/leads/${created.body.id}`)
          .set("Cookie", professional.Cookie)
          .expect(404);
      } finally {
        await prisma.organizationMembership.update({
          where: { id: "demo-membership-professional" },
          data: { status: "ACTIVE" },
        });
      }

      const individualSeller = await authenticate("+8801700000202");
      await request(app.getHttpServer())
        .get(`/api/v1/seller/leads/${created.body.id}`)
        .set("Cookie", individualSeller.Cookie)
        .expect(404);
    });

    it("paginates seller leads with signed actor-scoped cursors and accurate unread counts", async () => {
      const firstBuyer = await authenticate(uniqueSyntheticPhone());
      const secondBuyer = await authenticate(uniqueSyntheticPhone());
      const seller = await authenticate("+8801700000202");
      const first = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(firstBuyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
        .expect(201);
      const second = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(secondBuyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-rent-uttara", requestType: "CONTACT" })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${second.body.conversationId}/messages`)
        .set(secondBuyer)
        .set("idempotency-key", randomUUID())
        .send({ body: "A private demonstration lead message" })
        .expect(201);
      const latestExisting = await prisma.conversation.aggregate({
        _max: { lastActivityAt: true },
      });
      const firstBoundary = new Date(
        (latestExisting._max.lastActivityAt?.getTime() ?? Date.now()) + 1,
      );
      const secondBoundary = new Date(firstBoundary.getTime() + 1);
      await prisma.conversation.update({
        where: { id: first.body.conversationId as string },
        data: { lastActivityAt: firstBoundary },
      });
      await prisma.conversation.update({
        where: { id: second.body.conversationId as string },
        data: { lastActivityAt: secondBoundary },
      });

      const firstPage = await request(app.getHttpServer())
        .get("/api/v1/seller/leads?limit=1")
        .set("Cookie", seller.Cookie)
        .expect(200);
      expect(firstPage.body).toMatchObject({
        items: [expect.objectContaining({ id: second.body.id, unreadMessageCount: 1 })],
        hasMore: true,
        nextCursor: expect.any(String),
      });
      expect(firstPage.body.unreadCount).toBeGreaterThanOrEqual(1);

      const secondPage = await request(app.getHttpServer())
        .get(`/api/v1/seller/leads?limit=1&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`)
        .set("Cookie", seller.Cookie)
        .expect(200);
      expect(secondPage.body.items).toEqual([
        expect.objectContaining({ id: first.body.id, unreadMessageCount: 0 }),
      ]);
      await request(app.getHttpServer())
        .get(
          `/api/v1/seller/leads?limit=1&cursor=${encodeURIComponent(`${firstPage.body.nextCursor}x`)}`,
        )
        .set("Cookie", seller.Cookie)
        .expect(400);
    });

    it("rate limits request creation per requester without trusting client keys", async () => {
      const buyer = await authenticate(uniqueSyntheticPhone());
      for (let index = 0; index < 10; index += 1) {
        await request(app.getHttpServer())
          .post("/api/v1/interaction-requests")
          .set(buyer)
          .set("idempotency-key", randomUUID())
          .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
          .expect(201);
      }
      const limited = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
        .expect(429);
      expect(limited.body.error).toMatchObject({
        code: "interaction.rate_limited",
        retryable: true,
      });
    });
  });

  describe("contextual conversations and messages", () => {
    async function createRequest(phone: string, listingId = "lst-demo-property-rent-uttara") {
      const buyer = await authenticate(phone);
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId, requestType: "CONTACT" })
        .expect(201);
      return { buyer, created: created.body as { id: string; conversationId: string } };
    }

    it("authorizes participants, conceals foreign conversations, and revokes organisation access", async () => {
      const { buyer, created } = await createRequest(
        "+8801700999301",
        "lst-demo-property-sale-gulshan",
      );
      await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
      const stranger = await authenticate("+8801700999302");
      await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}`)
        .set("Cookie", stranger.Cookie)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(stranger)
        .set("idempotency-key", randomUUID())
        .send({ body: "Not allowed" })
        .expect(404);

      const seller = await authenticate("+8801700000203");
      await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}`)
        .set("Cookie", seller.Cookie)
        .expect(200);
      await prisma.organizationMembership.update({
        where: { id: "demo-membership-professional" },
        data: { status: "REVOKED" },
      });
      try {
        await request(app.getHttpServer())
          .get(`/api/v1/conversations/${created.conversationId}`)
          .set("Cookie", seller.Cookie)
          .expect(404);
      } finally {
        await prisma.organizationMembership.update({
          where: { id: "demo-membership-professional" },
          data: { status: "ACTIVE" },
        });
      }
    });

    it("sends plain-text messages idempotently in deterministic sequence without metadata leakage", async () => {
      const { buyer, created } = await createRequest("+8801700999303");
      const key = randomUUID();
      const body = "<script>demonstrationOnly()</script>";
      const first = await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", key)
        .send({ body: `  ${body}  ` })
        .expect(201);
      const repeated = await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", key)
        .send({ body: `  ${body}  ` })
        .expect(201);
      expect(repeated.body).toEqual(first.body);
      expect(first.body).toMatchObject({ body, sequence: "1", senderSide: "REQUESTER" });

      const seller = await authenticate("+8801700000202");
      const attempts = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/v1/conversations/${created.conversationId}/messages`)
          .set(seller)
          .set("idempotency-key", randomUUID())
          .send({ body: "Demonstration response A" }),
        request(app.getHttpServer())
          .post(`/api/v1/conversations/${created.conversationId}/messages`)
          .set(seller)
          .set("idempotency-key", randomUUID())
          .send({ body: "Demonstration response B" }),
      ]);
      expect(attempts.map(({ status }) => status)).toEqual([201, 201]);
      const page = await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}/messages?limit=2`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
      expect(page.body.items.map((item: { sequence: string }) => item.sequence)).toEqual([
        "2",
        "3",
      ]);
      expect(page.body.nextCursor).toEqual(expect.any(String));
      await request(app.getHttpServer())
        .get(
          `/api/v1/conversations/${created.conversationId}/messages?cursor=${encodeURIComponent(`${page.body.nextCursor}x`)}`,
        )
        .set("Cookie", buyer.Cookie)
        .expect(400);

      const audit = await prisma.auditEvent.findMany({
        where: { objectType: "CONVERSATION_MESSAGE", objectId: first.body.id as string },
      });
      const outbox = await prisma.outboxEvent.findMany({
        where: { aggregateType: "CONVERSATION_MESSAGE", aggregateId: first.body.id as string },
      });
      expect(JSON.stringify({ audit, outbox })).not.toContain(body);
    });

    it("tracks unread messages and marks them read for the current participant", async () => {
      const { buyer, created } = await createRequest("+8801700999304");
      const seller = await authenticate("+8801700000202");
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(seller)
        .set("idempotency-key", randomUUID())
        .send({ body: "Demonstration unread message" })
        .expect(201);
      const before = await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
      expect(before.body.unreadCount).toBe(1);
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/read`)
        .set(buyer)
        .send({})
        .expect(200);
      const after = await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
      expect(after.body.unreadCount).toBe(0);
    });

    it("rejects invalid bodies and makes terminal threads read-only", async () => {
      const { buyer, created } = await createRequest("+8801700999305");
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ body: "   " })
        .expect(400);
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ body: { richText: "unsupported" } })
        .expect(400);
      await request(app.getHttpServer())
        .post(`/api/v1/interaction-requests/${created.id}/cancel`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ body: "Must not persist" })
        .expect(409);
      await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}/messages`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
    });

    it("rate limits message appends per sender while preserving the thread", async () => {
      const { buyer, created } = await createRequest(
        uniqueSyntheticPhone(),
        "lst-demo-mobile-mirpur",
      );
      for (let index = 0; index < 30; index += 1) {
        await request(app.getHttpServer())
          .post(`/api/v1/conversations/${created.conversationId}/messages`)
          .set(buyer)
          .set("idempotency-key", randomUUID())
          .send({ body: `Demonstration rate test message ${index + 1}` })
          .expect(201);
      }
      const limited = await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ body: "This message should be rate limited" })
        .expect(429);
      expect(limited.body.error).toMatchObject({
        code: "message.rate_limited",
        retryable: false,
      });
      const thread = await request(app.getHttpServer())
        .get(`/api/v1/conversations/${created.conversationId}/messages?limit=30`)
        .set("Cookie", buyer.Cookie)
        .expect(200);
      expect(thread.body.items).toHaveLength(30);
    });
  });

  describe("private requirements and seller matching", () => {
    const requirementInput = {
      categoryId: "cat-property-rent",
      locationId: "loc-dhaka-city",
      includeDescendantLocations: true,
      budgetMinimumMinor: "2000000",
      budgetMaximumMinor: "5000000",
      currency: "BDT",
      pricePeriod: "MONTH",
      descriptionEn: "Demonstration requirement for a family apartment",
      descriptionBn: "",
      expiresAt: "2026-08-20T00:00:00.000Z",
    };

    it("creates a PRIVATE draft idempotently with pinned category version and owner-only access", async () => {
      const owner = await authenticate("+8801700999401");
      const key = randomUUID();
      const first = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", key)
        .send(requirementInput)
        .expect(201);
      const repeated = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", key)
        .send(requirementInput)
        .expect(201);
      expect(repeated.body).toEqual(first.body);
      expect(first.body).toMatchObject({
        state: "DRAFT",
        visibility: "PRIVATE",
        version: 1,
        categoryId: "cat-property-rent",
        categoryVersionId: "catver-property-rent-v1-governed-v2",
      });
      const stranger = await authenticate("+8801700999402");
      await request(app.getHttpServer())
        .get(`/api/v1/requirements/${first.body.id}`)
        .set("Cookie", stranger.Cookie)
        .expect(404);
    });

    it("validates budgets and enforces optimistic lifecycle transitions", async () => {
      const owner = await authenticate("+8801700999403");
      await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ ...requirementInput, budgetMinimumMinor: "6000000" })
        .expect(400);
      const created = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ ...requirementInput, visibility: "MATCHING_SELLERS" })
        .expect(201);
      const edits = await Promise.all([
        request(app.getHttpServer())
          .patch(`/api/v1/requirements/${created.body.id}`)
          .set(owner)
          .send({ expectedVersion: 1, descriptionEn: "Concurrent requirement edit A" }),
        request(app.getHttpServer())
          .patch(`/api/v1/requirements/${created.body.id}`)
          .set(owner)
          .send({ expectedVersion: 1, descriptionEn: "Concurrent requirement edit B" }),
      ]);
      expect(edits.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(edits.filter(({ status }) => status === 409)).toHaveLength(1);
      const activated = await request(app.getHttpServer())
        .post(`/api/v1/requirements/${created.body.id}/activate`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 2 })
        .expect(200);
      expect(activated.body).toMatchObject({ state: "ACTIVE", version: 3 });
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/${created.body.id}/pause`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(409);
      const paused = await request(app.getHttpServer())
        .post(`/api/v1/requirements/${created.body.id}/pause`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 3 })
        .expect(200);
      expect(paused.body).toMatchObject({ state: "PAUSED", version: 4 });
    });

    it("conceals private requirements and shows shared requirements only to qualifying sellers", async () => {
      const owner = await authenticate("+8801700999404");
      const privateDraft = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send(requirementInput)
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/${privateDraft.body.id}/activate`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(200);
      const shared = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ ...requirementInput, visibility: "MATCHING_SELLERS" })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/${shared.body.id}/activate`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(200);

      const seller = await authenticate("+8801700000202");
      const matches = await request(app.getHttpServer())
        .get("/api/v1/seller/matching-requirements")
        .set("Cookie", seller.Cookie)
        .expect(200);
      const ids = matches.body.items.map((item: { id: string }) => item.id);
      expect(ids).toContain(shared.body.id);
      expect(ids).not.toContain(privateDraft.body.id);
      expect(JSON.stringify(matches.body)).not.toMatch(/phone|email|session|ownerUser/iu);

      await prisma.listing.update({
        where: { id: "lst-demo-property-rent-uttara" },
        data: { status: "CLOSED" },
      });
      try {
        const noLongerMatches = await request(app.getHttpServer())
          .get("/api/v1/seller/matching-requirements")
          .set("Cookie", seller.Cookie)
          .expect(200);
        expect(noLongerMatches.body.items.map((item: { id: string }) => item.id)).not.toContain(
          shared.body.id,
        );
      } finally {
        await prisma.listing.update({
          where: { id: "lst-demo-property-rent-uttara" },
          data: { status: "PUBLISHED" },
        });
      }
    });

    it("removes organisation matching access immediately when seller authority is revoked", async () => {
      const owner = await authenticate("+8801700999405");
      const created = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({
          ...requirementInput,
          categoryId: "cat-property-sale",
          locationId: "loc-gulshan",
          includeDescendantLocations: false,
          visibility: "MATCHING_SELLERS",
          pricePeriod: "FIXED",
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/${created.body.id}/activate`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(200);
      const seller = await authenticate("+8801700000203");
      const before = await request(app.getHttpServer())
        .get("/api/v1/seller/matching-requirements")
        .set("Cookie", seller.Cookie)
        .expect(200);
      expect(before.body.items.map((item: { id: string }) => item.id)).toContain(created.body.id);
      await prisma.organizationMembership.update({
        where: { id: "demo-membership-professional" },
        data: { status: "REVOKED" },
      });
      try {
        const after = await request(app.getHttpServer())
          .get("/api/v1/seller/matching-requirements")
          .set("Cookie", seller.Cookie)
          .expect(200);
        expect(after.body.items).toEqual([]);
      } finally {
        await prisma.organizationMembership.update({
          where: { id: "demo-membership-professional" },
          data: { status: "ACTIVE" },
        });
      }
    });
  });

  describe("outbox-driven in-app notifications", () => {
    it("delivers one seller inbox item per request event and keeps inboxes user scoped", async () => {
      const buyer = await authenticate("+8801700999501");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-property-rent-uttara", requestType: "CONTACT" })
        .expect(201);
      const event = await prisma.outboxEvent.findFirstOrThrow({
        where: {
          aggregateId: created.body.id as string,
          eventType: "interaction.request.created.v1",
        },
      });
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "PROCESSING", attemptCount: 1 },
      });
      await processInteractionOutboxEvent(prisma as never, event.id, 1);
      await processInteractionOutboxEvent(prisma as never, event.id, 1);
      expect(
        await prisma.notificationInboxItem.count({
          where: { sourceEventId: event.id, userId: "demo-account-seller" },
        }),
      ).toBe(1);
      expect(
        await prisma.notificationDeliveryAttempt.count({
          where: { intent: { sourceEventId: event.id, userId: "demo-account-seller" } },
        }),
      ).toBe(1);

      const seller = await authenticate("+8801700000202");
      const inbox = await request(app.getHttpServer())
        .get("/api/v1/notifications")
        .set("Cookie", seller.Cookie)
        .expect(200);
      const item = inbox.body.items.find(
        (candidate: { metadata: { requestId?: string } }) =>
          candidate.metadata.requestId === created.body.id,
      );
      expect(item).toMatchObject({ readAt: null, eventType: "interaction.request.created.v1" });
      expect(inbox.body.unreadCount).toBeGreaterThan(0);
      await request(app.getHttpServer())
        .post(`/api/v1/notifications/${item.id}/read`)
        .set(buyer)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/api/v1/notifications/${item.id}/read`)
        .set(seller)
        .expect(200);
      await request(app.getHttpServer())
        .post("/api/v1/notifications/read-all")
        .set(seller)
        .expect(200, { unreadCount: 0 });
    });

    it("notifies only the other message participant without copying the message body", async () => {
      const buyer = await authenticate("+8801700999502");
      const created = await request(app.getHttpServer())
        .post("/api/v1/interaction-requests")
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ listingId: "lst-demo-mobile-mirpur", requestType: "CONTACT" })
        .expect(201);
      const privateBody = "Demonstration private body must not become metadata";
      const sent = await request(app.getHttpServer())
        .post(`/api/v1/conversations/${created.body.conversationId}/messages`)
        .set(buyer)
        .set("idempotency-key", randomUUID())
        .send({ body: privateBody })
        .expect(201);
      const event = await prisma.outboxEvent.findFirstOrThrow({
        where: {
          aggregateId: sent.body.id as string,
          eventType: "conversation.message.created.v1",
        },
      });
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "PROCESSING", attemptCount: 1 },
      });
      await processInteractionOutboxEvent(prisma as never, event.id, 1);
      const inbox = await prisma.notificationInboxItem.findMany({
        where: { sourceEventId: event.id },
      });
      expect(inbox).toHaveLength(1);
      expect(inbox[0]?.userId).toBe("demo-account-seller");
      expect(JSON.stringify(inbox)).not.toContain(privateBody);
      const storedRequest = await prisma.interactionRequest.findUniqueOrThrow({
        where: { id: created.body.id as string },
        select: { requesterUserId: true },
      });
      expect(
        await prisma.notificationInboxItem.count({
          where: { sourceEventId: event.id, userId: storedRequest.requesterUserId },
        }),
      ).toBe(0);
    });

    it("expires active requirements once and emits one recoverable outbox event", async () => {
      const owner = await authenticate("+8801700999503");
      const created = await request(app.getHttpServer())
        .post("/api/v1/requirements")
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({
          categoryId: "cat-service",
          locationId: "loc-agrabad",
          includeDescendantLocations: false,
          budgetMinimumMinor: "100000",
          budgetMaximumMinor: "300000",
          currency: "BDT",
          pricePeriod: "FIXED",
          descriptionEn: "Demonstration expiring requirement",
          descriptionBn: "",
          expiresAt: "2026-08-01T00:00:00.000Z",
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/${created.body.id}/activate`)
        .set(owner)
        .set("idempotency-key", randomUUID())
        .send({ expectedVersion: 1 })
        .expect(200);
      await prisma.requirementPost.update({
        where: { id: created.body.id as string },
        data: { expiresAt: new Date("2026-07-20T00:00:00.000Z") },
      });
      expect(await expireRequirements(prisma as never, new Date("2026-07-21T00:00:00.000Z"))).toBe(
        1,
      );
      expect(await expireRequirements(prisma as never, new Date("2026-07-21T00:00:00.000Z"))).toBe(
        0,
      );
      const stored = await prisma.requirementPost.findUniqueOrThrow({
        where: { id: created.body.id as string },
      });
      expect(stored).toMatchObject({ state: "EXPIRED", version: 3 });
      expect(
        await prisma.outboxEvent.count({
          where: { aggregateId: `${created.body.id}:3`, eventType: "requirement.expired.v1" },
        }),
      ).toBe(1);
    });
  });
});
