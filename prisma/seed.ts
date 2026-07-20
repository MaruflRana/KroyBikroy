import "dotenv/config";

import { Prisma, PrismaClient } from "@prisma/client";

import { categorySeeds, EFFECTIVE_AT, listingSeeds, locationSeeds } from "./seed-data.js";
import {
  interactionAccountSeeds,
  interactionPolicySeeds,
  seededOwnerFor,
} from "./interaction-seed-data.js";
import {
  operationalAccountSeeds,
  operationalRoleAssignmentSeeds,
  reviewReasonSeeds,
} from "./review-seed-data.js";

const prisma = new PrismaClient();

function assertSafeSeedEnvironment(): void {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (process.env.NODE_ENV === "production" || /production|prod-db/iu.test(databaseUrl)) {
    throw new Error("Synthetic fixture seeding is disabled for production environments.");
  }
}

const fieldLabelsBn: Record<string, string> = {
  propertyType: "সম্পত্তির ধরন",
  bedrooms: "শোবার ঘর",
  bathrooms: "বাথরুম",
  sizeSqft: "আয়তন (বর্গফুট)",
  furnished: "সাজানো",
  accidentDeclaration: "দুর্ঘটনার ঘোষণা",
  authority: "কর্তৃপক্ষ",
  availabilityNote: "প্রাপ্যতার তথ্য",
  boxAvailable: "বক্স আছে",
  brand: "ব্র্যান্ড",
  compensationBasis: "পারিশ্রমিকের ভিত্তি",
  condition: "অবস্থা",
  depositAmountMinor: "জামানতের পরিমাণ",
  employmentType: "চাকরির ধরন",
  facing: "মুখী",
  fuel: "জ্বালানি",
  itemType: "পণ্যের ধরন",
  make: "প্রস্তুতকারক",
  measurementUnit: "পরিমাপের একক",
  measurementValue: "পরিমাপ",
  mileageKm: "মাইলেজ (কিমি)",
  minimumRentalDays: "ন্যূনতম ভাড়ার দিন",
  model: "মডেল",
  noAdvanceFee: "অগ্রিম ফি নেই",
  pricingBasis: "মূল্যের ভিত্তি",
  repairHistory: "মেরামতের ইতিহাস",
  roadWidthFt: "রাস্তার প্রস্থ (ফুট)",
  serviceArea: "সেবার এলাকা",
  serviceType: "সেবার ধরন",
  transmission: "ট্রান্সমিশন",
  warranty: "ওয়ারেন্টি",
  workMode: "কাজের ধরন",
  year: "বছর",
};

const allowedValueLabelsBn: Record<string, string> = {
  Apartment: "অ্যাপার্টমেন্ট",
  House: "বাড়ি",
  katha: "কাঠা",
  decimal: "শতক",
  Samsung: "স্যামসাং",
  Apple: "অ্যাপল",
  Used: "ব্যবহৃত",
  New: "নতুন",
  Toyota: "টয়োটা",
  Honda: "হোন্ডা",
  "AC repair": "এসি মেরামত",
  Electrical: "বৈদ্যুতিক সেবা",
  "Full-time": "পূর্ণকালীন",
  "Part-time": "খণ্ডকালীন",
  Camera: "ক্যামেরা",
  Tool: "সরঞ্জাম",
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
        type: allowedValues ? "enum" : field.type,
        required,
        label: { en: labelEn, bn: fieldLabelsBn[field.id] ?? labelEn },
        ...(allowedValues ? { allowedValues } : {}),
        ...(allowedValues
          ? {
              allowedValueLabels: Object.fromEntries(
                allowedValues.map((value) => [
                  value,
                  { en: value, bn: allowedValueLabelsBn[value] ?? value },
                ]),
              ),
            }
          : {}),
        ...(field.type === "number" ? { minimum: 0, maximum: 1_000_000_000 } : {}),
        ...(field.type === "string" && !allowedValues ? { maxLength: 200 } : {}),
      };
    }),
  };
}

function governedVersionId(category: (typeof categorySeeds)[number]): string {
  return `${category.versionId}-governed-v2`;
}

function governedFilterId(filterId: string): string {
  return `${filterId}-governed-v2`;
}

async function seedCategories(): Promise<void> {
  for (const category of categorySeeds) {
    await prisma.category.upsert({
      where: { id: category.id },
      create: {
        id: category.id,
        slug: category.slug,
        active: true,
        effectiveAt: EFFECTIVE_AT,
        activationVersion: 1,
      },
      update: {
        slug: category.slug,
        active: true,
        effectiveAt: EFFECTIVE_AT,
        retiredAt: null,
        activationVersion: 1,
      },
    });
    for (const alias of category.aliases) {
      await prisma.categoryAlias.upsert({
        where: { id: alias.id },
        create: { ...alias, categoryId: category.id, active: true },
        update: { ...alias, categoryId: category.id, active: true },
      });
    }
    const commonVersionData = {
      categoryId: category.id,
      labelEn: category.labelEn,
      labelBn: category.labelBn,
      descriptionEn: category.descriptionEn,
      descriptionBn: category.descriptionBn,
      supportedModes: category.supportedModes,
      riskTier: category.riskTier,
      active: true,
      effectiveAt: EFFECTIVE_AT,
    };
    await prisma.categoryVersion.upsert({
      where: { id: category.versionId },
      create: {
        id: category.versionId,
        ...commonVersionData,
        version: 1,
        publicAttributeSchema: category.publicAttributeSchema as Prisma.InputJsonValue,
      },
      update: {},
    });
    const versionId = governedVersionId(category);
    await prisma.categoryVersion.upsert({
      where: { id: versionId },
      create: {
        id: versionId,
        ...commonVersionData,
        version: 2,
        publicAttributeSchema: formalizeAttributeSchema(category),
      },
      update: {},
    });
    for (const filter of category.filters) {
      const allowedValues =
        filter.allowedValues === undefined
          ? Prisma.JsonNull
          : (filter.allowedValues satisfies Prisma.InputJsonValue);
      const filterData = {
        fieldId: filter.fieldId,
        labelEn: filter.labelEn,
        labelBn: filter.labelBn,
        type: filter.type,
        allowedValues,
        active: true,
        sortOrder: filter.sortOrder,
      };
      await prisma.categoryFilterDefinition.upsert({
        where: { id: filter.id },
        create: { id: filter.id, ...filterData, categoryVersionId: category.versionId },
        update: {},
      });
      const versionedFilterId = governedFilterId(filter.id);
      await prisma.categoryFilterDefinition.upsert({
        where: { id: versionedFilterId },
        create: { id: versionedFilterId, ...filterData, categoryVersionId: versionId },
        update: {},
      });
    }
  }
}

async function seedLocations(): Promise<void> {
  for (const location of locationSeeds) {
    const locationData = {
      parentId: location.parentId,
      type: location.type,
      canonicalNameEn: location.canonicalNameEn,
      canonicalNameBn: location.canonicalNameBn,
      slug: location.slug,
      active: true,
      effectiveAt: EFFECTIVE_AT,
      retiredAt: null,
      activationVersion: 1,
    };
    await prisma.locationNode.upsert({
      where: { id: location.id },
      create: {
        id: location.id,
        ...locationData,
      },
      update: locationData,
    });
    for (const alias of location.aliases) {
      await prisma.locationAlias.upsert({
        where: { id: alias.id },
        create: { ...alias, targetLocationId: location.id, active: true },
        update: { ...alias, targetLocationId: location.id, active: true },
      });
    }
  }
}

async function seedListings(): Promise<void> {
  for (const listing of listingSeeds) {
    const category = categorySeeds.find(({ id }) => id === listing.categoryId);
    const mode = category?.supportedModes[0];
    if (!mode) throw new Error(`Seed listing ${listing.id} has no supported listing mode.`);
    const listingData = {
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
      testDataClass: "DEMONSTRATION" as const,
      origin: "SEEDED" as const,
    };
    await prisma.listing.upsert({
      where: { id: listing.id },
      create: {
        id: listing.id,
        ...listingData,
      },
      update: listingData,
    });
    const searchData = {
      listingVersion: 1,
      categoryId: listing.categoryId,
      categoryVersionId: listing.categoryVersionId,
      canonicalLocationIds: listing.canonicalLocationIds,
      slug: listing.slug,
      titleEn: listing.titleEn,
      titleBn: listing.titleBn,
      descriptionEn: listing.descriptionEn,
      descriptionBn: listing.descriptionBn,
      publicLocationId: listing.publicLocationId,
      publicLocationEn: listing.publicLocationEn,
      publicLocationBn: listing.publicLocationBn,
      imagePath: listing.imagePath,
      normalizedTerms: listing.normalizedTerms,
      publicAttributes: listing.publicAttributes,
      priceAmountMinor: listing.priceAmountMinor,
      currency: "BDT",
      pricePeriod: listing.pricePeriod,
      sellerType: listing.sellerType,
      freshnessAt: listing.freshnessAt,
      publishedAt: listing.publishedAt,
      publicationState: listing.status,
      activationVersion: 1,
      testDataClass: "DEMONSTRATION" as const,
    };
    await prisma.listingSearchDocument.upsert({
      where: { listingId: listing.id },
      create: { listingId: listing.id, ...searchData },
      update: searchData,
    });
  }
}

async function seedSeededListingSellerContexts(): Promise<void> {
  for (const listing of listingSeeds) {
    const owner = seededOwnerFor(listing.id);
    if (!owner) throw new Error(`Seed listing ${listing.id} has no seller compatibility context.`);
    await prisma.seededListingSellerContext.upsert({
      where: { listingId: listing.id },
      create: {
        listingId: listing.id,
        sellerUserId: owner.ownerUserId,
        sellerOrganizationId: owner.ownerOrganizationId,
        managedByUserId: owner.createdByUserId,
      },
      update: {},
    });
  }
}

async function seedAcceptanceAccounts(): Promise<void> {
  for (const account of interactionAccountSeeds) {
    await prisma.userAccount.upsert({
      where: { id: account.id },
      create: {
        id: account.id,
        displayName: account.displayName,
        preferredLocale: account.preferredLocale,
        accountPath: account.accountPath,
        onboardingCompletedAt: account.onboardingCompletedAt,
      },
      update: {
        displayName: account.displayName,
        preferredLocale: account.preferredLocale,
        accountPath: account.accountPath,
        onboardingCompletedAt: account.onboardingCompletedAt,
      },
    });
    await prisma.phoneIdentity.upsert({
      where: { id: account.phoneIdentityId },
      create: {
        id: account.phoneIdentityId,
        userId: account.id,
        phoneE164: account.syntheticPhoneE164,
        verifiedAt: EFFECTIVE_AT,
      },
      update: {},
    });
  }
  await prisma.organization.upsert({
    where: { id: "demo-organization-market" },
    create: {
      id: "demo-organization-market",
      name: "Demonstration Market Organisation",
      slug: "demonstration-market-organisation",
      synthetic: true,
    },
    update: {
      name: "Demonstration Market Organisation",
      slug: "demonstration-market-organisation",
      synthetic: true,
    },
  });
  await prisma.organizationMembership.upsert({
    where: { id: "demo-membership-professional" },
    create: {
      id: "demo-membership-professional",
      organizationId: "demo-organization-market",
      userId: "demo-account-professional",
      role: "POSTER",
      status: "ACTIVE",
    },
    update: { role: "POSTER", status: "ACTIVE" },
  });
  await prisma.userAccount.update({
    where: { id: "demo-account-professional" },
    data: { selectedOrganizationId: "demo-organization-market" },
  });
}

async function seedInteractionPolicies(): Promise<void> {
  for (const policy of interactionPolicySeeds) {
    await prisma.categoryInteractionPolicy.upsert({
      where: { id: policy.id },
      create: {
        id: policy.id,
        categoryVersionId: policy.categoryVersionId,
        policyVersion: policy.policyVersion,
        allowedRequestTypes: policy.allowedRequestTypes,
        requestedTimeTypes: policy.requestedTimeTypes,
        active: policy.active,
        effectiveAt: policy.effectiveAt,
      },
      update: {},
    });
  }
}

async function seedInteractionFixtures(): Promise<void> {
  const fixtureTime = new Date("2026-07-20T12:00:00.000Z");
  const acceptedTime = new Date("2026-07-20T12:15:00.000Z");
  const replyTime = new Date("2026-07-20T12:20:00.000Z");
  const expiry = new Date("2026-09-30T18:00:00.000Z");

  const interactionListing = async (listingId: string) => {
    const document = await prisma.listingSearchDocument.findUnique({
      where: { listingId },
      include: { listing: true },
    });
    if (!document) throw new Error(`Missing public interaction fixture ${listingId}.`);
    const seller = seededOwnerFor(listingId);
    if (!seller) throw new Error(`Missing seller context for ${listingId}.`);
    return { document, seller };
  };

  await prisma.savedListing.upsert({
    where: {
      userId_listingId: {
        userId: "demo-account-individual",
        listingId: "lst-demo-mobile-mirpur",
      },
    },
    create: {
      id: "demo-saved-listing-mobile",
      userId: "demo-account-individual",
      listingId: "lst-demo-mobile-mirpur",
      createdAt: fixtureTime,
    },
    update: {},
  });

  const seedRequest = async ({
    id,
    listingId,
    requestType,
    state,
    conversationId,
  }: {
    id: string;
    listingId: string;
    requestType: "CONTACT" | "VISIT";
    state: "REQUESTED" | "ACCEPTED";
    conversationId: string;
  }) => {
    const { document, seller } = await interactionListing(listingId);
    const context: Prisma.InputJsonValue = {
      listingId: document.listingId,
      slug: document.slug,
      titleEn: document.titleEn,
      titleBn: document.titleBn,
      imagePath: document.imagePath,
      categoryId: document.categoryId,
      categoryVersionId: document.categoryVersionId,
      publicLocationId: document.publicLocationId,
      publicLocationEn: document.publicLocationEn,
      publicLocationBn: document.publicLocationBn,
      priceAmountMinor: document.priceAmountMinor.toString(),
      currency: document.currency,
      pricePeriod: document.pricePeriod,
      testDataLabel: "Demonstration data",
    };
    await prisma.interactionRequest.upsert({
      where: { id },
      create: {
        id,
        requesterUserId: "demo-account-individual",
        sellerUserId: seller.ownerUserId,
        sellerOrganizationId: seller.ownerOrganizationId,
        listingId,
        listingOrigin: document.listing.origin,
        listingVersion: document.listingVersion,
        approvedSubmissionVersionId: document.approvedSubmissionVersionId,
        publicationDecisionId: document.publicationDecisionId,
        publicationVersionId: document.publicationVersionId,
        publicProjectionVersion: null,
        categoryId: document.categoryId,
        categoryVersionId: document.categoryVersionId,
        publicLocationId: document.publicLocationId,
        listingContext: context,
        requestType,
        note: "Demonstration request with privacy-safe context only.",
        state,
        version: state === "ACCEPTED" ? 2 : 1,
        createdAt: fixtureTime,
        updatedAt: state === "ACCEPTED" ? acceptedTime : fixtureTime,
      },
      update: {},
    });
    await prisma.conversation.upsert({
      where: { requestId: id },
      create: {
        id: conversationId,
        requestId: id,
        lastActivityAt: state === "ACCEPTED" ? replyTime : fixtureTime,
      },
      update: {},
    });
    await prisma.conversationParty.upsert({
      where: { id: `${conversationId}-requester` },
      create: {
        id: `${conversationId}-requester`,
        conversationId,
        partyType: "REQUESTER",
        userId: "demo-account-individual",
      },
      update: {},
    });
    await prisma.conversationParty.upsert({
      where: { id: `${conversationId}-seller` },
      create: {
        id: `${conversationId}-seller`,
        conversationId,
        partyType: "SELLER",
        userId: seller.ownerUserId,
        organizationId: seller.ownerOrganizationId,
      },
      update: {},
    });
    await prisma.interactionRequestTransition.upsert({
      where: { id: `${id}-transition-1` },
      create: {
        id: `${id}-transition-1`,
        requestId: id,
        transitionSequence: 1,
        actorUserId: "demo-account-individual",
        actorSide: "REQUESTER",
        previousState: null,
        nextState: "REQUESTED",
        safeMetadata: { requestType },
        occurredAt: fixtureTime,
      },
      update: {},
    });
    if (state === "ACCEPTED") {
      await prisma.interactionRequestTransition.upsert({
        where: { id: `${id}-transition-2` },
        create: {
          id: `${id}-transition-2`,
          requestId: id,
          transitionSequence: 2,
          actorUserId: seller.createdByUserId,
          actorOrganizationId: seller.ownerOrganizationId,
          actorSide: "SELLER",
          previousState: "REQUESTED",
          nextState: "ACCEPTED",
          safeMetadata: { fixture: true },
          occurredAt: acceptedTime,
        },
        update: {},
      });
    }
  };

  await seedRequest({
    id: "demo-interaction-request-individual",
    listingId: "lst-demo-property-rent-uttara",
    requestType: "VISIT",
    state: "ACCEPTED",
    conversationId: "demo-conversation-individual",
  });
  await seedRequest({
    id: "demo-interaction-request-organization",
    listingId: "lst-demo-property-sale-gulshan",
    requestType: "CONTACT",
    state: "REQUESTED",
    conversationId: "demo-conversation-organization",
  });

  await prisma.conversationMessage.upsert({
    where: { id: "demo-message-requester" },
    create: {
      id: "demo-message-requester",
      conversationId: "demo-conversation-individual",
      requestId: "demo-interaction-request-individual",
      listingId: "lst-demo-property-rent-uttara",
      senderPartyId: "demo-conversation-individual-requester",
      senderUserId: "demo-account-individual",
      sequence: 1,
      body: "Is the demonstration apartment available for a synthetic visit?",
      createdAt: acceptedTime,
    },
    update: {},
  });
  await prisma.conversationMessage.upsert({
    where: { id: "demo-message-seller" },
    create: {
      id: "demo-message-seller",
      conversationId: "demo-conversation-individual",
      requestId: "demo-interaction-request-individual",
      listingId: "lst-demo-property-rent-uttara",
      senderPartyId: "demo-conversation-individual-seller",
      senderUserId: "demo-account-seller",
      sequence: 2,
      body: "Yes. This is a synthetic in-app reply for demonstration only.",
      createdAt: replyTime,
    },
    update: {},
  });
  await prisma.conversation.update({
    where: { id: "demo-conversation-individual" },
    data: { nextMessageSequence: 2, lastActivityAt: replyTime },
  });
  await prisma.conversationReadState.upsert({
    where: {
      conversationId_userId: {
        conversationId: "demo-conversation-individual",
        userId: "demo-account-seller",
      },
    },
    create: {
      id: "demo-read-state-seller",
      conversationId: "demo-conversation-individual",
      userId: "demo-account-seller",
      lastReadSequence: 1,
      readAt: acceptedTime,
    },
    update: {},
  });

  const requirementDocument = await prisma.listingSearchDocument.findUnique({
    where: { listingId: "lst-demo-property-rent-uttara" },
  });
  if (!requirementDocument) throw new Error("Missing requirement fixture context.");
  for (const requirement of [
    {
      id: "demo-requirement-private",
      visibility: "PRIVATE" as const,
      descriptionEn: "Private synthetic family-home requirement",
      descriptionBn: "ব্যক্তিগত কৃত্রিম পারিবারিক বাসার চাহিদা",
    },
    {
      id: "demo-requirement-matching",
      visibility: "MATCHING_SELLERS" as const,
      descriptionEn: "Shared synthetic Uttara rental requirement",
      descriptionBn: "শেয়ার করা কৃত্রিম উত্তরা ভাড়ার চাহিদা",
    },
  ]) {
    await prisma.requirementPost.upsert({
      where: { id: requirement.id },
      create: {
        ...requirement,
        ownerUserId: "demo-account-individual",
        categoryId: requirementDocument.categoryId,
        categoryVersionId: requirementDocument.categoryVersionId,
        locationId: requirementDocument.publicLocationId,
        includeDescendantLocations: true,
        budgetMinimumMinor: 1_000_000,
        budgetMaximumMinor: 10_000_000,
        currency: "BDT",
        pricePeriod: requirementDocument.pricePeriod,
        expiresAt: expiry,
        state: "ACTIVE",
        version: 2,
        createdAt: fixtureTime,
        updatedAt: acceptedTime,
      },
      update: {},
    });
  }

  await prisma.notificationIntent.upsert({
    where: {
      sourceEventId_userId_channel: {
        sourceEventId: "demo-notification-source-request",
        userId: "demo-account-seller",
        channel: "IN_APP",
      },
    },
    create: {
      id: "demo-notification-intent-request",
      sourceEventId: "demo-notification-source-request",
      userId: "demo-account-seller",
      channel: "IN_APP",
      state: "DELIVERED",
      metadata: { requestId: "demo-interaction-request-individual" },
      createdAt: fixtureTime,
    },
    update: {},
  });
  await prisma.notificationInboxItem.upsert({
    where: { intentId: "demo-notification-intent-request" },
    create: {
      id: "demo-notification-inbox-request",
      intentId: "demo-notification-intent-request",
      sourceEventId: "demo-notification-source-request",
      userId: "demo-account-seller",
      eventType: "interaction.request.created.v1",
      titleEn: "New demonstration request",
      titleBn: "নতুন ডেমোনস্ট্রেশন অনুরোধ",
      bodyEn: "A synthetic buyer sent a demonstration request.",
      bodyBn: "একজন কৃত্রিম ক্রেতা ডেমোনস্ট্রেশন অনুরোধ পাঠিয়েছেন।",
      metadata: { requestId: "demo-interaction-request-individual" },
      createdAt: fixtureTime,
    },
    update: {},
  });
  await prisma.notificationDeliveryAttempt.upsert({
    where: {
      intentId_attemptNumber: {
        intentId: "demo-notification-intent-request",
        attemptNumber: 1,
      },
    },
    create: {
      id: "demo-notification-attempt-request",
      intentId: "demo-notification-intent-request",
      attemptNumber: 1,
      channel: "IN_APP",
      state: "SUCCEEDED",
      attemptedAt: fixtureTime,
    },
    update: {},
  });
}

async function seedListingReviewConfiguration(): Promise<void> {
  for (const reason of reviewReasonSeeds) {
    await prisma.listingReviewReasonDefinition.upsert({
      where: { id: reason.id },
      create: reason,
      update: {},
    });
  }
  for (const account of operationalAccountSeeds) {
    await prisma.userAccount.upsert({
      where: { id: account.id },
      create: {
        id: account.id,
        displayName: account.displayName,
        preferredLocale: account.preferredLocale,
        accountPath: account.accountPath,
        onboardingCompletedAt: account.onboardingCompletedAt,
      },
      update: {
        displayName: account.displayName,
        preferredLocale: account.preferredLocale,
        accountPath: account.accountPath,
        onboardingCompletedAt: account.onboardingCompletedAt,
      },
    });
    await prisma.phoneIdentity.upsert({
      where: { id: account.phoneIdentityId },
      create: {
        id: account.phoneIdentityId,
        userId: account.id,
        phoneE164: account.syntheticPhoneE164,
        verifiedAt: EFFECTIVE_AT,
      },
      update: {},
    });
  }
  for (const assignment of operationalRoleAssignmentSeeds) {
    await prisma.operationalRoleAssignment.upsert({
      where: { id: assignment.id },
      create: assignment,
      update: {},
    });
  }
}

async function main(): Promise<void> {
  assertSafeSeedEnvironment();
  await seedCategories();
  await seedLocations();
  await seedAcceptanceAccounts();
  await seedListings();
  await seedListingReviewConfiguration();
  if (process.env.SEED_LEGACY_ONLY === "true") {
    console.log(
      `Seeded the pre-Slice 4 fixture: ${categorySeeds.length} categories, ${locationSeeds.length} locations, ${listingSeeds.length} listings, ${reviewReasonSeeds.length} review reasons, and 5 synthetic accounts - Demonstration data.`,
    );
    return;
  }
  await seedSeededListingSellerContexts();
  await seedInteractionPolicies();
  await seedInteractionFixtures();

  console.log(
    `Seeded ${categorySeeds.length} categories, ${locationSeeds.length} locations, ${listingSeeds.length} listings, interaction fixtures, ${reviewReasonSeeds.length} review reasons, and 5 synthetic accounts - Demonstration data.`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
