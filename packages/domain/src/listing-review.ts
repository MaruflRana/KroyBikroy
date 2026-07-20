export type ListingReviewActor = "SELLER" | "REVIEWER";

export type ReviewableListingStatus =
  "DRAFT" | "SUBMITTED" | "IN_REVIEW" | "NEEDS_REVISION" | "REJECTED" | "PUBLISHED";

export type ListingReviewCaseStatus =
  "QUEUED" | "CLAIMED" | "IN_REVIEW" | "NEEDS_REVISION" | "APPROVED" | "REJECTED" | "CANCELLED";

export type ListingReviewDecisionType = "NEEDS_REVISION" | "REJECTED" | "APPROVED";

export class ReviewRuleError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ReviewRuleError";
  }
}

const listingTransitions = new Set([
  "SELLER:DRAFT:SUBMITTED",
  "SELLER:NEEDS_REVISION:NEEDS_REVISION",
  "SELLER:NEEDS_REVISION:SUBMITTED",
  "REVIEWER:SUBMITTED:IN_REVIEW",
  "REVIEWER:IN_REVIEW:NEEDS_REVISION",
  "REVIEWER:IN_REVIEW:REJECTED",
  "REVIEWER:IN_REVIEW:PUBLISHED",
]);

export function assertListingReviewTransition(
  actor: ListingReviewActor,
  from: ReviewableListingStatus,
  to: ReviewableListingStatus,
): void {
  if (!listingTransitions.has(`${actor}:${from}:${to}`)) {
    throw new ReviewRuleError("review.listing_transition_invalid");
  }
}

const caseTransitions = new Set([
  "QUEUED:CLAIMED",
  "CLAIMED:QUEUED",
  "CLAIMED:IN_REVIEW",
  "IN_REVIEW:NEEDS_REVISION",
  "IN_REVIEW:APPROVED",
  "IN_REVIEW:REJECTED",
]);

export function assertReviewCaseTransition(
  from: ListingReviewCaseStatus,
  to: ListingReviewCaseStatus,
): void {
  if (!caseTransitions.has(`${from}:${to}`)) {
    throw new ReviewRuleError("review.case_transition_invalid");
  }
}

export interface GovernedReviewReason {
  code: string;
  outcome: ListingReviewDecisionType;
  active: boolean;
  internalNoteRequired: boolean;
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
}

export function validateReviewDecision(
  reason: GovernedReviewReason,
  input: { decisionType: ListingReviewDecisionType; internalNote: string | null },
): {
  reasonCode: string;
  noticeEn: { title: string; explanation: string };
  noticeBn: { title: string; explanation: string };
  internalNote: string | null;
} {
  if (!reason.active) throw new ReviewRuleError("review.reason_inactive");
  if (reason.outcome !== input.decisionType) {
    throw new ReviewRuleError("review.reason_outcome_mismatch");
  }
  const trimmedInternalNote = input.internalNote?.trim();
  const internalNote = trimmedInternalNote === "" ? null : (trimmedInternalNote ?? null);
  if (reason.internalNoteRequired && internalNote === null) {
    throw new ReviewRuleError("review.internal_note_required");
  }
  return {
    reasonCode: reason.code,
    noticeEn: { title: reason.titleEn, explanation: reason.explanationEn },
    noticeBn: { title: reason.titleBn, explanation: reason.explanationBn },
    internalNote,
  };
}

export function isReviewerEligible(input: {
  reviewerUserId: string;
  ownerUserId: string | null;
  ownerOrganizationId: string | null;
  reviewerOrganizationMembershipIds: readonly string[];
}): boolean {
  if (input.ownerUserId === input.reviewerUserId) return false;
  return (
    input.ownerOrganizationId === null ||
    !input.reviewerOrganizationMembershipIds.includes(input.ownerOrganizationId)
  );
}
