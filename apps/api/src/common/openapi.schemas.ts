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

export const listingDraftSchema: SchemaObject = {
  type: "object",
  required: [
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
  ],
  additionalProperties: false,
  properties: {
    id: { type: "string", format: "uuid" },
    version: { type: "integer", minimum: 1 },
    status: { type: "string", enum: ["DRAFT", "SUBMITTED"] },
    intent: { type: "string", enum: ["BUY", "RENT", "SERVICE", "JOB"] },
    title: localizedTextSchema,
    description: localizedTextSchema,
    category: categorySchema,
    price: {
      type: "object",
      nullable: true,
      required: ["amountMinor", "currency", "period"],
      additionalProperties: false,
      properties: {
        amountMinor: { type: "integer", minimum: 1 },
        currency: { type: "string", enum: ["BDT"] },
        period: { type: "string", enum: ["FIXED", "HOUR", "DAY", "WEEK", "MONTH", "YEAR"] },
      },
    },
    publicLocation: { ...locationSchema, nullable: true },
    publicAttributes: {
      type: "object",
      additionalProperties: {
        oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
      },
    },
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
  },
};

export const listingDraftListSchema: SchemaObject = {
  type: "object",
  required: ["items"],
  additionalProperties: false,
  properties: { items: { type: "array", items: listingDraftSchema } },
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
