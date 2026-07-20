import type {
  ListingDraftDto,
  LocalizedText,
  PublicAttributeValue,
  PublicCategorySummary,
  PublicListingPrice,
  PublicLocationSummary,
  SellerType,
} from "./marketplace.js";

export const sellerListingStatuses = [
  "DRAFT",
  "SUBMITTED",
  "IN_REVIEW",
  "NEEDS_REVISION",
  "REJECTED",
  "PUBLISHED",
] as const;

export const listingReviewCaseStatuses = [
  "QUEUED",
  "CLAIMED",
  "IN_REVIEW",
  "NEEDS_REVISION",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
] as const;

export const reviewDecisionTypes = ["NEEDS_REVISION", "REJECTED", "APPROVED"] as const;

export type SellerListingStatus = (typeof sellerListingStatuses)[number];
export type ListingReviewCaseStatus = (typeof listingReviewCaseStatuses)[number];
export type ListingReviewDecisionType = (typeof reviewDecisionTypes)[number];
export type OperationalRole = "LISTING_REVIEWER" | "OPERATIONS_LEAD";
export type PublicationProcessingState = "NOT_APPLICABLE" | "PREPARING_PUBLICATION" | "PUBLISHED";
export type SellerListingAction = "EDIT" | "PREVIEW" | "SUBMIT" | "RESUBMIT" | "VIEW_PUBLIC";

export interface SellerReviewNoticeDto {
  cycleNumber: number;
  decisionType: ListingReviewDecisionType;
  reasonCode: string;
  title: LocalizedText;
  explanation: LocalizedText;
  decidedAt: string;
}

export interface SellerListingDto extends Omit<ListingDraftDto, "status"> {
  status: SellerListingStatus;
  currentCycleNumber: number | null;
  permittedActions: SellerListingAction[];
  publicationProcessingState: PublicationProcessingState;
  latestReviewNotice: SellerReviewNoticeDto | null;
  publicSlug: string | null;
  appealAvailable: false;
}

export interface SellerReviewCycleDto {
  cycleNumber: number;
  submittedAt: string;
  status: ListingReviewCaseStatus;
  startedAt: string | null;
  completedAt: string | null;
  decision: SellerReviewNoticeDto | null;
}

export interface SellerReviewHistoryDto {
  listingId: string;
  currentStatus: SellerListingStatus;
  currentCycleNumber: number | null;
  cycles: SellerReviewCycleDto[];
  testDataLabel: "Demonstration data";
}

export interface ReviewReasonDefinitionDto {
  code: string;
  version: number;
  outcome: ListingReviewDecisionType;
  title: LocalizedText;
  explanation: LocalizedText;
  internalNoteRequired: boolean;
}

export interface ReviewListingSnapshotDto {
  listingId: string;
  submissionVersionId: string;
  listingVersion: number;
  intent: "BUY" | "RENT" | "SERVICE" | "JOB";
  title: LocalizedText;
  description: LocalizedText;
  category: PublicCategorySummary & { versionId: string };
  price: PublicListingPrice;
  publicLocation: PublicLocationSummary;
  publicAttributes: Record<string, PublicAttributeValue>;
  sellerType: SellerType;
  ownerType: "INDIVIDUAL" | "ORGANIZATION";
  imagePath: string;
}

export interface ListingReviewDecisionDto {
  decisionType: ListingReviewDecisionType;
  reviewedSubmissionVersionId: string;
  reasonCode: string;
  notice: { title: LocalizedText; explanation: LocalizedText };
  internalNote: string | null;
  decidedAt: string;
  policyVersion: string;
  resultingListingVersion: number | null;
}

export interface ListingReviewQueueItemDto {
  id: string;
  listingId: string;
  cycleNumber: number;
  status: ListingReviewCaseStatus;
  version: number;
  assignedToCurrentActor: boolean;
  title: LocalizedText;
  category: PublicCategorySummary & { versionId: string };
  publicLocation: PublicLocationSummary;
  sellerType: SellerType;
  createdAt: string;
  updatedAt: string;
}

export interface ListingReviewQueueDto {
  activeRole: OperationalRole;
  items: ListingReviewQueueItemDto[];
  nextCursor: string | null;
  hasMore: boolean;
  testDataLabel: "Demonstration data";
}

export interface ListingReviewTimelineItemDto {
  action: string;
  outcome: string;
  createdAt: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface ListingReviewCaseDto {
  id: string;
  activeRole: OperationalRole;
  cycleNumber: number;
  status: ListingReviewCaseStatus;
  version: number;
  assignedToCurrentActor: boolean;
  claimedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  snapshot: ReviewListingSnapshotDto;
  reasons: ReviewReasonDefinitionDto[];
  decision: ListingReviewDecisionDto | null;
  timeline: ListingReviewTimelineItemDto[];
  mobileWriteSupported: false;
  testDataLabel: "Demonstration data";
}
