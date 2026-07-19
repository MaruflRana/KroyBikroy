import { describe, expect, it } from "vitest";

import { parseEnvironment } from "./index.js";

const validEnvironment = {
  NODE_ENV: "development",
  WEB_PORT: "3000",
  API_PORT: "4000",
  NEXT_PUBLIC_API_URL: "http://localhost:4000/api/v1",
  DATABASE_URL: "postgresql://user:password@localhost:55432/kroybikroy?schema=public",
  REDIS_URL: "redis://localhost:6379",
  LOG_LEVEL: "info",
};

describe("environment validation", () => {
  it("parses the documented local configuration into typed values", () => {
    expect(parseEnvironment(validEnvironment)).toMatchObject({
      nodeEnv: "development",
      webPort: 3000,
      apiPort: 4000,
      databaseUrl: validEnvironment.DATABASE_URL,
      redisUrl: validEnvironment.REDIS_URL,
    });
  });

  it("rejects non-PostgreSQL database URLs", () => {
    expect(() => parseEnvironment({ ...validEnvironment, DATABASE_URL: "file:./demo.db" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("rejects non-Redis worker URLs", () => {
    expect(() =>
      parseEnvironment({ ...validEnvironment, REDIS_URL: "http://localhost:6379" }),
    ).toThrow(/REDIS_URL/);
  });
});
