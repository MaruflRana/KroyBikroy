import type {
  LocalizedText,
  PublicAttributeValue,
  PublicCategorySummary,
  PublicListingDto,
  PublicListingPrice,
  PublicLocationSummary,
  SellerType,
} from "@kroybikroy/contracts";

export interface ListingVisibilityInput {
  status:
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
  categoryActive: boolean;
  locationActive: boolean;
  publishedAt: Date | null;
  expiresAt: Date | null;
}

export interface ListingPublicSource {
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
  exactCoordinates?: { latitude: number; longitude: number };
  exactPrivateAddress?: string;
  privateIdentifier?: string;
  evidenceReferences?: string[];
  internalNotes?: string;
  contactPhone?: string;
}

export function isListingPubliclyVisible(input: ListingVisibilityInput, at: Date): boolean {
  return (
    input.status === "PUBLISHED" &&
    input.categoryActive &&
    input.locationActive &&
    input.publishedAt !== null &&
    input.publishedAt.getTime() <= at.getTime() &&
    (input.expiresAt === null || input.expiresAt.getTime() > at.getTime())
  );
}

export function toPublicListingDto(source: ListingPublicSource): PublicListingDto {
  return {
    id: source.id,
    slug: source.slug,
    title: source.title,
    description: source.description,
    category: source.category,
    status: source.status,
    price: source.price,
    publicLocation: source.publicLocation,
    publicAttributes: source.publicAttributes,
    sellerType: source.sellerType,
    freshnessAt: source.freshnessAt,
    publishedAt: source.publishedAt,
    imagePath: source.imagePath,
    testDataLabel: source.testDataLabel,
  };
}
