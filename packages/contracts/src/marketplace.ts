export type Locale = "en" | "bn";

export interface LocalizedText {
  en: string;
  bn: string;
}

export type ListingStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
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
