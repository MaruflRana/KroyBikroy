import type { Prisma } from "@prisma/client";

import type { ListingDraftDto, SellerListingDto, SellerListingStatus } from "@kroybikroy/contracts";
import { parsePublicAttributeSchema, validatePublicAttributes } from "@kroybikroy/domain";

export const draftInclude = {
  category: true,
  categoryVersion: true,
  publicLocation: true,
  searchDocument: {
    select: {
      listingVersion: true,
      publicationState: true,
      approvedSubmissionVersionId: true,
      publicationDecisionId: true,
      publicationVersionId: true,
    },
  },
  reviewCases: {
    orderBy: { cycleNumber: "desc" as const },
    take: 1,
    include: {
      decision: {
        select: {
          decisionType: true,
          userNoticeTitleEn: true,
          userNoticeTitleBn: true,
          userNoticeExplanationEn: true,
          userNoticeExplanationBn: true,
          decidedAt: true,
          reasonDefinition: { select: { code: true } },
        },
      },
    },
  },
} satisfies Prisma.ListingInclude;

export type DraftRecord = Prisma.ListingGetPayload<{ include: typeof draftInclude }>;

const sellerStatuses = new Set<SellerListingStatus>([
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "NEEDS_REVISION",
  "REJECTED",
  "PUBLISHED",
]);

export function imageForCategory(slug: string): string {
  const known = new Set([
    "property-rent",
    "property-sale",
    "land-plot",
    "mobile-electronics",
    "vehicle",
    "rental-item",
    "local-service",
    "job",
  ]);
  return `/demo/${known.has(slug) ? slug : "property-rent"}.svg`;
}

export function mapDraft(listing: DraftRecord): SellerListingDto {
  if (!sellerStatuses.has(listing.status as SellerListingStatus)) {
    throw new Error("A non-seller lifecycle listing reached the seller mapper.");
  }
  const status = listing.status as SellerListingStatus;
  const schema = parsePublicAttributeSchema(listing.categoryVersion.publicAttributeSchema);
  const attributes = validatePublicAttributes(schema, listing.publicAttributes, {
    requireRequired: false,
  });
  const priceAmount = listing.priceAmountMinor === null ? null : Number(listing.priceAmountMinor);
  if (priceAmount !== null && !Number.isSafeInteger(priceAmount)) {
    throw new Error("Draft price exceeds JSON precision.");
  }
  const latestCase = listing.reviewCases[0] ?? null;
  const latestDecision = latestCase?.decision ?? null;
  const projectionReady =
    status === "PUBLISHED" &&
    listing.searchDocument?.publicationState === "PUBLISHED" &&
    listing.searchDocument.approvedSubmissionVersionId !== null &&
    listing.searchDocument.publicationDecisionId !== null &&
    listing.searchDocument.publicationVersionId !== null &&
    listing.searchDocument.listingVersion === listing.publicProjectionVersion &&
    listing.searchDocument.approvedSubmissionVersionId === listing.approvedSubmissionVersionId &&
    listing.searchDocument.publicationDecisionId === listing.publicationDecisionId &&
    listing.searchDocument.publicationVersionId === listing.publicationVersionId;
  const permittedActions =
    status === "DRAFT"
      ? (["EDIT", "PREVIEW", "SUBMIT"] as const)
      : status === "NEEDS_REVISION"
        ? (["EDIT", "PREVIEW", "RESUBMIT"] as const)
        : projectionReady
          ? (["VIEW_PUBLIC"] as const)
          : [];
  return {
    id: listing.id,
    version: listing.version,
    status,
    intent: listing.mode,
    title: { en: listing.titleEn, bn: listing.titleBn },
    description: { en: listing.descriptionEn, bn: listing.descriptionBn },
    category: {
      id: listing.category.id,
      slug: listing.category.slug,
      label: { en: listing.categoryVersion.labelEn, bn: listing.categoryVersion.labelBn },
      versionId: listing.categoryVersionId,
      attributeSchema: schema,
    },
    price:
      priceAmount === null || listing.pricePeriod === null
        ? null
        : { amountMinor: priceAmount, currency: "BDT", period: listing.pricePeriod },
    publicLocation:
      listing.publicLocationId === null
        ? null
        : {
            id: listing.publicLocationId,
            label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
            approximate: true,
          },
    publicAttributes: attributes,
    sellerType: listing.sellerType,
    owner: listing.ownerUserId
      ? { type: "INDIVIDUAL", id: listing.ownerUserId }
      : listing.ownerOrganizationId
        ? { type: "ORGANIZATION", id: listing.ownerOrganizationId }
        : (() => {
            throw new Error("A user-created listing has no owner context.");
          })(),
    imagePath: listing.imagePath,
    mediaNotice: {
      en: "Media submission is not included in this implementation slice.",
      bn: "এই বাস্তবায়ন ধাপে মিডিয়া জমা অন্তর্ভুক্ত নয়।",
    },
    updatedAt: listing.updatedAt.toISOString(),
    testDataLabel: "Demonstration data",
    currentCycleNumber: latestCase?.cycleNumber ?? null,
    permittedActions: [...permittedActions],
    publicationProcessingState:
      status !== "PUBLISHED"
        ? "NOT_APPLICABLE"
        : projectionReady
          ? "PUBLISHED"
          : "PREPARING_PUBLICATION",
    latestReviewNotice: latestDecision
      ? {
          cycleNumber: latestCase?.cycleNumber ?? 0,
          decisionType: latestDecision.decisionType,
          reasonCode: latestDecision.reasonDefinition.code,
          title: {
            en: latestDecision.userNoticeTitleEn,
            bn: latestDecision.userNoticeTitleBn,
          },
          explanation: {
            en: latestDecision.userNoticeExplanationEn,
            bn: latestDecision.userNoticeExplanationBn,
          },
          decidedAt: latestDecision.decidedAt.toISOString(),
        }
      : null,
    publicSlug: projectionReady ? listing.slug : null,
    appealAvailable: false,
  };
}

export function toListingDraftDto(listing: ListingDraftDto | SellerListingDto): ListingDraftDto {
  if (listing.status !== "DRAFT" && listing.status !== "SUBMITTED") {
    throw new Error("A non-draft lifecycle listing reached the legacy draft mapper.");
  }
  return {
    id: listing.id,
    version: listing.version,
    status: listing.status,
    intent: listing.intent,
    title: listing.title,
    description: listing.description,
    category: listing.category,
    price: listing.price,
    publicLocation: listing.publicLocation,
    publicAttributes: listing.publicAttributes,
    sellerType: listing.sellerType,
    owner: listing.owner,
    imagePath: listing.imagePath,
    mediaNotice: listing.mediaNotice,
    updatedAt: listing.updatedAt,
    testDataLabel: listing.testDataLabel,
  };
}

export function mapListingDraft(listing: DraftRecord): ListingDraftDto {
  return toListingDraftDto(mapDraft(listing));
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export function snapshot(listing: DraftRecord): Prisma.InputJsonValue {
  return json({
    listingId: listing.id,
    version: listing.version,
    status: listing.status,
    intent: listing.mode,
    title: { en: listing.titleEn, bn: listing.titleBn },
    description: { en: listing.descriptionEn, bn: listing.descriptionBn },
    categoryId: listing.categoryId,
    categoryVersionId: listing.categoryVersionId,
    categorySchemaVersion: listing.categoryVersion.version,
    price: {
      amountMinor: listing.priceAmountMinor?.toString() ?? null,
      currency: listing.currency,
      period: listing.pricePeriod,
    },
    publicLocation: listing.publicLocationId
      ? {
          id: listing.publicLocationId,
          label: { en: listing.publicLocationEn, bn: listing.publicLocationBn },
        }
      : null,
    publicAttributes: listing.publicAttributes,
    sellerType: listing.sellerType,
    owner: listing.ownerUserId
      ? { type: "INDIVIDUAL", id: listing.ownerUserId }
      : { type: "ORGANIZATION", id: listing.ownerOrganizationId },
    imagePath: listing.imagePath,
  });
}
