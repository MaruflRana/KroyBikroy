import { describe, expect, it } from "vitest";

import {
  isCategoryPubliclyActive,
  isListingPubliclyVisible,
  normalizeSearchQuery,
  resolveLocationAlias,
  toPublicListingDto,
  type CategoryRecord,
  type ListingPublicSource,
  type LocationAlias,
  type LocationNode,
  type SearchAlias,
} from "./index.js";

const NOW = new Date("2026-07-19T08:00:00.000Z");

function category(overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id: "cat-property-rent",
    active: true,
    effectiveAt: new Date("2026-07-01T00:00:00.000Z"),
    retiredAt: null,
    ...overrides,
  };
}

describe("category activation", () => {
  it("activates only an enabled category inside its effective window", () => {
    expect(isCategoryPubliclyActive(category(), NOW)).toBe(true);
    expect(isCategoryPubliclyActive(category({ active: false }), NOW)).toBe(false);
    expect(
      isCategoryPubliclyActive(
        category({ effectiveAt: new Date("2026-07-20T00:00:00.000Z") }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isCategoryPubliclyActive(category({ retiredAt: new Date("2026-07-18T00:00:00.000Z") }), NOW),
    ).toBe(false);
  });
});

describe("location alias resolution", () => {
  const nodes: LocationNode[] = [
    { id: "loc-uttara", active: true, nameEn: "Uttara", nameBn: "উত্তরা" },
    { id: "loc-mirpur", active: true, nameEn: "Mirpur", nameBn: "মিরপুর" },
  ];
  const aliases: LocationAlias[] = [
    { alias: "Uttara", locale: "en", targetLocationId: "loc-uttara", active: true },
    { alias: "উত্তরা", locale: "bn", targetLocationId: "loc-uttara", active: true },
    { alias: "Airport Road", locale: "en", targetLocationId: "loc-uttara", active: true },
    { alias: "old mirpur", locale: "en", targetLocationId: "loc-mirpur", active: false },
  ];

  it("resolves familiar English aliases to the canonical node", () => {
    expect(resolveLocationAlias(" airport road ", nodes, aliases)?.id).toBe("loc-uttara");
  });

  it("resolves Bangla aliases to the same canonical node", () => {
    expect(resolveLocationAlias("উত্তরা", nodes, aliases)?.id).toBe("loc-uttara");
  });

  it("does not resolve inactive aliases", () => {
    expect(resolveLocationAlias("old mirpur", nodes, aliases)).toBeNull();
  });
});

describe("listing publication visibility", () => {
  it("shows only currently published listings in active category and location records", () => {
    const base = {
      status: "PUBLISHED" as const,
      categoryActive: true,
      locationActive: true,
      publishedAt: new Date("2026-07-18T00:00:00.000Z"),
      expiresAt: null,
    };

    expect(isListingPubliclyVisible(base, NOW)).toBe(true);
    expect(isListingPubliclyVisible({ ...base, status: "DRAFT" }, NOW)).toBe(false);
    expect(isListingPubliclyVisible({ ...base, status: "STALE" }, NOW)).toBe(false);
    expect(isListingPubliclyVisible({ ...base, status: "RESTRICTED" }, NOW)).toBe(false);
    expect(isListingPubliclyVisible({ ...base, categoryActive: false }, NOW)).toBe(false);
    expect(isListingPubliclyVisible({ ...base, locationActive: false }, NOW)).toBe(false);
    expect(
      isListingPubliclyVisible({ ...base, expiresAt: new Date("2026-07-19T07:59:59.000Z") }, NOW),
    ).toBe(false);
  });
});

describe("public DTO privacy", () => {
  it("projects only explicitly public listing fields", () => {
    const source: ListingPublicSource = {
      id: "lst-demo-rent-uttara",
      slug: "demo-family-flat-uttara",
      title: { en: "Family apartment in Uttara", bn: "উত্তরায় পারিবারিক ফ্ল্যাট" },
      description: { en: "Synthetic listing for testing.", bn: "পরীক্ষার জন্য কৃত্রিম তালিকা।" },
      category: {
        id: "cat-property-rent",
        slug: "property-rent",
        label: { en: "Residential rent", bn: "বাসা ভাড়া" },
      },
      status: "PUBLISHED",
      price: { amountMinor: 3500000, currency: "BDT", period: "MONTH" },
      publicLocation: {
        id: "loc-uttara",
        label: { en: "Uttara, Dhaka", bn: "উত্তরা, ঢাকা" },
        approximate: true,
      },
      publicAttributes: { bedrooms: 3, bathrooms: 2, furnished: false },
      sellerType: "INDIVIDUAL",
      freshnessAt: "2026-07-18T00:00:00.000Z",
      publishedAt: "2026-07-18T00:00:00.000Z",
      imagePath: "/demo/property-rent.svg",
      testDataLabel: "Demonstration data",
      exactCoordinates: { latitude: 23.875, longitude: 90.396 },
      exactPrivateAddress: "Synthetic private address",
      privateIdentifier: "PRIVATE-DEMO-ID",
      evidenceReferences: ["ev-demo-1"],
      internalNotes: "Never expose this value",
      contactPhone: "+8801000000000",
    };

    const dto = toPublicListingDto(source);
    const serialized = JSON.stringify(dto);

    expect(dto.testDataLabel).toBe("Demonstration data");
    expect(serialized).not.toContain("exactCoordinates");
    expect(serialized).not.toContain("exactPrivateAddress");
    expect(serialized).not.toContain("privateIdentifier");
    expect(serialized).not.toContain("evidenceReferences");
    expect(serialized).not.toContain("internalNotes");
    expect(serialized).not.toContain("contactPhone");
    expect(serialized).not.toContain("PRIVATE-DEMO-ID");
  });
});

describe("multilingual search aliases", () => {
  const aliases: SearchAlias[] = [
    { alias: "flat", canonicalTerm: "property-rent", kind: "CATEGORY", locale: "en" },
    { alias: "বাসা", canonicalTerm: "property-rent", kind: "CATEGORY", locale: "bn" },
    { alias: "basha", canonicalTerm: "property-rent", kind: "CATEGORY", locale: "banglish" },
  ];

  it.each([
    ["family flat", "en"],
    ["পরিবারের বাসা", "bn"],
    ["family basha", "banglish"],
  ] as const)("maps %s using the %s alias dictionary", (query) => {
    const result = normalizeSearchQuery(query, aliases);
    expect(result.canonicalTerms).toContain("property-rent");
  });
});
