import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const fixtureAt = new Date("2026-07-20T12:00:00.000Z");
const listingId = "upgrade-existing-user-listing";

async function main(): Promise<void> {
  const reason = await prisma.listingReviewReasonDefinition.findFirstOrThrow({
    where: { outcome: "NEEDS_REVISION", active: true },
    orderBy: { version: "desc" },
  });
  await prisma.$transaction(async (transaction) => {
    await transaction.listing.create({
      data: {
        id: listingId,
        slug: "upgrade-existing-user-listing",
        version: 3,
        titleEn: "Existing upgrade fixture listing",
        titleBn: "",
        descriptionEn: "Synthetic pre-Slice 4 listing retained for upgrade verification.",
        descriptionBn: "",
        categoryId: "cat-property-rent",
        categoryVersionId: "catver-property-rent-v1",
        status: "NEEDS_REVISION",
        mode: "RENT",
        priceAmountMinor: 2_500_000n,
        currency: "BDT",
        pricePeriod: "MONTH",
        publicLocationId: null,
        publicLocationEn: "",
        publicLocationBn: "",
        publicAttributes: {},
        sellerType: "INDIVIDUAL",
        freshnessAt: fixtureAt,
        publishedAt: null,
        expiresAt: null,
        imagePath: "/demo/upgrade-fixture.svg",
        testDataClass: "DEMONSTRATION",
        origin: "USER_CREATED",
        ownerUserId: "demo-account-seller",
        createdByUserId: "demo-account-seller",
        createdAt: fixtureAt,
        updatedAt: fixtureAt,
      },
    });
    const snapshot = {
      listingId,
      titleEn: "Existing upgrade fixture listing",
      categoryId: "cat-property-rent",
      categoryVersionId: "catver-property-rent-v1",
      status: "SUBMITTED",
      testDataLabel: "Demonstration data",
    };
    await transaction.listingVersion.createMany({
      data: [
        {
          id: "upgrade-existing-version-1",
          listingId,
          version: 1,
          kind: "DRAFT_SAVE",
          categoryVersionId: "catver-property-rent-v1",
          snapshot,
          createdByUserId: "demo-account-seller",
          createdAt: fixtureAt,
        },
        {
          id: "upgrade-existing-version-2",
          listingId,
          version: 2,
          kind: "SUBMISSION",
          categoryVersionId: "catver-property-rent-v1",
          snapshot,
          createdByUserId: "demo-account-seller",
          createdAt: fixtureAt,
        },
        {
          id: "upgrade-existing-version-3",
          listingId,
          version: 3,
          kind: "REVIEW_REJECTION",
          categoryVersionId: "catver-property-rent-v1",
          snapshot: { ...snapshot, status: "NEEDS_REVISION" },
          createdByUserId: "demo-account-listing-reviewer",
          createdAt: fixtureAt,
        },
      ],
    });
    await transaction.listingReviewCase.create({
      data: {
        id: "upgrade-existing-review-case",
        listingId,
        submissionVersionId: "upgrade-existing-version-2",
        cycleNumber: 1,
        status: "NEEDS_REVISION",
        assignedReviewerId: "demo-account-listing-reviewer",
        claimedAt: fixtureAt,
        startedAt: fixtureAt,
        completedAt: fixtureAt,
        version: 4,
        createdAt: fixtureAt,
        updatedAt: fixtureAt,
      },
    });
    await transaction.listingReviewDecision.create({
      data: {
        id: "upgrade-existing-review-decision",
        listingId,
        caseId: "upgrade-existing-review-case",
        reviewedSubmissionVersionId: "upgrade-existing-version-2",
        decisionType: "NEEDS_REVISION",
        reasonDefinitionId: reason.id,
        reviewerId: "demo-account-listing-reviewer",
        userNoticeTitleEn: "Revision requested",
        userNoticeTitleBn: "",
        userNoticeExplanationEn: "Synthetic pre-upgrade review history.",
        userNoticeExplanationBn: "",
        internalNote: "Synthetic upgrade fixture only.",
        decidedAt: fixtureAt,
        policyVersion: "upgrade-fixture-v1",
        resultingListingVersionId: "upgrade-existing-version-3",
        createdAt: fixtureAt,
      },
    });
  });

  const summary = {
    accounts: await prisma.userAccount.count(),
    organizations: await prisma.organization.count(),
    publishedListings: await prisma.listing.count({ where: { status: "PUBLISHED" } }),
    searchDocuments: await prisma.listingSearchDocument.count(),
    reviewedListings: await prisma.listingReviewDecision.count(),
    revisionVersions: await prisma.listingVersion.count({ where: { kind: "REVIEW_REJECTION" } }),
  };
  console.log(JSON.stringify(summary));
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
