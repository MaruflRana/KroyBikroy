import type { Prisma } from "@prisma/client";

import type { PublicAttributeValue, PublicListingDto } from "@kroybikroy/contracts";
import { toPublicListingDto } from "@kroybikroy/domain";

type ListingForPublic = Prisma.ListingGetPayload<{
  include: {
    category: true;
    categoryVersion: true;
  };
}>;

interface PublicSchema {
  fields?: { id?: unknown; public?: unknown }[];
}

function isPublicValue(value: unknown): value is PublicAttributeValue {
  return (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    (Array.isArray(value) && value.every((item) => typeof item === "string"))
  );
}

function publicAttributes(
  attributes: Prisma.JsonValue,
  schemaValue: Prisma.JsonValue,
): Record<string, PublicAttributeValue> {
  if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) return {};
  const schema = schemaValue as PublicSchema;
  const allowed = new Set(
    (schema.fields ?? [])
      .filter((field) => field.public === true && typeof field.id === "string")
      .map((field) => field.id as string),
  );
  return Object.fromEntries(
    Object.entries(attributes).filter(
      (entry): entry is [string, PublicAttributeValue] =>
        allowed.has(entry[0]) && isPublicValue(entry[1]),
    ),
  );
}

export function mapPublicListing(listing: ListingForPublic): PublicListingDto {
  if (
    listing.status !== "PUBLISHED" ||
    listing.currency !== "BDT" ||
    !listing.publishedAt ||
    listing.priceAmountMinor === null ||
    listing.pricePeriod === null ||
    listing.publicLocationId === null
  ) {
    throw new Error("A non-public listing reached the public mapper.");
  }
  const amountMinor = Number(listing.priceAmountMinor);
  if (!Number.isSafeInteger(amountMinor))
    throw new Error("Listing price exceeds public JSON precision.");

  return toPublicListingDto({
    id: listing.id,
    slug: listing.slug,
    title: { en: listing.titleEn, bn: listing.titleBn },
    description: { en: listing.descriptionEn, bn: listing.descriptionBn },
    category: {
      id: listing.category.id,
      slug: listing.category.slug,
      label: { en: listing.categoryVersion.labelEn, bn: listing.categoryVersion.labelBn },
    },
    status: "PUBLISHED",
    price: { amountMinor, currency: "BDT", period: listing.pricePeriod },
    publicLocation: {
      id: listing.publicLocationId,
      label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
      approximate: true,
    },
    publicAttributes: publicAttributes(
      listing.publicAttributes,
      listing.categoryVersion.publicAttributeSchema,
    ),
    sellerType: listing.sellerType,
    freshnessAt: listing.freshnessAt.toISOString(),
    publishedAt: listing.publishedAt.toISOString(),
    imagePath: listing.imagePath,
    testDataLabel: "Demonstration data",
  });
}
