import { HttpStatus, Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import type {
  SavedListingDto,
  SavedListingPageDto,
  SavedListingStatusDto,
} from "@kroybikroy/contracts";

import { PublicApiException } from "../common/public-api.exception.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  currentPublicInteractionDocument,
  sellerContextFromPublicDocument,
} from "../interactions/public-interaction-context.js";
import { mapPublicListing } from "../listings/public-listing.mapper.js";

function unavailable(saved: { id: string; listingId: string; createdAt: Date }): SavedListingDto {
  return {
    id: saved.id,
    listingId: saved.listingId,
    savedAt: saved.createdAt.toISOString(),
    availability: "UNAVAILABLE",
    listing: null,
    testDataLabel: "Demonstration data",
  };
}

@Injectable()
export class SavedListingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private notFound(): never {
    throw new PublicApiException(HttpStatus.NOT_FOUND, {
      code: "listing.not_found",
      messageKey: "errors.listing.notFound",
      retryable: false,
    });
  }

  private async assertNotOwnListing(
    userId: string,
    document: NonNullable<Awaited<ReturnType<typeof currentPublicInteractionDocument>>>,
  ): Promise<void> {
    const seller = sellerContextFromPublicDocument(document);
    if (!seller) return this.notFound();
    const ownsIndividually = seller.sellerUserId === userId;
    const ownsThroughOrganization = seller.sellerOrganizationId
      ? await this.prisma.organizationMembership.findFirst({
          where: {
            userId,
            organizationId: seller.sellerOrganizationId,
            status: "ACTIVE",
          },
          select: { id: true },
        })
      : null;
    if (ownsIndividually || ownsThroughOrganization) {
      throw new PublicApiException(HttpStatus.CONFLICT, {
        code: "saved_listing.own_listing_denied",
        messageKey: "errors.savedListing.ownListingDenied",
        retryable: false,
      });
    }
  }

  async save(userId: string, listingId: string): Promise<SavedListingDto> {
    const document = await currentPublicInteractionDocument(this.prisma, listingId);
    if (!document) return this.notFound();
    await this.assertNotOwnListing(userId, document);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const existing = await transaction.savedListing.findUnique({
          where: { userId_listingId: { userId, listingId } },
        });
        const saved =
          existing ??
          (await transaction.savedListing.create({
            data: { id: randomUUID(), userId, listingId },
          }));
        if (!existing) {
          await transaction.auditEvent.create({
            data: {
              id: randomUUID(),
              actorType: "USER",
              actorId: userId,
              action: "SAVED_LISTING_ADDED",
              objectType: "SAVED_LISTING",
              objectId: saved.id,
              purpose: "MARKETPLACE_INTERACTION",
              outcome: "SUCCEEDED",
              metadata: { listingId },
            },
          });
        }
        return {
          id: saved.id,
          listingId,
          savedAt: saved.createdAt.toISOString(),
          availability: "AVAILABLE" as const,
          listing: mapPublicListing(document),
          testDataLabel: "Demonstration data" as const,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const saved = await this.prisma.savedListing.findUniqueOrThrow({
          where: { userId_listingId: { userId, listingId } },
        });
        return {
          id: saved.id,
          listingId,
          savedAt: saved.createdAt.toISOString(),
          availability: "AVAILABLE",
          listing: mapPublicListing(document),
          testDataLabel: "Demonstration data",
        };
      }
      throw error;
    }
  }

  async remove(userId: string, listingId: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const saved = await transaction.savedListing.findUnique({
        where: { userId_listingId: { userId, listingId } },
      });
      if (!saved) return;
      await transaction.savedListing.delete({ where: { id: saved.id } });
      await transaction.auditEvent.create({
        data: {
          id: randomUUID(),
          actorType: "USER",
          actorId: userId,
          action: "SAVED_LISTING_REMOVED",
          objectType: "SAVED_LISTING",
          objectId: saved.id,
          purpose: "MARKETPLACE_INTERACTION",
          outcome: "SUCCEEDED",
          metadata: { listingId },
        },
      });
    });
  }

  async list(userId: string): Promise<SavedListingPageDto> {
    const saved = await this.prisma.savedListing.findMany({
      where: { userId },
      select: { id: true, listingId: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const items: SavedListingDto[] = [];
    for (const item of saved) {
      const document = await currentPublicInteractionDocument(this.prisma, item.listingId);
      items.push(
        document
          ? {
              id: item.id,
              listingId: item.listingId,
              savedAt: item.createdAt.toISOString(),
              availability: "AVAILABLE",
              listing: mapPublicListing(document),
              testDataLabel: "Demonstration data",
            }
          : unavailable(item),
      );
    }
    return { items, testDataLabel: "Demonstration data" };
  }

  async status(
    userId: string,
    rawListingIds: string | undefined,
  ): Promise<{ items: SavedListingStatusDto[] }> {
    const listingIds = [
      ...new Set(
        (rawListingIds ?? "")
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    ];
    if (listingIds.length === 0 || listingIds.length > 60) {
      throw new PublicApiException(HttpStatus.BAD_REQUEST, {
        code: "saved_listing.status_query_invalid",
        messageKey: "errors.savedListing.statusQueryInvalid",
        retryable: false,
      });
    }
    const saved = new Set(
      (
        await this.prisma.savedListing.findMany({
          where: { userId, listingId: { in: listingIds } },
          select: { listingId: true },
        })
      ).map(({ listingId }) => listingId),
    );
    return { items: listingIds.map((listingId) => ({ listingId, saved: saved.has(listingId) })) };
  }
}
