import type { PricePeriod, PublicListingDto } from "./marketplace.js";

export const interactionRequestTypes = ["CONTACT", "VISIT", "INSPECTION", "RENTAL"] as const;
export type InteractionRequestType = (typeof interactionRequestTypes)[number];

export const interactionRequestStates = [
  "REQUESTED",
  "PROPOSED",
  "ACCEPTED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type InteractionRequestState = (typeof interactionRequestStates)[number];

export const requirementStates = ["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "EXPIRED"] as const;
export type RequirementState = (typeof requirementStates)[number];

export const requirementVisibilities = ["PRIVATE", "MATCHING_SELLERS"] as const;
export type RequirementVisibility = (typeof requirementVisibilities)[number];

export const notificationChannels = ["IN_APP"] as const;
export type NotificationChannel = (typeof notificationChannels)[number];

export interface CategoryInteractionPolicyDto {
  categoryId: string;
  categoryVersionId: string;
  policyVersion: number;
  allowedRequestTypes: InteractionRequestType[];
  requestedTimeTypes: InteractionRequestType[];
}

export interface SavedListingDto {
  id: string;
  listingId: string;
  savedAt: string;
  availability: "AVAILABLE" | "UNAVAILABLE";
  listing: PublicListingDto | null;
  testDataLabel: "Demonstration data";
}

export interface SavedListingPageDto {
  items: SavedListingDto[];
  testDataLabel: "Demonstration data";
}

export interface SavedListingStatusDto {
  listingId: string;
  saved: boolean;
}

export interface InteractionListingContextDto {
  listingId: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  imagePath: string;
  categoryId: string;
  categoryVersionId: string;
  publicLocationId: string;
  publicLocationEn: string;
  publicLocationBn: string;
  priceAmountMinor: string;
  currency: string;
  pricePeriod: PricePeriod;
  testDataLabel: "Demonstration data";
}

export interface InteractionRequestTransitionDto {
  id: string;
  previousState: InteractionRequestState | null;
  nextState: InteractionRequestState;
  actorSide: "REQUESTER" | "SELLER" | "SYSTEM";
  occurredAt: string;
  reasonCode: string | null;
}

export interface InteractionRequestDto {
  id: string;
  conversationId: string;
  requestType: InteractionRequestType;
  state: InteractionRequestState;
  version: number;
  note: string | null;
  requestedStartAt: string | null;
  requestedEndAt: string | null;
  proposedStartAt: string | null;
  proposedEndAt: string | null;
  requesterLabel: string;
  listing: InteractionListingContextDto;
  transitions: InteractionRequestTransitionDto[];
  permittedActions: string[];
  unreadMessageCount: number;
  createdAt: string;
  updatedAt: string;
  testDataLabel: "Demonstration data";
}

export interface InteractionRequestPageDto {
  items: InteractionRequestDto[];
  nextCursor: string | null;
  hasMore: boolean;
  testDataLabel: "Demonstration data";
}

export interface CreateInteractionRequestInput {
  listingId: string;
  requestType: InteractionRequestType;
  note?: string | undefined;
  requestedStartAt?: string | undefined;
  requestedEndAt?: string | undefined;
}

export interface RespondInteractionRequestInput {
  action: "ACCEPT" | "PROPOSE" | "DECLINE";
  expectedVersion: number;
  proposedStartAt?: string | undefined;
  proposedEndAt?: string | undefined;
  reasonCode?: string | undefined;
}

export interface CancelInteractionRequestInput {
  expectedVersion: number;
  reasonCode?: string | undefined;
}

export interface ConversationSummaryDto {
  id: string;
  requestId: string;
  requestType: InteractionRequestType;
  requestState: InteractionRequestState;
  listing: InteractionListingContextDto;
  counterpartLabel: string;
  lastActivityAt: string;
  unreadCount: number;
  readOnly: boolean;
  testDataLabel: "Demonstration data";
}

export interface ConversationPageDto {
  items: ConversationSummaryDto[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
  testDataLabel: "Demonstration data";
}

export interface ConversationMessageDto {
  id: string;
  requestId: string;
  listingId: string;
  sequence: string;
  body: string;
  senderSide: "REQUESTER" | "SELLER";
  sentAt: string;
}

export interface ConversationMessagePageDto {
  items: ConversationMessageDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ConversationDetailDto extends ConversationSummaryDto {
  latestSequence: string;
}

export interface RequirementDto {
  id: string;
  categoryId: string;
  categoryVersionId: string;
  locationId: string;
  locationLabelEn: string;
  locationLabelBn: string;
  includeDescendantLocations: boolean;
  budgetMinimumMinor: string;
  budgetMaximumMinor: string;
  currency: string;
  pricePeriod: PricePeriod | null;
  descriptionEn: string;
  descriptionBn: string;
  expiresAt: string;
  visibility: RequirementVisibility;
  state: RequirementState;
  version: number;
  createdAt: string;
  updatedAt: string;
  permittedActions: string[];
  testDataLabel: "Demonstration data";
}

export interface RequirementPageDto {
  items: RequirementDto[];
  testDataLabel: "Demonstration data";
}

export interface MatchingRequirementDto {
  id: string;
  categoryId: string;
  categoryLabelEn: string;
  categoryLabelBn: string;
  locationId: string;
  locationLabelEn: string;
  locationLabelBn: string;
  includeDescendantLocations: boolean;
  budgetMinimumMinor: string;
  budgetMaximumMinor: string;
  currency: string;
  pricePeriod: PricePeriod | null;
  descriptionEn: string;
  descriptionBn: string;
  expiresAt: string;
  testDataLabel: "Demonstration data";
}

export interface MatchingRequirementPageDto {
  items: MatchingRequirementDto[];
  nextCursor: string | null;
  hasMore: boolean;
  testDataLabel: "Demonstration data";
}

export interface SellerLeadDto extends InteractionRequestDto {
  lastActivityAt: string;
}

export interface SellerLeadPageDto {
  items: SellerLeadDto[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
  testDataLabel: "Demonstration data";
}

export interface NotificationInboxItemDto {
  id: string;
  eventType: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  metadata: Record<string, string>;
  readAt: string | null;
  createdAt: string;
  testDataLabel: "Demonstration data";
}

export interface NotificationPageDto {
  items: NotificationInboxItemDto[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
  testDataLabel: "Demonstration data";
}
