import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type { ListingReviewCaseDto, ListingReviewDecisionType } from "@kroybikroy/contracts";
import { ReviewRuleError, validateReviewDecision } from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { ReviewAuthorizationPolicy } from "./review-authorization.policy.js";
import { reviewCaseInclude } from "./review-dto.mapper.js";
import { ListingReviewsService } from "./listing-reviews.service.js";

const decisionTypes = new Set<ListingReviewDecisionType>([
  "NEEDS_REVISION",
  "REJECTED",
  "APPROVED",
]);
const allowedFields = new Set([
  "expectedCaseVersion",
  "reviewedSubmissionVersionId",
  "decisionType",
  "reasonCode",
  "internalNote",
]);

function fail(
  status: HttpStatus,
  code: string,
  messageKey: string,
  currentVersion?: number,
): never {
  throw new PublicApiException(status, {
    code,
    messageKey,
    retryable: false,
    ...(currentVersion === undefined ? {} : { currentVersion }),
  });
}

function requestHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function isConcurrentIdempotencyRace(error: unknown): boolean {
  return (
    (error instanceof PublicApiException && error.getStatus() === 409) ||
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
  );
}

function versionSnapshot(
  source: Prisma.JsonValue,
  input: {
    version: number;
    status: "REJECTED" | "PUBLISHED";
    reviewedSubmissionVersionId: string;
    reasonCode: string;
  },
): Prisma.InputJsonValue {
  if (typeof source !== "object" || source === null || Array.isArray(source)) {
    throw new Error("Submitted listing snapshot must be an object.");
  }
  return json({
    ...source,
    version: input.version,
    status: input.status,
    review: {
      reviewedSubmissionVersionId: input.reviewedSubmissionVersionId,
      reasonCode: input.reasonCode,
    },
  });
}

@Injectable()
export class ListingReviewDecisionService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ReviewAuthorizationPolicy)
    private readonly authorization: ReviewAuthorizationPolicy,
    @Inject(ListingReviewsService) private readonly reviews: ListingReviewsService,
  ) {}

  private parse(input: unknown) {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => !allowedFields.has(key))
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "review.decision_invalid",
        "errors.review.decisionInvalid",
      );
    }
    const body = input as Record<string, unknown>;
    if (
      !Number.isInteger(body.expectedCaseVersion) ||
      (body.expectedCaseVersion as number) < 1 ||
      typeof body.reviewedSubmissionVersionId !== "string" ||
      typeof body.decisionType !== "string" ||
      !decisionTypes.has(body.decisionType as ListingReviewDecisionType) ||
      typeof body.reasonCode !== "string" ||
      body.reasonCode.length < 2 ||
      body.reasonCode.length > 128 ||
      !(
        body.internalNote === null ||
        body.internalNote === undefined ||
        (typeof body.internalNote === "string" && body.internalNote.length <= 2_000)
      )
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "review.decision_invalid",
        "errors.review.decisionInvalid",
      );
    }
    return {
      expectedCaseVersion: body.expectedCaseVersion as number,
      reviewedSubmissionVersionId: body.reviewedSubmissionVersionId,
      decisionType: body.decisionType as ListingReviewDecisionType,
      reasonCode: body.reasonCode,
      internalNote: typeof body.internalNote === "string" ? body.internalNote : null,
    };
  }

  private key(value: string | undefined): string {
    if (!value || value.length < 8 || value.length > 128) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "idempotency.key_required",
        "errors.idempotency.keyRequired",
      );
    }
    return value;
  }

  private async replay(
    userId: string,
    command: string,
    key: string,
    hash: string,
  ): Promise<ListingReviewCaseDto | null> {
    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: { userId_command_idempotencyKey: { userId, command, idempotencyKey: key } },
    });
    if (!existing) return null;
    if (existing.requestHash !== hash) {
      return fail(
        HttpStatus.CONFLICT,
        "idempotency.payload_conflict",
        "errors.idempotency.payloadConflict",
      );
    }
    return existing.responseBody as unknown as ListingReviewCaseDto;
  }

  async decide(
    userId: string,
    caseId: string,
    keyValue: string | undefined,
    inputValue: unknown,
  ): Promise<ListingReviewCaseDto> {
    const input = this.parse(inputValue);
    const key = this.key(keyValue);
    const command = "DECIDE_LISTING_REVIEW";
    const hash = requestHash({ caseId, ...input });
    await this.authorization.requireActiveReviewer(userId);
    const replay = await this.replay(userId, command, key, hash);
    if (replay) return replay;

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const role = await this.authorization.requireActiveReviewer(userId, transaction);
        const reviewCase = await transaction.listingReviewCase.findUnique({
          where: { id: caseId },
          include: reviewCaseInclude,
        });
        if (!reviewCase) {
          return fail(HttpStatus.NOT_FOUND, "review.case_not_found", "errors.review.caseNotFound");
        }
        if (reviewCase.assignedReviewerId !== userId) {
          return fail(
            HttpStatus.CONFLICT,
            "review.assignment_conflict",
            "errors.review.assignmentConflict",
            reviewCase.version,
          );
        }
        if (
          reviewCase.submissionVersionId !== input.reviewedSubmissionVersionId ||
          reviewCase.submissionVersion.version !== reviewCase.listing.version ||
          reviewCase.submissionVersion.categoryVersionId !== reviewCase.listing.categoryVersionId
        ) {
          return fail(
            HttpStatus.CONFLICT,
            "review.submission_changed",
            "errors.review.submissionChanged",
            reviewCase.version,
          );
        }
        if (reviewCase.status !== "IN_REVIEW" || reviewCase.version !== input.expectedCaseVersion) {
          return fail(
            HttpStatus.CONFLICT,
            "review.case_changed",
            "errors.review.caseChanged",
            reviewCase.version,
          );
        }
        if (reviewCase.listing.status !== "IN_REVIEW") {
          return fail(
            HttpStatus.CONFLICT,
            "review.submission_changed",
            "errors.review.submissionChanged",
            reviewCase.version,
          );
        }
        await this.authorization.assertEligible(userId, reviewCase.listing, transaction, caseId);

        const reason = await transaction.listingReviewReasonDefinition.findFirst({
          where: {
            code: input.reasonCode,
            active: true,
            effectiveAt: { lte: new Date() },
            retiredAt: null,
          },
          orderBy: { version: "desc" },
        });
        if (!reason) {
          const known = await transaction.listingReviewReasonDefinition.count({
            where: { code: input.reasonCode },
          });
          return fail(
            HttpStatus.BAD_REQUEST,
            known > 0 ? "review.reason_inactive" : "review.reason_not_found",
            known > 0 ? "errors.review.reasonInactive" : "errors.review.reasonNotFound",
          );
        }
        let governed: ReturnType<typeof validateReviewDecision>;
        try {
          governed = validateReviewDecision(
            {
              code: reason.code,
              outcome: reason.outcome,
              active: reason.active,
              internalNoteRequired: reason.internalNoteRequired,
              titleEn: reason.titleEn,
              titleBn: reason.titleBn,
              explanationEn: reason.explanationEn,
              explanationBn: reason.explanationBn,
            },
            { decisionType: input.decisionType, internalNote: input.internalNote },
          );
        } catch (error) {
          if (error instanceof ReviewRuleError) {
            return fail(HttpStatus.BAD_REQUEST, error.code, `errors.${error.code}`);
          }
          throw error;
        }

        if (input.decisionType === "APPROVED") {
          const activeCategory = await transaction.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT "id" FROM "Category" WHERE "id" = ${reviewCase.listing.categoryId} AND "active" = true FOR SHARE`,
          );
          const activeCategoryVersion = await transaction.$queryRaw<{ id: string }[]>(
            Prisma.sql`SELECT "id" FROM "CategoryVersion"
            WHERE "id" = ${reviewCase.listing.categoryVersionId}
              AND "categoryId" = ${reviewCase.listing.categoryId}
              AND "active" = true
            FOR SHARE`,
          );
          const activeLocation = reviewCase.listing.publicLocationId
            ? await transaction.$queryRaw<{ id: string }[]>(
                Prisma.sql`SELECT "id" FROM "LocationNode" WHERE "id" = ${reviewCase.listing.publicLocationId} AND "active" = true FOR SHARE`,
              )
            : [];
          if (
            activeCategory.length !== 1 ||
            activeCategoryVersion.length !== 1 ||
            activeLocation.length !== 1
          ) {
            return fail(
              HttpStatus.CONFLICT,
              "review.public_reference_inactive",
              "errors.review.publicReferenceInactive",
            );
          }
        }

        const terminalStatus = input.decisionType;
        const changedCase = await transaction.listingReviewCase.updateMany({
          where: {
            id: caseId,
            status: "IN_REVIEW",
            assignedReviewerId: userId,
            version: input.expectedCaseVersion,
            submissionVersionId: input.reviewedSubmissionVersionId,
          },
          data: { status: terminalStatus, completedAt: new Date(), version: { increment: 1 } },
        });
        if (changedCase.count !== 1) {
          const current = await transaction.listingReviewCase.findUniqueOrThrow({
            where: { id: caseId },
          });
          return fail(
            HttpStatus.CONFLICT,
            "review.case_changed",
            "errors.review.caseChanged",
            current.version,
          );
        }

        const listingStatus =
          input.decisionType === "APPROVED"
            ? "PUBLISHED"
            : input.decisionType === "REJECTED"
              ? "REJECTED"
              : "NEEDS_REVISION";
        let resultingListingVersionId: string | null = null;
        const resultingListingVersion =
          input.decisionType === "NEEDS_REVISION"
            ? reviewCase.submissionVersion.version
            : reviewCase.submissionVersion.version + 1;
        if (input.decisionType !== "NEEDS_REVISION") {
          resultingListingVersionId = randomUUID();
          await transaction.listingVersion.create({
            data: {
              id: resultingListingVersionId,
              listingId: reviewCase.listingId,
              version: resultingListingVersion,
              kind: input.decisionType === "APPROVED" ? "REVIEW_APPROVAL" : "REVIEW_REJECTION",
              categoryVersionId: reviewCase.listing.categoryVersionId,
              snapshot: versionSnapshot(reviewCase.submissionVersion.snapshot, {
                version: resultingListingVersion,
                status: listingStatus as "REJECTED" | "PUBLISHED",
                reviewedSubmissionVersionId: input.reviewedSubmissionVersionId,
                reasonCode: governed.reasonCode,
              }),
              createdByUserId: userId,
            },
          });
        }

        const decisionId = randomUUID();
        await transaction.listingReviewDecision.create({
          data: {
            id: decisionId,
            listingId: reviewCase.listingId,
            caseId,
            reviewedSubmissionVersionId: input.reviewedSubmissionVersionId,
            decisionType: input.decisionType,
            reasonDefinitionId: reason.id,
            reviewerId: userId,
            userNoticeTitleEn: governed.noticeEn.title,
            userNoticeTitleBn: governed.noticeBn.title,
            userNoticeExplanationEn: governed.noticeEn.explanation,
            userNoticeExplanationBn: governed.noticeBn.explanation,
            internalNote: governed.internalNote,
            policyVersion: `listing-publication-checklist:${reason.version}`,
            resultingListingVersionId,
          },
        });

        const listingChanged = await transaction.listing.updateMany({
          where: {
            id: reviewCase.listingId,
            status: "IN_REVIEW",
            version: reviewCase.submissionVersion.version,
          },
          data: {
            status: listingStatus,
            ...(input.decisionType === "NEEDS_REVISION"
              ? {}
              : { version: resultingListingVersion }),
            ...(input.decisionType === "APPROVED"
              ? {
                  publishedAt: new Date(),
                  freshnessAt: new Date(),
                  approvedSubmissionVersionId: input.reviewedSubmissionVersionId,
                  publicationDecisionId: decisionId,
                  publicationVersionId: resultingListingVersionId,
                  publicProjectionVersion: resultingListingVersion,
                }
              : {}),
          },
        });
        if (listingChanged.count !== 1) {
          return fail(
            HttpStatus.CONFLICT,
            "review.submission_changed",
            "errors.review.submissionChanged",
          );
        }
        const listing = await transaction.listing.findUniqueOrThrow({
          where: { id: reviewCase.listingId },
        });

        if (input.decisionType !== "APPROVED") {
          const removedProjection = await transaction.listingSearchDocument.deleteMany({
            where: { listingId: listing.id },
          });
          if (removedProjection.count > 0) {
            await transaction.auditEvent.create({
              data: {
                id: randomUUID(),
                actorType: "SYSTEM",
                action: "PUBLIC_PROJECTION_REMOVED",
                objectType: "LISTING",
                objectId: listing.id,
                purpose: "PUBLIC_SEARCH_PROJECTION",
                outcome: "SUCCEEDED",
                metadata: {
                  listingVersion: listing.version,
                  reason: input.decisionType,
                  reviewCaseId: caseId,
                },
              },
            });
          }
        }
        const eventType =
          input.decisionType === "APPROVED"
            ? "listing.published.v1"
            : input.decisionType === "REJECTED"
              ? "listing.rejected.v1"
              : "listing.revision_requested.v1";
        await transaction.outboxEvent.create({
          data: {
            id: randomUUID(),
            aggregateType:
              input.decisionType === "APPROVED" ? "LISTING_VERSION" : "LISTING_REVIEW_DECISION",
            aggregateId: resultingListingVersionId ?? decisionId,
            eventType,
            payload: {
              listingId: listing.id,
              listingVersion: listing.version,
              reviewCaseId: caseId,
              reviewedSubmissionVersionId: input.reviewedSubmissionVersionId,
              decisionId,
              decisionType: input.decisionType,
              resultingListingVersionId,
            },
            listingId: listing.id,
          },
        });

        const action =
          input.decisionType === "APPROVED"
            ? "LISTING_APPROVED"
            : input.decisionType === "REJECTED"
              ? "LISTING_REJECTED"
              : "REVISION_REQUESTED";
        await transaction.auditEvent.create({
          data: {
            id: randomUUID(),
            actorType: "OPERATIONS_USER",
            actorId: userId,
            action,
            objectType: "LISTING_REVIEW_CASE",
            objectId: caseId,
            purpose: "LISTING_REVIEW",
            outcome: "SUCCEEDED",
            metadata: {
              listingId: listing.id,
              listingVersion: listing.version,
              submissionVersionId: input.reviewedSubmissionVersionId,
              cycleNumber: reviewCase.cycleNumber,
              caseVersion: input.expectedCaseVersion + 1,
              decisionType: input.decisionType,
              reasonCode: governed.reasonCode,
            },
          },
        });
        if (input.decisionType === "APPROVED") {
          await transaction.auditEvent.create({
            data: {
              id: randomUUID(),
              actorType: "OPERATIONS_USER",
              actorId: userId,
              action: "LISTING_PUBLISHED",
              objectType: "LISTING",
              objectId: listing.id,
              purpose: "CONTROLLED_PUBLICATION",
              outcome: "PROJECTION_PENDING",
              metadata: {
                listingVersion: listing.version,
                submissionVersionId: input.reviewedSubmissionVersionId,
                reviewCaseId: caseId,
              },
            },
          });
        }

        const response = await this.reviews.detailWithRole(transaction, userId, caseId, role);
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command,
            idempotencyKey: key,
            requestHash: hash,
            responseStatus: 200,
            responseBody: json(response),
            listingId: listing.id,
            reviewCaseId: caseId,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
          },
        });
        return response;
      });
    } catch (error) {
      if (isConcurrentIdempotencyRace(error)) {
        const concurrentReplay = await this.replay(userId, command, key, hash);
        if (concurrentReplay) return concurrentReplay;
      }
      throw error;
    }
  }
}
