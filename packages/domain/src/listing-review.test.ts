import { describe, expect, it } from "vitest";

import {
  ReviewRuleError,
  assertListingReviewTransition,
  assertReviewCaseTransition,
  isReviewerEligible,
  validateReviewDecision,
} from "./listing-review.js";

const approvalReason = {
  code: "REVIEW_CHECKLIST_COMPLETED",
  outcome: "APPROVED" as const,
  active: true,
  internalNoteRequired: false,
  titleEn: "Publication checklist completed",
  titleBn: "প্রকাশনার যাচাইতালিকা সম্পন্ন",
  explanationEn: "The listing passed the publication review checklist.",
  explanationBn: "লিস্টিংটি প্রকাশনার পর্যালোচনা যাচাইতালিকা সম্পন্ন করেছে।",
};

describe("listing review state machines", () => {
  it.each([
    ["SELLER", "DRAFT", "SUBMITTED"],
    ["SELLER", "NEEDS_REVISION", "NEEDS_REVISION"],
    ["SELLER", "NEEDS_REVISION", "SUBMITTED"],
    ["REVIEWER", "SUBMITTED", "IN_REVIEW"],
    ["REVIEWER", "IN_REVIEW", "NEEDS_REVISION"],
    ["REVIEWER", "IN_REVIEW", "REJECTED"],
    ["REVIEWER", "IN_REVIEW", "PUBLISHED"],
  ] as const)("allows %s to transition %s to %s", (actor, from, to) => {
    expect(() => assertListingReviewTransition(actor, from, to)).not.toThrow();
  });

  it.each([
    ["SELLER", "DRAFT", "PUBLISHED"],
    ["SELLER", "SUBMITTED", "PUBLISHED"],
    ["SELLER", "IN_REVIEW", "NEEDS_REVISION"],
    ["REVIEWER", "SUBMITTED", "PUBLISHED"],
    ["REVIEWER", "NEEDS_REVISION", "PUBLISHED"],
  ] as const)("rejects %s transition %s to %s", (actor, from, to) => {
    expect(() => assertListingReviewTransition(actor, from, to)).toThrow(ReviewRuleError);
  });

  it.each([
    ["QUEUED", "CLAIMED"],
    ["CLAIMED", "QUEUED"],
    ["CLAIMED", "IN_REVIEW"],
    ["IN_REVIEW", "NEEDS_REVISION"],
    ["IN_REVIEW", "APPROVED"],
    ["IN_REVIEW", "REJECTED"],
  ] as const)("allows review case transition %s to %s", (from, to) => {
    expect(() => assertReviewCaseTransition(from, to)).not.toThrow();
  });

  it.each([
    ["QUEUED", "IN_REVIEW"],
    ["CLAIMED", "APPROVED"],
    ["APPROVED", "IN_REVIEW"],
    ["NEEDS_REVISION", "QUEUED"],
  ] as const)("rejects review case transition %s to %s", (from, to) => {
    expect(() => assertReviewCaseTransition(from, to)).toThrow(ReviewRuleError);
  });
});

describe("governed listing review decisions", () => {
  it("derives bilingual user notices from the active governed reason", () => {
    expect(
      validateReviewDecision(approvalReason, {
        decisionType: "APPROVED",
        internalNote: "  checklist completed without a trust claim  ",
      }),
    ).toEqual({
      reasonCode: "REVIEW_CHECKLIST_COMPLETED",
      noticeEn: {
        title: approvalReason.titleEn,
        explanation: approvalReason.explanationEn,
      },
      noticeBn: {
        title: approvalReason.titleBn,
        explanation: approvalReason.explanationBn,
      },
      internalNote: "checklist completed without a trust claim",
    });
  });

  it("rejects a reason whose governed outcome does not match the decision", () => {
    expect(() =>
      validateReviewDecision(approvalReason, {
        decisionType: "REJECTED",
        internalNote: null,
      }),
    ).toThrowError(expect.objectContaining({ code: "review.reason_outcome_mismatch" }));
  });

  it("rejects an inactive reason definition", () => {
    expect(() =>
      validateReviewDecision(
        { ...approvalReason, active: false },
        { decisionType: "APPROVED", internalNote: null },
      ),
    ).toThrowError(expect.objectContaining({ code: "review.reason_inactive" }));
  });

  it("requires a restricted note only when the definition requires it", () => {
    expect(() =>
      validateReviewDecision(
        { ...approvalReason, internalNoteRequired: true },
        { decisionType: "APPROVED", internalNote: "   " },
      ),
    ).toThrowError(expect.objectContaining({ code: "review.internal_note_required" }));
  });
});

describe("reviewer eligibility", () => {
  it("denies review of an individually owned listing by the same account", () => {
    expect(
      isReviewerEligible({
        reviewerUserId: "user-1",
        ownerUserId: "user-1",
        ownerOrganizationId: null,
        reviewerOrganizationMembershipIds: [],
      }),
    ).toBe(false);
  });

  it("denies review of an organization listing where the reviewer has membership", () => {
    expect(
      isReviewerEligible({
        reviewerUserId: "reviewer-1",
        ownerUserId: null,
        ownerOrganizationId: "org-1",
        reviewerOrganizationMembershipIds: ["org-1"],
      }),
    ).toBe(false);
  });

  it("allows an unrelated reviewer", () => {
    expect(
      isReviewerEligible({
        reviewerUserId: "reviewer-1",
        ownerUserId: "seller-1",
        ownerOrganizationId: null,
        reviewerOrganizationMembershipIds: [],
      }),
    ).toBe(true);
  });
});
