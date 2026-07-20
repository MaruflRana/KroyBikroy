export type Locale = "en" | "bn";

export interface LocalizedText {
  en: string;
  bn: string;
}

export type ListingStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "NEEDS_REVISION"
  | "PUBLISHED"
  | "STALE"
  | "RESTRICTED"
  | "REJECTED"
  | "CLOSED"
  | "EXPIRED";

export type PricePeriod = "FIXED" | "HOUR" | "DAY" | "WEEK" | "MONTH" | "YEAR";
export type SellerType = "INDIVIDUAL" | "AGENT" | "BUSINESS" | "DEALER" | "EMPLOYER";
export type PublicAttributeValue = string | number | boolean | string[];

export interface PublicCategorySummary {
  id: string;
  slug: string;
  label: LocalizedText;
}

export interface PublicCategoryDto extends PublicCategorySummary {
  description: LocalizedText;
  supportedModes: ("BUY" | "RENT" | "SERVICE" | "JOB")[];
  filters: {
    fieldId: string;
    label: LocalizedText;
    type: "SELECT" | "RANGE" | "BOOLEAN";
    allowedValues: PublicAttributeValue[];
  }[];
}

export interface PublicLocationSummary {
  id: string;
  label: LocalizedText;
  approximate: true;
}

export interface PublicLocationDto extends PublicLocationSummary {
  slug: string;
  type: "COUNTRY" | "DIVISION" | "DISTRICT" | "CITY" | "UPAZILA" | "AREA";
  canonicalNameEn: string;
  canonicalNameBn: string;
  path: LocalizedText;
}

export interface PublicListingPrice {
  amountMinor: number;
  currency: "BDT";
  period: PricePeriod;
}

export interface PublicListingDto {
  id: string;
  slug: string;
  title: LocalizedText;
  description: LocalizedText;
  category: PublicCategorySummary;
  status: "PUBLISHED";
  price: PublicListingPrice;
  publicLocation: PublicLocationSummary;
  publicAttributes: Record<string, PublicAttributeValue>;
  sellerType: SellerType;
  freshnessAt: string;
  publishedAt: string;
  imagePath: string;
  interactionPolicy?: {
    policyVersion: number;
    allowedRequestTypes: ("CONTACT" | "VISIT" | "INSPECTION" | "RENTAL")[];
    requestedTimeTypes: ("CONTACT" | "VISIT" | "INSPECTION" | "RENTAL")[];
  };
  testDataLabel: "Demonstration data";
}

export type SearchRescueAction = "REMOVE_FILTERS" | "WIDEN_LOCATION" | "POST_REQUIREMENT";

export interface SearchResponseDto {
  items: PublicListingDto[];
  query: {
    text: string;
    categoryId: string | null;
    locationId: string | null;
  };
  meta: {
    total: number;
    testDataLabel: "Demonstration data";
  };
  rescueActions: SearchRescueAction[];
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    messageKey: string;
    requestId: string;
    fieldErrors: { fieldId: string; code: string; messageKey: string }[];
    retryable: boolean;
    currentVersion?: number;
  };
}

export interface CategoryAttributeFieldDto {
  id: string;
  type: "string" | "enum" | "number" | "boolean";
  required: boolean;
  public: true;
  label: LocalizedText;
  allowedValues?: string[];
  allowedValueLabels?: Record<string, LocalizedText>;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
}

export interface ListingDraftDto {
  id: string;
  version: number;
  status: "DRAFT" | "SUBMITTED";
  intent: "BUY" | "RENT" | "SERVICE" | "JOB";
  title: LocalizedText;
  description: LocalizedText;
  category: PublicCategorySummary & {
    versionId: string;
    attributeSchema: { version: 1; fields: CategoryAttributeFieldDto[] };
  };
  price: PublicListingPrice | null;
  publicLocation: PublicLocationSummary | null;
  publicAttributes: Record<string, string | number | boolean>;
  sellerType: SellerType;
  owner: { type: "INDIVIDUAL" | "ORGANIZATION"; id: string };
  imagePath: string;
  mediaNotice: LocalizedText;
  updatedAt: string;
  testDataLabel: "Demonstration data";
}

export interface PostingConfigurationDto {
  categories: (PublicCategorySummary & {
    supportedModes: ("BUY" | "RENT" | "SERVICE" | "JOB")[];
    versionId: string;
    attributeSchema: { version: 1; fields: CategoryAttributeFieldDto[] };
  })[];
  locations: PublicLocationSummary[];
  testDataLabel: "Demonstration data";
}
