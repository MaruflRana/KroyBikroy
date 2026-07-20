-- Bind valid Slice 2 submissions to the exact immutable submission version after upgrade.
-- The deterministic identifiers make the backfill safe to reason about and audit.
INSERT INTO "ListingReviewCase" (
  "id",
  "listingId",
  "submissionVersionId",
  "cycleNumber",
  "status",
  "version",
  "createdAt",
  "updatedAt"
)
SELECT
  'slice3-backfill-review-' || md5(listing."id" || ':' || submission."id"),
  listing."id",
  submission."id",
  COALESCE((
    SELECT MAX(existing."cycleNumber")
    FROM "ListingReviewCase" AS existing
    WHERE existing."listingId" = listing."id"
  ), 0) + 1,
  'QUEUED'::"ListingReviewCaseStatus",
  1,
  submission."createdAt",
  CURRENT_TIMESTAMP
FROM "Listing" AS listing
INNER JOIN "ListingVersion" AS submission
  ON submission."listingId" = listing."id"
  AND submission."version" = listing."version"
  AND submission."kind" = 'SUBMISSION'::"ListingVersionKind"
WHERE listing."origin" = 'USER_CREATED'::"ListingOrigin"
  AND listing."status" = 'SUBMITTED'::"ListingStatus"
  AND NOT EXISTS (
    SELECT 1
    FROM "ListingReviewCase" AS existing
    WHERE existing."submissionVersionId" = submission."id"
  );

INSERT INTO "AuditEvent" (
  "id",
  "actorType",
  "actorId",
  "action",
  "objectType",
  "objectId",
  "purpose",
  "outcome",
  "metadata",
  "createdAt"
)
SELECT
  'slice3-backfill-audit-' || md5(review_case."id"),
  'USER',
  submission."createdByUserId",
  'REVIEW_CASE_CREATED',
  'LISTING_REVIEW_CASE',
  review_case."id",
  'LISTING_REVIEW',
  'SUCCEEDED',
  jsonb_build_object(
    'listingId', review_case."listingId",
    'submissionVersionId', review_case."submissionVersionId",
    'listingVersion', submission."version",
    'caseVersion', review_case."version",
    'cycleNumber', review_case."cycleNumber",
    'source', 'SLICE_3_UPGRADE_BACKFILL'
  ),
  CURRENT_TIMESTAMP
FROM "ListingReviewCase" AS review_case
INNER JOIN "ListingVersion" AS submission
  ON submission."id" = review_case."submissionVersionId"
WHERE review_case."id" LIKE 'slice3-backfill-review-%'
  AND NOT EXISTS (
    SELECT 1
    FROM "AuditEvent" AS audit
    WHERE audit."action" = 'REVIEW_CASE_CREATED'
      AND audit."objectType" = 'LISTING_REVIEW_CASE'
      AND audit."objectId" = review_case."id"
  );
