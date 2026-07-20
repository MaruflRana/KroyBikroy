import { describe, expect, it } from "vitest";

import {
  InteractionRuleError,
  assertInteractionRequestTransition,
  assertRequirementTransition,
  validateMessageBody,
  validateRequestedTime,
  validateRequirement,
} from "./interactions.js";

describe("interaction request lifecycle", () => {
  it.each([
    ["REQUESTED", "PROPOSED"],
    ["REQUESTED", "ACCEPTED"],
    ["REQUESTED", "DECLINED"],
    ["REQUESTED", "CANCELLED"],
    ["REQUESTED", "EXPIRED"],
    ["PROPOSED", "ACCEPTED"],
    ["PROPOSED", "DECLINED"],
    ["PROPOSED", "CANCELLED"],
    ["PROPOSED", "EXPIRED"],
  ] as const)("allows %s to become %s", (from, to) => {
    expect(() => assertInteractionRequestTransition(from, to)).not.toThrow();
  });

  it.each([
    ["REQUESTED", "REQUESTED"],
    ["PROPOSED", "REQUESTED"],
    ["ACCEPTED", "CANCELLED"],
    ["DECLINED", "ACCEPTED"],
    ["CANCELLED", "REQUESTED"],
    ["EXPIRED", "PROPOSED"],
  ] as const)("rejects %s to %s", (from, to) => {
    expect(() => assertInteractionRequestTransition(from, to)).toThrow(InteractionRuleError);
  });
});

describe("requirement lifecycle", () => {
  it.each([
    ["DRAFT", "ACTIVE"],
    ["ACTIVE", "PAUSED"],
    ["ACTIVE", "CLOSED"],
    ["ACTIVE", "EXPIRED"],
    ["PAUSED", "ACTIVE"],
    ["PAUSED", "CLOSED"],
  ] as const)("allows %s to become %s", (from, to) => {
    expect(() => assertRequirementTransition(from, to)).not.toThrow();
  });

  it.each([
    ["DRAFT", "PAUSED"],
    ["ACTIVE", "DRAFT"],
    ["CLOSED", "ACTIVE"],
    ["EXPIRED", "ACTIVE"],
  ] as const)("rejects %s to %s", (from, to) => {
    expect(() => assertRequirementTransition(from, to)).toThrow(InteractionRuleError);
  });
});

describe("interaction validation", () => {
  it("trims plain-text messages and preserves markup as text", () => {
    expect(validateMessageBody("  <script>alert('demo')</script>  ")).toBe(
      "<script>alert('demo')</script>",
    );
  });

  it.each(["", "   "])("rejects empty messages", (body) => {
    expect(() => validateMessageBody(body)).toThrow(InteractionRuleError);
  });

  it("rejects oversized messages", () => {
    expect(() => validateMessageBody("x".repeat(2_001))).toThrow(InteractionRuleError);
  });

  it("accepts an ordered request time range", () => {
    expect(validateRequestedTime("2030-01-01T10:00:00.000Z", "2030-01-01T11:00:00.000Z")).toEqual({
      start: new Date("2030-01-01T10:00:00.000Z"),
      end: new Date("2030-01-01T11:00:00.000Z"),
    });
  });

  it("rejects incomplete or reversed request time ranges", () => {
    expect(() => validateRequestedTime("2030-01-01T10:00:00.000Z", undefined)).toThrow(
      InteractionRuleError,
    );
    expect(() =>
      validateRequestedTime("2030-01-01T11:00:00.000Z", "2030-01-01T10:00:00.000Z"),
    ).toThrow(InteractionRuleError);
  });

  it("defaults a valid requirement to private", () => {
    const now = new Date("2026-07-21T00:00:00.000Z");
    expect(
      validateRequirement(
        {
          budgetMinimumMinor: 1_000n,
          budgetMaximumMinor: 2_000n,
          descriptionEn: "  Demonstration requirement  ",
          descriptionBn: "",
          expiresAt: "2026-08-01T00:00:00.000Z",
        },
        now,
      ),
    ).toEqual({
      budgetMinimumMinor: 1_000n,
      budgetMaximumMinor: 2_000n,
      descriptionEn: "Demonstration requirement",
      descriptionBn: "",
      expiresAt: new Date("2026-08-01T00:00:00.000Z"),
      visibility: "PRIVATE",
    });
  });

  it("rejects invalid budget, missing bilingual description, and long expiry", () => {
    const now = new Date("2026-07-21T00:00:00.000Z");
    expect(() =>
      validateRequirement(
        {
          budgetMinimumMinor: 2_000n,
          budgetMaximumMinor: 1_000n,
          descriptionEn: "Demo",
          expiresAt: "2026-08-01T00:00:00.000Z",
        },
        now,
      ),
    ).toThrow(InteractionRuleError);
    expect(() =>
      validateRequirement(
        {
          budgetMinimumMinor: 1_000n,
          budgetMaximumMinor: 2_000n,
          descriptionEn: " ",
          descriptionBn: " ",
          expiresAt: "2026-08-01T00:00:00.000Z",
        },
        now,
      ),
    ).toThrow(InteractionRuleError);
    expect(() =>
      validateRequirement(
        {
          budgetMinimumMinor: 1_000n,
          budgetMaximumMinor: 2_000n,
          descriptionEn: "Demo",
          expiresAt: "2026-11-01T00:00:00.000Z",
        },
        now,
      ),
    ).toThrow(InteractionRuleError);
  });
});
