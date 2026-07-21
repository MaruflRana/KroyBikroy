import { createHmac, timingSafeEqual } from "node:crypto";

type CursorInput = { kind: string; scope: string } & Record<string, string>;

function invalid(): never {
  throw new Error("cursor_invalid");
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodePrivateCursor(input: CursorInput, secret: string): string {
  if (secret.length < 32) invalid();
  const payload = Buffer.from(JSON.stringify({ v: 1, ...input }), "utf8").toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function decodePrivateCursor(
  cursor: string,
  expected: { kind: string; scope: string },
  secret: string,
): Record<string, string> {
  if (secret.length < 32) invalid();
  const parts = cursor.split(".");
  if (parts.length !== 2) invalid();
  const [payload, signature] = parts;
  if (!payload || !signature) invalid();
  const expectedSignature = sign(payload, secret);
  if (
    signature.length !== expectedSignature.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))
  ) {
    invalid();
  }
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    invalid();
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const record = value as Record<string, unknown>;
  if (record.v !== 1 || record.kind !== expected.kind || record.scope !== expected.scope) invalid();
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(record)) {
    if (["v", "kind", "scope"].includes(key)) continue;
    if (typeof item !== "string") invalid();
    result[key] = item;
  }
  if (Object.keys(result).length === 0) invalid();
  return result;
}
