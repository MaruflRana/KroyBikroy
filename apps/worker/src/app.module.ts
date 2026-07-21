import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { config as loadEnvironment } from "dotenv";
import { fileURLToPath } from "node:url";

import { parseEnvironment, redisConnectionFromUrl } from "@kroybikroy/config";

import { SearchProjectionProcessor } from "./search-projection.processor.js";
import { RequirementExpiryProcessor } from "./interaction-notification.processor.js";
import { OutboxProcessor } from "./outbox.processor.js";
import { WorkerDatabaseService } from "./worker-database.service.js";

loadEnvironment({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: redisConnectionFromUrl(parseEnvironment(process.env).redisUrl),
        prefix: "kroybikroy",
      }),
    }),
    BullModule.registerQueue({
      name: "listing-search-projection",
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 1_000 },
        removeOnComplete: 500,
        removeOnFail: 1_000,
      },
    }),
  ],
  providers: [
    WorkerDatabaseService,
    OutboxProcessor,
    SearchProjectionProcessor,
    RequirementExpiryProcessor,
  ],
})
export class WorkerModule {}
