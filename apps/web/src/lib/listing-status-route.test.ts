import { describe, expect, it } from "vitest";

import { listingStatusRoute } from "./listing-status-route";

describe("listing status routing", () => {
  it("routes editable, submitted, and non-editable lifecycle states without loops", () => {
    const listingId = "listing-123";

    expect(listingStatusRoute(listingId, "en", "DRAFT")).toBe("/post/listing-123?lang=en");
    expect(listingStatusRoute(listingId, "bn", "NEEDS_REVISION")).toBe("/post/listing-123?lang=bn");
    expect(listingStatusRoute(listingId, "en", "SUBMITTED")).toBe(
      "/post/listing-123/submitted?lang=en",
    );
    for (const status of ["IN_REVIEW", "REJECTED", "PUBLISHED"] as const) {
      expect(listingStatusRoute(listingId, "bn", status)).toBe(
        "/seller/listings/listing-123?lang=bn",
      );
    }
  });
});
