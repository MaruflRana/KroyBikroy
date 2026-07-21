import { describe, expect, it } from "vitest";

import {
  interactionRequestStates,
  interactionRequestTypes,
  notificationChannels,
  requirementStates,
  requirementVisibilities,
} from "./interactions.js";
import type { ConversationPageDto, NotificationPageDto, SavedListingDto } from "./interactions.js";

describe("Slice 4 transport vocabulary", () => {
  it("exposes only the governed request and requirement states", () => {
    expect(interactionRequestTypes).toEqual(["CONTACT", "VISIT", "INSPECTION", "RENTAL"]);
    expect(interactionRequestStates).toEqual([
      "REQUESTED",
      "PROPOSED",
      "ACCEPTED",
      "DECLINED",
      "CANCELLED",
      "EXPIRED",
    ]);
    expect(requirementStates).toEqual(["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "EXPIRED"]);
    expect(requirementVisibilities).toEqual(["PRIVATE", "MATCHING_SELLERS"]);
    expect(notificationChannels).toEqual(["IN_APP"]);
  });

  it("represents unavailable saves only as tombstones", () => {
    const saved = {
      id: "saved-1",
      listingId: "listing-1",
      savedAt: "2026-07-21T00:00:00.000Z",
      availability: "UNAVAILABLE",
      listing: null,
      testDataLabel: "Demonstration data",
    } satisfies SavedListingDto;
    expect(saved.listing).toBeNull();
    expect(saved).not.toHaveProperty("seller");
    expect(saved).not.toHaveProperty("listingStatus");
  });

  it("uses opaque page envelopes for private feeds", () => {
    const conversations = {
      items: [],
      nextCursor: null,
      hasMore: false,
      unreadCount: 0,
      testDataLabel: "Demonstration data",
    } satisfies ConversationPageDto;
    const notifications = {
      items: [],
      nextCursor: null,
      hasMore: false,
      unreadCount: 0,
      testDataLabel: "Demonstration data",
    } satisfies NotificationPageDto;
    expect(conversations.nextCursor).toBeNull();
    expect(notifications.unreadCount).toBe(0);
  });
});
