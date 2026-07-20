import { HttpStatus, Inject, Injectable } from "@nestjs/common";

import type { PublicListingDto } from "@kroybikroy/contracts";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import { mapPublicListing } from "./public-listing.mapper.js";

@Injectable()
export class ListingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getPublicBySlug(slug: string): Promise<PublicListingDto> {
    const now = new Date();
    const document = await this.prisma.listingSearchDocument.findFirst({
      where: {
        slug,
        publicationState: "PUBLISHED",
        category: { active: true },
        categoryVersion: { active: true },
        publicLocation: { active: true },
        listing: {
          status: "PUBLISHED",
          publishedAt: { lte: now },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      },
      include: {
        category: true,
        categoryVersion: { include: { interactionPolicy: true } },
        listing: true,
      },
    });
    const current =
      document?.listing.origin === "SEEDED"
        ? document.listingVersion === document.listing.version
        : document?.listing.status === "PUBLISHED" &&
          document.approvedSubmissionVersionId !== null &&
          document.publicationDecisionId !== null &&
          document.publicationVersionId !== null &&
          document.listingVersion === document.listing.publicProjectionVersion &&
          document.approvedSubmissionVersionId === document.listing.approvedSubmissionVersionId &&
          document.publicationDecisionId === document.listing.publicationDecisionId &&
          document.publicationVersionId === document.listing.publicationVersionId;
    if (!document || !current) {
      throw new PublicApiException(HttpStatus.NOT_FOUND, {
        code: "listing.not_found",
        messageKey: "errors.listing.notFound",
        retryable: false,
      });
    }
    return mapPublicListing(document);
  }
}
