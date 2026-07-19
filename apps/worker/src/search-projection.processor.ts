import { Processor, WorkerHost } from "@nestjs/bullmq";
import type { Job } from "bullmq";

export interface ListingProjectionJob {
  listingId: string;
  listingVersion: number;
}

@Processor("listing-search-projection", { concurrency: 4 })
export class SearchProjectionProcessor extends WorkerHost {
  process(job: Job<ListingProjectionJob>): Promise<{ accepted: true; jobId: string }> {
    // The first slice establishes the durable queue boundary. Projection writes are added
    // with listing mutation workflows in a later authorised delivery slice.
    return Promise.resolve({ accepted: true, jobId: job.id ?? "unassigned" });
  }
}
