import { describe, expect, it } from "vitest";

import {
  listingReviewCaseStatuses,
  reviewDecisionTypes,
  sellerListingStatuses,
} from "./listing-review.js";

describe("listing review transport vocabulary", () => {
  it("exposes the complete seller lifecycle without adding later-slice states", () => {
    expect(sellerListingStatuses).toEqual([
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "REJECTED",
      "PUBLISHED",
    ]);
  });

  it("keeps review case states separate from listing states", () => {
    expect(listingReviewCaseStatuses).toEqual([
      "QUEUED",
      "CLAIMED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "APPROVED",
      "REJECTED",
      "CANCELLED",
    ]);
  });

  it("allows only governed terminal review outcomes", () => {
    expect(reviewDecisionTypes).toEqual(["NEEDS_REVISION", "REJECTED", "APPROVED"]);
    expect(reviewDecisionTypes).not.toContain("VERIFIED");
  });
});
