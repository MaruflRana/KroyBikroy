import { randomBytes, randomInt } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  hashOtp,
  hashSessionToken,
  normalizeBangladeshPhone,
  sessionCookieOptions,
} from "./index.js";

const TEST_OTP_CODE = randomInt(100_000, 1_000_000).toString();
const TEST_OTP_HASH_SECRET = randomBytes(32).toString("hex");

describe("Bangladesh phone normalization", () => {
  it.each([
    ["01712345678", "+8801712345678"],
    ["8801712345678", "+8801712345678"],
    ["+880 1712-345678", "+8801712345678"],
  ])("normalizes %s to the canonical E.164 value", (input, expected) => {
    expect(normalizeBangladeshPhone(input)).toBe(expected);
  });

  it.each(["", "02123456789", "01212345678", "0171234567", "+441712345678"])(
    "rejects invalid Bangladesh mobile number %s",
    (input) => {
      expect(() => normalizeBangladeshPhone(input)).toThrow(/Bangladesh mobile number/u);
    },
  );
});

describe("authentication hashes", () => {
  it("hashes OTP values with challenge and secret context", () => {
    const first = hashOtp("challenge-a", TEST_OTP_CODE, TEST_OTP_HASH_SECRET);

    expect(first).toBe(hashOtp("challenge-a", TEST_OTP_CODE, TEST_OTP_HASH_SECRET));
    expect(first).not.toBe(hashOtp("challenge-b", TEST_OTP_CODE, TEST_OTP_HASH_SECRET));
    expect(first).not.toContain(TEST_OTP_CODE);
  });

  it("hashes high-entropy session tokens without returning the raw token", () => {
    const token = "session-token-with-sufficient-random-test-material";
    const hash = hashSessionToken(token);

    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(token);
  });
});

describe("session cookie policy", () => {
  const expiresAt = new Date("2026-07-20T10:00:00.000Z");

  it("uses HttpOnly SameSite=Lax explicit-expiry cookies", () => {
    expect(sessionCookieOptions({ production: false, expiresAt })).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      expires: expiresAt,
    });
  });

  it("enables Secure in production", () => {
    expect(sessionCookieOptions({ production: true, expiresAt }).secure).toBe(true);
  });
});
