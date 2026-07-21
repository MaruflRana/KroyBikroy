import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

import { buildPublicSearchProjection } from "./listing-publication.projection.js";
import { resolvePublicationSnapshot } from "./publication-snapshot.resolver.js";
import { WorkerDatabaseService } from "./worker-database.service.js";
import { processInteractionOutboxEvent } from "./interaction-notification.processor.js";

interface OutboxDatabase {
  $transaction<T>(operation: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T>;
}

const cleanupEventTypes = new Set([
  "LISTING_SUBMITTED",
  "listing.submitted.v1",
  "listing.revision_requested.v1",
  "listing.rejected.v1",
]);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function removeProjection(
  transaction: Prisma.TransactionClient,
  listingId: string,
  eventId: string,
): Promise<void> {
  const removed = await transaction.listingSearchDocument.deleteMany({ where: { listingId } });
  if (removed.count === 0) return;
  await transaction.auditEvent.create({
    data: {
      id: randomUUID(),
      actorType: "SYSTEM",
      action: "PUBLIC_PROJECTION_REMOVED",
      objectType: "LISTING",
      objectId: listingId,
      purpose: "PUBLIC_SEARCH_PROJECTION",
      outcome: "SUCCEEDED",
      metadata: { eventId },
    },
  });
}

async function activeCanonicalLocationIds(
  transaction: Prisma.TransactionClient,
  locationId: string,
): Promise<string[]> {
  const locations = await transaction.$queryRaw<
    { id: string; parentId: string | null; active: boolean; depth: number }[]
  >(Prisma.sql`
    WITH RECURSIVE "locationPath" AS (
      SELECT "id", "parentId", "active", ARRAY["id"]::text[] AS "visited", 1 AS "depth"
      FROM "LocationNode"
      WHERE "id" = ${locationId}
      UNION ALL
      SELECT parent."id", parent."parentId", parent."active",
        child."visited" || parent."id", child."depth" + 1
      FROM "LocationNode" AS parent
      INNER JOIN "locationPath" AS child ON parent."id" = child."parentId"
      WHERE NOT parent."id" = ANY(child."visited") AND child."depth" < 20
    )
    SELECT "id", "parentId", "active", "depth"
    FROM "locationPath"
    ORDER BY "depth" DESC
  `);
  if (
    locations.length === 0 ||
    locations[0]?.parentId !== null ||
    locations.at(-1)?.id !== locationId ||
    locations.some((location) => !location.active)
  ) {
    return [];
  }
  return locations.map(({ id }) => id);
}

export async function processListingOutboxEvent(
  database: OutboxDatabase,
  eventId: string,
  claimedAttemptCount: number,
): Promise<void> {
  await database.$transaction(async (transaction) => {
    const event = await transaction.outboxEvent.findUnique({ where: { id: eventId } });
    if (!event || event.status === "PROCESSED") return;
    if (event.status !== "PROCESSING" || event.attemptCount !== claimedAttemptCount) return;
    if (!event.listingId) throw new Error("Listing lifecycle event is missing its listing ID");

    const listing = await transaction.listing.findUnique({
      where: { id: event.listingId },
      select: {
        id: true,
        version: true,
        status: true,
        slug: true,
        freshnessAt: true,
        publishedAt: true,
        approvedSubmissionVersionId: true,
        publicationDecisionId: true,
        publicationVersionId: true,
        publicProjectionVersion: true,
      },
    });
    if (!listing) {
      throw new Error("Listing lifecycle event refers to a missing listing");
    }

    if (cleanupEventTypes.has(event.eventType)) {
      if (listing.status !== "PUBLISHED") {
        await removeProjection(transaction, listing.id, event.id);
      }
    } else if (event.eventType === "listing.published.v1") {
      const payload = record(event.payload) ? event.payload : null;
      const decisionId = payload?.decisionId;
      const payloadListingVersion = payload?.listingVersion;
      const reviewedSubmissionVersionId = payload?.reviewedSubmissionVersionId;
      const resultingListingVersionId = payload?.resultingListingVersionId;
      if (
        typeof decisionId !== "string" ||
        typeof payloadListingVersion !== "number" ||
        typeof reviewedSubmissionVersionId !== "string" ||
        typeof resultingListingVersionId !== "string"
      ) {
        throw new Error("Publication event payload is invalid");
      }
      if (
        listing.publicProjectionVersion === payloadListingVersion ||
        listing.version <= payloadListingVersion
      ) {
        const approved = await resolvePublicationSnapshot(transaction, {
          listing,
          decisionId,
          reviewedSubmissionVersionId,
          resultingListingVersionId,
          payloadListingVersion,
          eventAggregateId: event.aggregateId,
        });
        if (!listing.publishedAt) throw new Error("Published listing is missing publication time");
        const canonicalLocationIds = await activeCanonicalLocationIds(
          transaction,
          approved.publicLocationId,
        );
        if (canonicalLocationIds.length === 0) {
          await removeProjection(transaction, listing.id, event.id);
        } else {
          const projection = buildPublicSearchProjection({
            listingId: listing.id,
            listingVersion: payloadListingVersion,
            approvedSubmissionVersionId: reviewedSubmissionVersionId,
            publicationDecisionId: decisionId,
            publicationVersionId: resultingListingVersionId,
            slug: listing.slug,
            publishedAt: listing.publishedAt,
            freshnessAt: listing.freshnessAt,
            categorySchema: approved.categorySchema,
            canonicalLocationIds,
            snapshot: approved.snapshot,
          });
          await transaction.listingSearchDocument.upsert({
            where: { listingId: listing.id },
            create: { listingId: listing.id, ...projection },
            update: projection,
          });
          await transaction.auditEvent.create({
            data: {
              id: randomUUID(),
              actorType: "SYSTEM",
              action: "PUBLIC_PROJECTION_CREATED",
              objectType: "LISTING",
              objectId: listing.id,
              purpose: "PUBLIC_SEARCH_PROJECTION",
              outcome: "SUCCEEDED",
              metadata: {
                eventId: event.id,
                listingVersion: payloadListingVersion,
                reviewedSubmissionVersionId,
              },
            },
          });
        }
      }
    } else {
      throw new Error("Unsupported listing lifecycle event type");
    }

    const completed = await transaction.outboxEvent.updateMany({
      where: { id: event.id, status: "PROCESSING", attemptCount: claimedAttemptCount },
      data: { status: "PROCESSED", processedAt: new Date(), lastError: null },
    });
    if (completed.count !== 1) {
      throw new Error("Outbox processing lease was lost");
    }
  });
}

@Injectable()
export class OutboxProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxProcessor.name);
  private timer: NodeJS.Timeout | null = null;
  private draining = false;

  constructor(@Inject(WorkerDatabaseService) private readonly database: WorkerDatabaseService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.drain(), 2_000);
    this.timer.unref();
    void this.drain();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      const events = await this.database.outboxEvent.findMany({
        where: {
          OR: [
            { status: { in: ["PENDING", "FAILED"] }, availableAt: { lte: new Date() } },
            {
              status: "PROCESSING",
              updatedAt: { lte: new Date(Date.now() - 5 * 60 * 1_000) },
            },
          ],
        },
        orderBy: { createdAt: "asc" },
        take: 20,
        select: { id: true, attemptCount: true, eventType: true },
      });
      for (const event of events) {
        const claimTime = new Date();
        const claimed = await this.database.outboxEvent.updateMany({
          where: {
            id: event.id,
            attemptCount: event.attemptCount,
            OR: [
              {
                status: { in: ["PENDING", "FAILED"] },
                availableAt: { lte: claimTime },
              },
              {
                status: "PROCESSING",
                updatedAt: { lte: new Date(Date.now() - 5 * 60 * 1_000) },
              },
            ],
          },
          data: { status: "PROCESSING", attemptCount: { increment: 1 } },
        });
        if (claimed.count !== 1) continue;
        const claimedAttemptCount = event.attemptCount + 1;
        try {
          if (
            !event.eventType ||
            cleanupEventTypes.has(event.eventType) ||
            event.eventType === "listing.published.v1"
          ) {
            await processListingOutboxEvent(this.database, event.id, claimedAttemptCount);
          } else {
            await processInteractionOutboxEvent(this.database, event.id, claimedAttemptCount);
          }
        } catch (error) {
          const errorName = error instanceof Error ? error.name : "UnknownError";
          const delaySeconds = Math.min(300, 2 ** Math.min(event.attemptCount + 1, 8));
          const failed = await this.database.outboxEvent.updateMany({
            where: { id: event.id, status: "PROCESSING", attemptCount: claimedAttemptCount },
            data: {
              status: "FAILED",
              availableAt: new Date(Date.now() + delaySeconds * 1_000),
              lastError: errorName.slice(0, 200),
            },
          });
          if (failed.count === 1) {
            this.logger.warn(`Outbox event ${event.id} will be retried after ${errorName}.`);
          }
        }
      }
    } finally {
      this.draining = false;
    }
  }
}
