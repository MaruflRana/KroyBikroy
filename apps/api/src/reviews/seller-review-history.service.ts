import { HttpStatus, Inject, Injectable } from "@nestjs/common";

import type {
  SellerListingStatus,
  SellerReviewHistoryDto,
  SellerReviewNoticeDto,
} from "@kroybikroy/contracts";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";

function notFound(): never {
  throw new PublicApiException(HttpStatus.NOT_FOUND, {
    code: "listing.draft_not_found",
    messageKey: "errors.listing.draftNotFound",
    retryable: false,
  });
}

@Injectable()
export class SellerReviewHistoryService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(userId: string, listingId: string): Promise<SellerReviewHistoryDto> {
    const listing = await this.prisma.listing.findFirst({
      where: {
        id: listingId,
        origin: "USER_CREATED",
        status: {
          in: ["DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_REVISION", "REJECTED", "PUBLISHED"],
        },
        OR: [
          { ownerUserId: userId },
          {
            ownerOrganization: {
              memberships: {
                some: { userId, status: "ACTIVE", role: { in: ["OWNER", "POSTER"] } },
              },
            },
          },
        ],
      },
      select: {
        id: true,
        status: true,
        reviewCases: {
          orderBy: { cycleNumber: "asc" },
          select: {
            cycleNumber: true,
            createdAt: true,
            status: true,
            startedAt: true,
            completedAt: true,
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
      },
    });
    if (!listing) return notFound();

    return {
      listingId: listing.id,
      currentStatus: listing.status as SellerListingStatus,
      currentCycleNumber: listing.reviewCases.at(-1)?.cycleNumber ?? null,
      cycles: listing.reviewCases.map((reviewCase) => {
        const decision = reviewCase.decision;
        const notice: SellerReviewNoticeDto | null = decision
          ? {
              cycleNumber: reviewCase.cycleNumber,
              decisionType: decision.decisionType,
              reasonCode: decision.reasonDefinition.code,
              title: { en: decision.userNoticeTitleEn, bn: decision.userNoticeTitleBn },
              explanation: {
                en: decision.userNoticeExplanationEn,
                bn: decision.userNoticeExplanationBn,
              },
              decidedAt: decision.decidedAt.toISOString(),
            }
          : null;
        return {
          cycleNumber: reviewCase.cycleNumber,
          submittedAt: reviewCase.createdAt.toISOString(),
          status: reviewCase.status,
          startedAt: reviewCase.startedAt?.toISOString() ?? null,
          completedAt: reviewCase.completedAt?.toISOString() ?? null,
          decision: notice,
        };
      }),
      testDataLabel: "Demonstration data",
    };
  }
}
