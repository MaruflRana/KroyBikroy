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
});
