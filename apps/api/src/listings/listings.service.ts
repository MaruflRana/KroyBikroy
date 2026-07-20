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
    const listing = await this.prisma.listing.findFirst({
      where: {
        slug,
        status: "PUBLISHED",
        publishedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        category: { active: true },
        categoryVersion: { active: true },
        publicLocation: { active: true },
      },
      include: { category: true, categoryVersion: true, searchDocument: true },
    });
    if (
      !listing ||
      listing.searchDocument?.publicationState !== "PUBLISHED" ||
      listing.searchDocument.listingVersion !== listing.version
    ) {
      throw new PublicApiException(HttpStatus.NOT_FOUND, {
        code: "listing.not_found",
        messageKey: "errors.listing.notFound",
        retryable: false,
      });
    }
    return mapPublicListing(listing);
  }
}
