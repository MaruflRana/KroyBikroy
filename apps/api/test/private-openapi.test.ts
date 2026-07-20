import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";

interface SchemaShape {
  type?: string;
  required?: string[];
  additionalProperties?: boolean;
  nullable?: boolean;
  minimum?: number;
  properties?: Record<string, SchemaShape>;
}

interface OperationShape {
  requestBody: { content: Record<string, { schema: SchemaShape }> };
  responses: Record<string, unknown>;
  security?: Record<string, string[]>[];
  parameters?: { in: string; name: string; required?: boolean }[];
}

interface OpenApiShape {
  paths: Record<string, { get?: OperationShape; post?: OperationShape; patch?: OperationShape }>;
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
});
