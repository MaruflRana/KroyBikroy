import { describe, expect, it } from "vitest";

import { categorySeeds, listingSeeds, locationSeeds } from "./seed-data.js";
import {
  operationalAccountSeeds,
  operationalRoleAssignmentSeeds,
  reviewReasonSeeds,
} from "./review-seed-data.js";
import {
  interactionAccountSeeds,
  interactionPolicySeeds,
  seededListingOwnerAssignments,
} from "./interaction-seed-data.js";

function collectObjectKeys(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectObjectKeys);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }

  return Object.entries(value).flatMap(([key, nested]) => [key, ...collectObjectKeys(nested)]);
}

describe("deterministic demonstration seed manifest", () => {
  it("covers every representative first-slice vertical", () => {
    expect(new Set(listingSeeds.map((listing) => listing.categoryId))).toEqual(
      new Set([
        "cat-property-rent",
        "cat-property-sale",
        "cat-land-plot",
        "cat-mobile-electronics",
        "cat-vehicle",
        "cat-service",
        "cat-job",
        "cat-rental-item",
      ]),
    );
    expect(categorySeeds).toHaveLength(8);
  });

  it("contains multiple Dhaka areas and a non-Dhaka public location", () => {
    const publicLocationIds = new Set(listingSeeds.map((listing) => listing.publicLocationId));

    expect(publicLocationIds).toContain("loc-uttara");
    expect(publicLocationIds).toContain("loc-mirpur");
    expect(publicLocationIds).toContain("loc-gulshan");
    expect(publicLocationIds).toContain("loc-agrabad");
    expect(locationSeeds.find((location) => location.id === "loc-agrabad")?.parentId).toBe(
      "loc-chattogram-city",
    );
  });

  it("labels every listing and avoids private or real-person fields", () => {
    for (const listing of listingSeeds) {
      expect(listing.testDataLabel).toBe("Demonstration data");
      expect(collectObjectKeys(listing)).not.toEqual(
        expect.arrayContaining([
          "nid",
          "imei",
          "exactAddress",
          "exactCoordinates",
          "evidenceReference",
          "phoneNumber",
          "internalNotes",
        ]),
      );
      expect(listing.titleEn.toLocaleLowerCase("en")).toContain("demo");
      expect(listing.titleBn).toContain("ডেমো");
    }
  });

  it("defines the complete governed listing-review reason catalogue", () => {
    expect(reviewReasonSeeds.map(({ code }) => code)).toEqual([
      "INCOMPLETE_REQUIRED_FACTS",
      "UNCLEAR_PRICE_OR_TERMS",
      "LOCATION_INFORMATION_MISMATCH",
      "CATEGORY_INFORMATION_MISMATCH",
      "PROHIBITED_CONTENT",
      "MATERIAL_MISREPRESENTATION",
      "UNSUPPORTED_LISTING",
      "DUPLICATE_OR_SPAM",
      "REVIEW_CHECKLIST_COMPLETED",
    ]);
    expect(new Set(reviewReasonSeeds.map(({ outcome }) => outcome))).toEqual(
      new Set(["NEEDS_REVISION", "REJECTED", "APPROVED"]),
    );
    expect(new Set(reviewReasonSeeds.map(({ version }) => version))).toEqual(new Set([1]));
    expect(new Set(reviewReasonSeeds.map(({ code, version }) => `${code}:${version}`)).size).toBe(
      reviewReasonSeeds.length,
    );
    for (const reason of reviewReasonSeeds) {
      expect(reason.titleEn.trim()).not.toBe("");
      expect(reason.titleBn.trim()).not.toBe("");
      expect(reason.explanationEn.trim()).not.toBe("");
      expect(reason.explanationBn.trim()).not.toBe("");
      expect(reason.active).toBe(true);
    }
  });

  it("defines credential-free synthetic operational accounts and dedicated roles", () => {
    expect(operationalAccountSeeds.map(({ role }) => role)).toEqual([
      "LISTING_REVIEWER",
      "OPERATIONS_LEAD",
    ]);
    expect(operationalRoleAssignmentSeeds).toHaveLength(2);
    expect(operationalRoleAssignmentSeeds.every(({ status }) => status === "ACTIVE")).toBe(true);
    expect(
      operationalAccountSeeds.find(({ role }) => role === "LISTING_REVIEWER")?.accountPath,
    ).toBe("INDIVIDUAL_SELLER");
    for (const fixture of operationalAccountSeeds) {
      expect(fixture.displayName).toMatch(/Demonstration/iu);
      expect(fixture.syntheticPhoneE164).toMatch(/^\+8801[3-9]\d{8}$/u);
      expect(collectObjectKeys(fixture)).not.toEqual(
        expect.arrayContaining(["otp", "code", "password", "secret", "session", "token"]),
      );
    }
  });

  it("defines the exact category-version interaction policy matrix", () => {
    expect(
      Object.fromEntries(
        interactionPolicySeeds
          .filter(({ categoryVersionId }) => categoryVersionId.endsWith("-governed-v2"))
          .map(({ categoryId, allowedRequestTypes }) => [categoryId, allowedRequestTypes]),
      ),
    ).toEqual({
      "cat-property-rent": ["CONTACT", "VISIT"],
      "cat-property-sale": ["CONTACT", "VISIT"],
      "cat-land-plot": ["CONTACT", "VISIT"],
      "cat-mobile-electronics": ["CONTACT", "INSPECTION"],
      "cat-vehicle": ["CONTACT", "INSPECTION"],
      "cat-service": ["CONTACT"],
      "cat-job": ["CONTACT"],
      "cat-rental-item": ["CONTACT", "RENTAL"],
    });
    expect(new Set(interactionPolicySeeds.map(({ id }) => id)).size).toBe(
      interactionPolicySeeds.length,
    );
  });

  it("defines synthetic interaction accounts and complete seeded seller ownership", () => {
    expect(interactionAccountSeeds.map(({ id }) => id)).toEqual([
      "demo-account-individual",
      "demo-account-seller",
      "demo-account-professional",
    ]);
    expect(seededListingOwnerAssignments).toHaveLength(8);
    expect(new Set(seededListingOwnerAssignments.map(({ listingId }) => listingId)).size).toBe(8);
    for (const fixture of [...interactionAccountSeeds, ...seededListingOwnerAssignments]) {
      expect(collectObjectKeys(fixture)).not.toEqual(
        expect.arrayContaining(["otp", "code", "password", "secret", "session", "token"]),
      );
    }
  });
});
