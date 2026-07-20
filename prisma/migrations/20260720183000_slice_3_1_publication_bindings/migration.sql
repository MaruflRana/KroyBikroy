-- Slice 3.1 hardening: exact review bindings and snapshot-complete public projections.
-- This migration is additive and preserves immutable review history with RESTRICT deletion actions.

ALTER TABLE "Listing"
  ADD COLUMN "approvedSubmissionVersionId" TEXT,
  ADD COLUMN "publicationDecisionId" TEXT,
  ADD COLUMN "publicationVersionId" TEXT,
  ADD COLUMN "publicProjectionVersion" INTEGER;

ALTER TABLE "ListingReviewDecision" ADD COLUMN "listingId" TEXT;

ALTER TABLE "ListingSearchDocument"
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "descriptionEn" TEXT,
  ADD COLUMN "descriptionBn" TEXT,
  ADD COLUMN "publicLocationId" TEXT,
  ADD COLUMN "publicLocationEn" TEXT,
  ADD COLUMN "publicLocationBn" TEXT,
  ADD COLUMN "imagePath" TEXT,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "approvedSubmissionVersionId" TEXT,
  ADD COLUMN "publicationDecisionId" TEXT,
  ADD COLUMN "publicationVersionId" TEXT;

UPDATE "ListingReviewDecision" AS decision
SET "listingId" = review_case."listingId"
FROM "ListingReviewCase" AS review_case
WHERE review_case."id" = decision."caseId";

ALTER TABLE "ListingReviewDecision" ALTER COLUMN "listingId" SET NOT NULL;

WITH latest_approval AS (
  SELECT DISTINCT ON (review_case."listingId")
    review_case."listingId",
    review_case."submissionVersionId",
    decision."id" AS "decisionId",
    decision."resultingListingVersionId" AS "publicationVersionId",
    resulting_version."version" AS "publicationVersion"
  FROM "ListingReviewCase" AS review_case
  INNER JOIN "ListingReviewDecision" AS decision
    ON decision."caseId" = review_case."id"
    AND decision."decisionType" = 'APPROVED'::"ListingReviewDecisionType"
  INNER JOIN "ListingVersion" AS resulting_version
    ON resulting_version."id" = decision."resultingListingVersionId"
    AND resulting_version."listingId" = review_case."listingId"
    AND resulting_version."kind" = 'REVIEW_APPROVAL'::"ListingVersionKind"
  ORDER BY review_case."listingId", review_case."cycleNumber" DESC, decision."decidedAt" DESC
)
UPDATE "Listing" AS listing
SET
  "approvedSubmissionVersionId" = latest_approval."submissionVersionId",
  "publicationDecisionId" = latest_approval."decisionId",
  "publicationVersionId" = latest_approval."publicationVersionId",
  "publicProjectionVersion" = latest_approval."publicationVersion"
FROM latest_approval
WHERE listing."id" = latest_approval."listingId"
  AND listing."origin" = 'USER_CREATED'::"ListingOrigin";

UPDATE "ListingSearchDocument" AS document
SET
  "slug" = listing."slug",
  "descriptionEn" = listing."descriptionEn",
  "descriptionBn" = listing."descriptionBn",
  "publicLocationId" = listing."publicLocationId",
  "publicLocationEn" = listing."publicLocationEn",
  "publicLocationBn" = listing."publicLocationBn",
  "imagePath" = listing."imagePath",
  "publishedAt" = listing."publishedAt",
  "approvedSubmissionVersionId" = listing."approvedSubmissionVersionId",
  "publicationDecisionId" = listing."publicationDecisionId",
  "publicationVersionId" = listing."publicationVersionId"
FROM "Listing" AS listing
WHERE listing."id" = document."listingId";

UPDATE "ListingSearchDocument" AS document
SET
  "categoryId" = submission.snapshot #>> '{categoryId}',
  "categoryVersionId" = submission.snapshot #>> '{categoryVersionId}',
  "titleEn" = submission.snapshot #>> '{title,en}',
  "titleBn" = submission.snapshot #>> '{title,bn}',
  "descriptionEn" = submission.snapshot #>> '{description,en}',
  "descriptionBn" = submission.snapshot #>> '{description,bn}',
  "publicLocationId" = submission.snapshot #>> '{publicLocation,id}',
  "publicLocationEn" = submission.snapshot #>> '{publicLocation,label,en}',
  "publicLocationBn" = submission.snapshot #>> '{publicLocation,label,bn}',
  "publicAttributes" = submission.snapshot -> 'publicAttributes',
  "priceAmountMinor" = (submission.snapshot #>> '{price,amountMinor}')::BIGINT,
  "currency" = submission.snapshot #>> '{price,currency}',
  "pricePeriod" = (submission.snapshot #>> '{price,period}')::"PricePeriod",
  "sellerType" = (submission.snapshot #>> '{sellerType}')::"SellerType",
  "imagePath" = submission.snapshot #>> '{imagePath}'
FROM "Listing" AS listing
INNER JOIN "ListingVersion" AS submission
  ON submission."id" = listing."approvedSubmissionVersionId"
  AND submission."listingId" = listing."id"
  AND submission."kind" = 'SUBMISSION'::"ListingVersionKind"
WHERE document."listingId" = listing."id"
  AND listing."origin" = 'USER_CREATED'::"ListingOrigin";

ALTER TABLE "ListingSearchDocument"
  ALTER COLUMN "slug" SET NOT NULL,
  ALTER COLUMN "descriptionEn" SET NOT NULL,
  ALTER COLUMN "descriptionBn" SET NOT NULL,
  ALTER COLUMN "publicLocationId" SET NOT NULL,
  ALTER COLUMN "publicLocationEn" SET NOT NULL,
  ALTER COLUMN "publicLocationBn" SET NOT NULL,
  ALTER COLUMN "imagePath" SET NOT NULL,
  ALTER COLUMN "publishedAt" SET NOT NULL;

CREATE UNIQUE INDEX "ListingVersion_id_listingId_key"
  ON "ListingVersion"("id", "listingId");
CREATE UNIQUE INDEX "ListingVersion_id_listingId_version_key"
  ON "ListingVersion"("id", "listingId", "version");
CREATE UNIQUE INDEX "ListingReviewCase_id_submissionVersionId_listingId_key"
  ON "ListingReviewCase"("id", "submissionVersionId", "listingId");
CREATE UNIQUE INDEX "ListingReviewDecision_id_reviewedSubmissionVersionId_resultingListingVersionId_listingId_key"
  ON "ListingReviewDecision"("id", "reviewedSubmissionVersionId", "resultingListingVersionId", "listingId");
CREATE UNIQUE INDEX "Listing_id_approvedSubmissionVersionId_publicationDecisionId_publicationVersionId_publicProjectionVersion_key"
  ON "Listing"("id", "approvedSubmissionVersionId", "publicationDecisionId", "publicationVersionId", "publicProjectionVersion");
CREATE INDEX "ListingReviewCase_status_createdAt_id_idx"
  ON "ListingReviewCase"("status", "createdAt", "id");
CREATE INDEX "ListingReviewCase_createdAt_id_idx"
  ON "ListingReviewCase"("createdAt", "id");

ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingReviewCase" ADD CONSTRAINT "ListingReviewCase_submissionVersionId_listingId_fkey"
  FOREIGN KEY ("submissionVersionId", "listingId")
  REFERENCES "ListingVersion"("id", "listingId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_caseId_reviewedSubmissionVersionId_listingId_fkey"
  FOREIGN KEY ("caseId", "reviewedSubmissionVersionId", "listingId")
  REFERENCES "ListingReviewCase"("id", "submissionVersionId", "listingId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_resultingListingVersionId_listingId_fkey"
  FOREIGN KEY ("resultingListingVersionId", "listingId")
  REFERENCES "ListingVersion"("id", "listingId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_publication_binding_fkey"
  FOREIGN KEY ("publicationDecisionId", "approvedSubmissionVersionId", "publicationVersionId", "id")
  REFERENCES "ListingReviewDecision"("id", "reviewedSubmissionVersionId", "resultingListingVersionId", "listingId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_publication_version_fkey"
  FOREIGN KEY ("publicationVersionId", "id", "publicProjectionVersion")
  REFERENCES "ListingVersion"("id", "listingId", "version")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_publicLocationId_fkey"
  FOREIGN KEY ("publicLocationId") REFERENCES "LocationNode"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_publication_binding_fkey"
  FOREIGN KEY ("listingId", "approvedSubmissionVersionId", "publicationDecisionId", "publicationVersionId", "listingVersion")
  REFERENCES "Listing"("id", "approvedSubmissionVersionId", "publicationDecisionId", "publicationVersionId", "publicProjectionVersion")
  ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_publication_binding_complete_check" CHECK (
  (
    "approvedSubmissionVersionId" IS NULL
    AND "publicationDecisionId" IS NULL
    AND "publicationVersionId" IS NULL
    AND "publicProjectionVersion" IS NULL
  ) OR (
    "approvedSubmissionVersionId" IS NOT NULL
    AND "publicationDecisionId" IS NOT NULL
    AND "publicationVersionId" IS NOT NULL
    AND "publicProjectionVersion" IS NOT NULL
  )
);

ALTER TABLE "Listing" ADD CONSTRAINT "Listing_user_publication_binding_required_check" CHECK (
  "origin" = 'SEEDED'::"ListingOrigin"
  OR "status" <> 'PUBLISHED'::"ListingStatus"
  OR (
    "approvedSubmissionVersionId" IS NOT NULL
    AND "publicationDecisionId" IS NOT NULL
    AND "publicationVersionId" IS NOT NULL
    AND "publicProjectionVersion" IS NOT NULL
  )
);

ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_publication_binding_complete_check" CHECK (
  (
    "approvedSubmissionVersionId" IS NULL
    AND "publicationDecisionId" IS NULL
    AND "publicationVersionId" IS NULL
  ) OR (
    "approvedSubmissionVersionId" IS NOT NULL
    AND "publicationDecisionId" IS NOT NULL
    AND "publicationVersionId" IS NOT NULL
  )
);
