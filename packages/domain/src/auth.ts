import { createHash, createHmac } from "node:crypto";

const BANGLADESH_MOBILE_LOCAL = /^01[3-9]\d{8}$/u;
const BANGLADESH_MOBILE_COUNTRY = /^8801[3-9]\d{8}$/u;
const ALLOWED_PHONE_CHARACTERS = /^[+\d\s()-]+$/u;

export function normalizeBangladeshPhone(value: string): string {
  const input = value.trim();
  if (!input || !ALLOWED_PHONE_CHARACTERS.test(input)) {
    throw new Error("Enter a valid Bangladesh mobile number.");
  }

  const digits = input.replace(/\D/gu, "");
  if (BANGLADESH_MOBILE_LOCAL.test(digits)) return `+88${digits}`;
  if (BANGLADESH_MOBILE_COUNTRY.test(digits)) return `+${digits}`;

  throw new Error("Enter a valid Bangladesh mobile number.");
}

export function hashOtp(challengeId: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`${challengeId}:${code}`, "utf8").digest("hex");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function sessionCookieOptions({
  production,
  expiresAt,
}: {
  production: boolean;
  expiresAt: Date;
}): {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  expires: Date;
} {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: production,
    path: "/",
    expires: expiresAt,
  };
}
