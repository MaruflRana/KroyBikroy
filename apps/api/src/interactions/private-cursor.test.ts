import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decodePrivateCursor, encodePrivateCursor } from "./private-cursor.js";

const secret = randomBytes(32).toString("hex");

describe("signed private keyset cursor", () => {
  it("round trips an ordered key and filter context", () => {
    const cursor = encodePrivateCursor(
      { kind: "messages", scope: "conversation-1", sequence: "42", id: "message-42" },
      secret,
    );
    expect(cursor).not.toContain("message-42");
    expect(
      decodePrivateCursor(cursor, { kind: "messages", scope: "conversation-1" }, secret),
    ).toEqual({ sequence: "42", id: "message-42" });
  });

  it("rejects payload and signature tampering", () => {
    const cursor = encodePrivateCursor(
      { kind: "notifications", scope: "user-1", timestamp: "2026-07-21T00:00:00.000Z", id: "n1" },
      secret,
    );
    expect(() =>
      decodePrivateCursor(
        `${cursor.slice(0, -1)}x`,
        { kind: "notifications", scope: "user-1" },
        secret,
      ),
    ).toThrow(/cursor_invalid/u);
  });

  it("rejects a cursor replayed into another resource or feed", () => {
    const cursor = encodePrivateCursor(
      { kind: "messages", scope: "conversation-1", sequence: "2", id: "m2" },
      secret,
    );
    expect(() =>
      decodePrivateCursor(cursor, { kind: "messages", scope: "conversation-2" }, secret),
    ).toThrow(/cursor_invalid/u);
    expect(() => decodePrivateCursor(cursor, { kind: "leads", scope: "user-1" }, secret)).toThrow(
      /cursor_invalid/u,
    );
  });
});
