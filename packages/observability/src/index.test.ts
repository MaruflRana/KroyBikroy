import { describe, expect, it } from "vitest";

import { redactSensitiveFields } from "./index.js";

describe("observability redaction", () => {
  it("redacts private and evidence fields recursively before logging", () => {
    expect(
      redactSensitiveFields({
        listingId: "public-id",
        contactPhone: "not-for-logs",
        nested: { exactPrivateAddress: "not-for-logs", result: "ok" },
      }),
    ).toEqual({
      listingId: "public-id",
      contactPhone: "[REDACTED]",
      nested: { exactPrivateAddress: "[REDACTED]", result: "ok" },
    });
  });

  it("redacts authentication and phone fields regardless of key casing", () => {
    expect(
      redactSensitiveFields({
        phone: "+8801712345678",
        normalizedPhone: "+8801712345678",
        OTP: "sensitive-test-value",
        sessionToken: "raw-session-token",
        nested: {
          tokenHash: "stored-hash",
          csrfToken: "raw-csrf-token",
          cookie: "kb_session=raw-session-token",
        },
      }),
    ).toEqual({
      phone: "[REDACTED]",
      normalizedPhone: "[REDACTED]",
      OTP: "[REDACTED]",
      sessionToken: "[REDACTED]",
      nested: {
        tokenHash: "[REDACTED]",
        csrfToken: "[REDACTED]",
        cookie: "[REDACTED]",
      },
    });
  });
});
