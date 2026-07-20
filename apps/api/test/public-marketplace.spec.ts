import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/bootstrap.js";

function collectObjectKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(collectObjectKeys);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, nested]) => [key, ...collectObjectKeys(nested)]);
}

describe("public marketplace API", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("serves the API health endpoint", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/health").expect(200);

    expect(response.body).toMatchObject({ status: "ok", service: "kroybikroy-api" });
  });

  it("publishes an OpenAPI document for the versioned public REST surface", async () => {
    const response = await request(app.getHttpServer()).get("/api/docs-json").expect(200);

    expect(response.body.info.title).toBe("KroyBikroy public marketplace API");
    expect(response.body.paths).toHaveProperty("/api/v1/search");
    expect(response.body.paths).toHaveProperty("/api/v1/listings/{slug}");
  });

  it("returns active category configuration without internal schema fields", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/categories").expect(200);

    expect(response.body.items).toHaveLength(8);
    expect(response.body.items[0]).toMatchObject({
      id: expect.stringMatching(/^cat-/),
      label: { en: expect.any(String), bn: expect.any(String) },
    });
    expect(JSON.stringify(response.body)).not.toContain("publicAttributeSchema");
  });

  it("resolves an English familiar location alias", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/locations/search")
      .query({ q: "Airport Road" })
      .expect(200);

    expect(response.body.items[0]).toMatchObject({ id: "loc-uttara", canonicalNameEn: "Uttara" });
  });

  it("resolves a Bangla familiar location alias to the same canonical location", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/locations/search")
      .query({ q: "উত্তরা" })
      .expect(200);

    expect(response.body.items[0]).toMatchObject({ id: "loc-uttara", canonicalNameEn: "Uttara" });
  });

  it.each([
    ["flat", "English"],
    ["বাসা", "Bangla"],
    ["basha", "Banglish"],
  ])("searches property rent using the %s %s alias", async (q) => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q })
      .expect(200);

    const items = response.body.items as { id: string; category: { id: string } }[];
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "lst-demo-property-rent-uttara",
          category: expect.objectContaining({ id: "cat-property-rent" }),
          testDataLabel: "Demonstration data",
        }),
      ]),
    );
    expect(items.every((item) => item.category.id === "cat-property-rent")).toBe(true);
  });

  it("filters search by category", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ category: "cat-vehicle" })
      .expect(200);

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].category.id).toBe("cat-vehicle");
  });

  it("filters search by canonical location", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ location: "loc-mirpur" })
      .expect(200);

    expect(response.body.items).toHaveLength(2);
    expect(
      response.body.items.every(
        (item: { publicLocation: { id: string } }) => item.publicLocation.id === "loc-mirpur",
      ),
    ).toBe(true);
  });

  it("returns an honest zero-result response with rescue actions", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/search")
      .query({ q: "no-such-demonstration-listing-92817" })
      .expect(200);

    expect(response.body.items).toEqual([]);
    expect(response.body.meta).toMatchObject({ total: 0, testDataLabel: "Demonstration data" });
    expect(response.body.rescueActions).toEqual([
      "REMOVE_FILTERS",
      "WIDEN_LOCATION",
      "POST_REQUIREMENT",
    ]);
  });

  it("retrieves a category-specific listing detail", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/listings/demo-five-katha-plot-purbachal")
      .expect(200);

    expect(response.body).toMatchObject({
      slug: "demo-five-katha-plot-purbachal",
      category: { id: "cat-land-plot" },
      publicAttributes: {
        measurementValue: 5,
        measurementUnit: "katha",
        roadWidthFt: 30,
      },
      testDataLabel: "Demonstration data",
    });
  });

  it("never exposes restricted fields in public search or detail DTOs", async () => {
    const [searchResponse, detailResponse] = await Promise.all([
      request(app.getHttpServer()).get("/api/v1/search").query({ q: "mobile" }).expect(200),
      request(app.getHttpServer()).get("/api/v1/listings/demo-smartphone-mirpur").expect(200),
    ]);
    const forbidden = [
      "exactCoordinates",
      "exactPrivateAddress",
      "privateIdentifier",
      "evidenceReferences",
      "internalNotes",
      "contactPhone",
      "imei",
    ];

    expect(collectObjectKeys(searchResponse.body)).not.toEqual(expect.arrayContaining(forbidden));
    expect(collectObjectKeys(detailResponse.body)).not.toEqual(expect.arrayContaining(forbidden));
  });

  it("returns the stable public error envelope for an unknown listing", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/listings/not-a-real-demo-listing")
      .expect(404);

    expect(response.body).toMatchObject({
      error: {
        code: "listing.not_found",
        messageKey: "errors.listing.notFound",
        retryable: false,
        fieldErrors: [],
      },
    });
    expect(response.body.error.requestId).toEqual(expect.any(String));
  });
});
