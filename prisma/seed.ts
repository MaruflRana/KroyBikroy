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
    prisma.outboxEvent.deleteMany(),
    prisma.idempotencyRecord.deleteMany(),
    prisma.listingVersion.deleteMany(),
    prisma.listing.deleteMany(),
    prisma.session.deleteMany(),
    prisma.phoneIdentity.deleteMany(),
    prisma.otpChallenge.deleteMany(),
    prisma.organizationMembership.deleteMany(),
    prisma.userAccount.updateMany({ data: { selectedOrganizationId: null } }),
    prisma.organization.deleteMany(),
    prisma.userAccount.deleteMany(),
    prisma.auditEvent.deleteMany(),
    prisma.categoryFilterDefinition.deleteMany(),
    prisma.categoryAlias.deleteMany(),
    prisma.categoryVersion.deleteMany(),
    prisma.category.deleteMany(),
    prisma.locationAlias.deleteMany(),
    prisma.locationNode.deleteMany(),
  ]);
}

const propertyRentLabelsBn: Record<string, string> = {
  propertyType: "সম্পত্তির ধরন",
  bedrooms: "শোবার ঘর",
  bathrooms: "বাথরুম",
  sizeSqft: "আয়তন (বর্গফুট)",
  furnished: "সাজানো",
};

function humanizeFieldId(fieldId: string): string {
  return fieldId
    .replace(/([a-z])([A-Z])/gu, "$1 $2")
    .replace(/^./u, (letter) => letter.toUpperCase());
}

function formalizeAttributeSchema(category: (typeof categorySeeds)[number]): Prisma.InputJsonValue {
  return {
    version: 1,
    fields: category.publicAttributeSchema.fields.map((field) => {
      const allowedValues =
        field.id === "propertyType"
          ? ["Apartment", "House"]
          : category.filters.find(
              (filter) => filter.fieldId === field.id && filter.type === "SELECT",
            )?.allowedValues;
      const labelEn = humanizeFieldId(field.id);
      const required =
        category.id === "cat-property-rent" &&
        ["propertyType", "bedrooms", "bathrooms", "sizeSqft"].includes(field.id);
      return {
        ...field,
        required,
        label: { en: labelEn, bn: propertyRentLabelsBn[field.id] ?? labelEn },
        ...(allowedValues ? { allowedValues } : {}),
        ...(field.type === "number" ? { minimum: 0, maximum: 1_000_000_000 } : {}),
      };
    }),
  };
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
            publicAttributeSchema: formalizeAttributeSchema(category),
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
    const mode =
      listing.categoryId === "cat-property-rent" || listing.categoryId === "cat-rental-item"
        ? "RENT"
        : listing.categoryId === "cat-local-service"
          ? "SERVICE"
          : listing.categoryId === "cat-job"
            ? "JOB"
            : "BUY";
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
        mode,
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

async function seedAcceptanceAccounts(): Promise<void> {
  await prisma.userAccount.createMany({
    data: [
      {
        id: "demo-account-individual",
        displayName: "Demonstration individual",
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL",
        onboardingCompletedAt: EFFECTIVE_AT,
      },
      {
        id: "demo-account-seller",
        displayName: "Demonstration seller",
        preferredLocale: "EN",
        accountPath: "INDIVIDUAL_SELLER",
        onboardingCompletedAt: EFFECTIVE_AT,
      },
      {
        id: "demo-account-professional",
        displayName: "Demonstration professional member",
        preferredLocale: "BN",
        accountPath: "PROFESSIONAL",
        onboardingCompletedAt: EFFECTIVE_AT,
      },
    ],
  });
  await prisma.organization.create({
    data: {
      id: "demo-organization-market",
      name: "Demonstration Market Organisation",
      slug: "demonstration-market-organisation",
      synthetic: true,
      memberships: {
        create: {
          id: "demo-membership-professional",
          userId: "demo-account-professional",
          role: "POSTER",
          status: "ACTIVE",
        },
      },
    },
  });
  await prisma.userAccount.update({
    where: { id: "demo-account-professional" },
    data: { selectedOrganizationId: "demo-organization-market" },
  });
}

async function main(): Promise<void> {
  assertSafeSeedEnvironment();
  await resetSeedOwnedData();
  await seedCategories();
  await seedLocations();
  await seedListings();
  await seedAcceptanceAccounts();

  console.log(
    `Seeded ${categorySeeds.length} categories, ${locationSeeds.length} locations, ${listingSeeds.length} listings, and 3 synthetic accounts — Demonstration data.`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
