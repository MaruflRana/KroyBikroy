import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type ListingReviewCaseStatus } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

import type {
  ListingReviewCaseDto,
  ListingReviewQueueDto,
  OperationalRole,
} from "@kroybikroy/contracts";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  mapReason,
  mapReviewCase,
  mapReviewQueueItem,
  reviewCaseInclude,
} from "./review-dto.mapper.js";
import { ReviewAuthorizationPolicy } from "./review-authorization.policy.js";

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

@Injectable()
export class ListingReviewsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ReviewAuthorizationPolicy)
    private readonly authorization: ReviewAuthorizationPolicy,
  ) {}

  private idempotencyKey(value: string | undefined): string {
    if (!value || value.length < 8 || value.length > 128) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "idempotency.key_required",
        "errors.idempotency.keyRequired",
      );
    }
    return value;
  }

  private expectedVersion(input: unknown): number {
    if (
      typeof input !== "object" ||
      input === null ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => key !== "expectedCaseVersion") ||
      !Number.isInteger((input as { expectedCaseVersion?: unknown }).expectedCaseVersion) ||
      (input as { expectedCaseVersion: number }).expectedCaseVersion < 1
    ) {
      return fail(
        HttpStatus.BAD_REQUEST,
        "review.expected_case_version_required",
        "errors.review.expectedCaseVersionRequired",
      );
    }
    return (input as { expectedCaseVersion: number }).expectedCaseVersion;
  }

  async detailWithRole(
    database: Prisma.TransactionClient | PrismaService,
    userId: string,
    caseId: string,
    role: OperationalRole,
  ): Promise<ListingReviewCaseDto> {
    const reviewCase = await database.listingReviewCase.findUnique({
      where: { id: caseId },
      include: reviewCaseInclude,
    });
    if (!reviewCase) {
      return fail(HttpStatus.NOT_FOUND, "review.case_not_found", "errors.review.caseNotFound");
    }
    const [reasons, audits] = await Promise.all([
      database.listingReviewReasonDefinition.findMany({
        where: { active: true, effectiveAt: { lte: new Date() }, retiredAt: null },
        orderBy: [{ outcome: "asc" }, { code: "asc" }, { version: "desc" }],
      }),
      database.auditEvent.findMany({
        where: { objectType: "LISTING_REVIEW_CASE", objectId: caseId },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    return mapReviewCase({
      reviewCase,
      role,
      userId,
      reasons: reasons.map(mapReason),
      timeline: audits.map((audit) => ({
        action: audit.action,
        outcome: audit.outcome,
        createdAt: audit.createdAt.toISOString(),
        metadata:
          typeof audit.metadata === "object" &&
          audit.metadata !== null &&
          !Array.isArray(audit.metadata)
            ? (audit.metadata as Record<string, string | number | boolean | null>)
            : {},
      })),
    });
  }

  async queue(userId: string, status?: string): Promise<ListingReviewQueueDto> {
    const role = await this.authorization.requireActiveRole(userId);
    const allowed = new Set<ListingReviewCaseStatus>([
      "QUEUED",
      "CLAIMED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "APPROVED",
      "REJECTED",
      "CANCELLED",
    ]);
    if (status && !allowed.has(status as ListingReviewCaseStatus)) {
      return fail(HttpStatus.BAD_REQUEST, "review.status_invalid", "errors.review.statusInvalid");
    }
    const cases = await this.prisma.listingReviewCase.findMany({
      where: status ? { status: status as ListingReviewCaseStatus } : {},
      include: reviewCaseInclude,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return {
      activeRole: role,
      items: cases.map((reviewCase) => mapReviewQueueItem(reviewCase, userId)),
      testDataLabel: "Demonstration data",
    };
  }

  async detail(userId: string, caseId: string): Promise<ListingReviewCaseDto> {
    const role = await this.authorization.requireActiveRole(userId);
    return this.detailWithRole(this.prisma, userId, caseId, role);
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

  private async transition(
    userId: string,
    caseId: string,
    keyValue: string | undefined,
    input: unknown,
    command: "CLAIM_LISTING_REVIEW" | "RELEASE_LISTING_REVIEW" | "START_LISTING_REVIEW",
  ): Promise<ListingReviewCaseDto> {
    const key = this.idempotencyKey(keyValue);
    const expectedCaseVersion = this.expectedVersion(input);
    const hash = requestHash({ caseId, expectedCaseVersion });
    if (command === "RELEASE_LISTING_REVIEW") {
      await this.authorization.requireActiveRole(userId);
    } else {
      await this.authorization.requireActiveReviewer(userId);
    }
    const replay = await this.replay(userId, command, key, hash);
    if (replay) return replay;

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const role =
          command === "RELEASE_LISTING_REVIEW"
            ? await this.authorization.requireActiveRole(userId, transaction)
            : await this.authorization.requireActiveReviewer(userId, transaction);
        const reviewCase = await transaction.listingReviewCase.findUnique({
          where: { id: caseId },
          include: reviewCaseInclude,
        });
        if (!reviewCase) {
          return fail(HttpStatus.NOT_FOUND, "review.case_not_found", "errors.review.caseNotFound");
        }
        if (command === "CLAIM_LISTING_REVIEW") {
          if (
            reviewCase.listing.status !== "SUBMITTED" ||
            reviewCase.submissionVersion.listingId !== reviewCase.listingId ||
            reviewCase.submissionVersion.kind !== "SUBMISSION" ||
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
          await this.authorization.assertEligible(userId, reviewCase.listing, transaction, caseId);
        }
        if (
          command !== "CLAIM_LISTING_REVIEW" &&
          reviewCase.assignedReviewerId !== userId &&
          !(command === "RELEASE_LISTING_REVIEW" && role === "OPERATIONS_LEAD")
        ) {
          return fail(
            HttpStatus.CONFLICT,
            "review.assignment_conflict",
            "errors.review.assignmentConflict",
            reviewCase.version,
          );
        }
        const now = new Date();
        const changed =
          command === "CLAIM_LISTING_REVIEW"
            ? await transaction.listingReviewCase.updateMany({
                where: {
                  id: caseId,
                  status: "QUEUED",
                  assignedReviewerId: null,
                  version: expectedCaseVersion,
                },
                data: {
                  status: "CLAIMED",
                  assignedReviewerId: userId,
                  claimedAt: now,
                  version: { increment: 1 },
                },
              })
            : command === "RELEASE_LISTING_REVIEW"
              ? await transaction.listingReviewCase.updateMany({
                  where: {
                    id: caseId,
                    status: "CLAIMED",
                    version: expectedCaseVersion,
                    ...(role === "OPERATIONS_LEAD" ? {} : { assignedReviewerId: userId }),
                  },
                  data: {
                    status: "QUEUED",
                    assignedReviewerId: null,
                    claimedAt: null,
                    version: { increment: 1 },
                  },
                })
              : await transaction.listingReviewCase.updateMany({
                  where: {
                    id: caseId,
                    status: "CLAIMED",
                    assignedReviewerId: userId,
                    version: expectedCaseVersion,
                  },
                  data: { status: "IN_REVIEW", startedAt: now, version: { increment: 1 } },
                });
        if (changed.count !== 1) {
          const current = await transaction.listingReviewCase.findUniqueOrThrow({
            where: { id: caseId },
          });
          return fail(
            HttpStatus.CONFLICT,
            command === "CLAIM_LISTING_REVIEW"
              ? "review.case_already_claimed"
              : "review.case_changed",
            command === "CLAIM_LISTING_REVIEW"
              ? "errors.review.caseAlreadyClaimed"
              : "errors.review.caseChanged",
            current.version,
          );
        }
        if (command === "START_LISTING_REVIEW") {
          await this.authorization.assertEligible(userId, reviewCase.listing, transaction, caseId);
          const listing = await transaction.listing.updateMany({
            where: {
              id: reviewCase.listingId,
              status: "SUBMITTED",
              version: reviewCase.submissionVersion.version,
            },
            data: { status: "IN_REVIEW" },
          });
          if (listing.count !== 1) {
            return fail(
              HttpStatus.CONFLICT,
              "review.submission_changed",
              "errors.review.submissionChanged",
            );
          }
        }
        const action =
          command === "CLAIM_LISTING_REVIEW"
            ? "REVIEW_CASE_CLAIMED"
            : command === "RELEASE_LISTING_REVIEW"
              ? "REVIEW_CASE_RELEASED"
              : "REVIEW_STARTED";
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
              listingId: reviewCase.listingId,
              submissionVersionId: reviewCase.submissionVersionId,
              cycleNumber: reviewCase.cycleNumber,
              previousCaseVersion: expectedCaseVersion,
              resultingCaseVersion: expectedCaseVersion + 1,
            },
          },
        });
        const response = await this.detailWithRole(transaction, userId, caseId, role);
        await transaction.idempotencyRecord.create({
          data: {
            id: randomUUID(),
            userId,
            command,
            idempotencyKey: key,
            requestHash: hash,
            responseStatus: 200,
            responseBody: json(response),
            listingId: reviewCase.listingId,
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

  claim(userId: string, caseId: string, key: string | undefined, input: unknown) {
    return this.transition(userId, caseId, key, input, "CLAIM_LISTING_REVIEW");
  }

  release(userId: string, caseId: string, key: string | undefined, input: unknown) {
    return this.transition(userId, caseId, key, input, "RELEASE_LISTING_REVIEW");
  }

  start(userId: string, caseId: string, key: string | undefined, input: unknown) {
    return this.transition(userId, caseId, key, input, "START_LISTING_REVIEW");
  }
}
