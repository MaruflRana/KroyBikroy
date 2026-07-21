import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main(): Promise<void> {
  const listing = await prisma.listing.findUniqueOrThrow({
    where: { id: "upgrade-existing-user-listing" },
    include: { versions: { orderBy: { version: "asc" } }, reviewDecisions: true },
  });
  assert(listing.status === "NEEDS_REVISION", "Pre-upgrade listing status was not preserved.");
  assert(listing.ownerUserId === "demo-account-seller", "Pre-upgrade owner was not preserved.");
  assert(listing.versions.length === 3, "Pre-upgrade saved/submitted/revision versions changed.");
  assert(
    listing.versions.map(({ kind }) => kind).join(",") === "DRAFT_SAVE,SUBMISSION,REVIEW_REJECTION",
    "Pre-upgrade version history changed.",
  );
  assert(listing.reviewDecisions.length === 1, "Pre-upgrade review decision was not preserved.");
  assert(
    (await prisma.listing.count({ where: { origin: "SEEDED", status: "PUBLISHED" } })) === 8,
    "The eight seeded public listings were not preserved.",
  );
  assert(
    (await prisma.listingSearchDocument.count({
      where: { listing: { origin: "SEEDED", status: "PUBLISHED" } },
    })) === 8,
    "The eight seeded public projections were not preserved.",
  );
  assert(
    (await prisma.seededListingSellerContext.count()) === 8,
    "Seeded listing seller bindings are incomplete.",
  );
  assert(
    (await prisma.categoryInteractionPolicy.count({ where: { active: true } })) >= 4,
    "Category-version interaction policy fixtures are incomplete.",
  );
  assert(
    (await prisma.savedListing.count({ where: { id: "demo-saved-listing-mobile" } })) === 1,
    "Saved-listing fixture is missing after upgrade.",
  );
  assert(
    (await prisma.interactionRequest.count({
      where: { id: { startsWith: "demo-interaction" } },
    })) >= 2,
    "Contextual interaction fixtures are missing after upgrade.",
  );
  assert(
    (await prisma.requirementPost.count({ where: { id: { startsWith: "demo-requirement" } } })) >=
      2,
    "Requirement fixtures are missing after upgrade.",
  );
  assert(
    (await prisma.organization.count({ where: { id: "demo-organization-market" } })) === 1,
    "Pre-upgrade organization was not preserved.",
  );
  assert(
    (await prisma.userAccount.count({ where: { id: "demo-account-seller" } })) === 1,
    "Pre-upgrade account was not preserved.",
  );

  console.log(
    JSON.stringify({
      result: "PASS",
      preservedUserListing: listing.id,
      preservedVersions: listing.versions.length,
      seededPublicListings: 8,
      seededSellerBindings: 8,
    }),
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
