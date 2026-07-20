import type { Prisma } from "@prisma/client";

import type {
  ListingReviewCaseDto,
  ListingReviewQueueItemDto,
  OperationalRole,
  ReviewListingSnapshotDto,
  ReviewReasonDefinitionDto,
} from "@kroybikroy/contracts";

export const reviewCaseInclude = {
  listing: { include: { category: true, categoryVersion: true, publicLocation: true } },
  submissionVersion: { include: { categoryVersion: true } },
  decision: { include: { reasonDefinition: true, resultingListingVersion: true } },
} satisfies Prisma.ListingReviewCaseInclude;

export const reviewQueueSelect = {
  id: true,
  listingId: true,
  cycleNumber: true,
  status: true,
  version: true,
  assignedReviewerId: true,
  createdAt: true,
  updatedAt: true,
  listing: { select: { sellerType: true, category: { select: { id: true, slug: true } } } },
  submissionVersion: {
    select: {
      snapshot: true,
      categoryVersionId: true,
      categoryVersion: { select: { labelEn: true, labelBn: true } },
    },
  },
} satisfies Prisma.ListingReviewCaseSelect;

export type ReviewCaseRecord = Prisma.ListingReviewCaseGetPayload<{
  include: typeof reviewCaseInclude;
}>;

export type ReviewQueueRecord = Prisma.ListingReviewCaseGetPayload<{
  select: typeof reviewQueueSelect;
}>;

function record(value: Prisma.JsonValue): Record<string, Prisma.JsonValue> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Review submission snapshot must be an object.");
  }
  return value as Record<string, Prisma.JsonValue>;
}

function text(value: Prisma.JsonValue | undefined): { en: string; bn: string } {
  const source = value === undefined ? {} : record(value);
  if (typeof source.en !== "string" || typeof source.bn !== "string") {
    throw new Error("Review submission snapshot has invalid localized text.");
  }
  return { en: source.en, bn: source.bn };
}

function publicAttributes(value: Prisma.JsonValue | undefined) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string | number | boolean | string[]] =>
        typeof entry[1] === "string" ||
        typeof entry[1] === "number" ||
        typeof entry[1] === "boolean" ||
        (Array.isArray(entry[1]) && entry[1].every((item) => typeof item === "string")),
    ),
  );
}

export function mapReviewSnapshot(reviewCase: ReviewCaseRecord): ReviewListingSnapshotDto {
  const snapshot = record(reviewCase.submissionVersion.snapshot);
  const price = record(snapshot.price ?? null);
  const location = record(snapshot.publicLocation ?? null);
  const locationLabel = text(location.label);
  const owner = record(snapshot.owner ?? null);
  const amountMinor = Number(price.amountMinor);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Review submission snapshot price is invalid.");
  }
  if (
    typeof snapshot.intent !== "string" ||
    !["BUY", "RENT", "SERVICE", "JOB"].includes(snapshot.intent) ||
    typeof location.id !== "string" ||
    (owner.type !== "INDIVIDUAL" && owner.type !== "ORGANIZATION") ||
    typeof snapshot.imagePath !== "string"
  ) {
    throw new Error("Review submission snapshot is incomplete.");
  }
  return {
    listingId: reviewCase.listingId,
    submissionVersionId: reviewCase.submissionVersionId,
    listingVersion: reviewCase.submissionVersion.version,
    intent: snapshot.intent as "BUY" | "RENT" | "SERVICE" | "JOB",
    title: text(snapshot.title),
    description: text(snapshot.description),
    category: {
      id: reviewCase.listing.category.id,
      slug: reviewCase.listing.category.slug,
      label: {
        en: reviewCase.submissionVersion.categoryVersion.labelEn,
        bn: reviewCase.submissionVersion.categoryVersion.labelBn,
      },
      versionId: reviewCase.submissionVersion.categoryVersionId,
    },
    price: {
      amountMinor,
      currency: "BDT",
      period: price.period as ReviewListingSnapshotDto["price"]["period"],
    },
    publicLocation: { id: location.id, label: locationLabel, approximate: true },
    publicAttributes: publicAttributes(snapshot.publicAttributes),
    sellerType: reviewCase.listing.sellerType,
    ownerType: owner.type,
    imagePath: snapshot.imagePath,
  };
}

export function mapReviewQueueItem(
  reviewCase: ReviewQueueRecord,
  userId: string,
): ListingReviewQueueItemDto {
  const snapshot = record(reviewCase.submissionVersion.snapshot);
  const location = record(snapshot.publicLocation ?? null);
  if (typeof location.id !== "string") {
    throw new Error("Review queue submission snapshot has no public location.");
  }
  return {
    id: reviewCase.id,
    listingId: reviewCase.listingId,
    cycleNumber: reviewCase.cycleNumber,
    status: reviewCase.status,
    version: reviewCase.version,
    assignedToCurrentActor: reviewCase.assignedReviewerId === userId,
    title: text(snapshot.title),
    category: {
      id: reviewCase.listing.category.id,
      slug: reviewCase.listing.category.slug,
      label: {
        en: reviewCase.submissionVersion.categoryVersion.labelEn,
        bn: reviewCase.submissionVersion.categoryVersion.labelBn,
      },
      versionId: reviewCase.submissionVersion.categoryVersionId,
    },
    publicLocation: { id: location.id, label: text(location.label), approximate: true },
    sellerType: reviewCase.listing.sellerType,
    createdAt: reviewCase.createdAt.toISOString(),
    updatedAt: reviewCase.updatedAt.toISOString(),
  };
}

export function mapReason(reason: {
  code: string;
  version: number;
  outcome: "NEEDS_REVISION" | "REJECTED" | "APPROVED";
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
  internalNoteRequired: boolean;
}): ReviewReasonDefinitionDto {
  return {
    code: reason.code,
    version: reason.version,
    outcome: reason.outcome,
    title: { en: reason.titleEn, bn: reason.titleBn },
    explanation: { en: reason.explanationEn, bn: reason.explanationBn },
    internalNoteRequired: reason.internalNoteRequired,
  };
}

export function mapReviewCase(input: {
  reviewCase: ReviewCaseRecord;
  role: OperationalRole;
  userId: string;
  reasons: ReviewReasonDefinitionDto[];
  timeline: ListingReviewCaseDto["timeline"];
}): ListingReviewCaseDto {
  const decision = input.reviewCase.decision;
  return {
    id: input.reviewCase.id,
    activeRole: input.role,
    cycleNumber: input.reviewCase.cycleNumber,
    status: input.reviewCase.status,
    version: input.reviewCase.version,
    assignedToCurrentActor: input.reviewCase.assignedReviewerId === input.userId,
    claimedAt: input.reviewCase.claimedAt?.toISOString() ?? null,
    startedAt: input.reviewCase.startedAt?.toISOString() ?? null,
    completedAt: input.reviewCase.completedAt?.toISOString() ?? null,
    snapshot: mapReviewSnapshot(input.reviewCase),
    reasons: input.reasons,
    decision: decision
      ? {
          decisionType: decision.decisionType,
          reviewedSubmissionVersionId: decision.reviewedSubmissionVersionId,
          reasonCode: decision.reasonDefinition.code,
          notice: {
            title: { en: decision.userNoticeTitleEn, bn: decision.userNoticeTitleBn },
            explanation: {
              en: decision.userNoticeExplanationEn,
              bn: decision.userNoticeExplanationBn,
            },
          },
          internalNote: decision.internalNote,
          decidedAt: decision.decidedAt.toISOString(),
          policyVersion: decision.policyVersion,
          resultingListingVersion: decision.resultingListingVersion?.version ?? null,
        }
      : null,
    timeline: input.timeline,
    mobileWriteSupported: false,
    testDataLabel: "Demonstration data",
  };
}
