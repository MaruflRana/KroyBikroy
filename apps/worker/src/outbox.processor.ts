import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";

import { WorkerDatabaseService } from "./worker-database.service.js";

interface OutboxDatabase {
  outboxEvent: {
    findUnique(input: { where: { id: string } }): Promise<{
      id: string;
      eventType: string;
      aggregateId: string;
      status: string;
      attemptCount: number;
    } | null>;
    updateMany(input: {
      where: { id: string; status: "PROCESSING"; attemptCount: number };
      data: { status: "PROCESSED"; processedAt: Date; lastError: null };
    }): Promise<{ count: number }>;
  };
  listing: {
    findUnique(input: { where: { id: string }; select: { id: true; status: true } }): Promise<{
      id: string;
      status: string;
    } | null>;
  };
  listingSearchDocument: {
    deleteMany(input: { where: { listingId: string } }): Promise<unknown>;
  };
}

export async function processListingOutboxEvent(
  database: OutboxDatabase,
  eventId: string,
  claimedAttemptCount: number,
): Promise<void> {
  const event = await database.outboxEvent.findUnique({ where: { id: eventId } });
  if (!event || event.status === "PROCESSED") return;
  if (event.status !== "PROCESSING" || event.attemptCount !== claimedAttemptCount) return;
  if (event.eventType !== "LISTING_SUBMITTED") {
    throw new Error("Unsupported listing lifecycle event type");
  }
  const listing = await database.listing.findUnique({
    where: { id: event.aggregateId },
    select: { id: true, status: true },
  });
  if (listing?.status !== "PUBLISHED") {
    await database.listingSearchDocument.deleteMany({ where: { listingId: event.aggregateId } });
  }
  await database.outboxEvent.updateMany({
    where: { id: event.id, status: "PROCESSING", attemptCount: claimedAttemptCount },
    data: { status: "PROCESSED", processedAt: new Date(), lastError: null },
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
        select: { id: true, attemptCount: true },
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
          await processListingOutboxEvent(this.database, event.id, claimedAttemptCount);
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
