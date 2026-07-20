import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import { randomBytes, randomInt } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { AuthService } from "../src/auth/auth.service.js";
import { configureApp } from "../src/bootstrap.js";

const TEST_OTP_CODE = randomInt(100_000, 1_000_000).toString();
const INCORRECT_OTP_CODE = (((Number(TEST_OTP_CODE) + 1) % 900_000) + 100_000).toString();
const TEST_HASH_SECRET = randomBytes(32).toString("hex");
const WEB_ORIGIN = "http://localhost:3000";

function phoneFor(suffix: number): string {
  return `+8801700${suffix.toString().padStart(6, "0")}`;
}

function cookieValue(setCookies: string[], name: string): string {
  const cookie = setCookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) throw new Error(`Missing ${name} cookie`);
  const pair = cookie.split(";", 1)[0];
  if (!pair) throw new Error(`Malformed ${name} cookie`);
  return pair.slice(name.length + 1);
}

describe("account access API", () => {
  let app: INestApplication;
  const prisma = new PrismaClient();

  beforeAll(async () => {
    process.env.WEB_ORIGIN = WEB_ORIGIN;
    process.env.AUTH_OTP_MODE = "acceptance";
    process.env.ACCEPTANCE_OTP_CODE = TEST_OTP_CODE;
    process.env.AUTH_OTP_HASH_SECRET = TEST_HASH_SECRET;
    await prisma.otpChallenge.deleteMany({
      where: { phoneE164: { in: Array.from({ length: 20 }, (_, index) => phoneFor(index + 101)) } },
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

  async function challenge(phone: string) {
    return request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone })
      .expect(201);
  }

  async function authenticate(phone: string) {
    const challengeResponse = await challenge(phone);
    return request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: challengeResponse.body.challengeId, code: TEST_OTP_CODE })
      .expect(201);
  }

  it("never returns the deterministic OTP value from the challenge API", async () => {
    const response = await challenge(phoneFor(101));

    expect(response.body).toMatchObject({
      challengeId: expect.any(String),
      expiresAt: expect.any(String),
      retryAfterSeconds: expect.any(Number),
    });
    expect(JSON.stringify(response.body)).not.toContain(TEST_OTP_CODE);
  });

  it("rejects null and undocumented OTP request fields with the stable envelope", async () => {
    const nullChallenge = await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .set("content-type", "application/json")
      .send("null")
      .expect(400);
    expect(nullChallenge.body).toMatchObject({
      error: { code: "request.failed", retryable: false },
    });
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone: phoneFor(120), undocumented: true })
      .expect(400);
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .set("content-type", "application/json")
      .send("null")
      .expect(400);
  });

  it("expires OTP challenges", async () => {
    const response = await challenge(phoneFor(102));
    await prisma.otpChallenge.update({
      where: { id: response.body.challengeId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: response.body.challengeId, code: TEST_OTP_CODE })
      .expect(410);
  });

  it("consumes OTP challenges exactly once", async () => {
    const response = await challenge(phoneFor(103));
    const payload = { challengeId: response.body.challengeId, code: TEST_OTP_CODE };

    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send(payload)
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send(payload)
      .expect(409);
  });

  it("consumes an OTP exactly once under concurrent verification", async () => {
    const sessionsBefore = await prisma.session.count({
      where: { user: { phoneIdentities: { some: { phoneE164: phoneFor(111) } } } },
    });
    const response = await challenge(phoneFor(111));
    const attempts = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app.getHttpServer()).post("/api/v1/auth/otp/verifications").send({
          challengeId: response.body.challengeId,
          code: TEST_OTP_CODE,
        }),
      ),
    );

    expect(attempts.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 409)).toHaveLength(5);
    const createdSessions = await prisma.session.count({
      where: { user: { phoneIdentities: { some: { phoneE164: phoneFor(111) } } } },
    });
    expect(createdSessions - sessionsBefore).toBe(1);
  });

  it("locks a challenge after the failed-attempt limit", async () => {
    const response = await challenge(phoneFor(104));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/otp/verifications")
        .send({ challengeId: response.body.challengeId, code: INCORRECT_OTP_CODE })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: response.body.challengeId, code: TEST_OTP_CODE })
      .expect(429);
  });

  it("enforces failed-attempt limits atomically under concurrency", async () => {
    const response = await challenge(phoneFor(112));
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app.getHttpServer()).post("/api/v1/auth/otp/verifications").send({
          challengeId: response.body.challengeId,
          code: INCORRECT_OTP_CODE,
        }),
      ),
    );

    expect(attempts.filter(({ status }) => status === 401)).toHaveLength(5);
    expect(attempts.filter(({ status }) => status === 429)).toHaveLength(3);
    const stored = await prisma.otpChallenge.findUniqueOrThrow({
      where: { id: response.body.challengeId as string },
    });
    expect(stored.failedAttempts).toBe(5);
  });

  it("shares the failed-attempt budget across repeated challenges", async () => {
    const phone = phoneFor(113);
    const first = await challenge(phone);
    const second = await challenge(phone);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/otp/verifications")
        .send({ challengeId: first.body.challengeId, code: INCORRECT_OTP_CODE })
        .expect(401);
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/otp/verifications")
        .send({ challengeId: second.body.challengeId, code: INCORRECT_OTP_CODE })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: second.body.challengeId, code: TEST_OTP_CODE })
      .expect(429);
  });

  it("invalidates every outstanding challenge after successful verification", async () => {
    const phone = phoneFor(114);
    const first = await challenge(phone);
    const second = await challenge(phone);

    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: first.body.challengeId, code: TEST_OTP_CODE })
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/verifications")
      .send({ challengeId: second.body.challengeId, code: TEST_OTP_CODE })
      .expect(409);
  });

  it("fails closed when verification starts with OTP mode disabled", async () => {
    const response = await challenge(phoneFor(116));
    process.env.AUTH_OTP_MODE = "disabled";
    try {
      const disabledService = new AuthService(prisma as never);
      await expect(
        disabledService.verifyChallenge(response.body.challengeId, TEST_OTP_CODE),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      process.env.AUTH_OTP_MODE = "acceptance";
    }
  });

  it("applies the hourly resend limit", async () => {
    const phone = phoneFor(105);
    await challenge(phone);
    await challenge(phone);
    await challenge(phone);
    await request(app.getHttpServer())
      .post("/api/v1/auth/otp/challenges")
      .send({ phone })
      .expect(429);
  });

  it("applies the resend limit atomically across equivalent phone formats", async () => {
    const localPhone = "01700000115";
    const equivalentPhones = [localPhone, "+8801700000115", "8801700000115", "01700 000115"];
    const attempts = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        request(app.getHttpServer())
          .post("/api/v1/auth/otp/challenges")
          .send({ phone: equivalentPhones[index % equivalentPhones.length] }),
      ),
    );

    expect(attempts.filter(({ status }) => status === 201)).toHaveLength(3);
    expect(attempts.filter(({ status }) => status === 429)).toHaveLength(5);
  });

  it("sets an HttpOnly SameSite session cookie and a separate CSRF cookie", async () => {
    const response = await authenticate(phoneFor(106));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const sessionCookie = cookies.find((value) => value.startsWith("kb_session="));
    const csrfCookie = cookies.find((value) => value.startsWith("kb_csrf="));

    expect(sessionCookie).toMatch(/HttpOnly/iu);
    expect(sessionCookie).toMatch(/SameSite=Lax/iu);
    expect(sessionCookie).toMatch(/Expires=/iu);
    expect(csrfCookie).not.toMatch(/HttpOnly/iu);
    expect(JSON.stringify(response.body)).not.toContain("token");
  });

  it("requires matching origin and CSRF proof for authenticated mutations", async () => {
    const response = await authenticate(phoneFor(107));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookieHeader = cookies.map((value) => value.split(";", 1)[0]).join("; ");
    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookieHeader);
    const sessionId = me.body.session.id as string;

    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${sessionId}`)
      .set("Cookie", cookieHeader)
      .set("Origin", WEB_ORIGIN)
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${sessionId}`)
      .set("Cookie", cookieHeader)
      .set("Origin", "https://malicious.invalid")
      .set("x-csrf-token", cookieValue(cookies, "kb_csrf"))
      .expect(403);
  });

  it("revokes sessions and rejects their cookies immediately", async () => {
    const response = await authenticate(phoneFor(108));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookieHeader = cookies.map((value) => value.split(";", 1)[0]).join("; ");
    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookieHeader)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${me.body.session.id}`)
      .set("Cookie", cookieHeader)
      .set("Origin", WEB_ORIGIN)
      .set("x-csrf-token", cookieValue(cookies, "kb_csrf"))
      .expect(204);

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookieHeader)
      .expect(401);
    await request(app.getHttpServer())
      .get("/api/v1/account")
      .set("Cookie", cookieHeader)
      .expect(401);
  });

  it("rejects private access after sign-out", async () => {
    await request(app.getHttpServer()).get("/api/v1/auth/me").expect(401);
  });

  it("completes role-aware seller onboarding without accepting privileged roles", async () => {
    const response = await authenticate(phoneFor(109));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const cookieHeader = cookies.map((value) => value.split(";", 1)[0]).join("; ");
    const mutationHeaders = {
      Cookie: cookieHeader,
      Origin: WEB_ORIGIN,
      "x-csrf-token": cookieValue(cookies, "kb_csrf"),
    };

    await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(mutationHeaders)
      .send({
        displayName: "Synthetic seller",
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
        role: "ADMINISTRATOR",
      })
      .expect(400);

    const completed = await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(mutationHeaders)
      .send({
        displayName: "Synthetic seller",
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
      })
      .expect(200);
    expect(completed.body.account).toMatchObject({
      displayName: "Synthetic seller",
      accountPath: "INDIVIDUAL_SELLER",
      onboardingComplete: true,
    });
    expect(JSON.stringify(completed.body)).not.toMatch(/ADMIN|MODERATOR|SUPPORT|OPERATIONS/iu);
  });

  it("locks the account path atomically during concurrent onboarding", async () => {
    const existingIdentity = await prisma.phoneIdentity.findUnique({
      where: { phoneE164: phoneFor(117) },
    });
    if (existingIdentity) {
      await prisma.auditEvent.deleteMany({ where: { actorId: existingIdentity.userId } });
      await prisma.userAccount.delete({ where: { id: existingIdentity.userId } });
    }
    const response = await authenticate(phoneFor(117));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const headers = {
      Cookie: cookies.map((value) => value.split(";", 1)[0]).join("; "),
      Origin: WEB_ORIGIN,
      "x-csrf-token": cookieValue(cookies, "kb_csrf"),
    };
    const attempts = await Promise.all([
      request(app.getHttpServer()).patch("/api/v1/account").set(headers).send({
        displayName: "Concurrent individual seller",
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
      }),
      request(app.getHttpServer()).patch("/api/v1/account").set(headers).send({
        displayName: "Concurrent professional",
        preferredLocale: "EN",
        accountPath: "PROFESSIONAL",
      }),
    ]);

    expect(attempts.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(attempts.filter(({ status }) => status === 400)).toHaveLength(1);
    const accountId = response.body.account.id as string;
    const audits = await prisma.auditEvent.count({
      where: { actorId: accountId, action: "ONBOARDING_COMPLETED", outcome: "SUCCEEDED" },
    });
    expect(audits).toBe(1);
  });

  it("creates and selects a synthetic professional organisation", async () => {
    const response = await authenticate(phoneFor(110));
    const cookies = response.headers["set-cookie"] as unknown as string[];
    const headers = {
      Cookie: cookies.map((value) => value.split(";", 1)[0]).join("; "),
      Origin: WEB_ORIGIN,
      "x-csrf-token": cookieValue(cookies, "kb_csrf"),
    };
    await request(app.getHttpServer())
      .patch("/api/v1/account")
      .set(headers)
      .send({
        displayName: "Synthetic professional",
        preferredLocale: "BN",
        accountPath: "PROFESSIONAL",
      })
      .expect(200);
    const created = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set(headers)
      .send({ name: "Synthetic Acceptance Organisation" })
      .expect(201);
    expect(created.body.organization).toMatchObject({
      name: "Synthetic Acceptance Organisation",
      synthetic: true,
      role: "OWNER",
      selected: true,
    });

    const organizations = await request(app.getHttpServer())
      .get("/api/v1/organizations")
      .set("Cookie", headers.Cookie)
      .expect(200);
    expect(organizations.body.items).toContainEqual(
      expect.objectContaining({ id: created.body.organization.id, role: "OWNER" }),
    );
  });
});
