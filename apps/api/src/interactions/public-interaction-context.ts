import type { Prisma } from "@prisma/client";

import type { PrismaService } from "../database/prisma.service.js";

type InteractionDatabase = Prisma.TransactionClient | PrismaService;

export async function currentPublicInteractionDocument(
  database: InteractionDatabase,
  listingId: string,
) {
  const now = new Date();
  const document = await database.listingSearchDocument.findFirst({
    where: {
      listingId,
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
      listing: { include: { seededSellerContext: true } },
    },
  });
  if (!document) return null;
  const current =
    document.listing.origin === "SEEDED"
      ? document.listingVersion === document.listing.version
      : document.approvedSubmissionVersionId !== null &&
        document.publicationDecisionId !== null &&
        document.publicationVersionId !== null &&
        document.listing.status === "PUBLISHED" &&
        document.listingVersion === document.listing.publicProjectionVersion &&
        document.approvedSubmissionVersionId === document.listing.approvedSubmissionVersionId &&
        document.publicationDecisionId === document.listing.publicationDecisionId &&
        document.publicationVersionId === document.listing.publicationVersionId;
  return current ? document : null;
}

export function sellerContextFromPublicDocument(document: {
  listing: {
    origin: "SEEDED" | "USER_CREATED";
    ownerUserId: string | null;
    ownerOrganizationId: string | null;
    seededSellerContext: {
      sellerUserId: string | null;
      sellerOrganizationId: string | null;
      managedByUserId: string;
    } | null;
  };
}) {
  const context =
    document.listing.origin === "SEEDED"
      ? document.listing.seededSellerContext
      : {
          sellerUserId: document.listing.ownerUserId,
          sellerOrganizationId: document.listing.ownerOrganizationId,
          managedByUserId: document.listing.ownerUserId ?? "",
        };
  if (!context || (context.sellerUserId === null) === (context.sellerOrganizationId === null)) {
    return null;
  }
  return context;
}
