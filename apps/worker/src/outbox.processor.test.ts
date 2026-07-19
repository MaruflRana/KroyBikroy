import { describe, expect, it, vi } from "vitest";

import { processListingOutboxEvent } from "./outbox.processor.js";

describe("listing lifecycle outbox processing", () => {
  it.each(["DRAFT", "SUBMITTED"])(
    "removes any public projection when the authoritative status is %s",
    async (status) => {
      const database = {
        outboxEvent: {
          findUnique: vi.fn().mockResolvedValue({
            id: "event-1",
            eventType: "LISTING_SUBMITTED",
            aggregateId: "listing-1",
            status: "PROCESSING",
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        listing: { findUnique: vi.fn().mockResolvedValue({ id: "listing-1", status }) },
        listingSearchDocument: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      };

      await processListingOutboxEvent(database, "event-1");

      expect(database.listingSearchDocument.deleteMany).toHaveBeenCalledWith({
        where: { listingId: "listing-1" },
      });
      expect(database.outboxEvent.update).toHaveBeenCalledWith({
        where: { id: "event-1" },
        data: expect.objectContaining({ status: "PROCESSED", processedAt: expect.any(Date) }),
      });
    },
  );

  it("is idempotent after an event is processed", async () => {
    const database = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: "event-1",
          eventType: "LISTING_SUBMITTED",
          aggregateId: "listing-1",
          status: "PROCESSED",
        }),
        update: vi.fn(),
      },
      listing: { findUnique: vi.fn() },
      listingSearchDocument: { deleteMany: vi.fn() },
    };

    await processListingOutboxEvent(database, "event-1");

    expect(database.listing.findUnique).not.toHaveBeenCalled();
    expect(database.outboxEvent.update).not.toHaveBeenCalled();
  });
});
