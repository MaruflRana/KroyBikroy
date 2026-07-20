import { describe, expect, it, vi } from "vitest";

import { SellerReviewHistoryService } from "../reviews/seller-review-history.service.js";
import { draftInclude } from "./listing-draft.mapper.js";

const sellerDecisionSelect = {
  decisionType: true,
  userNoticeTitleEn: true,
  userNoticeTitleBn: true,
  userNoticeExplanationEn: true,
  userNoticeExplanationBn: true,
  decidedAt: true,
  reasonDefinition: { select: { code: true } },
};

describe("seller listing query boundaries", () => {
  it("does not load restricted decision fields while mapping a seller listing", () => {
    expect(draftInclude.reviewCases.include.decision).toEqual({
      select: sellerDecisionSelect,
    });
  });

  it("selects only seller-visible review history fields", async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: "listing-test-seller-history",
      status: "REJECTED",
      reviewCases: [
        {
          cycleNumber: 1,
          createdAt: new Date("2026-07-20T00:00:00.000Z"),
          status: "COMPLETED",
          startedAt: new Date("2026-07-20T00:01:00.000Z"),
          completedAt: new Date("2026-07-20T00:02:00.000Z"),
          decision: {
            decisionType: "REJECTED",
            userNoticeTitleEn: "Synthetic title",
            userNoticeTitleBn: "Synthetic Bangla title",
            userNoticeExplanationEn: "Synthetic explanation",
            userNoticeExplanationBn: "Synthetic Bangla explanation",
            decidedAt: new Date("2026-07-20T00:02:00.000Z"),
            reasonDefinition: { code: "PROHIBITED_ITEM" },
          },
        },
      ],
    });
    const service = new SellerReviewHistoryService({ listing: { findFirst } } as never);

    await service.get("user-test-seller-history", "listing-test-seller-history");

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          id: true,
          status: true,
          reviewCases: {
            orderBy: { cycleNumber: "asc" },
            select: {
              cycleNumber: true,
              createdAt: true,
              status: true,
              startedAt: true,
              completedAt: true,
              decision: { select: sellerDecisionSelect },
            },
          },
        },
      }),
    );
  });
});
