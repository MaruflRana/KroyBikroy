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
