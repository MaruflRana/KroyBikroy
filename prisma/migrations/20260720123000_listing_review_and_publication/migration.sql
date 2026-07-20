-- Additive listing lifecycle and immutable version kinds for controlled review.
ALTER TYPE "ListingStatus" ADD VALUE 'NEEDS_REVISION';
ALTER TYPE "ListingVersionKind" ADD VALUE 'REVISION_SAVE';
ALTER TYPE "ListingVersionKind" ADD VALUE 'REVIEW_APPROVAL';
ALTER TYPE "ListingVersionKind" ADD VALUE 'REVIEW_REJECTION';

CREATE TYPE "OperationalRole" AS ENUM ('LISTING_REVIEWER', 'OPERATIONS_LEAD');
CREATE TYPE "OperationalRoleAssignmentStatus" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "ListingReviewCaseStatus" AS ENUM ('QUEUED', 'CLAIMED', 'IN_REVIEW', 'NEEDS_REVISION', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "ListingReviewDecisionType" AS ENUM ('NEEDS_REVISION', 'REJECTED', 'APPROVED');
CREATE TYPE "ReviewReasonOutcome" AS ENUM ('NEEDS_REVISION', 'REJECTED', 'APPROVED');

ALTER TABLE "IdempotencyRecord" ADD COLUMN "reviewCaseId" TEXT;

CREATE TABLE "OperationalRoleAssignment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "OperationalRole" NOT NULL,
    "status" "OperationalRoleAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OperationalRoleAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ListingReviewReasonDefinition" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "outcome" "ReviewReasonOutcome" NOT NULL,
    "titleEn" TEXT NOT NULL,
    "titleBn" TEXT NOT NULL,
    "explanationEn" TEXT NOT NULL,
    "explanationBn" TEXT NOT NULL,
    "internalNoteRequired" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ListingReviewReasonDefinition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ListingReviewCase" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "submissionVersionId" TEXT NOT NULL,
    "cycleNumber" INTEGER NOT NULL,
    "status" "ListingReviewCaseStatus" NOT NULL DEFAULT 'QUEUED',
    "assignedReviewerId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ListingReviewCase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ListingReviewDecision" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "reviewedSubmissionVersionId" TEXT NOT NULL,
    "decisionType" "ListingReviewDecisionType" NOT NULL,
    "reasonDefinitionId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "userNoticeTitleEn" TEXT NOT NULL,
    "userNoticeTitleBn" TEXT NOT NULL,
    "userNoticeExplanationEn" TEXT NOT NULL,
    "userNoticeExplanationBn" TEXT NOT NULL,
    "internalNote" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "policyVersion" TEXT NOT NULL,
    "resultingListingVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ListingReviewDecision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OperationalRoleAssignment_userId_role_key" ON "OperationalRoleAssignment"("userId", "role");
CREATE INDEX "OperationalRoleAssignment_userId_status_idx" ON "OperationalRoleAssignment"("userId", "status");
CREATE INDEX "OperationalRoleAssignment_role_status_idx" ON "OperationalRoleAssignment"("role", "status");

CREATE UNIQUE INDEX "ListingReviewReasonDefinition_code_version_key" ON "ListingReviewReasonDefinition"("code", "version");
CREATE INDEX "ListingReviewReasonDefinition_outcome_active_effectiveAt_idx" ON "ListingReviewReasonDefinition"("outcome", "active", "effectiveAt");

CREATE UNIQUE INDEX "ListingReviewCase_submissionVersionId_key" ON "ListingReviewCase"("submissionVersionId");
CREATE UNIQUE INDEX "ListingReviewCase_listingId_cycleNumber_key" ON "ListingReviewCase"("listingId", "cycleNumber");
CREATE INDEX "ListingReviewCase_status_createdAt_idx" ON "ListingReviewCase"("status", "createdAt");
CREATE INDEX "ListingReviewCase_assignedReviewerId_status_updatedAt_idx" ON "ListingReviewCase"("assignedReviewerId", "status", "updatedAt");

CREATE UNIQUE INDEX "ListingReviewDecision_caseId_key" ON "ListingReviewDecision"("caseId");
CREATE UNIQUE INDEX "ListingReviewDecision_resultingListingVersionId_key" ON "ListingReviewDecision"("resultingListingVersionId");
CREATE INDEX "ListingReviewDecision_reviewerId_decidedAt_idx" ON "ListingReviewDecision"("reviewerId", "decidedAt");
CREATE INDEX "ListingReviewDecision_reviewedSubmissionVersionId_idx" ON "ListingReviewDecision"("reviewedSubmissionVersionId");
CREATE INDEX "ListingReviewDecision_reasonDefinitionId_idx" ON "ListingReviewDecision"("reasonDefinitionId");
CREATE INDEX "IdempotencyRecord_reviewCaseId_idx" ON "IdempotencyRecord"("reviewCaseId");

ALTER TABLE "OperationalRoleAssignment" ADD CONSTRAINT "OperationalRoleAssignment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ListingReviewCase" ADD CONSTRAINT "ListingReviewCase_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewCase" ADD CONSTRAINT "ListingReviewCase_submissionVersionId_fkey"
  FOREIGN KEY ("submissionVersionId") REFERENCES "ListingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewCase" ADD CONSTRAINT "ListingReviewCase_assignedReviewerId_fkey"
  FOREIGN KEY ("assignedReviewerId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_caseId_fkey"
  FOREIGN KEY ("caseId") REFERENCES "ListingReviewCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_reviewedSubmissionVersionId_fkey"
  FOREIGN KEY ("reviewedSubmissionVersionId") REFERENCES "ListingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_reasonDefinitionId_fkey"
  FOREIGN KEY ("reasonDefinitionId") REFERENCES "ListingReviewReasonDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ListingReviewDecision" ADD CONSTRAINT "ListingReviewDecision_resultingListingVersionId_fkey"
  FOREIGN KEY ("resultingListingVersionId") REFERENCES "ListingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_reviewCaseId_fkey"
  FOREIGN KEY ("reviewCaseId") REFERENCES "ListingReviewCase"("id") ON DELETE SET NULL ON UPDATE CASCADE;
