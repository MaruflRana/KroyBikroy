import type { Prisma } from "@prisma/client";

import type { PublicAttributeValue, PublicListingDto } from "@kroybikroy/contracts";
import { toPublicListingDto } from "@kroybikroy/domain";

export type PublicProjectionRecord = Prisma.ListingSearchDocumentGetPayload<{
  include: {
    category: true;
    categoryVersion: { include: { interactionPolicy: true } };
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

export function mapPublicListing(document: PublicProjectionRecord): PublicListingDto {
  if (document.publicationState !== "PUBLISHED" || document.currency !== "BDT") {
    throw new Error("A non-public projection reached the public mapper.");
  }
  const amountMinor = Number(document.priceAmountMinor);
  if (!Number.isSafeInteger(amountMinor))
    throw new Error("Listing price exceeds public JSON precision.");

  const listing = toPublicListingDto({
    id: document.listingId,
    slug: document.slug,
    title: { en: document.titleEn, bn: document.titleBn },
    description: { en: document.descriptionEn, bn: document.descriptionBn },
    category: {
      id: document.category.id,
      slug: document.category.slug,
      label: { en: document.categoryVersion.labelEn, bn: document.categoryVersion.labelBn },
    },
    status: "PUBLISHED",
    price: { amountMinor, currency: "BDT", period: document.pricePeriod },
    publicLocation: {
      id: document.publicLocationId,
      label: { en: document.publicLocationEn, bn: document.publicLocationBn },
      approximate: true,
    },
    publicAttributes: publicAttributes(
      document.publicAttributes,
      document.categoryVersion.publicAttributeSchema,
    ),
    sellerType: document.sellerType,
    freshnessAt: document.freshnessAt.toISOString(),
    publishedAt: document.publishedAt.toISOString(),
    imagePath: document.imagePath,
    testDataLabel: "Demonstration data",
  });
  const policy = document.categoryVersion.interactionPolicy;
  return {
    ...listing,
    ...(policy?.active
      ? {
          interactionPolicy: {
            policyVersion: policy.policyVersion,
            allowedRequestTypes: policy.allowedRequestTypes,
            requestedTimeTypes: policy.requestedTimeTypes,
          },
        }
      : {}),
  };
}
