import { describe, expect, it } from "vitest";

import { buildUrl } from "./urls";

describe("public URL builder", () => {
  it("places query parameters before a fragment", () => {
    expect(buildUrl("/#categories", { lang: "bn" })).toBe("/?lang=bn#categories");
  });

  it("omits empty optional values", () => {
    expect(buildUrl("/search", { q: "mobile", location: undefined })).toBe("/search?q=mobile");
  });
});
