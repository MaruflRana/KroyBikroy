import type { ApiResponseSchemaHost } from "@nestjs/swagger";

type SchemaObject = ApiResponseSchemaHost["schema"];

const localizedTextSchema: SchemaObject = {
  type: "object",
  required: ["en", "bn"],
  additionalProperties: false,
  properties: { en: { type: "string" }, bn: { type: "string" } },
};

export const apiErrorEnvelopeSchema: SchemaObject = {
  type: "object",
  required: ["error"],
  additionalProperties: false,
  properties: {
    error: {
      type: "object",
      required: ["code", "messageKey", "requestId", "fieldErrors", "retryable"],
      additionalProperties: false,
      properties: {
        code: { type: "string" },
        messageKey: { type: "string" },
        requestId: { type: "string" },
        fieldErrors: {
          type: "array",
          items: {
            type: "object",
            required: ["fieldId", "code", "messageKey"],
            additionalProperties: false,
            properties: {
              fieldId: { type: "string" },
              code: { type: "string" },
              messageKey: { type: "string" },
            },
          },
        },
        retryable: { type: "boolean" },
        currentVersion: { type: "integer", minimum: 1 },
      },
    },
  },
};

const accountSchema: SchemaObject = {
  type: "object",
  required: [
    "id",
    "displayName",
    "preferredLocale",
    "accountPath",
    "onboardingComplete",
    "selectedOrganizationId",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    displayName: { type: "string", nullable: true },
    preferredLocale: { type: "string", enum: ["EN", "BN"] },
    accountPath: {
      type: "string",
      nullable: true,
      enum: ["INDIVIDUAL", "INDIVIDUAL_SELLER", "PROFESSIONAL"],
    },
    onboardingComplete: { type: "boolean" },
    selectedOrganizationId: { type: "string", nullable: true },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

const sessionSummarySchema: SchemaObject = {
  type: "object",
  required: ["id", "expiresAt"],
  additionalProperties: false,
  properties: {
    id: { type: "string", format: "uuid" },
    expiresAt: { type: "string", format: "date-time" },
  },
};

export const accountResponseSchema: SchemaObject = {
  type: "object",
  required: ["account"],
  additionalProperties: false,
  properties: { account: accountSchema },
};

export const authStateResponseSchema: SchemaObject = {
  type: "object",
  required: ["account", "session"],
  additionalProperties: false,
  properties: { account: accountSchema, session: sessionSummarySchema },
};

export const sessionsResponseSchema: SchemaObject = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "createdAt", "lastSeenAt", "expiresAt"],
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
          lastSeenAt: { type: "string", format: "date-time" },
          expiresAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
};

const organizationSchema: SchemaObject = {
  type: "object",
  required: ["id", "name", "slug", "synthetic", "role", "selected", "testDataLabel"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    slug: { type: "string" },
    synthetic: { type: "boolean" },
    role: { type: "string", enum: ["OWNER", "POSTER", "VIEWER"] },
    selected: { type: "boolean" },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

export const organizationsResponseSchema: SchemaObject = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: { items: { type: "array", items: organizationSchema } },
};

export const organizationResponseSchema: SchemaObject = {
  type: "object",
  required: ["organization"],
  additionalProperties: false,
  properties: { organization: organizationSchema },
};

const attributeFieldSchema: SchemaObject = {
  type: "object",
  required: ["id", "type", "required", "public", "label"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    type: { type: "string", enum: ["string", "enum", "number", "boolean"] },
    required: { type: "boolean" },
    public: { type: "boolean", enum: [true] },
    label: localizedTextSchema,
    allowedValues: { type: "array", items: { type: "string" } },
    allowedValueLabels: {
      type: "object",
      additionalProperties: localizedTextSchema,
    },
    minLength: { type: "integer", minimum: 0 },
    maxLength: { type: "integer", minimum: 1 },
    minimum: { type: "number" },
    maximum: { type: "number" },
  },
};

const attributeSchema: SchemaObject = {
  type: "object",
  required: ["version", "fields"],
  additionalProperties: false,
  properties: {
    version: { type: "integer", enum: [1] },
    fields: { type: "array", items: attributeFieldSchema },
  },
};

const categorySchema: SchemaObject = {
  type: "object",
  required: ["id", "slug", "label", "versionId", "attributeSchema"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    slug: { type: "string" },
    label: localizedTextSchema,
    versionId: { type: "string" },
    supportedModes: {
      type: "array",
      items: { type: "string", enum: ["BUY", "RENT", "SERVICE", "JOB"] },
    },
    attributeSchema,
  },
};

const reviewCategorySchema: SchemaObject = {
  type: "object",
  required: ["id", "slug", "label", "versionId"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    slug: { type: "string" },
    label: localizedTextSchema,
    versionId: { type: "string" },
  },
};

const locationSchema: SchemaObject = {
  type: "object",
  required: ["id", "label", "approximate"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    label: localizedTextSchema,
    approximate: { type: "boolean", enum: [true] },
  },
};

const sellerListingStatusSchema: SchemaObject = {
  type: "string",
  enum: ["DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_REVISION", "REJECTED", "PUBLISHED"],
};

const listingPriceSchema: SchemaObject = {
  type: "object",
  nullable: true,
  required: ["amountMinor", "currency", "period"],
  additionalProperties: false,
  properties: {
    amountMinor: { type: "integer", minimum: 1 },
    currency: { type: "string", enum: ["BDT"] },
    period: { type: "string", enum: ["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"] },
  },
};

const publicAttributesSchema: SchemaObject = {
  type: "object",
  additionalProperties: {
    oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
  },
};

const listingDraftRequired = [
  "id",
  "version",
  "status",
  "intent",
  "title",
  "description",
  "category",
  "price",
  "publicLocation",
  "publicAttributes",
  "sellerType",
  "owner",
  "imagePath",
  "mediaNotice",
  "updatedAt",
  "testDataLabel",
];

const listingDraftProperties: NonNullable<SchemaObject["properties"]> = {
  id: { type: "string", format: "uuid" },
  version: { type: "integer", minimum: 1 },
  status: { type: "string", enum: ["DRAFT", "SUBMITTED"] },
  intent: { type: "string", enum: ["BUY", "RENT", "SERVICE", "JOB"] },
  title: localizedTextSchema,
  description: localizedTextSchema,
  category: categorySchema,
  price: listingPriceSchema,
  publicLocation: { ...locationSchema, nullable: true },
  publicAttributes: publicAttributesSchema,
  sellerType: { type: "string", enum: ["INDIVIDUAL", "BUSINESS"] },
  owner: {
    type: "object",
    required: ["type", "id"],
    additionalProperties: false,
    properties: {
      type: { type: "string", enum: ["INDIVIDUAL", "ORGANIZATION"] },
      id: { type: "string" },
    },
  },
  imagePath: { type: "string" },
  mediaNotice: localizedTextSchema,
  updatedAt: { type: "string", format: "date-time" },
  testDataLabel: { type: "string", enum: ["Demonstration data"] },
};

export const listingDraftSchema: SchemaObject = {
  type: "object",
  required: listingDraftRequired,
  additionalProperties: false,
  properties: listingDraftProperties,
};

export const sellerListingSchema: SchemaObject = {
  type: "object",
  required: [
    ...listingDraftRequired,
    "currentCycleNumber",
    "permittedActions",
    "publicationProcessingState",
    "latestReviewNotice",
    "publicSlug",
    "appealAvailable",
  ],
  additionalProperties: false,
  properties: {
    ...listingDraftProperties,
    status: sellerListingStatusSchema,
    currentCycleNumber: { type: "integer", minimum: 1, nullable: true },
    permittedActions: {
      type: "array",
      items: {
        type: "string",
        enum: ["EDIT", "PREVIEW", "SUBMIT", "RESUBMIT", "VIEW_PUBLIC"],
      },
    },
    publicationProcessingState: {
      type: "string",
      enum: ["NOT_APPLICABLE", "PREPARING_PUBLICATION", "PUBLISHED"],
    },
    latestReviewNotice: {
      type: "object",
      nullable: true,
      required: ["cycleNumber", "decisionType", "reasonCode", "title", "explanation", "decidedAt"],
      additionalProperties: false,
      properties: {
        cycleNumber: { type: "integer", minimum: 1 },
        decisionType: { type: "string", enum: ["NEEDS_REVISION", "REJECTED", "APPROVED"] },
        reasonCode: { type: "string" },
        title: localizedTextSchema,
        explanation: localizedTextSchema,
        decidedAt: { type: "string", format: "date-time" },
      },
    },
    publicSlug: { type: "string", nullable: true },
    appealAvailable: { type: "boolean", enum: [false] },
  },
};

export const listingDraftListSchema: SchemaObject = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: { items: { type: "array", items: listingDraftSchema } },
};

export const sellerListingListSchema: SchemaObject = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: { items: { type: "array", items: sellerListingSchema } },
};

export const postingConfigurationSchema: SchemaObject = {
  type: "object",
  required: ["categories", "locations", "testDataLabel"],
  additionalProperties: false,
  properties: {
    categories: {
      type: "array",
      items: {
        ...categorySchema,
        required: ["id", "slug", "label", "supportedModes", "versionId", "attributeSchema"],
      },
    },
    locations: { type: "array", items: locationSchema },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

const reviewStatusSchema: SchemaObject = {
  type: "string",
  enum: ["QUEUED", "CLAIMED", "IN_REVIEW", "NEEDS_REVISION", "APPROVED", "REJECTED", "CANCELLED"],
};

const decisionTypeSchema: SchemaObject = {
  type: "string",
  enum: ["NEEDS_REVISION", "REJECTED", "APPROVED"],
};

const sellerReviewNoticeSchema: SchemaObject = {
  type: "object",
  nullable: true,
  required: ["cycleNumber", "decisionType", "reasonCode", "title", "explanation", "decidedAt"],
  additionalProperties: false,
  properties: {
    cycleNumber: { type: "integer", minimum: 1 },
    decisionType: decisionTypeSchema,
    reasonCode: { type: "string" },
    title: localizedTextSchema,
    explanation: localizedTextSchema,
    decidedAt: { type: "string", format: "date-time" },
  },
};

export const sellerReviewHistorySchema: SchemaObject = {
  type: "object",
  required: ["listingId", "currentStatus", "currentCycleNumber", "cycles", "testDataLabel"],
  additionalProperties: false,
  properties: {
    listingId: { type: "string" },
    currentStatus: sellerListingStatusSchema,
    currentCycleNumber: { type: "integer", minimum: 1, nullable: true },
    cycles: {
      type: "array",
      items: {
        type: "object",
        required: ["cycleNumber", "submittedAt", "status", "startedAt", "completedAt", "decision"],
        additionalProperties: false,
        properties: {
          cycleNumber: { type: "integer", minimum: 1 },
          submittedAt: { type: "string", format: "date-time" },
          status: reviewStatusSchema,
          startedAt: { type: "string", format: "date-time", nullable: true },
          completedAt: { type: "string", format: "date-time", nullable: true },
          decision: sellerReviewNoticeSchema,
        },
      },
    },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

const reviewReasonSchema: SchemaObject = {
  type: "object",
  required: ["code", "version", "outcome", "title", "explanation", "internalNoteRequired"],
  additionalProperties: false,
  properties: {
    code: { type: "string" },
    version: { type: "integer", minimum: 1 },
    outcome: decisionTypeSchema,
    title: localizedTextSchema,
    explanation: localizedTextSchema,
    internalNoteRequired: { type: "boolean" },
  },
};

const reviewSnapshotSchema: SchemaObject = {
  type: "object",
  required: [
    "listingId",
    "submissionVersionId",
    "listingVersion",
    "intent",
    "title",
    "description",
    "category",
    "price",
    "publicLocation",
    "publicAttributes",
    "sellerType",
    "ownerType",
    "imagePath",
  ],
  additionalProperties: false,
  properties: {
    listingId: { type: "string" },
    submissionVersionId: { type: "string" },
    listingVersion: { type: "integer", minimum: 1 },
    intent: { type: "string", enum: ["BUY", "RENT", "SERVICE", "JOB"] },
    title: localizedTextSchema,
    description: localizedTextSchema,
    category: reviewCategorySchema,
    price: listingPriceSchema,
    publicLocation: locationSchema,
    publicAttributes: publicAttributesSchema,
    sellerType: { type: "string", enum: ["INDIVIDUAL", "BUSINESS"] },
    ownerType: { type: "string", enum: ["INDIVIDUAL", "ORGANIZATION"] },
    imagePath: { type: "string" },
  },
};

const reviewQueueItemSchema: SchemaObject = {
  type: "object",
  required: [
    "id",
    "listingId",
    "cycleNumber",
    "status",
    "version",
    "assignedToCurrentActor",
    "title",
    "category",
    "publicLocation",
    "sellerType",
    "createdAt",
    "updatedAt",
  ],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    listingId: { type: "string" },
    cycleNumber: { type: "integer", minimum: 1 },
    status: reviewStatusSchema,
    version: { type: "integer", minimum: 1 },
    assignedToCurrentActor: { type: "boolean" },
    title: localizedTextSchema,
    category: reviewCategorySchema,
    publicLocation: locationSchema,
    sellerType: { type: "string", enum: ["INDIVIDUAL", "BUSINESS"] },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
};

export const listingReviewQueueSchema: SchemaObject = {
  type: "object",
  required: ["activeRole", "items", "nextCursor", "hasMore", "testDataLabel"],
  additionalProperties: false,
  properties: {
    activeRole: { type: "string", enum: ["LISTING_REVIEWER", "OPERATIONS_LEAD"] },
    items: { type: "array", items: reviewQueueItemSchema },
    nextCursor: { type: "string", nullable: true },
    hasMore: { type: "boolean" },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};

export const listingReviewCaseSchema: SchemaObject = {
  type: "object",
  required: [
    "id",
    "activeRole",
    "cycleNumber",
    "status",
    "version",
    "assignedToCurrentActor",
    "claimedAt",
    "startedAt",
    "completedAt",
    "snapshot",
    "reasons",
    "decision",
    "timeline",
    "mobileWriteSupported",
    "testDataLabel",
  ],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    activeRole: { type: "string", enum: ["LISTING_REVIEWER", "OPERATIONS_LEAD"] },
    cycleNumber: { type: "integer", minimum: 1 },
    status: reviewStatusSchema,
    version: { type: "integer", minimum: 1 },
    assignedToCurrentActor: { type: "boolean" },
    claimedAt: { type: "string", format: "date-time", nullable: true },
    startedAt: { type: "string", format: "date-time", nullable: true },
    completedAt: { type: "string", format: "date-time", nullable: true },
    snapshot: reviewSnapshotSchema,
    reasons: { type: "array", items: reviewReasonSchema },
    decision: {
      type: "object",
      nullable: true,
      required: [
        "decisionType",
        "reviewedSubmissionVersionId",
        "reasonCode",
        "notice",
        "internalNote",
        "decidedAt",
        "policyVersion",
        "resultingListingVersion",
      ],
      additionalProperties: false,
      properties: {
        decisionType: decisionTypeSchema,
        reviewedSubmissionVersionId: { type: "string" },
        reasonCode: { type: "string" },
        notice: {
          type: "object",
          required: ["title", "explanation"],
          additionalProperties: false,
          properties: { title: localizedTextSchema, explanation: localizedTextSchema },
        },
        internalNote: { type: "string", nullable: true },
        decidedAt: { type: "string", format: "date-time" },
        policyVersion: { type: "string" },
        resultingListingVersion: { type: "integer", nullable: true },
      },
    },
    timeline: {
      type: "array",
      items: {
        type: "object",
        required: ["action", "outcome", "createdAt", "metadata"],
        additionalProperties: false,
        properties: {
          action: { type: "string" },
          outcome: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          metadata: { type: "object", additionalProperties: true },
        },
      },
    },
    mobileWriteSupported: { type: "boolean", enum: [false] },
    testDataLabel: { type: "string", enum: ["Demonstration data"] },
  },
};
