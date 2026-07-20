import type { ListingReviewCaseStatus } from "@prisma/client";

export class ReviewQueueCursorError extends Error {
  constructor(readonly code: "review.cursor_invalid" | "review.cursor_filter_mismatch") {
    super(code);
    this.name = "ReviewQueueCursorError";
  }
}

interface CursorPosition {
  createdAt: Date;
  id: string;
  status: ListingReviewCaseStatus | null;
}

export function encodeReviewQueueCursor(position: CursorPosition): string {
  return Buffer.from(
    JSON.stringify({
      v: 1,
      createdAt: position.createdAt.toISOString(),
      id: position.id,
      status: position.status,
    }),
    "utf8",
  ).toString("base64url");
}

export function decodeReviewQueueCursor(
  value: string,
  expectedStatus: ListingReviewCaseStatus | null,
): { createdAt: Date; id: string } {
  try {
    if (!value || value.length > 2_048 || !/^[A-Za-z0-9_-]+$/u.test(value)) {
      throw new Error("shape");
    }
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) throw new Error("canonical encoding");
    const parsed: unknown = JSON.parse(decoded.toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("payload");
    }
    const payload = parsed as Record<string, unknown>;
    if (
      Object.keys(payload).sort().join(",") !== "createdAt,id,status,v" ||
      payload.v !== 1 ||
      typeof payload.createdAt !== "string" ||
      typeof payload.id !== "string" ||
      payload.id.length === 0 ||
      payload.id.length > 200 ||
      !(payload.status === null || typeof payload.status === "string")
    ) {
      throw new Error("fields");
    }
    if (payload.status !== expectedStatus) {
      throw new ReviewQueueCursorError("review.cursor_filter_mismatch");
    }
    const createdAt = new Date(payload.createdAt);
    if (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== payload.createdAt) {
      throw new Error("date");
    }
    return { createdAt, id: payload.id };
  } catch (error) {
    if (error instanceof ReviewQueueCursorError) throw error;
    throw new ReviewQueueCursorError("review.cursor_invalid");
  }
}
