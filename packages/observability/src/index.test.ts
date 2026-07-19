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
});
