import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import type { Job } from "bullmq";

import { WorkerDatabaseService } from "./worker-database.service.js";

export interface ListingProjectionJob {
  listingId: string;
  listingVersion: number;
}

@Processor("listing-search-projection", { concurrency: 4 })
export class SearchProjectionProcessor extends WorkerHost {
  constructor(@Inject(WorkerDatabaseService) private readonly database: WorkerDatabaseService) {
    super();
  }

  async process(job: Job<ListingProjectionJob>): Promise<{ accepted: true; jobId: string }> {
    const listing = await this.database.listing.findUnique({
      where: { id: job.data.listingId },
      select: { status: true },
    });
    if (listing?.status !== "PUBLISHED") {
      await this.database.listingSearchDocument.deleteMany({
        where: { listingId: job.data.listingId },
      });
    }
    return { accepted: true, jobId: job.id ?? "unassigned" };
  }
}
