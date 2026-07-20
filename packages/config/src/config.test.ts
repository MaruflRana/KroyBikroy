import { randomBytes, randomInt } from "node:crypto";

import { describe, expect, it } from "vitest";

import { parseEnvironment } from "./index.js";

const TEST_OTP_CODE = randomInt(100_000, 1_000_000).toString();
const TEST_OTP_HASH_SECRET = randomBytes(32).toString("hex");

const validEnvironment = {
  NODE_ENV: "development",
  WEB_PORT: "3000",
  API_PORT: "4000",
  NEXT_PUBLIC_API_URL: "http://localhost:4000/api/v1",
  DATABASE_URL: "postgresql://test-user@localhost:55432/kroybikroy?schema=public",
  REDIS_URL: "redis://localhost:6379",
  LOG_LEVEL: "info",
  WEB_ORIGIN: "http://localhost:3000",
  AUTH_OTP_MODE: "disabled",
  ACCEPTANCE_OTP_CODE: "",
  AUTH_OTP_HASH_SECRET: "",
  INTERACTION_CURSOR_SECRET: "",
};

describe("environment validation", () => {
  it("parses the documented local configuration into typed values", () => {
    expect(parseEnvironment(validEnvironment)).toMatchObject({
      nodeEnv: "development",
      webPort: 3000,
      apiPort: 4000,
      databaseUrl: validEnvironment.DATABASE_URL,
      redisUrl: validEnvironment.REDIS_URL,
      webOrigin: validEnvironment.WEB_ORIGIN,
      otpMode: "disabled",
      acceptanceOtpCode: null,
      otpHashSecret: null,
      interactionCursorSecret: expect.stringMatching(/^development-/u),
    });
  });

  it("rejects non-PostgreSQL database URLs", () => {
    expect(() => parseEnvironment({ ...validEnvironment, DATABASE_URL: "file:./demo.db" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("rejects non-Redis worker URLs", () => {
    expect(() =>
      parseEnvironment({ ...validEnvironment, REDIS_URL: "http://localhost:6379" }),
    ).toThrow(/REDIS_URL/);
  });

  it("accepts explicit acceptance OTP configuration outside production", () => {
    expect(
      parseEnvironment({
        ...validEnvironment,
        AUTH_OTP_MODE: "acceptance",
        ACCEPTANCE_OTP_CODE: TEST_OTP_CODE,
        AUTH_OTP_HASH_SECRET: TEST_OTP_HASH_SECRET,
      }),
    ).toMatchObject({
      otpMode: "acceptance",
      acceptanceOtpCode: TEST_OTP_CODE,
      otpHashSecret: TEST_OTP_HASH_SECRET,
    });
  });

  it("rejects acceptance OTP mode in production", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        AUTH_OTP_MODE: "acceptance",
        ACCEPTANCE_OTP_CODE: TEST_OTP_CODE,
        AUTH_OTP_HASH_SECRET: TEST_OTP_HASH_SECRET,
      }),
    ).toThrow(/acceptance OTP mode.*production/iu);
  });

  it("rejects acceptance OTP mode without local-only values", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        AUTH_OTP_MODE: "acceptance",
        ACCEPTANCE_OTP_CODE: "",
        AUTH_OTP_HASH_SECRET: "",
      }),
    ).toThrow(/ACCEPTANCE_OTP_CODE|AUTH_OTP_HASH_SECRET/u);
  });

  it.each(["1234", "12345"])("rejects an acceptance OTP shorter than six digits", (code) => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        AUTH_OTP_MODE: "acceptance",
        ACCEPTANCE_OTP_CODE: code,
        AUTH_OTP_HASH_SECRET: TEST_OTP_HASH_SECRET,
      }),
    ).toThrow(/ACCEPTANCE_OTP_CODE/u);
  });

  it("requires an explicit private-cursor signing secret in production", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
        INTERACTION_CURSOR_SECRET: "",
      }),
    ).toThrow(/INTERACTION_CURSOR_SECRET/u);
  });
});
