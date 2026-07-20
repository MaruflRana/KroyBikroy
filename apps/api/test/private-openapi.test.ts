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
  paths: Record<string, { post?: OperationShape; patch?: OperationShape }>;
}

function jsonSchema(operation: OperationShape): SchemaShape {
  const content = operation.requestBody.content["application/json"];
  if (!content) throw new Error("Missing application/json request body");
  return content.schema;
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
});
