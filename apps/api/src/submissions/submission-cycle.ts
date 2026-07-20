import { type Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

export async function createSubmissionReviewCycle(
  transaction: Prisma.TransactionClient,
  input: {
    listingId: string;
    listingVersion: number;
    categoryVersionId: string;
    snapshot: Prisma.InputJsonValue;
    actorId: string;
    resubmission: boolean;
  },
): Promise<{ submissionVersionId: string; reviewCaseId: string; cycleNumber: number }> {
  const latestCycle = await transaction.listingReviewCase.aggregate({
    where: { listingId: input.listingId },
    _max: { cycleNumber: true },
  });
  const cycleNumber = (latestCycle._max.cycleNumber ?? 0) + 1;
  const submissionVersionId = randomUUID();
  const reviewCaseId = randomUUID();

  await transaction.listingVersion.create({
    data: {
      id: submissionVersionId,
      listingId: input.listingId,
      version: input.listingVersion,
      kind: "SUBMISSION",
      categoryVersionId: input.categoryVersionId,
      snapshot: input.snapshot,
      createdByUserId: input.actorId,
    },
  });
  await transaction.listingReviewCase.create({
    data: {
      id: reviewCaseId,
      listingId: input.listingId,
      submissionVersionId,
      cycleNumber,
      status: "QUEUED",
    },
  });
  const removedProjection = await transaction.listingSearchDocument.deleteMany({
    where: { listingId: input.listingId },
  });
  if (removedProjection.count > 0) {
    await transaction.auditEvent.create({
      data: {
        id: randomUUID(),
        actorType: "SYSTEM",
        action: "PUBLIC_PROJECTION_REMOVED",
        objectType: "LISTING",
        objectId: input.listingId,
        purpose: "PUBLIC_SEARCH_PROJECTION",
        outcome: "SUCCEEDED",
        metadata: { listingVersion: input.listingVersion, reason: "SUBMITTED_FOR_REVIEW" },
      },
    });
  }
  await transaction.outboxEvent.create({
    data: {
      id: randomUUID(),
      aggregateType: "LISTING_VERSION",
      aggregateId: submissionVersionId,
      eventType: "listing.submitted.v1",
      payload: {
        listingId: input.listingId,
        listingVersion: input.listingVersion,
        submissionVersionId,
        reviewCaseId,
        cycleNumber,
        status: "SUBMITTED",
      },
      listingId: input.listingId,
    },
  });
  await transaction.auditEvent.create({
    data: {
      id: randomUUID(),
      actorType: "USER",
      actorId: input.actorId,
      action: "REVIEW_CASE_CREATED",
      objectType: "LISTING_REVIEW_CASE",
      objectId: reviewCaseId,
      purpose: "LISTING_REVIEW",
      outcome: "SUCCEEDED",
      metadata: {
        listingId: input.listingId,
        submissionVersionId,
        listingVersion: input.listingVersion,
        caseVersion: 1,
        cycleNumber,
      },
    },
  });
  await transaction.auditEvent.create({
    data: {
      id: randomUUID(),
      actorType: "USER",
      actorId: input.actorId,
      action: input.resubmission ? "LISTING_RESUBMITTED" : "LISTING_SUBMITTED",
      objectType: "LISTING",
      objectId: input.listingId,
      purpose: "SELLER_POSTING",
      outcome: "SUCCEEDED",
      metadata: {
        version: input.listingVersion,
        submissionVersionId,
        cycleNumber,
      },
    },
  });

  return { submissionVersionId, reviewCaseId, cycleNumber };
}
