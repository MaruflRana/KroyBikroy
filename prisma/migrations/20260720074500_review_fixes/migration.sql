-- Normalize baseline category schemas into the governed version-1 shape.
-- Existing versioned schemas are left untouched so drafts remain pinned to their approved meaning.
WITH "NormalizedCategorySchema" AS (
  SELECT
    "categoryVersion"."id",
    jsonb_build_object(
      'version', 1,
      'fields', COALESCE(
        (
          SELECT jsonb_agg(
            "field" ||
            jsonb_build_object(
              'type', CASE
                WHEN jsonb_typeof("filter"."allowedValues") = 'array'
                  AND jsonb_array_length("filter"."allowedValues") > 0
                  THEN 'enum'
                ELSE "field" ->> 'type'
              END,
              'required', CASE
                WHEN "categoryVersion"."categoryId" = 'cat-property-rent'
                  AND "field" ->> 'id' IN ('propertyType', 'bedrooms', 'bathrooms', 'sizeSqft')
                  THEN true
                ELSE false
              END,
              'public', true,
              'label', jsonb_build_object(
                'en', COALESCE(
                  "filter"."labelEn",
                  initcap(regexp_replace("field" ->> 'id', '([a-z])([A-Z])', '\1 \2', 'g'))
                ),
                'bn', COALESCE(
                  "filter"."labelBn",
                  initcap(regexp_replace("field" ->> 'id', '([a-z])([A-Z])', '\1 \2', 'g'))
                )
              )
            ) ||
            CASE
              WHEN jsonb_typeof("filter"."allowedValues") = 'array'
                AND jsonb_array_length("filter"."allowedValues") > 0
                THEN jsonb_build_object('allowedValues', "filter"."allowedValues")
              ELSE '{}'::jsonb
            END ||
            CASE
              WHEN "field" ->> 'type' = 'number'
                THEN jsonb_build_object('minimum', 0, 'maximum', 1000000000)
              WHEN "field" ->> 'type' = 'string'
                AND NOT (
                  jsonb_typeof("filter"."allowedValues") = 'array'
                  AND jsonb_array_length("filter"."allowedValues") > 0
                )
                THEN jsonb_build_object('maxLength', 200)
              ELSE '{}'::jsonb
            END
            ORDER BY "fieldWithOrder"."ordinality"
          )
          FROM jsonb_array_elements("categoryVersion"."publicAttributeSchema" -> 'fields')
            WITH ORDINALITY AS "fieldWithOrder"("field", "ordinality")
          LEFT JOIN "CategoryFilterDefinition" AS "filter"
            ON "filter"."categoryVersionId" = "categoryVersion"."id"
            AND "filter"."fieldId" = "field" ->> 'id'
        ),
        '[]'::jsonb
      )
    ) AS "schema"
  FROM "CategoryVersion" AS "categoryVersion"
  WHERE "categoryVersion"."publicAttributeSchema" ->> 'version' IS DISTINCT FROM '1'
    AND jsonb_typeof("categoryVersion"."publicAttributeSchema" -> 'fields') = 'array'
)
UPDATE "CategoryVersion" AS "categoryVersion"
SET "publicAttributeSchema" = "normalized"."schema"
FROM "NormalizedCategorySchema" AS "normalized"
WHERE "categoryVersion"."id" = "normalized"."id";

-- The preceding migration used BUY as a required-column installation default. Existing
-- seeded listings instead inherit the first mode approved by their pinned category version.
UPDATE "Listing" AS "listing"
SET "mode" = "categoryVersion"."supportedModes"[1]
FROM "CategoryVersion" AS "categoryVersion"
WHERE "listing"."categoryVersionId" = "categoryVersion"."id"
  AND "listing"."origin" = 'SEEDED'
  AND cardinality("categoryVersion"."supportedModes") > 0
  AND "listing"."mode" IS DISTINCT FROM "categoryVersion"."supportedModes"[1];

-- Immutable history must point to an existing governed schema and have one row per version.
DROP INDEX IF EXISTS "ListingVersion_listingId_version_kind_key";
CREATE UNIQUE INDEX "ListingVersion_listingId_version_key"
  ON "ListingVersion"("listingId", "version");

ALTER TABLE "ListingVersion"
  ADD CONSTRAINT "ListingVersion_categoryVersionId_fkey"
  FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Stale PROCESSING leases are recovered by status and updatedAt.
CREATE INDEX "OutboxEvent_status_updatedAt_idx" ON "OutboxEvent"("status", "updatedAt");
