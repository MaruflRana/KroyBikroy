import "dotenv/config";

import { Prisma, PrismaClient } from "@prisma/client";

import { categorySeeds, EFFECTIVE_AT, listingSeeds, locationSeeds } from "./seed-data.js";

const prisma = new PrismaClient();

function assertSafeSeedEnvironment(): void {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (process.env.NODE_ENV === "production" || /production|prod-db/iu.test(databaseUrl)) {
    throw new Error("Synthetic reset seed is disabled for production environments.");
  }
}

async function resetSeedOwnedData(): Promise<void> {
  await prisma.$transaction([
    prisma.listingSearchDocument.deleteMany(),
    prisma.listing.deleteMany(),
    prisma.categoryFilterDefinition.deleteMany(),
    prisma.categoryAlias.deleteMany(),
    prisma.categoryVersion.deleteMany(),
    prisma.category.deleteMany(),
    prisma.locationAlias.deleteMany(),
    prisma.locationNode.deleteMany(),
  ]);
}

async function seedCategories(): Promise<void> {
  for (const category of categorySeeds) {
    await prisma.category.create({
      data: {
        id: category.id,
        slug: category.slug,
        active: true,
        effectiveAt: EFFECTIVE_AT,
        activationVersion: 1,
        aliases: {
          create: category.aliases,
        },
        versions: {
          create: {
            id: category.versionId,
            version: 1,
            labelEn: category.labelEn,
            labelBn: category.labelBn,
            descriptionEn: category.descriptionEn,
            descriptionBn: category.descriptionBn,
            supportedModes: category.supportedModes,
            riskTier: category.riskTier,
            publicAttributeSchema: category.publicAttributeSchema,
            active: true,
            effectiveAt: EFFECTIVE_AT,
            filters: {
              create: category.filters.map((filter) => ({
                id: filter.id,
                fieldId: filter.fieldId,
                labelEn: filter.labelEn,
                labelBn: filter.labelBn,
                type: filter.type,
                allowedValues:
                  filter.allowedValues === undefined
                    ? Prisma.JsonNull
                    : (filter.allowedValues satisfies Prisma.InputJsonValue),
                active: true,
                sortOrder: filter.sortOrder,
              })),
            },
          },
        },
      },
    });
  }
}

async function seedLocations(): Promise<void> {
  for (const location of locationSeeds) {
    await prisma.locationNode.create({
      data: {
        id: location.id,
        parentId: location.parentId,
        type: location.type,
        canonicalNameEn: location.canonicalNameEn,
        canonicalNameBn: location.canonicalNameBn,
        slug: location.slug,
        active: true,
        effectiveAt: EFFECTIVE_AT,
        activationVersion: 1,
        aliases: { create: location.aliases },
      },
    });
  }
}

async function seedListings(): Promise<void> {
  for (const listing of listingSeeds) {
    await prisma.listing.create({
      data: {
        id: listing.id,
        slug: listing.slug,
        version: 1,
        titleEn: listing.titleEn,
        titleBn: listing.titleBn,
        descriptionEn: listing.descriptionEn,
        descriptionBn: listing.descriptionBn,
        categoryId: listing.categoryId,
        categoryVersionId: listing.categoryVersionId,
        status: listing.status,
        priceAmountMinor: listing.priceAmountMinor,
        currency: "BDT",
        pricePeriod: listing.pricePeriod,
        publicLocationId: listing.publicLocationId,
        publicLocationEn: listing.publicLocationEn,
        publicLocationBn: listing.publicLocationBn,
        publicAttributes: listing.publicAttributes,
        sellerType: listing.sellerType,
        freshnessAt: listing.freshnessAt,
        publishedAt: listing.publishedAt,
        imagePath: listing.imagePath,
        testDataClass: "DEMONSTRATION",
        searchDocument: {
          create: {
            listingVersion: 1,
            categoryId: listing.categoryId,
            categoryVersionId: listing.categoryVersionId,
            canonicalLocationIds: listing.canonicalLocationIds,
            titleEn: listing.titleEn,
            titleBn: listing.titleBn,
            normalizedTerms: listing.normalizedTerms,
            publicAttributes: listing.publicAttributes,
            priceAmountMinor: listing.priceAmountMinor,
            currency: "BDT",
            pricePeriod: listing.pricePeriod,
            sellerType: listing.sellerType,
            freshnessAt: listing.freshnessAt,
            publicationState: listing.status,
            activationVersion: 1,
            testDataClass: "DEMONSTRATION",
          },
        },
      },
    });
  }
}

async function main(): Promise<void> {
  assertSafeSeedEnvironment();
  await resetSeedOwnedData();
  await seedCategories();
  await seedLocations();
  await seedListings();

  console.log(
    `Seeded ${categorySeeds.length} categories, ${locationSeeds.length} locations, and ${listingSeeds.length} listings — Demonstration data.`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
