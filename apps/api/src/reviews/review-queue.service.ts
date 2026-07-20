import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma, type ListingReviewCaseStatus } from "@prisma/client";

import type { ListingReviewQueueDto } from "@kroybikroy/contracts";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { mapReviewQueueItem, reviewCaseInclude } from "./review-dto.mapper.js";
import { ReviewAuthorizationPolicy } from "./review-authorization.policy.js";
import {
  decodeReviewQueueCursor,
  encodeReviewQueueCursor,
  ReviewQueueCursorError,
} from "./review-queue-cursor.js";

export const REVIEW_QUEUE_DEFAULT_LIMIT = 25;
export const REVIEW_QUEUE_MAX_LIMIT = 100;

const allowedStatuses = new Set<ListingReviewCaseStatus>([
  "QUEUED",
  "CLAIMED",
  "IN_REVIEW",
  "NEEDS_REVISION",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
]);

function fail(code: string, messageKey: string): never {
  throw new PublicApiException(HttpStatus.BAD_REQUEST, {
    code,
    messageKey,
    retryable: false,
  });
}

@Injectable()
export class ReviewQueueService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ReviewAuthorizationPolicy)
    private readonly authorization: ReviewAuthorizationPolicy,
  ) {}

  async queue(
    userId: string,
    input: { status?: string; limit?: string; cursor?: string },
  ): Promise<ListingReviewQueueDto> {
    const role = await this.authorization.requireActiveRole(userId);
    const status = input.status ?? null;
    if (status !== null && !allowedStatuses.has(status as ListingReviewCaseStatus)) {
      return fail("review.status_invalid", "errors.review.statusInvalid");
    }
    const normalizedStatus = status as ListingReviewCaseStatus | null;
    const limit = input.limit === undefined ? REVIEW_QUEUE_DEFAULT_LIMIT : Number(input.limit);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > REVIEW_QUEUE_MAX_LIMIT ||
      (input.limit !== undefined && String(limit) !== input.limit)
    ) {
      return fail("review.limit_invalid", "errors.review.limitInvalid");
    }
    let position: { createdAt: Date; id: string } | null = null;
    if (input.cursor !== undefined) {
      try {
        position = decodeReviewQueueCursor(input.cursor, normalizedStatus);
      } catch (error) {
        if (error instanceof ReviewQueueCursorError) {
          return fail(
            error.code,
            error.code === "review.cursor_invalid"
              ? "errors.review.cursorInvalid"
              : "errors.review.cursorFilterMismatch",
          );
        }
        throw error;
      }
    }
    const positionWhere: Prisma.ListingReviewCaseWhereInput | undefined = position
      ? {
          OR: [
            { createdAt: { lt: position.createdAt } },
            { createdAt: position.createdAt, id: { lt: position.id } },
          ],
        }
      : undefined;
    const cases = await this.prisma.listingReviewCase.findMany({
      where: {
        ...(normalizedStatus ? { status: normalizedStatus } : {}),
        ...(positionWhere ?? {}),
      },
      include: reviewCaseInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
    });
    const hasMore = cases.length > limit;
    const page = cases.slice(0, limit);
    const last = page.at(-1);
    return {
      activeRole: role,
      items: page.map((reviewCase) => mapReviewQueueItem(reviewCase, userId)),
      nextCursor:
        hasMore && last
          ? encodeReviewQueueCursor({
              createdAt: last.createdAt,
              id: last.id,
              status: normalizedStatus,
            })
          : null,
      hasMore,
      testDataLabel: "Demonstration data",
    };
  }
}
