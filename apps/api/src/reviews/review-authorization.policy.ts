import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { type Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import type { OperationalRole } from "@kroybikroy/contracts";
import { isReviewerEligible } from "@kroybikroy/domain";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";

type ReviewDatabase = Prisma.TransactionClient | PrismaService;

function denied(code: string, messageKey: string): never {
  throw new PublicApiException(HttpStatus.FORBIDDEN, {
    code,
    messageKey,
    retryable: false,
  });
}

@Injectable()
export class ReviewAuthorizationPolicy {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async auditDenied(
    userId: string,
    input: { objectType: string; objectId?: string; reason: string; listingId?: string },
  ): Promise<void> {
    await this.prisma.auditEvent.create({
      data: {
        id: randomUUID(),
        actorType: "USER",
        actorId: userId,
        action: "REVIEW_ACCESS_DENIED",
        objectType: input.objectType,
        objectId: input.objectId ?? null,
        purpose: "LISTING_REVIEW",
        outcome: "DENIED",
        metadata: {
          reason: input.reason,
          ...(input.listingId ? { listingId: input.listingId } : {}),
        },
      },
    });
  }

  async requireActiveRole(
    userId: string,
    database: ReviewDatabase = this.prisma,
  ): Promise<OperationalRole> {
    const assignments = await database.operationalRoleAssignment.findMany({
      where: { userId, status: "ACTIVE", revokedAt: null },
      select: { role: true },
    });
    const role = assignments.some(({ role }) => role === "OPERATIONS_LEAD")
      ? "OPERATIONS_LEAD"
      : assignments.some(({ role }) => role === "LISTING_REVIEWER")
        ? "LISTING_REVIEWER"
        : null;
    if (role) return role;
    await this.auditDenied(userId, {
      objectType: "LISTING_REVIEW_QUEUE",
      reason: "ROLE_REQUIRED",
    });
    return denied("review.role_required", "errors.review.roleRequired");
  }

  async requireActiveReviewer(
    userId: string,
    database: ReviewDatabase = this.prisma,
  ): Promise<OperationalRole> {
    const assignment = await database.operationalRoleAssignment.findFirst({
      where: {
        userId,
        role: "LISTING_REVIEWER",
        status: "ACTIVE",
        revokedAt: null,
      },
      select: { id: true },
    });
    if (assignment) return "LISTING_REVIEWER";
    await this.auditDenied(userId, {
      objectType: "LISTING_REVIEW_QUEUE",
      reason: "LISTING_REVIEWER_ROLE_REQUIRED",
    });
    return denied("review.reviewer_role_required", "errors.review.reviewerRoleRequired");
  }

  async assertEligible(
    userId: string,
    listing: { id: string; ownerUserId: string | null; ownerOrganizationId: string | null },
    database: ReviewDatabase = this.prisma,
    reviewCaseId?: string,
  ): Promise<void> {
    const memberships = await database.organizationMembership.findMany({
      where: { userId },
      select: { organizationId: true },
    });
    if (
      isReviewerEligible({
        reviewerUserId: userId,
        ownerUserId: listing.ownerUserId,
        ownerOrganizationId: listing.ownerOrganizationId,
        reviewerOrganizationMembershipIds: memberships.map(({ organizationId }) => organizationId),
      })
    ) {
      return;
    }
    await this.auditDenied(userId, {
      objectType: "LISTING_REVIEW_CASE",
      ...(reviewCaseId ? { objectId: reviewCaseId } : {}),
      reason: "SELF_REVIEW_CONFLICT",
      listingId: listing.id,
    });
    return denied("review.self_review_denied", "errors.review.selfReviewDenied");
  }
}
