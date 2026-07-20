import { describe, expect, it } from "vitest";

import { decodeReviewQueueCursor, encodeReviewQueueCursor } from "./review-queue-cursor.js";

describe("review queue cursor codec", () => {
  it("round-trips a stable position and normalized status context", () => {
    const encoded = encodeReviewQueueCursor({
      createdAt: new Date("2026-07-20T12:00:00.000Z"),
      id: "case-z",
      status: "QUEUED",
    });

    expect(encoded).not.toMatch(/case-z|QUEUED|2026-07-20/u);
    expect(decodeReviewQueueCursor(encoded, "QUEUED")).toEqual({
      createdAt: new Date("2026-07-20T12:00:00.000Z"),
      id: "case-z",
    });
  });

  it("distinguishes malformed cursors from conflicting filter context", () => {
    const encoded = encodeReviewQueueCursor({
      createdAt: new Date("2026-07-20T12:00:00.000Z"),
      id: "case-z",
      status: null,
    });

    expect(() => decodeReviewQueueCursor("not-a-cursor", null)).toThrowError(
      expect.objectContaining({ code: "review.cursor_invalid" }),
    );
    expect(() => decodeReviewQueueCursor(encoded, "APPROVED")).toThrowError(
      expect.objectContaining({ code: "review.cursor_filter_mismatch" }),
    );
  });
});
