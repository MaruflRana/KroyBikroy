import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("Prisma marketplace schema", () => {
  const schemaPath = join(process.cwd(), "prisma", "schema.prisma");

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
});
