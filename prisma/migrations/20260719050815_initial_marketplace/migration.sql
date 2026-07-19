-- Enable deterministic multilingual similarity search.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "AliasLocale" AS ENUM ('EN', 'BN', 'BANGLISH');

-- CreateEnum
CREATE TYPE "CategoryRiskTier" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "FilterType" AS ENUM ('SELECT', 'RANGE', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "ListingMode" AS ENUM ('BUY', 'RENT', 'SERVICE', 'JOB');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'PUBLISHED', 'STALE', 'RESTRICTED', 'REJECTED', 'CLOSED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('COUNTRY', 'DIVISION', 'DISTRICT', 'CITY', 'UPAZILA', 'AREA');

-- CreateEnum
CREATE TYPE "PricePeriod" AS ENUM ('FIXED', 'HOUR', 'DAY', 'WEEK', 'MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "SellerType" AS ENUM ('INDIVIDUAL', 'AGENT', 'BUSINESS', 'DEALER', 'EMPLOYER');

-- CreateEnum
CREATE TYPE "TestDataClass" AS ENUM ('DEMONSTRATION');

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "parentId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "activationVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoryVersion" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "labelEn" TEXT NOT NULL,
    "labelBn" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionBn" TEXT NOT NULL,
    "supportedModes" "ListingMode"[],
    "riskTier" "CategoryRiskTier" NOT NULL,
    "publicAttributeSchema" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CategoryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoryAlias" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "normalizedAlias" TEXT NOT NULL,
    "locale" "AliasLocale" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CategoryAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoryFilterDefinition" (
    "id" TEXT NOT NULL,
    "categoryVersionId" TEXT NOT NULL,
    "fieldId" TEXT NOT NULL,
    "labelEn" TEXT NOT NULL,
    "labelBn" TEXT NOT NULL,
    "type" "FilterType" NOT NULL,
    "allowedValues" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "CategoryFilterDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationNode" (
    "id" TEXT NOT NULL,
    "parentId" TEXT,
    "type" "LocationType" NOT NULL,
    "canonicalNameEn" TEXT NOT NULL,
    "canonicalNameBn" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "activationVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocationNode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationAlias" (
    "id" TEXT NOT NULL,
    "targetLocationId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "normalizedAlias" TEXT NOT NULL,
    "locale" "AliasLocale" NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Listing" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "titleEn" TEXT NOT NULL,
    "titleBn" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "descriptionBn" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "categoryVersionId" TEXT NOT NULL,
    "status" "ListingStatus" NOT NULL,
    "priceAmountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "pricePeriod" "PricePeriod" NOT NULL,
    "publicLocationId" TEXT NOT NULL,
    "publicLocationEn" TEXT NOT NULL,
    "publicLocationBn" TEXT NOT NULL,
    "publicAttributes" JSONB NOT NULL,
    "sellerType" "SellerType" NOT NULL,
    "freshnessAt" TIMESTAMP(3) NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "imagePath" TEXT NOT NULL,
    "testDataClass" "TestDataClass" NOT NULL DEFAULT 'DEMONSTRATION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingSearchDocument" (
    "listingId" TEXT NOT NULL,
    "listingVersion" INTEGER NOT NULL,
    "categoryId" TEXT NOT NULL,
    "categoryVersionId" TEXT NOT NULL,
    "canonicalLocationIds" TEXT[],
    "titleEn" TEXT NOT NULL,
    "titleBn" TEXT NOT NULL,
    "normalizedTerms" TEXT[],
    "publicAttributes" JSONB NOT NULL,
    "priceAmountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "pricePeriod" "PricePeriod" NOT NULL,
    "sellerType" "SellerType" NOT NULL,
    "freshnessAt" TIMESTAMP(3) NOT NULL,
    "publicationState" "ListingStatus" NOT NULL,
    "activationVersion" INTEGER NOT NULL,
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "testDataClass" "TestDataClass" NOT NULL DEFAULT 'DEMONSTRATION',

    CONSTRAINT "ListingSearchDocument_pkey" PRIMARY KEY ("listingId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_parentId_active_idx" ON "Category"("parentId", "active");

-- CreateIndex
CREATE INDEX "CategoryVersion_categoryId_active_idx" ON "CategoryVersion"("categoryId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryVersion_categoryId_version_key" ON "CategoryVersion"("categoryId", "version");

-- CreateIndex
CREATE INDEX "CategoryAlias_categoryId_active_idx" ON "CategoryAlias"("categoryId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryAlias_normalizedAlias_locale_key" ON "CategoryAlias"("normalizedAlias", "locale");

-- CreateIndex
CREATE INDEX "CategoryFilterDefinition_categoryVersionId_active_sortOrder_idx" ON "CategoryFilterDefinition"("categoryVersionId", "active", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryFilterDefinition_categoryVersionId_fieldId_key" ON "CategoryFilterDefinition"("categoryVersionId", "fieldId");

-- CreateIndex
CREATE UNIQUE INDEX "LocationNode_slug_key" ON "LocationNode"("slug");

-- CreateIndex
CREATE INDEX "LocationNode_parentId_active_idx" ON "LocationNode"("parentId", "active");

-- CreateIndex
CREATE INDEX "LocationNode_type_active_idx" ON "LocationNode"("type", "active");

-- CreateIndex
CREATE INDEX "LocationAlias_targetLocationId_active_idx" ON "LocationAlias"("targetLocationId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "LocationAlias_normalizedAlias_locale_key" ON "LocationAlias"("normalizedAlias", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "Listing_slug_key" ON "Listing"("slug");

-- CreateIndex
CREATE INDEX "Listing_status_categoryId_publicLocationId_idx" ON "Listing"("status", "categoryId", "publicLocationId");

-- CreateIndex
CREATE INDEX "Listing_publishedAt_expiresAt_idx" ON "Listing"("publishedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "ListingSearchDocument_categoryId_publicationState_idx" ON "ListingSearchDocument"("categoryId", "publicationState");

-- CreateIndex
CREATE INDEX "ListingSearchDocument_freshnessAt_idx" ON "ListingSearchDocument"("freshnessAt");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryVersion" ADD CONSTRAINT "CategoryVersion_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryAlias" ADD CONSTRAINT "CategoryAlias_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryFilterDefinition" ADD CONSTRAINT "CategoryFilterDefinition_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationNode" ADD CONSTRAINT "LocationNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "LocationNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationAlias" ADD CONSTRAINT "LocationAlias_targetLocationId_fkey" FOREIGN KEY ("targetLocationId") REFERENCES "LocationNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_publicLocationId_fkey" FOREIGN KEY ("publicLocationId") REFERENCES "LocationNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSearchDocument" ADD CONSTRAINT "ListingSearchDocument_categoryVersionId_fkey" FOREIGN KEY ("categoryVersionId") REFERENCES "CategoryVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Public-safe multilingual similarity indexes.
CREATE INDEX "CategoryAlias_normalizedAlias_trgm_idx" ON "CategoryAlias" USING GIN ("normalizedAlias" gin_trgm_ops);
CREATE INDEX "LocationAlias_normalizedAlias_trgm_idx" ON "LocationAlias" USING GIN ("normalizedAlias" gin_trgm_ops);
CREATE INDEX "ListingSearchDocument_titleEn_trgm_idx" ON "ListingSearchDocument" USING GIN ("titleEn" gin_trgm_ops);
CREATE INDEX "ListingSearchDocument_titleBn_trgm_idx" ON "ListingSearchDocument" USING GIN ("titleBn" gin_trgm_ops);
