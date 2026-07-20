import type { Prisma } from "@prisma/client";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidBinding(): never {
  throw new Error("Invalid approved publication binding");
}

export async function resolvePublicationSnapshot(
  transaction: Prisma.TransactionClient,
  input: {
    listing: {
      id: string;
      status: string;
      approvedSubmissionVersionId: string | null;
      publicationDecisionId: string | null;
      publicationVersionId: string | null;
      publicProjectionVersion: number | null;
    };
    decisionId: string;
    reviewedSubmissionVersionId: string;
    resultingListingVersionId: string;
    payloadListingVersion: number;
    eventAggregateId: string;
  },
) {
  const decision = await transaction.listingReviewDecision.findUnique({
    where: { id: input.decisionId },
    include: {
      reviewCase: true,
      reviewedSubmissionVersion: {
        include: { categoryVersion: { include: { category: true } } },
      },
      resultingListingVersion: true,
    },
  });
  const snapshot = decision?.reviewedSubmissionVersion.snapshot;
  const location = record(snapshot) ? snapshot.publicLocation : null;
  if (
    input.listing.status !== "PUBLISHED" ||
    input.listing.publicationDecisionId !== input.decisionId ||
    input.listing.approvedSubmissionVersionId !== input.reviewedSubmissionVersionId ||
    input.listing.publicationVersionId !== input.resultingListingVersionId ||
    input.listing.publicProjectionVersion !== input.payloadListingVersion ||
    input.eventAggregateId !== input.resultingListingVersionId ||
    decision?.listingId !== input.listing.id ||
    decision.decisionType !== "APPROVED" ||
    decision.reviewedSubmissionVersionId !== input.reviewedSubmissionVersionId ||
    decision.resultingListingVersionId !== input.resultingListingVersionId ||
    decision.reviewCase.listingId !== input.listing.id ||
    decision.reviewCase.submissionVersionId !== input.reviewedSubmissionVersionId ||
    decision.reviewedSubmissionVersion.listingId !== input.listing.id ||
    decision.reviewedSubmissionVersion.kind !== "SUBMISSION" ||
    decision.resultingListingVersion?.listingId !== input.listing.id ||
    decision.resultingListingVersion.kind !== "REVIEW_APPROVAL" ||
    decision.resultingListingVersion.version !== input.payloadListingVersion ||
    !decision.reviewedSubmissionVersion.categoryVersion.active ||
    !decision.reviewedSubmissionVersion.categoryVersion.category.active ||
    !record(snapshot) ||
    snapshot.listingId !== input.listing.id ||
    snapshot.categoryId !== decision.reviewedSubmissionVersion.categoryVersion.categoryId ||
    snapshot.categoryVersionId !== decision.reviewedSubmissionVersion.categoryVersionId ||
    !record(location) ||
    typeof location.id !== "string"
  ) {
    return invalidBinding();
  }

  return {
    snapshot,
    publicLocationId: location.id,
    categorySchema: decision.reviewedSubmissionVersion.categoryVersion.publicAttributeSchema,
  };
}
