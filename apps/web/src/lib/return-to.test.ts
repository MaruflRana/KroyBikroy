import { describe, expect, it } from "vitest";

import { safeReturnTo, signInHref } from "./return-to.js";

describe("private authentication return paths", () => {
  it.each([
    "/post/abc?lang=bn",
    "/seller/listings/abc?lang=en",
    "/seller/leads?lang=en",
    "/account/security?lang=en",
    "/ops/listing-reviews/case-1",
  ])("accepts an internal private path", (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    "https://malicious.invalid/post",
    "//malicious.invalid/post",
    "/\\malicious.invalid/post",
    "/search?q=public",
    "/sign-in?returnTo=/post",
  ])("rejects unsafe or non-private return path %s", (path) => {
    expect(safeReturnTo(path)).toBeNull();
  });

  it("encodes a validated return path in the sign-in URL", () => {
    expect(signInHref("bn", "/post/abc?lang=bn")).toBe(
      "/sign-in?lang=bn&returnTo=%2Fpost%2Fabc%3Flang%3Dbn",
    );
  });
});
