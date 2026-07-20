import type { PricePeriod, SellerType } from "@prisma/client";

import { parsePublicAttributeSchema, validatePublicAttributes } from "@kroybikroy/domain";

const pricePeriods = new Set<PricePeriod>(["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"]);
const sellerTypes = new Set<SellerType>(["INDIVIDUAL", "BUSINESS"]);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidSnapshot(): never {
  throw new Error("Invalid approved submission snapshot");
}

function textPair(value: unknown): { en: string; bn: string } {
  if (
    !record(value) ||
    typeof value.en !== "string" ||
    typeof value.bn !== "string" ||
    value.en.length > 5_000 ||
    value.bn.length > 5_000
  ) {
    return invalidSnapshot();
  }
  return { en: value.en, bn: value.bn };
}

function normalizedTerms(...values: string[]): string[] {
  return [
    ...new Set(
      values
        .join(" ")
        .normalize("NFKC")
        .toLocaleLowerCase("en")
        .split(/[^\p{L}\p{N}]+/u)
        .filter((term) => term.length >= 2)
        .slice(0, 200),
    ),
  ];
}

export function buildPublicSearchProjection(input: {
  listingId: string;
  listingVersion: number;
  freshnessAt: Date;
  categorySchema: unknown;
  canonicalLocationIds: string[];
  snapshot: unknown;
}) {
  if (!record(input.snapshot) || input.snapshot.listingId !== input.listingId) {
    return invalidSnapshot();
  }
  const title = textPair(input.snapshot.title);
  textPair(input.snapshot.description);
  const price = input.snapshot.price;
  const location = input.snapshot.publicLocation;
  if (
    typeof input.snapshot.categoryId !== "string" ||
    typeof input.snapshot.categoryVersionId !== "string" ||
    !record(price) ||
    typeof price.amountMinor !== "string" ||
    !/^\d{1,15}$/u.test(price.amountMinor) ||
    price.currency !== "BDT" ||
    typeof price.period !== "string" ||
    !pricePeriods.has(price.period as PricePeriod) ||
    !record(location) ||
    typeof location.id !== "string" ||
    !record(location.label) ||
    typeof location.label.en !== "string" ||
    typeof location.label.bn !== "string" ||
    input.canonicalLocationIds.length === 0 ||
    input.canonicalLocationIds.length > 20 ||
    input.canonicalLocationIds.some((id) => typeof id !== "string" || id.length === 0) ||
    input.canonicalLocationIds.at(-1) !== location.id ||
    typeof input.snapshot.sellerType !== "string" ||
    !sellerTypes.has(input.snapshot.sellerType as SellerType)
  ) {
    return invalidSnapshot();
  }
  const amount = BigInt(price.amountMinor);
  if (amount <= 0n) return invalidSnapshot();
  const schema = parsePublicAttributeSchema(input.categorySchema);
  const publicAttributes = validatePublicAttributes(schema, input.snapshot.publicAttributes);

  return {
    listingVersion: input.listingVersion,
    categoryId: input.snapshot.categoryId,
    categoryVersionId: input.snapshot.categoryVersionId,
    canonicalLocationIds: [...input.canonicalLocationIds],
    titleEn: title.en,
    titleBn: title.bn,
    normalizedTerms: normalizedTerms(title.en, title.bn),
    publicAttributes,
    priceAmountMinor: amount,
    currency: "BDT",
    pricePeriod: price.period as PricePeriod,
    sellerType: input.snapshot.sellerType as SellerType,
    freshnessAt: input.freshnessAt,
    publicationState: "PUBLISHED" as const,
    activationVersion: input.listingVersion,
    testDataClass: "DEMONSTRATION" as const,
  };
}
