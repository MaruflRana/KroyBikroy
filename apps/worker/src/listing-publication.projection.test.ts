import { describe, expect, it } from "vitest";

import { buildPublicSearchProjection } from "./listing-publication.projection.js";

const schema = {
  version: 1,
  fields: [
    {
      id: "bedrooms",
      type: "number",
      required: true,
      public: true,
      label: { en: "Bedrooms", bn: "শোবার ঘর" },
      minimum: 1,
      maximum: 20,
    },
  ],
};

describe("approved listing public projection", () => {
  it("derives only public-safe fields from the exact reviewed submission snapshot", () => {
    const projection = buildPublicSearchProjection({
      listingId: "listing-1",
      listingVersion: 4,
      approvedSubmissionVersionId: "submission-version-3",
      publicationDecisionId: "decision-1",
      publicationVersionId: "approval-version-4",
      slug: "synthetic-apartment",
      publishedAt: new Date("2026-07-20T05:59:00.000Z"),
      freshnessAt: new Date("2026-07-20T06:00:00.000Z"),
      categorySchema: schema,
      canonicalLocationIds: [
        "loc-bangladesh",
        "loc-dhaka-division",
        "loc-dhaka-district",
        "loc-dhaka-city",
        "loc-uttara",
      ],
      snapshot: {
        listingId: "listing-1",
        version: 3,
        status: "SUBMITTED",
        intent: "RENT",
        title: { en: "Synthetic apartment", bn: "সিনথেটিক অ্যাপার্টমেন্ট" },
        description: { en: "Public description", bn: "পাবলিক বিবরণ" },
        categoryId: "cat-property-rent",
        categoryVersionId: "cat-property-rent-v1",
        price: { amountMinor: "2300000", currency: "BDT", period: "MONTH" },
        publicLocation: {
          id: "loc-uttara",
          label: { en: "Uttara", bn: "উত্তরা" },
        },
        publicAttributes: { bedrooms: 2 },
        sellerType: "INDIVIDUAL",
        imagePath: "/demo/property-rent.svg",
        owner: { type: "INDIVIDUAL", id: "private-owner-id" },
        reviewerId: "private-reviewer-id",
        internalNote: "private note",
      },
    });

    expect(projection).toEqual({
      listingVersion: 4,
      categoryId: "cat-property-rent",
      categoryVersionId: "cat-property-rent-v1",
      canonicalLocationIds: [
        "loc-bangladesh",
        "loc-dhaka-division",
        "loc-dhaka-district",
        "loc-dhaka-city",
        "loc-uttara",
      ],
      titleEn: "Synthetic apartment",
      titleBn: "সিনথেটিক অ্যাপার্টমেন্ট",
      descriptionEn: "Public description",
      descriptionBn: expect.any(String),
      publicLocationId: "loc-uttara",
      publicLocationEn: "Uttara",
      publicLocationBn: expect.any(String),
      imagePath: "/demo/property-rent.svg",
      normalizedTerms: expect.arrayContaining(["synthetic", "apartment"]),
      publicAttributes: { bedrooms: 2 },
      priceAmountMinor: 2300000n,
      currency: "BDT",
      pricePeriod: "MONTH",
      sellerType: "INDIVIDUAL",
      freshnessAt: new Date("2026-07-20T06:00:00.000Z"),
      publishedAt: new Date("2026-07-20T05:59:00.000Z"),
      publicationState: "PUBLISHED",
      activationVersion: 4,
      approvedSubmissionVersionId: "submission-version-3",
      publicationDecisionId: "decision-1",
      publicationVersionId: "approval-version-4",
      slug: "synthetic-apartment",
      testDataClass: "DEMONSTRATION",
    });
    expect(
      JSON.stringify(projection, (_, value) =>
        typeof value === "bigint" ? value.toString() : value,
      ),
    ).not.toMatch(/owner|reviewer|internalNote|reason|audit|session|phone|exact/iu);
  });

  it("rejects a snapshot for another listing or an incomplete public shape", () => {
    expect(() =>
      buildPublicSearchProjection({
        listingId: "listing-1",
        listingVersion: 4,
        approvedSubmissionVersionId: "submission-version-3",
        publicationDecisionId: "decision-1",
        publicationVersionId: "approval-version-4",
        slug: "synthetic-apartment",
        publishedAt: new Date(),
        freshnessAt: new Date(),
        categorySchema: schema,
        canonicalLocationIds: ["loc-uttara"],
        snapshot: { listingId: "listing-2" },
      }),
    ).toThrow(/approved submission snapshot/iu);
  });
});
