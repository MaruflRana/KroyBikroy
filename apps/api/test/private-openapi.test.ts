import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";

interface SchemaShape {
  type?: string;
  enum?: unknown[];
  required?: string[];
  additionalProperties?: boolean;
  nullable?: boolean;
  minimum?: number;
  properties?: Record<string, SchemaShape>;
  items?: SchemaShape;
}

interface OperationShape {
  requestBody: { content: Record<string, { schema: SchemaShape }> };
  responses: Record<string, unknown>;
  security?: Record<string, string[]>[];
  parameters?: { in: string; name: string; required?: boolean }[];
}

interface OpenApiShape {
  paths: Record<
    string,
    {
      delete?: OperationShape;
      get?: OperationShape;
      post?: OperationShape;
      patch?: OperationShape;
      put?: OperationShape;
    }
  >;
}

function jsonSchema(operation: OperationShape): SchemaShape {
  const content = operation.requestBody.content["application/json"];
  if (!content) throw new Error("Missing application/json request body");
  return content.schema;
}

function responseSchema(operation: OperationShape, status: number): SchemaShape {
  const response = operation.responses[status] as
    { content?: Record<string, { schema?: SchemaShape }> } | undefined;
  const schema = response?.content?.["application/json"]?.schema;
  if (!schema) throw new Error(`Missing application/json response schema for ${status}`);
  return schema;
}

function expectErrorStatuses(operation: OperationShape, statuses: number[]): void {
  for (const status of statuses) {
    expect(responseSchema(operation, status)).toMatchObject({
      required: ["error"],
      additionalProperties: false,
    });
  }
}

function expectAuthenticatedMutation(operation: OperationShape): void {
  expect(operation.security).toContainEqual({ kb_session: [] });
  expect(operation.parameters).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ in: "header", name: "idempotency-key", required: true }),
      expect.objectContaining({ in: "header", name: "origin", required: true }),
      expect.objectContaining({ in: "header", name: "x-csrf-token", required: true }),
    ]),
  );
}

describe("private API OpenAPI contract", () => {
  let app: INestApplication;
  let document: OpenApiShape;

  beforeAll(async () => {
    process.env.WEB_ORIGIN = "http://localhost:3000";
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    document = (await request(app.getHttpServer()).get("/api/docs-json").expect(200))
      .body as OpenApiShape;
  });

  afterAll(async () => {
    await app.close();
  });

  it("documents auth request bodies without exposing OTP response values", () => {
    const challenge = document.paths["/api/v1/auth/otp/challenges"]?.post;
    if (!challenge) throw new Error("Missing challenge operation");
    expect(jsonSchema(challenge)).toMatchObject({
      type: "object",
      required: ["phone"],
      additionalProperties: false,
      properties: { phone: { type: "string" } },
    });
    expect(JSON.stringify(challenge.responses[201])).not.toMatch(/otp|code/iu);

    const verification = document.paths["/api/v1/auth/otp/verifications"]?.post;
    if (!verification) throw new Error("Missing verification operation");
    expect(responseSchema(verification, 201)).toMatchObject({
      required: ["account", "session"],
      additionalProperties: false,
    });
    expect(JSON.stringify(verification.responses[201])).not.toMatch(/phone|token|csrf|otp|code/iu);
  });

  it("documents cookie, CSRF, idempotency, nullable clears, and optimistic conflicts", () => {
    const create = document.paths["/api/v1/listing-drafts"]?.post;
    if (!create) throw new Error("Missing create operation");
    expect(create.security).toContainEqual({ kb_session: [] });
    expect(create.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: "header", name: "idempotency-key", required: true }),
        expect.objectContaining({ in: "header", name: "origin", required: true }),
        expect.objectContaining({ in: "header", name: "x-csrf-token", required: true }),
      ]),
    );
    expect(jsonSchema(create).required).toEqual(["intent", "categoryId"]);
    expect(responseSchema(create, 201)).toMatchObject({
      required: expect.arrayContaining(["id", "version", "status", "owner", "category"]),
      additionalProperties: false,
    });
    expect(responseSchema(create, 409)).toMatchObject({
      required: ["error"],
      additionalProperties: false,
      properties: { error: { type: "object" } },
    });
    expect(JSON.stringify(create.responses)).not.toMatch(/phone|token|csrf|otp/iu);

    const update = document.paths["/api/v1/listing-drafts/{id}"]?.patch;
    if (!update) throw new Error("Missing update operation");
    expect(jsonSchema(update)).toMatchObject({
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: {
        expectedVersion: { type: "integer", minimum: 1 },
        priceAmountMinor: { type: "integer", nullable: true },
        publicLocationId: { type: "string", nullable: true },
      },
    });
    expect(update.responses).toHaveProperty("409");
  });

  it("documents account, session, configuration, and list response DTOs", () => {
    const me = document.paths["/api/v1/auth/me"]?.get;
    const sessions = document.paths["/api/v1/auth/sessions"]?.get;
    const account = document.paths["/api/v1/account"]?.get;
    const configuration = document.paths["/api/v1/posting/configuration"]?.get;
    const drafts = document.paths["/api/v1/listing-drafts"]?.get;
    if (!me || !sessions || !account || !configuration || !drafts) {
      throw new Error("Missing private read operation");
    }

    expect(responseSchema(me, 200).required).toEqual(["account", "session"]);
    expect(responseSchema(sessions, 200).required).toEqual(["items"]);
    expect(responseSchema(account, 200).required).toEqual(["account"]);
    expect(responseSchema(configuration, 200).required).toEqual([
      "categories",
      "locations",
      "testDataLabel",
    ]);
    expect(responseSchema(drafts, 200).required).toEqual(["items"]);
  });

  it("documents seller review and operations review contracts exactly", () => {
    const legacyDraftList = document.paths["/api/v1/listing-drafts"]?.get;
    const legacyDraft = document.paths["/api/v1/listing-drafts/{id}"]?.get;
    const sellerListings = document.paths["/api/v1/seller/listings"]?.get;
    const sellerListing = document.paths["/api/v1/seller/listings/{id}"]?.get;
    const revision = document.paths["/api/v1/seller/listings/{id}/revision"]?.patch;
    const resubmit = document.paths["/api/v1/listing-drafts/{id}/resubmit"]?.post;
    const history = document.paths["/api/v1/seller/listings/{id}/review-history"]?.get;
    const queue = document.paths["/api/v1/ops/listing-reviews"]?.get;
    const detail = document.paths["/api/v1/ops/listing-reviews/{caseId}"]?.get;
    const claim = document.paths["/api/v1/ops/listing-reviews/{caseId}/claim"]?.post;
    const release = document.paths["/api/v1/ops/listing-reviews/{caseId}/release"]?.post;
    const start = document.paths["/api/v1/ops/listing-reviews/{caseId}/start"]?.post;
    const decision = document.paths["/api/v1/ops/listing-reviews/{caseId}/decisions"]?.post;
    if (
      !legacyDraftList ||
      !legacyDraft ||
      !sellerListings ||
      !sellerListing ||
      !revision ||
      !resubmit ||
      !history ||
      !queue ||
      !detail ||
      !claim ||
      !release ||
      !start ||
      !decision
    ) {
      throw new Error("Missing Slice 3 private operation");
    }
    const legacyItem = responseSchema(legacyDraftList, 200).properties?.items?.items;
    const sellerItem = responseSchema(sellerListings, 200).properties?.items?.items;
    expect(legacyItem?.properties?.status?.enum).toEqual(["DRAFT", "SUBMITTED"]);
    expect(legacyItem?.required).not.toContain("currentCycleNumber");
    expect(responseSchema(legacyDraft, 200).properties?.status?.enum).toEqual([
      "DRAFT",
      "SUBMITTED",
    ]);
    expect(sellerItem?.properties?.status?.enum).toEqual([
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "NEEDS_REVISION",
      "REJECTED",
      "PUBLISHED",
    ]);
    expect(sellerItem?.required).toContain("currentCycleNumber");
    expect(responseSchema(sellerListing, 200).required).toContain("publicationProcessingState");
    expect(revision.security).toContainEqual({ kb_session: [] });
    expect(revision.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: "header", name: "origin", required: true }),
        expect.objectContaining({ in: "header", name: "x-csrf-token", required: true }),
      ]),
    );
    expect(jsonSchema(revision)).toMatchObject({
      required: ["expectedVersion"],
      additionalProperties: false,
    });
    expect(responseSchema(revision, 200).required).toContain("publicationProcessingState");

    for (const operation of [resubmit, claim, release, start, decision]) {
      expectAuthenticatedMutation(operation);
    }
    expect(jsonSchema(resubmit)).toMatchObject({
      required: ["expectedVersion"],
      additionalProperties: false,
    });
    expect(jsonSchema(claim)).toMatchObject({
      required: ["expectedCaseVersion"],
      additionalProperties: false,
    });
    expect(jsonSchema(decision)).toMatchObject({
      required: [
        "expectedCaseVersion",
        "reviewedSubmissionVersionId",
        "decisionType",
        "reasonCode",
      ],
      additionalProperties: false,
    });
    expect(responseSchema(history, 200).required).toEqual([
      "listingId",
      "currentStatus",
      "currentCycleNumber",
      "cycles",
      "testDataLabel",
    ]);
    expect(responseSchema(queue, 200).required).toEqual([
      "activeRole",
      "items",
      "nextCursor",
      "hasMore",
      "testDataLabel",
    ]);
    expect(queue.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: "query", name: "status", required: false }),
        expect.objectContaining({ in: "query", name: "limit", required: false }),
        expect.objectContaining({ in: "query", name: "cursor", required: false }),
      ]),
    );
    expect(responseSchema(detail, 200).required).toEqual(
      expect.arrayContaining(["snapshot", "decision", "timeline", "activeRole"]),
    );

    const queueCategory = responseSchema(queue, 200).properties?.items?.items?.properties?.category;
    const snapshotCategory = responseSchema(detail, 200).properties?.snapshot?.properties?.category;
    for (const schema of [queueCategory, snapshotCategory]) {
      expect(schema?.required).toEqual(["id", "slug", "label", "versionId"]);
      expect(JSON.stringify(schema)).not.toContain("attributeSchema");
    }

    expectErrorStatuses(resubmit, [400, 401, 403, 404, 409]);
    expectErrorStatuses(revision, [400, 401, 403, 404, 409]);
    expectErrorStatuses(history, [401, 404]);
    expectErrorStatuses(queue, [400, 401, 403]);
    expectErrorStatuses(detail, [401, 403, 404]);
    for (const operation of [claim, release, start, decision]) {
      expectErrorStatuses(operation, [400, 401, 403, 404, 409]);
    }
  });

  it("documents Slice 4 privacy, pagination, idempotency, and version contracts", () => {
    const savedList = document.paths["/api/v1/saved-listings"]?.get;
    const savedMutation = document.paths["/api/v1/saved-listings/{listingId}"];
    const savedStatus = document.paths["/api/v1/saved-listings/status"]?.get;
    const requestCreate = document.paths["/api/v1/interaction-requests"]?.post;
    const requestRespond = document.paths["/api/v1/interaction-requests/{requestId}/respond"]?.post;
    const sellerLeads = document.paths["/api/v1/seller/leads"]?.get;
    const conversations = document.paths["/api/v1/conversations"]?.get;
    const messages = document.paths["/api/v1/conversations/{conversationId}/messages"];
    const read = document.paths["/api/v1/conversations/{conversationId}/read"]?.post;
    const requirements = document.paths["/api/v1/requirements"];
    const requirementUpdate = document.paths["/api/v1/requirements/{requirementId}"]?.patch;
    const requirementActivate =
      document.paths["/api/v1/requirements/{requirementId}/activate"]?.post;
    const matching = document.paths["/api/v1/seller/matching-requirements"]?.get;
    const notifications = document.paths["/api/v1/notifications"]?.get;
    const notificationRead = document.paths["/api/v1/notifications/{notificationId}/read"]?.post;
    if (
      !savedList ||
      !savedMutation?.put ||
      !savedMutation.delete ||
      !savedStatus ||
      !requestCreate ||
      !requestRespond ||
      !sellerLeads ||
      !conversations ||
      !messages?.get ||
      !messages.post ||
      !read ||
      !requirements?.get ||
      !requirements.post ||
      !requirementUpdate ||
      !requirementActivate ||
      !matching ||
      !notifications ||
      !notificationRead
    ) {
      throw new Error("Missing Slice 4 private operation");
    }

    for (const operation of [sellerLeads, conversations, messages.get, matching, notifications]) {
      expect(operation.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ in: "query", name: "cursor", required: false }),
          expect.objectContaining({ in: "query", name: "limit", required: false }),
        ]),
      );
    }
    expect(savedStatus.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: "query", name: "listingIds", required: true }),
      ]),
    );

    for (const operation of [
      requestCreate,
      requestRespond,
      messages.post,
      requirements.post,
      requirementActivate,
    ]) {
      expectAuthenticatedMutation(operation);
    }
    for (const operation of [
      savedMutation.put,
      savedMutation.delete,
      read,
      requirementUpdate,
      notificationRead,
    ]) {
      expect(operation.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ in: "header", name: "origin", required: true }),
          expect.objectContaining({ in: "header", name: "x-csrf-token", required: true }),
        ]),
      );
    }
    expect(jsonSchema(requestRespond)).toMatchObject({
      required: ["action", "expectedVersion"],
      additionalProperties: false,
      properties: { expectedVersion: { type: "integer", minimum: 1 } },
    });
    expect(jsonSchema(requirementUpdate)).toMatchObject({
      required: ["expectedVersion"],
      additionalProperties: false,
      properties: { expectedVersion: { type: "integer", minimum: 1 } },
    });
    expect(jsonSchema(requirementActivate)).toMatchObject({
      required: ["expectedVersion"],
      additionalProperties: false,
    });
    expect(requestCreate.responses).toHaveProperty("429");
    expect(messages.post.responses).toHaveProperty("429");
    expect(responseSchema(sellerLeads, 200).required).toEqual([
      "items",
      "nextCursor",
      "hasMore",
      "unreadCount",
      "testDataLabel",
    ]);
    expect(responseSchema(notifications, 200).required).toContain("unreadCount");

    const documentedResponses = JSON.stringify(
      [
        savedList,
        requestCreate,
        sellerLeads,
        conversations,
        messages.get,
        requirements.get,
        matching,
        notifications,
      ].map((operation) => operation.responses),
    );
    expect(documentedResponses).not.toMatch(
      /phone|otp|csrfToken|sellerUserId|requesterUserId|ownerUserId|organizationMembership/iu,
    );
  });

  it("documents every security and application error exposed by private routes", () => {
    const verification = document.paths["/api/v1/auth/otp/verifications"]?.post;
    const me = document.paths["/api/v1/auth/me"]?.get;
    const sessions = document.paths["/api/v1/auth/sessions"]?.get;
    const logout = document.paths["/api/v1/auth/logout"]?.post;
    const revokeSession = document.paths["/api/v1/auth/sessions/{sessionId}"]?.delete;
    const account = document.paths["/api/v1/account"];
    const organizations = document.paths["/api/v1/organizations"];
    const selectOrganization =
      document.paths["/api/v1/organizations/{organizationId}/select"]?.post;
    const configuration = document.paths["/api/v1/posting/configuration"]?.get;
    const drafts = document.paths["/api/v1/listing-drafts"];
    const draft = document.paths["/api/v1/listing-drafts/{id}"];
    const submit = document.paths["/api/v1/listing-drafts/{id}/submit"]?.post;
    const resubmit = document.paths["/api/v1/listing-drafts/{id}/resubmit"]?.post;
    const sellerListings = document.paths["/api/v1/seller/listings"]?.get;
    const sellerListing = document.paths["/api/v1/seller/listings/{id}"]?.get;
    const sellerReviewHistory = document.paths["/api/v1/seller/listings/{id}/review-history"]?.get;
    if (
      !verification ||
      !me ||
      !sessions ||
      !logout ||
      !revokeSession ||
      !account?.get ||
      !account.patch ||
      !organizations?.get ||
      !organizations.post ||
      !selectOrganization ||
      !configuration ||
      !drafts?.get ||
      !drafts.post ||
      !draft?.get ||
      !draft.patch ||
      !submit ||
      !resubmit ||
      !sellerListings ||
      !sellerListing ||
      !sellerReviewHistory
    ) {
      throw new Error("Missing private operation");
    }

    expectErrorStatuses(verification, [400, 401, 404, 409, 410, 429, 503]);
    expectErrorStatuses(me, [401]);
    expectErrorStatuses(sessions, [401]);
    expectErrorStatuses(logout, [401, 403]);
    expectErrorStatuses(revokeSession, [401, 403, 404]);
    expectErrorStatuses(account.get, [401]);
    expectErrorStatuses(account.patch, [400, 401, 403]);
    expectErrorStatuses(organizations.get, [401]);
    expectErrorStatuses(organizations.post, [400, 401, 403]);
    expectErrorStatuses(selectOrganization, [401, 403]);
    expectErrorStatuses(configuration, [401]);
    expectErrorStatuses(drafts.get, [401]);
    expectErrorStatuses(drafts.post, [400, 401, 403, 404, 409]);
    expectErrorStatuses(draft.get, [401, 404]);
    expectErrorStatuses(draft.patch, [400, 401, 403, 404, 409]);
    expectErrorStatuses(submit, [400, 401, 403, 404, 409]);
    expectErrorStatuses(resubmit, [400, 401, 403, 404, 409]);
    expectErrorStatuses(sellerListings, [401]);
    expectErrorStatuses(sellerListing, [401, 404]);
    expectErrorStatuses(sellerReviewHistory, [401, 404]);
  });
});
