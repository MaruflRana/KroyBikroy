import "dotenv/config";

import { PrismaClient, type Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

const prisma = new PrismaClient();
const sentinelId = `seed-safety-${randomUUID()}`;
const sentinelListingId = `${sentinelId}-listing`;
const sentinelVersionId = `${sentinelId}-submission`;
const sentinelCaseId = `${sentinelId}-review-case`;
const sentinelReasonId = `${sentinelId}-reason`;
const sentinelAssignmentId = `${sentinelId}-assignment`;
const sentinelAuditId = `${sentinelId}-audit`;
const sentinelOutboxId = `${sentinelId}-outbox`;
const categoryVersionId = "catver-property-rent-v1";
let originalSchema: Prisma.JsonValue | undefined;

try {
  await prisma.userAccount.create({
    data: {
      id: sentinelId,
      displayName: "Seed preservation sentinel",
      accountPath: "INDIVIDUAL_SELLER",
      onboardingCompletedAt: new Date(),
    },
  });
  await prisma.operationalRoleAssignment.create({
    data: {
      id: sentinelAssignmentId,
      userId: sentinelId,
      role: "LISTING_REVIEWER",
      status: "REVOKED",
      revokedAt: new Date(),
    },
  });
  await prisma.listingReviewReasonDefinition.create({
    data: {
      id: sentinelReasonId,
      code: sentinelReasonId,
      version: 7,
      outcome: "NEEDS_REVISION",
      titleEn: "Unrelated seed preservation reason",
      titleBn: "সম্পর্কহীন সিড সংরক্ষণ কারণ",
      explanationEn: "This unrelated reason must remain unchanged after fixture seeding.",
      explanationBn: "ফিক্সচার সিডের পরে এই সম্পর্কহীন কারণটি অপরিবর্তিত থাকতে হবে।",
      internalNoteRequired: true,
      active: false,
      effectiveAt: new Date("2026-01-01T00:00:00.000Z"),
      retiredAt: new Date("2026-02-01T00:00:00.000Z"),
    },
  });
  await prisma.listing.create({
    data: {
      id: sentinelListingId,
      slug: sentinelListingId,
      version: 1,
      titleEn: "Unrelated submitted seed sentinel",
      descriptionEn: "A synthetic unrelated listing used to verify non-destructive seeding.",
      categoryId: "cat-property-rent",
      categoryVersionId,
      status: "SUBMITTED",
      mode: "RENT",
      priceAmountMinor: 1_000_000n,
      pricePeriod: "MONTH",
      publicLocationId: "loc-uttara",
      publicLocationEn: "Uttara",
      publicLocationBn: "উত্তরা",
      publicAttributes: {},
      sellerType: "INDIVIDUAL",
      freshnessAt: new Date(),
      imagePath: "/demo/property-rent.svg",
      origin: "USER_CREATED",
      ownerUserId: sentinelId,
      createdByUserId: sentinelId,
    },
  });
  await prisma.listingVersion.create({
    data: {
      id: sentinelVersionId,
      listingId: sentinelListingId,
      version: 1,
      kind: "SUBMISSION",
      categoryVersionId,
      snapshot: { sentinel: sentinelId, status: "SUBMITTED" },
      createdByUserId: sentinelId,
    },
  });
  await prisma.listingReviewCase.create({
    data: {
      id: sentinelCaseId,
      listingId: sentinelListingId,
      submissionVersionId: sentinelVersionId,
      cycleNumber: 7,
      status: "QUEUED",
      version: 3,
    },
  });
  await prisma.auditEvent.create({
    data: {
      id: sentinelAuditId,
      actorType: "SYSTEM",
      action: "SEED_PRESERVATION_SENTINEL",
      objectType: "LISTING",
      objectId: sentinelListingId,
      purpose: "SEED_VERIFICATION",
      outcome: "PRESERVE",
      metadata: { listingVersion: 1, cycleNumber: 7 },
    },
  });
  await prisma.outboxEvent.create({
    data: {
      id: sentinelOutboxId,
      aggregateType: "LISTING",
      aggregateId: sentinelVersionId,
      eventType: "seed.preservation.v1",
      payload: { listingId: sentinelListingId, listingVersion: 1 },
      listingId: sentinelListingId,
    },
  });
  const categoryVersion = await prisma.categoryVersion.findUniqueOrThrow({
    where: { id: categoryVersionId },
    select: { publicAttributeSchema: true },
  });
  originalSchema = categoryVersion.publicAttributeSchema;
  const schemaSentinel = { seedImmutabilitySentinel: sentinelId };
  await prisma.categoryVersion.update({
    where: { id: categoryVersionId },
    data: { publicAttributeSchema: schemaSentinel },
  });
  await import("../prisma/seed.js");
  const sentinel = await prisma.userAccount.findUnique({ where: { id: sentinelId } });
  if (!sentinel) {
    throw new Error("Normal fixture seeding deleted a non-fixture account.");
  }
  const [assignment, reason, listing, version, reviewCase, audit, outbox] = await Promise.all([
    prisma.operationalRoleAssignment.findUnique({ where: { id: sentinelAssignmentId } }),
    prisma.listingReviewReasonDefinition.findUnique({ where: { id: sentinelReasonId } }),
    prisma.listing.findUnique({ where: { id: sentinelListingId } }),
    prisma.listingVersion.findUnique({ where: { id: sentinelVersionId } }),
    prisma.listingReviewCase.findUnique({ where: { id: sentinelCaseId } }),
    prisma.auditEvent.findUnique({ where: { id: sentinelAuditId } }),
    prisma.outboxEvent.findUnique({ where: { id: sentinelOutboxId } }),
  ]);
  if (
    assignment?.status !== "REVOKED" ||
    reason?.version !== 7 ||
    reason.active ||
    listing?.status !== "SUBMITTED" ||
    version?.kind !== "SUBMISSION" ||
    reviewCase?.version !== 3 ||
    audit?.outcome !== "PRESERVE" ||
    outbox?.eventType !== "seed.preservation.v1"
  ) {
    throw new Error("Normal fixture seeding rewrote unrelated review or listing history.");
  }
  const preservedVersion = await prisma.categoryVersion.findUniqueOrThrow({
    where: { id: categoryVersionId },
    select: { publicAttributeSchema: true },
  });
  if (JSON.stringify(preservedVersion.publicAttributeSchema) !== JSON.stringify(schemaSentinel)) {
    throw new Error("Normal fixture seeding rewrote an immutable category version.");
  }
  console.log("Seed preservation verified: unrelated data and pinned schemas remain intact.");
} finally {
  if (originalSchema !== undefined) {
    await prisma.categoryVersion.update({
      where: { id: categoryVersionId },
      data: { publicAttributeSchema: originalSchema as Prisma.InputJsonValue },
    });
  }
  await prisma.outboxEvent.deleteMany({ where: { id: sentinelOutboxId } });
  await prisma.auditEvent.deleteMany({ where: { id: sentinelAuditId } });
  await prisma.listingReviewCase.deleteMany({ where: { id: sentinelCaseId } });
  await prisma.listingVersion.deleteMany({ where: { id: sentinelVersionId } });
  await prisma.listing.deleteMany({ where: { id: sentinelListingId } });
  await prisma.operationalRoleAssignment.deleteMany({ where: { id: sentinelAssignmentId } });
  await prisma.listingReviewReasonDefinition.deleteMany({ where: { id: sentinelReasonId } });
  await prisma.userAccount.deleteMany({ where: { id: sentinelId } });
  await prisma.$disconnect();
}
