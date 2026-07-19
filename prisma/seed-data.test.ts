import { describe, expect, it } from "vitest";

import { categorySeeds, listingSeeds, locationSeeds } from "./seed-data.js";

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
});
