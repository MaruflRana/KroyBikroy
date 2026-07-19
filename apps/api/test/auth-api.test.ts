import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import { randomBytes, randomInt } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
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
