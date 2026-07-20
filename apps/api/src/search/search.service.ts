import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import type { SearchResponseDto } from "@kroybikroy/contracts";
import { normalizeSearchQuery } from "@kroybikroy/domain";

import { PrismaService } from "../database/prisma.service.js";
import { mapPublicListing } from "../listings/public-listing.mapper.js";

export interface PublicSearchInput {
  q?: string;
  category?: string;
  location?: string;
  sort?: "newest" | "price_asc" | "price_desc";
}

@Injectable()
export class SearchService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async search(input: PublicSearchInput): Promise<SearchResponseDto> {
    const rawQuery = input.q?.trim() ?? "";
    const aliases = await this.prisma.categoryAlias.findMany({
      where: { active: true, category: { active: true } },
      select: { alias: true, categoryId: true, locale: true },
    });
    const normalized = normalizeSearchQuery(
      rawQuery,
      aliases.map((alias) => ({
        alias: alias.alias,
        canonicalTerm: alias.categoryId,
        kind: "CATEGORY",
        locale: alias.locale === "EN" ? "en" : alias.locale === "BN" ? "bn" : "banglish",
      })),
    );
    const inferredCategoryId = normalized.canonicalTerms[0] ?? null;
    const selectedCategory = input.category
      ? await this.prisma.category.findFirst({
          where: {
            active: true,
            OR: [{ id: input.category }, { slug: input.category }],
          },
          select: { id: true },
        })
      : null;
    const categoryId = selectedCategory?.id ?? inferredCategoryId;
    const now = new Date();
    const where: Prisma.ListingSearchDocumentWhereInput = {
      publicationState: "PUBLISHED",
      category: { active: true },
      categoryVersion: { active: true },
      publicLocation: { active: true },
      listing: {
        status: "PUBLISHED",
        publishedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      ...(categoryId ? { categoryId } : {}),
      ...(input.location ? { canonicalLocationIds: { has: input.location } } : {}),
      ...(normalized.normalized && !inferredCategoryId
        ? {
            OR: [
              { titleEn: { contains: rawQuery, mode: "insensitive" } },
              { titleBn: { contains: rawQuery, mode: "insensitive" } },
              { normalizedTerms: { hasSome: normalized.tokens } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ListingSearchDocumentOrderByWithRelationInput =
      input.sort === "price_asc"
        ? { priceAmountMinor: "asc" }
        : input.sort === "price_desc"
          ? { priceAmountMinor: "desc" }
          : { freshnessAt: "desc" };
    const documents = await this.prisma.listingSearchDocument.findMany({
      where,
      include: {
        listing: true,
        category: true,
        categoryVersion: { include: { interactionPolicy: true } },
      },
      orderBy,
      take: 60,
    });
    const currentDocuments = documents.filter((document) =>
      document.listing.origin === "SEEDED"
        ? document.listingVersion === document.listing.version
        : document.approvedSubmissionVersionId !== null &&
          document.publicationDecisionId !== null &&
          document.publicationVersionId !== null &&
          document.listingVersion === document.listing.publicProjectionVersion &&
          document.approvedSubmissionVersionId === document.listing.approvedSubmissionVersionId &&
          document.publicationDecisionId === document.listing.publicationDecisionId &&
          document.publicationVersionId === document.listing.publicationVersionId,
    );
    const items = currentDocuments.map((document) => mapPublicListing(document));
    const total = items.length;

    return {
      items,
      query: {
        text: rawQuery,
        categoryId: categoryId ?? null,
        locationId: input.location ?? null,
      },
      meta: { total, testDataLabel: "Demonstration data" },
      rescueActions: total === 0 ? ["REMOVE_FILTERS", "WIDEN_LOCATION", "POST_REQUIREMENT"] : [],
    };
  }
}
