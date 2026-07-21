import { applyDecorators } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { ApiResponseSchemaHost } from "@nestjs/swagger";

import { apiErrorEnvelopeSchema } from "./openapi.schemas.js";

type Schema = ApiResponseSchemaHost["schema"];

const text = { type: "string" } as const;
const nullableText = { type: "string", nullable: true } as const;
const dateTime = { type: "string", format: "date-time" } as const;
const safeListingContextExample: Record<string, unknown> = {
  listingId: "lst_demo_flat",
  slug: "demo-flat-dhanmondi",
  titleEn: "Demonstration apartment",
  titleBn: "Demonstration apartment in Bangla",
  imagePath: "/demo/listing.svg",
  categoryId: "cat_property",
  categoryVersionId: "catver_property_v1",
  publicLocationId: "loc_dhanmondi",
  publicLocationEn: "Dhanmondi",
  publicLocationBn: "Dhanmondi in Bangla",
  priceAmountMinor: "3500000",
  currency: "BDT",
  pricePeriod: "MONTHLY",
  testDataLabel: "Demonstration data",
};

const listingContextSchema: Schema = {
  type: "object",
  required: [
    "listingId",
    "slug",
    "titleEn",
    "titleBn",
    "imagePath",
    "categoryId",
    "categoryVersionId",
    "publicLocationId",
    "publicLocationEn",
    "publicLocationBn",
    "priceAmountMinor",
    "currency",
    "pricePeriod",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    listingId: text,
    slug: text,
    titleEn: text,
    titleBn: text,
    imagePath: text,
    categoryId: text,
    categoryVersionId: text,
    publicLocationId: text,
    publicLocationEn: text,
    publicLocationBn: text,
    priceAmountMinor: text,
    currency: text,
    pricePeriod: { type: "string", enum: ["TOTAL", "MONTHLY", "NEGOTIABLE"] },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
  example: {
    listingId: "lst_demo_flat",
    slug: "demo-flat-dhanmondi",
    titleEn: "Demonstration apartment",
    titleBn: "ডেমোনস্ট্রেশন অ্যাপার্টমেন্ট",
    imagePath: "/demo/listing.svg",
    categoryId: "cat_property",
    categoryVersionId: "catver_property_v1",
    publicLocationId: "loc_dhanmondi",
    publicLocationEn: "Dhanmondi",
    publicLocationBn: "ধানমন্ডি",
    priceAmountMinor: "3500000",
    currency: "BDT",
    pricePeriod: "MONTHLY",
    testDataLabel: "Demonstration data",
  },
};

export const savedListingSchema: Schema = {
  type: "object",
  required: ["id", "listingId", "savedAt", "availability", "listing", "testDataLabel"],
  additionalProperties: false,
  properties: {
    id: text,
    listingId: text,
    savedAt: dateTime,
    availability: { type: "string", enum: ["AVAILABLE", "UNAVAILABLE"] },
    listing: { ...listingContextSchema, nullable: true },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

export const savedListingPageSchema: Schema = {
  type: "object",
  required: ["items", "testDataLabel"],
  additionalProperties: false,
  properties: {
    items: { type: "array", items: savedListingSchema },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

export const savedListingStatusPageSchema: Schema = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        required: ["listingId", "saved"],
        additionalProperties: false,
        properties: { listingId: text, saved: { type: "boolean" } },
      },
    },
  },
};

const requestTransitionSchema: Schema = {
  type: "object",
  required: ["id", "previousState", "nextState", "actorSide", "occurredAt", "reasonCode"],
  additionalProperties: false,
  properties: {
    id: text,
    previousState: nullableText,
    nextState: text,
    actorSide: { type: "string", enum: ["REQUESTER", "SELLER", "SYSTEM"] },
    occurredAt: dateTime,
    reasonCode: nullableText,
  },
};

export const interactionRequestSchema: Schema = {
  type: "object",
  required: [
    "id",
    "conversationId",
    "requestType",
    "state",
    "version",
    "note",
    "requestedStartAt",
    "requestedEndAt",
    "proposedStartAt",
    "proposedEndAt",
    "requesterLabel",
    "listing",
    "transitions",
    "permittedActions",
    "unreadMessageCount",
    "createdAt",
    "updatedAt",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: text,
    conversationId: text,
    requestType: { type: "string", enum: ["CONTACT", "VISIT", "INSPECTION", "RENTAL"] },
    state: {
      type: "string",
      enum: ["REQUESTED", "PROPOSED", "ACCEPTED", "DECLINED", "CANCELLED", "EXPIRED"],
    },
    version: { type: "integer", minimum: 1 },
    note: nullableText,
    requestedStartAt: { ...dateTime, nullable: true },
    requestedEndAt: { ...dateTime, nullable: true },
    proposedStartAt: { ...dateTime, nullable: true },
    proposedEndAt: { ...dateTime, nullable: true },
    requesterLabel: text,
    listing: listingContextSchema,
    transitions: { type: "array", items: requestTransitionSchema },
    permittedActions: { type: "array", items: text },
    unreadMessageCount: { type: "integer", minimum: 0 },
    createdAt: dateTime,
    updatedAt: dateTime,
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
  example: {
    id: "req_demo_visit",
    conversationId: "conv_demo_visit",
    requestType: "VISIT",
    state: "REQUESTED",
    version: 1,
    note: "Could I visit on Friday?",
    requestedStartAt: "2026-07-24T04:00:00.000Z",
    requestedEndAt: "2026-07-24T05:00:00.000Z",
    proposedStartAt: null,
    proposedEndAt: null,
    requesterLabel: "Marketplace member",
    listing: safeListingContextExample,
    transitions: [],
    permittedActions: ["CANCEL"],
    unreadMessageCount: 0,
    createdAt: "2026-07-21T04:00:00.000Z",
    updatedAt: "2026-07-21T04:00:00.000Z",
    testDataLabel: "Demonstration data",
  },
};

function pageSchema(itemSchema: Schema, unread = false): Schema {
  return {
    type: "object",
    required: [
      "items",
      "nextCursor",
      "hasMore",
      ...(unread ? ["unreadCount"] : []),
      "testDataLabel",
    ],
    additionalProperties: false,
    properties: {
      items: { type: "array", items: itemSchema },
      nextCursor: {
        type: "string",
        nullable: true,
        description: "Opaque, actor-scoped, integrity-protected continuation cursor.",
      },
      hasMore: { type: "boolean" },
      ...(unread ? { unreadCount: { type: "integer", minimum: 0 } } : {}),
      testDataLabel: { type: "string", enum: ["Demonstration data"] },
    },
  };
}

export const interactionRequestPageSchema: Schema = pageSchema(interactionRequestSchema);
export const sellerLeadPageSchema: Schema = pageSchema(
  {
    ...interactionRequestSchema,
    required: [...(interactionRequestSchema.required ?? []), "lastActivityAt"],
    properties: { ...interactionRequestSchema.properties, lastActivityAt: dateTime },
  },
  true,
);

const conversationSummarySchema: Schema = {
  type: "object",
  required: [
    "id",
    "requestId",
    "requestType",
    "requestState",
    "listing",
    "counterpartLabel",
    "lastActivityAt",
    "unreadCount",
    "readOnly",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: text,
    requestId: text,
    requestType: text,
    requestState: text,
    listing: listingContextSchema,
    counterpartLabel: text,
    lastActivityAt: dateTime,
    unreadCount: { type: "integer", minimum: 0 },
    readOnly: { type: "boolean" },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

export const conversationPageSchema: Schema = pageSchema(conversationSummarySchema, true);
export const conversationDetailSchema: Schema = {
  ...conversationSummarySchema,
  required: [...(conversationSummarySchema.required ?? []), "latestSequence"],
  properties: { ...conversationSummarySchema.properties, latestSequence: text },
};

export const conversationMessageSchema: Schema = {
  type: "object",
  required: ["id", "requestId", "listingId", "sequence", "body", "senderSide", "sentAt"],
  additionalProperties: false,
  properties: {
    id: text,
    requestId: text,
    listingId: text,
    sequence: text,
    body: text,
    senderSide: { type: "string", enum: ["REQUESTER", "SELLER"] },
    sentAt: dateTime,
  },
  example: {
    id: "msg_demo_1",
    requestId: "req_demo_visit",
    listingId: "lst_demo_flat",
    sequence: "1",
    body: "Friday works for me.",
    senderSide: "SELLER",
    sentAt: "2026-07-21T04:05:00.000Z",
  },
};
export const conversationMessagePageSchema: Schema = {
  ...pageSchema(conversationMessageSchema),
  required: ["items", "nextCursor", "hasMore"],
  properties: {
    items: { type: "array", items: conversationMessageSchema },
    nextCursor: {
      type: "string",
      nullable: true,
      description: "Opaque, actor-scoped, integrity-protected continuation cursor.",
    },
    hasMore: { type: "boolean" },
  },
};

export const requirementSchema: Schema = {
  type: "object",
  required: [
    "id",
    "categoryId",
    "categoryVersionId",
    "locationId",
    "locationLabelEn",
    "locationLabelBn",
    "includeDescendantLocations",
    "budgetMinimumMinor",
    "budgetMaximumMinor",
    "currency",
    "pricePeriod",
    "descriptionEn",
    "descriptionBn",
    "expiresAt",
    "visibility",
    "state",
    "version",
    "createdAt",
    "updatedAt",
    "permittedActions",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: text,
    categoryId: text,
    categoryVersionId: text,
    locationId: text,
    locationLabelEn: text,
    locationLabelBn: text,
    includeDescendantLocations: { type: "boolean" },
    budgetMinimumMinor: text,
    budgetMaximumMinor: text,
    currency: text,
    pricePeriod: nullableText,
    descriptionEn: text,
    descriptionBn: text,
    expiresAt: dateTime,
    visibility: { type: "string", enum: ["PRIVATE", "MATCHING_SELLERS"] },
    state: { type: "string", enum: ["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "EXPIRED"] },
    version: { type: "integer", minimum: 1 },
    createdAt: dateTime,
    updatedAt: dateTime,
    permittedActions: { type: "array", items: text },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
  example: {
    id: "rqt_demo_private",
    categoryId: "cat_property",
    categoryVersionId: "catver_property_v1",
    locationId: "loc_dhanmondi",
    locationLabelEn: "Dhanmondi",
    locationLabelBn: "ধানমন্ডি",
    includeDescendantLocations: false,
    budgetMinimumMinor: "2500000",
    budgetMaximumMinor: "4000000",
    currency: "BDT",
    pricePeriod: "MONTHLY",
    descriptionEn: "Looking for a two-bedroom apartment.",
    descriptionBn: "দুই বেডরুমের অ্যাপার্টমেন্ট খুঁজছি।",
    expiresAt: "2026-09-01T18:00:00.000Z",
    visibility: "PRIVATE",
    state: "DRAFT",
    version: 1,
    createdAt: "2026-07-21T04:00:00.000Z",
    updatedAt: "2026-07-21T04:00:00.000Z",
    permittedActions: ["EDIT", "ACTIVATE", "DELETE"],
    testDataLabel: "Demonstration data",
  },
};

export const requirementPageSchema: Schema = {
  type: "object",
  required: ["items", "testDataLabel"],
  additionalProperties: false,
  properties: {
    items: { type: "array", items: requirementSchema },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};
const matchingRequirementSchema: Schema = {
  type: "object",
  required: [
    "id",
    "categoryId",
    "categoryLabelEn",
    "categoryLabelBn",
    "locationId",
    "locationLabelEn",
    "locationLabelBn",
    "includeDescendantLocations",
    "budgetMinimumMinor",
    "budgetMaximumMinor",
    "currency",
    "pricePeriod",
    "descriptionEn",
    "descriptionBn",
    "expiresAt",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: text,
    categoryId: text,
    categoryLabelEn: text,
    categoryLabelBn: text,
    locationId: text,
    locationLabelEn: text,
    locationLabelBn: text,
    includeDescendantLocations: { type: "boolean" },
    budgetMinimumMinor: text,
    budgetMaximumMinor: text,
    currency: text,
    pricePeriod: nullableText,
    descriptionEn: text,
    descriptionBn: text,
    expiresAt: dateTime,
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};
export const matchingRequirementPageSchema: Schema = pageSchema(matchingRequirementSchema);

const notificationSchema: Schema = {
  type: "object",
  required: [
    "id",
    "eventType",
    "titleEn",
    "titleBn",
    "bodyEn",
    "bodyBn",
    "metadata",
    "readAt",
    "createdAt",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: text,
    eventType: text,
    titleEn: text,
    titleBn: text,
    bodyEn: text,
    bodyBn: text,
    metadata: { type: "object", additionalProperties: { type: "string" } },
    readAt: { ...dateTime, nullable: true },
    createdAt: dateTime,
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
  example: {
    id: "ntf_demo_request",
    eventType: "interaction.request.created",
    titleEn: "New marketplace request",
    titleBn: "নতুন মার্কেটপ্লেস অনুরোধ",
    bodyEn: "A member sent a request about your listing.",
    bodyBn: "একজন সদস্য আপনার তালিকা সম্পর্কে অনুরোধ পাঠিয়েছেন।",
    metadata: { requestId: "req_demo_visit" },
    readAt: null,
    createdAt: "2026-07-21T04:00:00.000Z",
    testDataLabel: "Demonstration data",
  },
};
export const notificationPageSchema: Schema = pageSchema(notificationSchema, true);
export const notificationSchemaForResponse: Schema = notificationSchema;
export const unreadCountSchema: Schema = {
  type: "object",
  required: ["unreadCount"],
  additionalProperties: false,
  properties: { unreadCount: { type: "integer", minimum: 0 } },
};

export const createRequestBodySchema: Schema = {
  type: "object",
  required: ["listingId", "requestType"],
  additionalProperties: false,
  properties: {
    listingId: text,
    requestType: { type: "string", enum: ["CONTACT", "VISIT", "INSPECTION", "RENTAL"] },
    note: { type: "string", maxLength: 1_000 },
    requestedStartAt: dateTime,
    requestedEndAt: dateTime,
  },
};

export const respondRequestBodySchema: Schema = {
  type: "object",
  required: ["action", "expectedVersion"],
  additionalProperties: false,
  properties: {
    action: { type: "string", enum: ["ACCEPT", "PROPOSE", "DECLINE"] },
    expectedVersion: { type: "integer", minimum: 1 },
    proposedStartAt: dateTime,
    proposedEndAt: dateTime,
    reasonCode: { type: "string", maxLength: 80 },
  },
};

export const cancelRequestBodySchema: Schema = {
  type: "object",
  required: ["expectedVersion"],
  additionalProperties: false,
  properties: {
    expectedVersion: { type: "integer", minimum: 1 },
    reasonCode: { type: "string", maxLength: 80 },
  },
};

export const messageBodySchema: Schema = {
  type: "object",
  required: ["body"],
  additionalProperties: false,
  properties: { body: { type: "string", minLength: 1, maxLength: 2_000 } },
};

export const readConversationBodySchema: Schema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

export const readConversationResponseSchema: Schema = {
  type: "object",
  required: ["conversationId", "lastReadSequence", "unreadCount"],
  additionalProperties: false,
  properties: {
    conversationId: text,
    lastReadSequence: { type: "string", pattern: "^[0-9]+$" },
    unreadCount: { type: "integer", enum: [0] },
  },
};

export const requirementBodySchema: Schema = {
  type: "object",
  required: [
    "categoryId",
    "locationId",
    "includeDescendantLocations",
    "budgetMinimumMinor",
    "budgetMaximumMinor",
    "currency",
    "descriptionEn",
    "descriptionBn",
    "expiresAt",
    "visibility",
  ],
  additionalProperties: false,
  properties: {
    categoryId: text,
    locationId: text,
    includeDescendantLocations: { type: "boolean" },
    budgetMinimumMinor: text,
    budgetMaximumMinor: text,
    currency: { type: "string", enum: ["BDT"] },
    pricePeriod: nullableText,
    descriptionEn: { type: "string", minLength: 1, maxLength: 2_000 },
    descriptionBn: { type: "string", minLength: 1, maxLength: 2_000 },
    expiresAt: dateTime,
    visibility: { type: "string", enum: ["PRIVATE", "MATCHING_SELLERS"] },
  },
};

export const updateRequirementBodySchema: Schema = {
  ...requirementBodySchema,
  required: ["expectedVersion"],
  properties: {
    ...requirementBodySchema.properties,
    expectedVersion: { type: "integer", minimum: 1 },
  },
};

export const transitionRequirementBodySchema: Schema = {
  type: "object",
  required: ["expectedVersion"],
  additionalProperties: false,
  properties: { expectedVersion: { type: "integer", minimum: 1 } },
};

export function ApiPrivateRead(schema: Schema, description: string) {
  return applyDecorators(
    ApiOkResponse({ description, schema }),
    ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema }),
    ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema }),
    ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema }),
  );
}

export function ApiOpaqueCursorPagination() {
  return applyDecorators(
    ApiQuery({
      name: "cursor",
      required: false,
      type: String,
      description: "Opaque, actor-scoped, integrity-protected continuation cursor; do not parse.",
    }),
    ApiQuery({ name: "limit", required: false, type: Number, minimum: 1, maximum: 50 }),
  );
}

export function ApiPrivateMutation(options: {
  body?: Schema;
  response?: Schema;
  description: string;
  idempotent?: boolean;
  created?: boolean;
  noContent?: boolean;
  rateLimited?: boolean;
}) {
  const responseDecorator = options.noContent
    ? ApiNoContentResponse({ description: options.description })
    : options.created
      ? ApiCreatedResponse({ description: options.description, schema: options.response })
      : ApiOkResponse({ description: options.description, schema: options.response });
  return applyDecorators(
    ApiHeader({
      name: "origin",
      required: true,
      description: "Must match the configured web origin.",
    }),
    ApiHeader({ name: "x-csrf-token", required: true, description: "Double-submit CSRF token." }),
    ...(options.idempotent
      ? [
          ApiHeader({
            name: "idempotency-key",
            required: true,
            description: "Actor-scoped replay key; reuse with a different body returns 409.",
          }),
        ]
      : []),
    ...(options.body ? [ApiBody({ schema: options.body })] : []),
    responseDecorator,
    ApiBadRequestResponse({ schema: apiErrorEnvelopeSchema }),
    ApiUnauthorizedResponse({ schema: apiErrorEnvelopeSchema }),
    ApiForbiddenResponse({ schema: apiErrorEnvelopeSchema }),
    ApiNotFoundResponse({ schema: apiErrorEnvelopeSchema }),
    ApiConflictResponse({
      description: "Stale expectedVersion or idempotency-key payload conflict.",
      schema: apiErrorEnvelopeSchema,
    }),
    ...(options.rateLimited
      ? [ApiTooManyRequestsResponse({ schema: apiErrorEnvelopeSchema })]
      : []),
  );
}
