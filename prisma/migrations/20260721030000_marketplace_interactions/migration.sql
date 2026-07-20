-- Slice 4: saved listings, contextual interactions, private requirements, and in-app notifications.
-- Additive only. Immutable request/message/notification evidence uses restrictive foreign keys.

CREATE TYPE "InteractionRequestType" AS ENUM ('CONTACT', 'VISIT', 'INSPECTION', 'RENTAL');
CREATE TYPE "InteractionRequestState" AS ENUM ('REQUESTED', 'PROPOSED', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "InteractionActorSide" AS ENUM ('REQUESTER', 'SELLER', 'SYSTEM');
CREATE TYPE "ConversationPartyType" AS ENUM ('REQUESTER', 'SELLER');
CREATE TYPE "RequirementVisibility" AS ENUM ('PRIVATE', 'MATCHING_SELLERS');
CREATE TYPE "RequirementState" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'EXPIRED');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP');
CREATE TYPE "NotificationIntentState" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');
CREATE TYPE "NotificationDeliveryState" AS ENUM ('SUCCEEDED', 'FAILED');

CREATE TABLE "SavedListing" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SavedListing_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SeededListingSellerContext" (
  "listingId" TEXT NOT NULL,
  "sellerUserId" TEXT,
  "sellerOrganizationId" TEXT,
  "managedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SeededListingSellerContext_pkey" PRIMARY KEY ("listingId")
);

CREATE TABLE "CategoryInteractionPolicy" (
  "id" TEXT NOT NULL,
  "categoryVersionId" TEXT NOT NULL,
  "policyVersion" INTEGER NOT NULL,
  "allowedRequestTypes" "InteractionRequestType"[] NOT NULL,
  "requestedTimeTypes" "InteractionRequestType"[] NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "retiredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CategoryInteractionPolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InteractionRequest" (
  "id" TEXT NOT NULL,
  "requesterUserId" TEXT NOT NULL,
  "sellerUserId" TEXT,
  "sellerOrganizationId" TEXT,
  "listingId" TEXT NOT NULL,
  "listingOrigin" "ListingOrigin" NOT NULL,
  "listingVersion" INTEGER NOT NULL,
  "approvedSubmissionVersionId" TEXT,
  "publicationDecisionId" TEXT,
  "publicationVersionId" TEXT,
  "publicProjectionVersion" INTEGER,
  "categoryId" TEXT NOT NULL,
  "categoryVersionId" TEXT NOT NULL,
  "publicLocationId" TEXT NOT NULL,
  "listingContext" JSONB NOT NULL,
  "requestType" "InteractionRequestType" NOT NULL,
  "note" VARCHAR(2000),
  "requestedStartAt" TIMESTAMP(3),
  "requestedEndAt" TIMESTAMP(3),
  "proposedStartAt" TIMESTAMP(3),
  "proposedEndAt" TIMESTAMP(3),
  "state" "InteractionRequestState" NOT NULL DEFAULT 'REQUESTED',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InteractionRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InteractionRequestTransition" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "transitionSequence" INTEGER NOT NULL,
  "actorUserId" TEXT,
  "actorOrganizationId" TEXT,
  "actorSide" "InteractionActorSide" NOT NULL,
  "previousState" "InteractionRequestState",
  "nextState" "InteractionRequestState" NOT NULL,
  "reasonCode" TEXT,
  "safeMetadata" JSONB NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InteractionRequestTransition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Conversation" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "nextMessageSequence" BIGINT NOT NULL DEFAULT 0,
  "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationParty" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "partyType" "ConversationPartyType" NOT NULL,
  "userId" TEXT,
  "organizationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationParty_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "senderPartyId" TEXT NOT NULL,
  "senderUserId" TEXT NOT NULL,
  "sequence" BIGINT NOT NULL,
  "body" VARCHAR(2000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConversationReadState" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "lastReadSequence" BIGINT NOT NULL DEFAULT 0,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ConversationReadState_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RequirementPost" (
  "id" TEXT NOT NULL,
  "ownerUserId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "categoryVersionId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "includeDescendantLocations" BOOLEAN NOT NULL DEFAULT false,
  "budgetMinimumMinor" BIGINT NOT NULL,
  "budgetMaximumMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'BDT',
  "pricePeriod" "PricePeriod",
  "descriptionEn" VARCHAR(2000) NOT NULL DEFAULT '',
  "descriptionBn" VARCHAR(2000) NOT NULL DEFAULT '',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "visibility" "RequirementVisibility" NOT NULL DEFAULT 'PRIVATE',
  "state" "RequirementState" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RequirementPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationIntent" (
  "id" TEXT NOT NULL,
  "sourceEventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
  "state" "NotificationIntentState" NOT NULL DEFAULT 'PENDING',
  "metadata" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationIntent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationInboxItem" (
  "id" TEXT NOT NULL,
  "intentId" TEXT NOT NULL,
  "sourceEventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "titleEn" TEXT NOT NULL,
  "titleBn" TEXT NOT NULL,
  "bodyEn" TEXT NOT NULL,
  "bodyBn" TEXT NOT NULL,
  "metadata" JSONB NOT NULL,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationInboxItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationDeliveryAttempt" (
  "id" TEXT NOT NULL,
  "intentId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "state" "NotificationDeliveryState" NOT NULL,
  "failureClass" TEXT,
  "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "nextRetryAt" TIMESTAMP(3),
  CONSTRAINT "NotificationDeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- Existing seeded listings intentionally have no Listing owner under the Slice 2 compatibility
-- constraint. Record their demonstration seller side separately without touching public content.
INSERT INTO "SeededListingSellerContext" (
  "listingId", "sellerUserId", "sellerOrganizationId", "managedByUserId", "updatedAt"
)
SELECT fixture."listingId", fixture."sellerUserId", fixture."sellerOrganizationId", fixture."managedByUserId", CURRENT_TIMESTAMP
FROM (VALUES
  ('lst-demo-property-rent-uttara', 'demo-account-seller', NULL, 'demo-account-seller'),
  ('lst-demo-property-sale-gulshan', NULL, 'demo-organization-market', 'demo-account-professional'),
  ('lst-demo-land-purbachal', NULL, 'demo-organization-market', 'demo-account-professional'),
  ('lst-demo-mobile-mirpur', 'demo-account-seller', NULL, 'demo-account-seller'),
  ('lst-demo-vehicle-dhanmondi', NULL, 'demo-organization-market', 'demo-account-professional'),
  ('lst-demo-service-agrabad', 'demo-account-seller', NULL, 'demo-account-seller'),
  ('lst-demo-job-gulshan', 'demo-account-seller', NULL, 'demo-account-seller'),
  ('lst-demo-rental-camera-mirpur', NULL, 'demo-organization-market', 'demo-account-professional')
) AS fixture("listingId", "sellerUserId", "sellerOrganizationId", "managedByUserId")
WHERE EXISTS (SELECT 1 FROM "Listing" WHERE "id" = fixture."listingId")
  AND EXISTS (SELECT 1 FROM "UserAccount" WHERE "id" = fixture."managedByUserId")
  AND (fixture."sellerUserId" IS NULL OR EXISTS (SELECT 1 FROM "UserAccount" WHERE "id" = fixture."sellerUserId"))
  AND (fixture."sellerOrganizationId" IS NULL OR EXISTS (SELECT 1 FROM "Organization" WHERE "id" = fixture."sellerOrganizationId"));

CREATE UNIQUE INDEX "SavedListing_userId_listingId_key" ON "SavedListing"("userId", "listingId");
CREATE INDEX "SavedListing_userId_createdAt_id_idx" ON "SavedListing"("userId", "createdAt", "id");
CREATE INDEX "SeededListingSellerContext_sellerUserId_listingId_idx" ON "SeededListingSellerContext"("sellerUserId", "listingId");
CREATE INDEX "SeededListingSellerContext_sellerOrganizationId_listingId_idx" ON "SeededListingSellerContext"("sellerOrganizationId", "listingId");
CREATE UNIQUE INDEX "CategoryInteractionPolicy_categoryVersionId_key" ON "CategoryInteractionPolicy"("categoryVersionId");
CREATE UNIQUE INDEX "CategoryInteractionPolicy_categoryVersionId_policyVersion_key" ON "CategoryInteractionPolicy"("categoryVersionId", "policyVersion");
CREATE INDEX "CategoryInteractionPolicy_active_effectiveAt_idx" ON "CategoryInteractionPolicy"("active", "effectiveAt");
CREATE UNIQUE INDEX "CategoryVersion_id_categoryId_key" ON "CategoryVersion"("id", "categoryId");
CREATE UNIQUE INDEX "InteractionRequest_id_listingId_key" ON "InteractionRequest"("id", "listingId");
CREATE INDEX "InteractionRequest_requesterUserId_updatedAt_id_idx" ON "InteractionRequest"("requesterUserId", "updatedAt", "id");
CREATE INDEX "InteractionRequest_sellerUserId_updatedAt_id_idx" ON "InteractionRequest"("sellerUserId", "updatedAt", "id");
CREATE INDEX "InteractionRequest_sellerOrganizationId_updatedAt_id_idx" ON "InteractionRequest"("sellerOrganizationId", "updatedAt", "id");
CREATE INDEX "InteractionRequest_listingId_createdAt_idx" ON "InteractionRequest"("listingId", "createdAt");
CREATE INDEX "InteractionRequest_state_updatedAt_idx" ON "InteractionRequest"("state", "updatedAt");
CREATE UNIQUE INDEX "InteractionRequestTransition_requestId_transitionSequence_key" ON "InteractionRequestTransition"("requestId", "transitionSequence");
CREATE INDEX "InteractionRequestTransition_requestId_occurredAt_id_idx" ON "InteractionRequestTransition"("requestId", "occurredAt", "id");
CREATE UNIQUE INDEX "Conversation_requestId_key" ON "Conversation"("requestId");
CREATE UNIQUE INDEX "Conversation_id_requestId_key" ON "Conversation"("id", "requestId");
CREATE INDEX "Conversation_lastActivityAt_id_idx" ON "Conversation"("lastActivityAt", "id");
CREATE UNIQUE INDEX "ConversationParty_conversationId_partyType_key" ON "ConversationParty"("conversationId", "partyType");
CREATE UNIQUE INDEX "ConversationParty_id_conversationId_key" ON "ConversationParty"("id", "conversationId");
CREATE INDEX "ConversationParty_userId_conversationId_idx" ON "ConversationParty"("userId", "conversationId");
CREATE INDEX "ConversationParty_organizationId_conversationId_idx" ON "ConversationParty"("organizationId", "conversationId");
CREATE UNIQUE INDEX "ConversationMessage_conversationId_sequence_key" ON "ConversationMessage"("conversationId", "sequence");
CREATE INDEX "ConversationMessage_conversationId_sequence_id_idx" ON "ConversationMessage"("conversationId", "sequence", "id");
CREATE INDEX "ConversationMessage_requestId_createdAt_idx" ON "ConversationMessage"("requestId", "createdAt");
CREATE UNIQUE INDEX "ConversationReadState_conversationId_userId_key" ON "ConversationReadState"("conversationId", "userId");
CREATE INDEX "ConversationReadState_userId_updatedAt_idx" ON "ConversationReadState"("userId", "updatedAt");
CREATE INDEX "RequirementPost_ownerUserId_updatedAt_id_idx" ON "RequirementPost"("ownerUserId", "updatedAt", "id");
CREATE INDEX "RequirementPost_state_visibility_categoryId_locationId_expiresAt_id_idx" ON "RequirementPost"("state", "visibility", "categoryId", "locationId", "expiresAt", "id");
CREATE UNIQUE INDEX "NotificationIntent_sourceEventId_userId_channel_key" ON "NotificationIntent"("sourceEventId", "userId", "channel");
CREATE INDEX "NotificationIntent_state_updatedAt_idx" ON "NotificationIntent"("state", "updatedAt");
CREATE UNIQUE INDEX "NotificationInboxItem_intentId_key" ON "NotificationInboxItem"("intentId");
CREATE UNIQUE INDEX "NotificationInboxItem_userId_sourceEventId_key" ON "NotificationInboxItem"("userId", "sourceEventId");
CREATE INDEX "NotificationInboxItem_userId_readAt_createdAt_id_idx" ON "NotificationInboxItem"("userId", "readAt", "createdAt", "id");
CREATE UNIQUE INDEX "NotificationDeliveryAttempt_intentId_attemptNumber_key" ON "NotificationDeliveryAttempt"("intentId", "attemptNumber");
CREATE INDEX "NotificationDeliveryAttempt_state_nextRetryAt_idx" ON "NotificationDeliveryAttempt"("state", "nextRetryAt");

ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_seller_owner_check" CHECK (
  ("sellerUserId" IS NOT NULL AND "sellerOrganizationId" IS NULL)
  OR ("sellerUserId" IS NULL AND "sellerOrganizationId" IS NOT NULL)
);
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publication_source_check" CHECK (
  (
    "listingOrigin" = 'SEEDED'::"ListingOrigin"
    AND "approvedSubmissionVersionId" IS NULL
    AND "publicationDecisionId" IS NULL
    AND "publicationVersionId" IS NULL
    AND "publicProjectionVersion" IS NULL
  ) OR (
    "listingOrigin" = 'USER_CREATED'::"ListingOrigin"
    AND "approvedSubmissionVersionId" IS NOT NULL
    AND "publicationDecisionId" IS NOT NULL
    AND "publicationVersionId" IS NOT NULL
    AND "publicProjectionVersion" IS NOT NULL
    AND "listingVersion" = "publicProjectionVersion"
  )
);
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_requested_time_check" CHECK (
  ("requestedStartAt" IS NULL AND "requestedEndAt" IS NULL)
  OR ("requestedStartAt" IS NOT NULL AND "requestedEndAt" IS NOT NULL AND "requestedStartAt" < "requestedEndAt")
);
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_proposed_time_check" CHECK (
  ("proposedStartAt" IS NULL AND "proposedEndAt" IS NULL)
  OR ("proposedStartAt" IS NOT NULL AND "proposedEndAt" IS NOT NULL AND "proposedStartAt" < "proposedEndAt")
);
ALTER TABLE "ConversationParty" ADD CONSTRAINT "ConversationParty_owner_check" CHECK (
  ("partyType" = 'REQUESTER'::"ConversationPartyType" AND "userId" IS NOT NULL AND "organizationId" IS NULL)
  OR (
    "partyType" = 'SELLER'::"ConversationPartyType"
    AND (("userId" IS NOT NULL AND "organizationId" IS NULL) OR ("userId" IS NULL AND "organizationId" IS NOT NULL))
  )
);
ALTER TABLE "InteractionRequestTransition" ADD CONSTRAINT "InteractionRequestTransition_actor_check" CHECK (
  ("actorSide" = 'SYSTEM'::"InteractionActorSide" AND "actorUserId" IS NULL AND "actorOrganizationId" IS NULL)
  OR ("actorSide" <> 'SYSTEM'::"InteractionActorSide" AND "actorUserId" IS NOT NULL)
);
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_budget_check" CHECK (
  "budgetMinimumMinor" >= 0 AND "budgetMaximumMinor" >= "budgetMinimumMinor"
);
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_description_check" CHECK (
  length(btrim("descriptionEn")) > 0 OR length(btrim("descriptionBn")) > 0
);

ALTER TABLE "SavedListing" ADD CONSTRAINT "SavedListing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedListing" ADD CONSTRAINT "SavedListing_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SeededListingSellerContext" ADD CONSTRAINT "SeededListingSellerContext_owner_check" CHECK (
  ("sellerUserId" IS NOT NULL AND "sellerOrganizationId" IS NULL)
  OR ("sellerUserId" IS NULL AND "sellerOrganizationId" IS NOT NULL)
);
ALTER TABLE "SeededListingSellerContext" ADD CONSTRAINT "SeededListingSellerContext_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SeededListingSellerContext" ADD CONSTRAINT "SeededListingSellerContext_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SeededListingSellerContext" ADD CONSTRAINT "SeededListingSellerContext_sellerOrganizationId_fkey" FOREIGN KEY ("sellerOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SeededListingSellerContext" ADD CONSTRAINT "SeededListingSellerContext_managedByUserId_fkey" FOREIGN KEY ("managedByUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CategoryInteractionPolicy" ADD CONSTRAINT "CategoryInteractionPolicy_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_sellerUserId_fkey" FOREIGN KEY ("sellerUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_sellerOrganizationId_fkey" FOREIGN KEY ("sellerOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_approvedSubmissionVersionId_fkey" FOREIGN KEY ("approvedSubmissionVersionId") REFERENCES "ListingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publicationDecisionId_fkey" FOREIGN KEY ("publicationDecisionId") REFERENCES "ListingReviewDecision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publicationVersionId_fkey" FOREIGN KEY ("publicationVersionId") REFERENCES "ListingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publicLocationId_fkey" FOREIGN KEY ("publicLocationId") REFERENCES "LocationNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_category_binding_fkey" FOREIGN KEY ("categoryVersionId", "categoryId") REFERENCES "CategoryVersion"("id", "categoryId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publication_binding_fkey" FOREIGN KEY ("publicationDecisionId", "approvedSubmissionVersionId", "publicationVersionId", "listingId") REFERENCES "ListingReviewDecision"("id", "reviewedSubmissionVersionId", "resultingListingVersionId", "listingId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "InteractionRequest" ADD CONSTRAINT "InteractionRequest_publication_version_fkey" FOREIGN KEY ("publicationVersionId", "listingId", "publicProjectionVersion") REFERENCES "ListingVersion"("id", "listingId", "version") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InteractionRequestTransition" ADD CONSTRAINT "InteractionRequestTransition_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "InteractionRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequestTransition" ADD CONSTRAINT "InteractionRequestTransition_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InteractionRequestTransition" ADD CONSTRAINT "InteractionRequestTransition_actorOrganizationId_fkey" FOREIGN KEY ("actorOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "InteractionRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationParty" ADD CONSTRAINT "ConversationParty_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationParty" ADD CONSTRAINT "ConversationParty_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationParty" ADD CONSTRAINT "ConversationParty_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "InteractionRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_senderPartyId_fkey" FOREIGN KEY ("senderPartyId") REFERENCES "ConversationParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_conversation_request_fkey" FOREIGN KEY ("conversationId", "requestId") REFERENCES "Conversation"("id", "requestId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_request_listing_fkey" FOREIGN KEY ("requestId", "listingId") REFERENCES "InteractionRequest"("id", "listingId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_sender_party_fkey" FOREIGN KEY ("senderPartyId", "conversationId") REFERENCES "ConversationParty"("id", "conversationId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "ConversationReadState" ADD CONSTRAINT "ConversationReadState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConversationReadState" ADD CONSTRAINT "ConversationReadState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "LocationNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequirementPost" ADD CONSTRAINT "RequirementPost_category_binding_fkey" FOREIGN KEY ("categoryVersionId", "categoryId") REFERENCES "CategoryVersion"("id", "categoryId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "NotificationIntent" ADD CONSTRAINT "NotificationIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NotificationInboxItem" ADD CONSTRAINT "NotificationInboxItem_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "NotificationIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NotificationInboxItem" ADD CONSTRAINT "NotificationInboxItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NotificationDeliveryAttempt" ADD CONSTRAINT "NotificationDeliveryAttempt_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "NotificationIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
