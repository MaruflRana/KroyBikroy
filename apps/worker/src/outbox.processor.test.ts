import { describe, expect, it, vi } from "vitest";

import { OutboxProcessor, processListingOutboxEvent } from "./outbox.processor.js";

function transactional<T extends object>(transaction: T) {
  return {
    ...transaction,
    $transaction: vi.fn((operation: (database: T) => Promise<unknown>) => operation(transaction)),
  };
}

describe("listing lifecycle outbox processing", () => {
  it.each(["DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_REVISION", "REJECTED"])(
    "removes any public projection when the authoritative status is %s",
    async (status) => {
      const transaction = {
        outboxEvent: {
          findUnique: vi.fn().mockResolvedValue({
            id: "event-1",
            eventType: "LISTING_SUBMITTED",
            aggregateId: "listing-1",
            listingId: "listing-1",
            payload: {},
            status: "PROCESSING",
            attemptCount: 1,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        listing: { findUnique: vi.fn().mockResolvedValue({ id: "listing-1", status }) },
        listingSearchDocument: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        auditEvent: { create: vi.fn() },
      };
      const database = transactional(transaction);

      await processListingOutboxEvent(database as never, "event-1", 1);

      expect(transaction.listingSearchDocument.deleteMany).toHaveBeenCalledWith({
        where: { listingId: "listing-1" },
      });
      expect(transaction.outboxEvent.updateMany).toHaveBeenCalledWith({
        where: { id: "event-1", status: "PROCESSING", attemptCount: 1 },
        data: expect.objectContaining({ status: "PROCESSED", processedAt: expect.any(Date) }),
      });
    },
  );

  it("does not let a stale cleanup event remove a current published projection", async () => {
    const transaction = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: "event-stale-submission",
          eventType: "listing.submitted.v1",
          aggregateId: "submission-version-1",
          listingId: "listing-1",
          payload: { listingVersion: 3 },
          status: "PROCESSING",
          attemptCount: 1,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      listing: { findUnique: vi.fn().mockResolvedValue({ id: "listing-1", status: "PUBLISHED" }) },
      listingSearchDocument: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      auditEvent: { create: vi.fn() },
    };
    const database = transactional(transaction);

    await processListingOutboxEvent(database as never, "event-stale-submission", 1);

    expect(transaction.listingSearchDocument.deleteMany).not.toHaveBeenCalled();
    expect(transaction.auditEvent.create).not.toHaveBeenCalled();
    expect(transaction.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-stale-submission", status: "PROCESSING", attemptCount: 1 },
      data: expect.objectContaining({ status: "PROCESSED", processedAt: expect.any(Date) }),
    });
  });

  it("does not let an older publication event remove a newer published projection", async () => {
    const transaction = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: "event-old-publication",
          eventType: "listing.published.v1",
          aggregateId: "approval-version-4",
          listingId: "listing-1",
          payload: {
            decisionId: "decision-1",
            listingVersion: 4,
            reviewedSubmissionVersionId: "submission-version-3",
            resultingListingVersionId: "approval-version-4",
          },
          status: "PROCESSING",
          attemptCount: 1,
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      listing: {
        findUnique: vi.fn().mockResolvedValue({
          id: "listing-1",
          status: "PUBLISHED",
          version: 6,
          category: { active: true },
          categoryVersion: { active: true },
          publicLocation: { active: true },
        }),
      },
      listingReviewDecision: {
        findUnique: vi.fn().mockResolvedValue({
          id: "decision-1",
          decisionType: "APPROVED",
          reviewedSubmissionVersionId: "submission-version-3",
          resultingListingVersionId: "approval-version-4",
          reviewedSubmissionVersion: { listingId: "listing-1", snapshot: {} },
        }),
      },
      listingSearchDocument: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        upsert: vi.fn(),
      },
      auditEvent: { create: vi.fn() },
    };
    const database = transactional(transaction);

    await processListingOutboxEvent(database as never, "event-old-publication", 1);

    expect(transaction.listingSearchDocument.deleteMany).not.toHaveBeenCalled();
    expect(transaction.listingSearchDocument.upsert).not.toHaveBeenCalled();
    expect(transaction.auditEvent.create).not.toHaveBeenCalled();
    expect(transaction.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: "event-old-publication", status: "PROCESSING", attemptCount: 1 },
      data: expect.objectContaining({ status: "PROCESSED", processedAt: expect.any(Date) }),
    });
  });

  it("is idempotent after an event is processed", async () => {
    const transaction = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: "event-1",
          eventType: "LISTING_SUBMITTED",
          aggregateId: "listing-1",
          listingId: "listing-1",
          payload: {},
          status: "PROCESSED",
          attemptCount: 1,
        }),
        updateMany: vi.fn(),
      },
      listing: { findUnique: vi.fn() },
      listingSearchDocument: { deleteMany: vi.fn() },
    };
    const database = transactional(transaction);

    await processListingOutboxEvent(database as never, "event-1", 1);

    expect(transaction.listing.findUnique).not.toHaveBeenCalled();
    expect(transaction.outboxEvent.updateMany).not.toHaveBeenCalled();
  });

  it("does not let a stale lease complete after another worker reclaims the event", async () => {
    const transaction = {
      outboxEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: "event-1",
          eventType: "LISTING_SUBMITTED",
          aggregateId: "listing-1",
          listingId: "listing-1",
          payload: {},
          status: "PROCESSING",
          attemptCount: 2,
        }),
        updateMany: vi.fn(),
      },
      listing: { findUnique: vi.fn() },
      listingSearchDocument: { deleteMany: vi.fn() },
    };
    const database = transactional(transaction);

    await processListingOutboxEvent(database as never, "event-1", 1);

    expect(transaction.listing.findUnique).not.toHaveBeenCalled();
    expect(transaction.listingSearchDocument.deleteMany).not.toHaveBeenCalled();
    expect(transaction.outboxEvent.updateMany).not.toHaveBeenCalled();
  });

  it("rechecks retry availability in the atomic claim predicate", async () => {
    const database = {
      outboxEvent: {
        findMany: vi.fn().mockResolvedValue([{ id: "event-1", attemptCount: 2 }]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };

    await new OutboxProcessor(database as never).drain();

    expect(database.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: {
        id: "event-1",
        attemptCount: 2,
        OR: [
          {
            status: { in: ["PENDING", "FAILED"] },
            availableAt: { lte: expect.any(Date) },
          },
          { status: "PROCESSING", updatedAt: { lte: expect.any(Date) } },
        ],
      },
      data: { status: "PROCESSING", attemptCount: { increment: 1 } },
    });
  });

  it("does not process a retry claimed from a stale candidate snapshot", async () => {
    const database = {
      outboxEvent: {
        findMany: vi.fn().mockResolvedValue([{ id: "event-1", attemptCount: 0 }]),
        updateMany: vi
          .fn()
          .mockImplementation((input: { where: { attemptCount?: number } }) =>
            Promise.resolve({ count: input.where.attemptCount === 0 ? 0 : 1 }),
          ),
        findUnique: vi.fn(),
      },
    };

    await new OutboxProcessor(database as never).drain();

    expect(database.outboxEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ attemptCount: 0 }) }),
    );
    expect(database.outboxEvent.findUnique).not.toHaveBeenCalled();
  });

  it("allows only one worker to process a shared claim", async () => {
    let claimed = false;
    const transaction = {
      outboxEvent: {
        findMany: vi.fn().mockResolvedValue([{ id: "event-1", attemptCount: 0 }]),
        updateMany: vi.fn().mockImplementation((input: { data: { status: string } }) => {
          if (input.data.status !== "PROCESSING") return Promise.resolve({ count: 1 });
          if (claimed) return Promise.resolve({ count: 0 });
          claimed = true;
          return Promise.resolve({ count: 1 });
        }),
        findUnique: vi.fn().mockResolvedValue({
          id: "event-1",
          eventType: "LISTING_SUBMITTED",
          aggregateId: "listing-1",
          listingId: "listing-1",
          payload: {},
          status: "PROCESSING",
          attemptCount: 1,
        }),
      },
      listing: { findUnique: vi.fn().mockResolvedValue({ id: "listing-1", status: "SUBMITTED" }) },
      listingSearchDocument: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      auditEvent: { create: vi.fn() },
    };
    const database = transactional(transaction);

    await Promise.all([
      new OutboxProcessor(database as never).drain(),
      new OutboxProcessor(database as never).drain(),
    ]);

    expect(database.listing.findUnique).toHaveBeenCalledOnce();
    expect(database.outboxEvent.updateMany).toHaveBeenCalledTimes(3);
  });

  it("retains safe retry state after processing fails", async () => {
    const before = Date.now();
    const database = {
      outboxEvent: {
        findMany: vi.fn().mockResolvedValue([{ id: "event-1", attemptCount: 0 }]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUnique: vi.fn().mockRejectedValue(new TypeError("private payload must not be stored")),
      },
    };

    await new OutboxProcessor(database as never).drain();

    expect(database.outboxEvent.updateMany).toHaveBeenLastCalledWith({
      where: { id: "event-1", status: "PROCESSING", attemptCount: 1 },
      data: {
        status: "FAILED",
        availableAt: expect.any(Date),
        lastError: "TypeError",
      },
    });
    const update = database.outboxEvent.updateMany.mock.calls.at(-1)?.[0] as {
      data: { availableAt: Date; lastError: string };
    };
    expect(update.data.availableAt.getTime()).toBeGreaterThan(before);
    expect(update.data.lastError).not.toContain("private payload");
  });
});
