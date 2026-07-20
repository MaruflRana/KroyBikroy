import { PrismaClient } from "@prisma/client";

import { processListingOutboxEvent } from "../apps/worker/src/outbox.processor.js";

const listingId = process.argv[2];
if (!listingId) throw new Error("A listing ID is required.");

const prisma = new PrismaClient();
try {
  const event = await prisma.outboxEvent.findFirstOrThrow({
    where: {
      listingId,
      eventType: "listing.published.v1",
      status: { in: ["PENDING", "FAILED"] },
    },
    orderBy: { createdAt: "desc" },
  });
  const claimed = await prisma.outboxEvent.updateMany({
    where: {
      id: event.id,
      attemptCount: event.attemptCount,
      status: { in: ["PENDING", "FAILED"] },
    },
    data: { status: "PROCESSING", attemptCount: { increment: 1 } },
  });
  if (claimed.count !== 1) throw new Error("The publication event was claimed elsewhere.");
  await processListingOutboxEvent(prisma, event.id, event.attemptCount + 1);
} finally {
  await prisma.$disconnect();
}
