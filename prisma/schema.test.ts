import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("Prisma marketplace schema", () => {
  const schemaPath = join(process.cwd(), "prisma", "schema.prisma");
  const reviewMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260720074500_review_fixes",
    "migration.sql",
  );
  const localizationMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260720081500_localize_category_schemas",
    "migration.sql",
  );
  const listingReviewMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260720123000_listing_review_and_publication",
    "migration.sql",
  );
  const submittedReviewBackfillMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260720143000_backfill_submitted_review_cases",
    "migration.sql",
  );
  const slice31HardeningMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260720183000_slice_3_1_publication_bindings",
    "migration.sql",
  );
  const interactionsMigrationPath = join(
    process.cwd(),
    "prisma",
    "migrations",
    "20260721030000_marketplace_interactions",
    "migration.sql",
  );

  it("uses typed common listing fields and governed JSON attributes", () => {
    const schema = readFileSync(schemaPath, "utf8");

    expect(schema).toContain("model Listing {");
    expect(schema).toMatch(/status\s+ListingStatus/u);
    expect(schema).toMatch(/priceAmountMinor\s+BigInt/u);
    expect(schema).toMatch(/pricePeriod\s+PricePeriod/u);
    expect(schema).toMatch(/publicAttributes\s+Json/u);
    expect(schema).toMatch(/categoryVersionId\s+String/u);
    expect(schema).not.toContain("model AttributeValue");
    expect(schema).not.toContain("model Eav");
  });

  it("models versioned categories and canonical location aliases", () => {
    const schema = readFileSync(schemaPath, "utf8");

    expect(schema).toContain("model CategoryVersion {");
    expect(schema).toContain("model CategoryAlias {");
    expect(schema).toContain("model LocationNode {");
    expect(schema).toContain("model LocationAlias {");
    expect(schema).toContain("parentId");
    expect(schema).toContain("targetLocationId");
  });

  it("keeps the public search document free of exact and restricted fields", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const searchDocument = schema.match(/model ListingSearchDocument \{(?<body>[\s\S]*?)\n\}/u)
      ?.groups?.body;

    expect(searchDocument).toBeDefined();
    expect(searchDocument).not.toMatch(/exact|private|evidence|internalNote|phone|identifier/iu);
    expect(searchDocument).toContain("testDataClass");
    expect(searchDocument).toContain("normalizedTerms");
  });

  it("pins immutable listing versions to one governed category version", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const listingVersion = schema.match(/model ListingVersion \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;

    expect(listingVersion).toBeDefined();
    expect(listingVersion).toMatch(
      /categoryVersion\s+CategoryVersion\s+@relation\(fields: \[categoryVersionId\], references: \[id\], onDelete: Restrict\)/u,
    );
    expect(listingVersion).toContain("@@unique([listingId, version])");
  });

  it("corrects upgraded listing modes and recovery constraints without rewriting schemas", () => {
    const migration = readFileSync(reviewMigrationPath, "utf8");

    expect(migration).not.toMatch(/UPDATE "CategoryVersion"/u);
    expect(migration).toMatch(/UPDATE "Listing"/u);
    expect(migration).toMatch(/supportedModes/u);
    expect(migration).toMatch(/ListingVersion_categoryVersionId_fkey/u);
    expect(migration).toMatch(/ListingVersion_listingId_version_key/u);
    expect(migration).toMatch(/OutboxEvent_status_updatedAt_idx/u);
  });

  it("completes the bilingual typed schema contract for upgraded categories", () => {
    const migration = readFileSync(localizationMigrationPath, "utf8");

    expect(migration).toMatch(/LocalizedCategorySchema/u);
    expect(migration).toMatch(/INSERT INTO "CategoryVersion"/u);
    expect(migration).not.toMatch(/UPDATE "CategoryVersion"/u);
    expect(migration).toMatch(/allowedValueLabels/u);
    expect(migration).toMatch(/propertyType/u);
    expect(migration).toMatch(/'enum'/u);
    expect(migration).toMatch(/'bn'/u);
  });

  it("models explicit operational assignments and governed review entities", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const account = schema.match(/model UserAccount \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const reviewCase = schema.match(/model ListingReviewCase \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;
    const decision = schema.match(/model ListingReviewDecision \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;
    const reason = schema.match(/model ListingReviewReasonDefinition \{(?<body>[\s\S]*?)\n\}/u)
      ?.groups?.body;

    expect(schema).toContain("NEEDS_REVISION");
    expect(schema).toContain("REVISION_SAVE");
    expect(schema).toContain("REVIEW_APPROVAL");
    expect(schema).toContain("REVIEW_REJECTION");
    expect(schema).toContain("model OperationalRoleAssignment {");
    expect(account).toContain("operationalRoleAssignments");
    expect(account).not.toMatch(/operationalRole\s+OperationalRole/u);
    expect(reviewCase).toMatch(/submissionVersionId\s+String\s+@unique/u);
    expect(reviewCase).toContain("@@unique([listingId, cycleNumber])");
    expect(reviewCase).toMatch(/version\s+Int\s+@default\(1\)/u);
    expect(reviewCase).toContain("assignedReviewerId");
    expect(decision).toMatch(/caseId\s+String\s+@unique/u);
    expect(decision).toContain("reviewedSubmissionVersionId");
    expect(decision).toContain("internalNote");
    expect(decision).toContain("resultingListingVersionId");
    expect(reason).toContain("@@unique([code, version])");
    expect(reason).toContain("titleEn");
    expect(reason).toContain("titleBn");
    expect(reason).toContain("explanationEn");
    expect(reason).toContain("explanationBn");
    expect(reason).toContain("internalNoteRequired");
  });

  it("adds the review schema without destructive migration statements", () => {
    const migration = readFileSync(listingReviewMigrationPath, "utf8");

    expect(migration).toMatch(/ALTER TYPE "ListingStatus" ADD VALUE 'NEEDS_REVISION'/u);
    expect(migration).toMatch(/CREATE TABLE "ListingReviewCase"/u);
    expect(migration).toMatch(/CREATE TABLE "ListingReviewDecision"/u);
    expect(migration).toMatch(/CREATE TABLE "ListingReviewReasonDefinition"/u);
    expect(migration).toMatch(/CREATE TABLE "OperationalRoleAssignment"/u);
    expect(migration).toMatch(/ListingReviewCase_submissionVersionId_key/u);
    expect(migration).toMatch(/ListingReviewCase_listingId_cycleNumber_key/u);
    expect(migration).toMatch(/ListingReviewDecision_caseId_key/u);
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX)/iu);
  });

  it("backfills valid Slice 2 submissions into exact-version review cases", () => {
    const migration = readFileSync(submittedReviewBackfillMigrationPath, "utf8");

    expect(migration).toMatch(/INSERT INTO "ListingReviewCase"/u);
    expect(migration).toMatch(/submission\."version" = listing\."version"/u);
    expect(migration).toMatch(/submission\."kind" = 'SUBMISSION'/u);
    expect(migration).toMatch(/listing\."status" = 'SUBMITTED'/u);
    expect(migration).toMatch(/listing\."origin" = 'USER_CREATED'/u);
    expect(migration).toMatch(/REVIEW_CASE_CREATED/u);
    expect(migration).toMatch(/SLICE_3_UPGRADE_BACKFILL/u);
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX)/iu);
  });

  it("models exact publication bindings and snapshot-complete public projections", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const listing = schema.match(/model Listing \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const decision = schema.match(/model ListingReviewDecision \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;
    const projection = schema.match(/model ListingSearchDocument \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;

    expect(listing).toContain("approvedSubmissionVersionId");
    expect(listing).toContain("publicationDecisionId");
    expect(listing).toContain("publicationVersionId");
    expect(listing).toContain("publicProjectionVersion");
    expect(decision).toContain("listingId");
    expect(projection).toContain("approvedSubmissionVersionId");
    expect(projection).toContain("publicationDecisionId");
    expect(projection).toContain("publicationVersionId");
    expect(projection).toContain("descriptionEn");
    expect(projection).toContain("publicLocationEn");
    expect(projection).toContain("imagePath");
  });

  it("adds reviewed composite constraints in one non-destructive hardening migration", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const migration = readFileSync(slice31HardeningMigrationPath, "utf8");
    const reviewCase = schema.match(/model ListingReviewCase \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;

    expect(migration).toMatch(/ListingReviewCase_submissionVersionId_listingId_fkey/u);
    expect(migration).toMatch(
      /ListingReviewDecision_caseId_reviewedSubmissionVersionId_listingId_fkey/u,
    );
    expect(migration).toMatch(/ListingReviewDecision_resultingListingVersionId_listingId_fkey/u);
    expect(migration).toMatch(/Listing_publication_binding_fkey/u);
    expect(migration).toMatch(/ListingSearchDocument_publication_binding_fkey/u);
    expect(migration).toMatch(
      /ListingSearchDocument_publication_binding_fkey[\s\S]*?ON DELETE CASCADE ON UPDATE RESTRICT/u,
    );
    expect(reviewCase).toContain("@@index([status, createdAt, id])");
    expect(reviewCase).toContain("@@index([createdAt, id])");
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX)/iu);
  });

  it("models scoped marketplace interactions and immutable private history", () => {
    const schema = readFileSync(schemaPath, "utf8");
    const saved = schema.match(/model SavedListing \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const request = schema.match(/model InteractionRequest \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const transition = schema.match(/model InteractionRequestTransition \{(?<body>[\s\S]*?)\n\}/u)
      ?.groups?.body;
    const conversation = schema.match(/model Conversation \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const party = schema.match(/model ConversationParty \{(?<body>[\s\S]*?)\n\}/u)?.groups?.body;
    const message = schema.match(/model ConversationMessage \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;
    const requirement = schema.match(/model RequirementPost \{(?<body>[\s\S]*?)\n\}/u)?.groups
      ?.body;
    const notification = schema.match(/model NotificationInboxItem \{(?<body>[\s\S]*?)\n\}/u)
      ?.groups?.body;

    expect(saved).toContain("@@unique([userId, listingId])");
    expect(schema).toContain("model CategoryInteractionPolicy {");
    expect(request).toContain("sellerUserId");
    expect(request).toContain("sellerOrganizationId");
    expect(request).toContain("approvedSubmissionVersionId");
    expect(request).toContain("publicationDecisionId");
    expect(request).toContain("publicationVersionId");
    expect(request).toContain("listingContext");
    expect(transition).toContain("previousState");
    expect(transition).toContain("nextState");
    expect(conversation).toMatch(/requestId\s+String\s+@unique/u);
    expect(party).toContain("partyType");
    expect(message).toContain("@@unique([conversationId, sequence])");
    expect(requirement).toContain("includeDescendantLocations");
    expect(requirement).toMatch(/visibility\s+RequirementVisibility\s+@default\(PRIVATE\)/u);
    expect(notification).toContain("@@unique([userId, sourceEventId])");
  });

  it("adds interaction constraints and seeded-owner backfill without destructive SQL", () => {
    const migration = readFileSync(interactionsMigrationPath, "utf8");

    expect(migration).toMatch(/CREATE TABLE "SavedListing"/u);
    expect(migration).toMatch(/CREATE TABLE "InteractionRequest"/u);
    expect(migration).toMatch(/CREATE TABLE "ConversationMessage"/u);
    expect(migration).toMatch(/CREATE TABLE "RequirementPost"/u);
    expect(migration).toMatch(/CREATE TABLE "NotificationInboxItem"/u);
    expect(migration).toMatch(/InteractionRequest_seller_owner_check/u);
    expect(migration).toMatch(/InteractionRequest_publication_source_check/u);
    expect(migration).toMatch(/ConversationParty_owner_check/u);
    expect(migration).toMatch(/RequirementPost_budget_check/u);
    expect(migration).toMatch(/ListingReviewDecision.*ON DELETE RESTRICT/su);
    expect(migration).toMatch(/lst-demo-property-rent-uttara/u);
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN|INDEX)/iu);
  });
});
