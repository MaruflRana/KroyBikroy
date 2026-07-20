import { expect, test, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";

const acceptanceCode = process.env.ACCEPTANCE_OTP_CODE;
const execFileAsync = promisify(execFile);
const tsxCli = createRequire(import.meta.url).resolve("tsx/cli");

async function signIn(page: Page, phone: string, returnTo?: string) {
  await page.goto(`/sign-in?lang=en${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`);
  await expect(page.locator('[data-auth-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Bangladesh mobile number").fill(phone);
  await Promise.all([
    page.waitForURL(/\/verify-phone/),
    page.getByRole("button", { name: "Send verification code" }).click(),
  ]);
  await expect(page.locator('[data-auth-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Verification code").fill(acceptanceCode ?? "");
  const verification = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/auth/otp/verifications"),
  );
  await page.getByRole("button", { name: "Continue" }).click();
  expect((await verification).ok()).toBe(true);
  await page.waitForURL(returnTo ? new RegExp(`${returnTo}(?:\\?.*)?$`, "u") : /\/onboarding/u, {
    timeout: 30_000,
  });
}

async function createAndSubmit(page: Page, title: string) {
  await page.goto("/post/new?lang=en");
  await page.getByRole("button", { name: "Offer for rent" }).click();
  await Promise.all([
    page.waitForURL(/\/post\/[^/?]+(?:\?.*)?$/u, { timeout: 30_000 }),
    page.getByRole("button", { name: /Residential property rent/ }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "Listing details" })).toBeVisible({
    timeout: 30_000,
  });
  const draftId = new URL(page.url()).pathname.split("/").at(-1);
  if (!draftId) throw new Error("Draft route did not contain an ID.");
  const detailsSave = page.waitForResponse((response) => {
    if (
      response.request().method() !== "PATCH" ||
      !response.url().includes(`/api/v1/listing-drafts/${draftId}`)
    ) {
      return false;
    }
    const body = response.request().postDataJSON() as Record<string, unknown>;
    const attributes = body.publicAttributes as Record<string, unknown> | undefined;
    return (
      body.titleEn === title &&
      body.descriptionEn ===
        "A complete synthetic listing for controlled publication browser acceptance." &&
      body.priceAmountMinor === 2_800_000 &&
      attributes?.propertyType === "Apartment" &&
      attributes.bedrooms === 2 &&
      attributes.bathrooms === 1 &&
      attributes.sizeSqft === 900
    );
  });
  await page.getByLabel("Title (English)").fill(title);
  await page.getByLabel("শিরোনাম (বাংলা)").fill("নিয়ন্ত্রিত প্রকাশনার ডেমো লিস্টিং");
  await page
    .getByLabel("Description (English)")
    .fill("A complete synthetic listing for controlled publication browser acceptance.");
  await page
    .getByLabel("বিবরণ (বাংলা)")
    .fill("নিয়ন্ত্রিত প্রকাশনার জন্য সম্পূর্ণ সিন্থেটিক লিস্টিং।");
  await page.getByLabel("Price (BDT)").fill("28000");
  await page.getByLabel("Price period").selectOption("MONTH");
  await page.getByRole("combobox", { name: /Property Type/ }).selectOption("Apartment");
  await page.getByLabel(/Bedrooms/).fill("2");
  await page.getByLabel(/Bathrooms/).fill("1");
  await page.getByLabel(/Size Sqft/).fill("900");
  expect((await detailsSave).ok()).toBe(true);
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const locationSave = page.waitForResponse((response) => {
    if (
      response.request().method() !== "PATCH" ||
      !response.url().includes(`/api/v1/listing-drafts/${draftId}`)
    ) {
      return false;
    }
    const body = response.request().postDataJSON() as Record<string, unknown>;
    return body.titleEn === title && body.publicLocationId === "loc-uttara";
  });
  await page.getByLabel("Canonical public location").selectOption("loc-uttara");
  expect((await locationSave).ok()).toBe(true);
  await expect(page.getByText("All changes saved")).toBeVisible();
  await Promise.all([
    page.waitForURL(/\/post\/[^/?]+\/preview(?:\?.*)?$/u),
    page.getByRole("button", { name: "Preview listing" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await Promise.all([
    page.waitForURL(/\/post\/[^/?]+\/submitted(?:\?.*)?$/u),
    page.getByRole("button", { name: "Submit for review" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "Listing submitted for review" })).toBeVisible();
  return draftId;
}

async function openQueuedCase(page: Page, title: string) {
  await page.goto("/ops/listing-reviews");
  await expect(page.getByRole("heading", { name: "Listing review queue" })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await Promise.all([
    page.waitForURL(/\/ops\/listing-reviews\/[^/?]+(?:\?.*)?$/u),
    row.getByRole("link", { name: "Open exact snapshot" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: /Exact submitted snapshot/ })).toBeVisible();
}

async function claimAndStart(page: Page) {
  await page.getByRole("button", { name: "Claim case" }).click();
  await expect(page.getByText("Assigned to you", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start review" }).click();
  await expect(page.getByRole("heading", { name: "Governed decision" })).toBeVisible();
}

test.describe("controlled listing publication", () => {
  test.skip(
    ({ isMobile }) => isMobile,
    "The complete cross-role journey runs in desktop Chromium.",
  );

  test("requests revision, approves the resubmission, projects it publicly, and keeps rejection private", async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    if (!acceptanceCode) throw new Error("ACCEPTANCE_OTP_CODE is required for acceptance E2E.");
    const unique = Date.now() % 1_000_000;
    const sellerPhone = `01708${unique.toString().padStart(6, "0").slice(-6)}`;
    const title = `Synthetic controlled publication ${unique}`;

    await signIn(page, sellerPhone);
    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel("Display name").fill("Synthetic controlled-publication seller");
    await page.getByText("Individual seller", { exact: true }).click();
    await page.getByRole("button", { name: "Complete onboarding" }).click();
    await page.goto("/ops/listing-reviews");
    await expect(
      page.getByText("Access unavailable: review.role_required", { exact: true }),
    ).toBeVisible();
    const listingId = await createAndSubmit(page, title);

    const reviewerContext = await browser.newContext();
    const reviewerPage = await reviewerContext.newPage();
    await signIn(reviewerPage, "01700000301", "/ops/listing-reviews");
    await expect(reviewerPage).toHaveURL(/\/ops\/listing-reviews/);
    await openQueuedCase(reviewerPage, title);
    await expect(reviewerPage.getByText("RENT", { exact: true })).toBeVisible();
    await expect(
      reviewerPage.getByText("নিয়ন্ত্রিত প্রকাশনার জন্য সম্পূর্ণ সিন্থেটিক লিস্টিং।", {
        exact: true,
      }),
    ).toBeVisible();
    await claimAndStart(reviewerPage);
    await reviewerPage.getByLabel("Outcome").selectOption("NEEDS_REVISION");
    await reviewerPage.getByLabel("Governed reason").selectOption("INCOMPLETE_REQUIRED_FACTS");
    await expect(
      reviewerPage.getByText("Required facts need completion", { exact: true }),
    ).toBeVisible();
    await reviewerPage
      .getByLabel("Restricted internal note")
      .fill("Restricted synthetic revision context for operations history.");
    await reviewerPage.getByLabel(/I confirm this decision/).check();
    await reviewerPage.getByRole("button", { name: "Record immutable decision" }).click();
    await expect(reviewerPage.locator(".status-pill")).toHaveText("NEEDS_REVISION");
    await expect(reviewerPage.getByRole("heading", { name: "Recorded decision" })).toBeVisible();
    await expect(
      reviewerPage.getByText("listing-publication-checklist:1", { exact: true }),
    ).toBeVisible();
    await expect(
      reviewerPage.getByText("Restricted synthetic revision context for operations history.", {
        exact: true,
      }),
    ).toBeVisible();

    await page.goto(`/seller/listings/${listingId}?lang=en`);
    await expect(page.getByText("Needs revision", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Required facts need completion", { exact: true })).toBeVisible();
    await page.goto(`/seller/listings/${listingId}?lang=bn`);
    await expect(page.getByText("সংশোধন প্রয়োজন", { exact: true }).first()).toBeVisible();
    await page.goto(`/seller/listings/${listingId}?lang=en`);
    await Promise.all([
      page.waitForURL(new RegExp(`/post/${listingId}(?:\\?.*)?$`, "u")),
      page.getByRole("link", { name: "Edit listing" }).click(),
    ]);
    await page
      .getByLabel("Description (English)")
      .fill(
        "A revised complete synthetic listing that addresses the governed publication request.",
      );
    await expect(page.getByText("All changes saved")).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await Promise.all([
      page.waitForURL(new RegExp(`/post/${listingId}/preview(?:\\?.*)?$`, "u")),
      page.getByRole("button", { name: "Preview listing" }).click(),
    ]);
    await Promise.all([
      page.waitForURL(new RegExp(`/post/${listingId}/submitted(?:\\?.*)?$`, "u")),
      page.getByRole("button", { name: "Resubmit revised listing" }).click(),
    ]);
    await expect(page.getByRole("heading", { name: "Listing submitted for review" })).toBeVisible();

    await openQueuedCase(reviewerPage, title);
    await expect(reviewerPage.getByText("Cycle 2", { exact: false })).toBeVisible();
    await claimAndStart(reviewerPage);
    await reviewerPage.getByLabel("Outcome").selectOption("APPROVED");
    await reviewerPage.getByLabel("Governed reason").selectOption("REVIEW_CHECKLIST_COMPLETED");
    await reviewerPage.getByLabel(/I confirm this decision/).check();
    await reviewerPage.getByRole("button", { name: "Record immutable decision" }).click();
    await expect(reviewerPage.locator(".status-pill")).toHaveText("APPROVED");

    await page.goto(`/seller/listings/${listingId}?lang=en`);
    await expect(
      page.getByText("Approved — preparing public listing", { exact: true }),
    ).toBeVisible();
    await execFileAsync(process.execPath, [
      tsxCli,
      "--tsconfig",
      "apps/worker/tsconfig.json",
      "scripts/process-listing-publication.ts",
      listingId,
    ]);
    await expect(page.getByText("Published", { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.goto(`/post/${listingId}?lang=en`);
    await page.waitForURL(new RegExp(`/seller/listings/${listingId}\\?lang=en$`));
    await expect(page.locator(".status-pill")).toHaveText("Published");
    await Promise.all([
      page.waitForURL(/\/listing\/[^/?]+(?:\?.*)?$/u),
      page.getByRole("link", { name: "View public listing" }).click(),
    ]);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.goto(`/search?q=${encodeURIComponent(unique)}&lang=en`);
    await expect(
      page.getByRole("article").filter({
        has: page.getByRole("heading", { name: title, exact: true }),
      }),
    ).toHaveCount(1);

    const rejectedTitle = `Synthetic controlled rejection ${unique}`;
    const rejectedId = await createAndSubmit(page, rejectedTitle);
    await openQueuedCase(reviewerPage, rejectedTitle);
    await claimAndStart(reviewerPage);
    await reviewerPage.getByLabel("Outcome").selectOption("REJECTED");
    await reviewerPage.getByLabel("Governed reason").selectOption("UNSUPPORTED_LISTING");
    await reviewerPage
      .getByLabel("Restricted internal note")
      .fill("Restricted synthetic rejection context.");
    await reviewerPage.getByLabel(/I confirm this decision/).check();
    await reviewerPage.getByRole("button", { name: "Record immutable decision" }).click();
    await page.goto(`/seller/listings/${rejectedId}?lang=en`);
    await expect(
      page.getByRole("heading", {
        name: "This listing is not supported in the current marketplace scope",
      }),
    ).toBeVisible();
    await expect(page.getByText("Appeals are not available in this slice.")).toBeVisible();
    await page.goto(`/post/${rejectedId}/submitted?lang=en`);
    await page.waitForURL(new RegExp(`/seller/listings/${rejectedId}\\?lang=en$`));
    await expect(page.locator(".status-pill")).toHaveText("Rejected");
    await page.goto(`/search?q=${encodeURIComponent(rejectedTitle)}&lang=en`);
    await expect(
      page.getByRole("article").filter({
        has: page.getByRole("heading", { name: rejectedTitle, exact: true }),
      }),
    ).toHaveCount(0);

    const reviewerOwnedTitle = `Synthetic reviewer-owned denial ${unique}`;
    await createAndSubmit(reviewerPage, reviewerOwnedTitle);
    await openQueuedCase(reviewerPage, reviewerOwnedTitle);
    await reviewerPage.getByRole("button", { name: "Claim case" }).click();
    await expect(
      reviewerPage.getByRole("alert").getByText("review.self_review_denied", { exact: true }),
    ).toBeVisible();
    await expect(reviewerPage.locator(".status-pill")).toHaveText("QUEUED");

    await reviewerContext.close();
  });
});

test("review queue loads the next cursor page without duplicates and preserves its filter", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The paginated operations table is verified in desktop Chromium.");
  const requests: URL[] = [];
  const item = (id: string, title: string) => ({
    id,
    listingId: `listing-${id}`,
    cycleNumber: 1,
    status: "QUEUED",
    version: 1,
    assignedToCurrentActor: false,
    title: { en: title, bn: "" },
    category: {
      id: "cat-property-rent",
      slug: "property-rent",
      label: { en: "Residential property rent", bn: "à¦¬à¦¾à¦¸à¦¾ à¦­à¦¾à¦¡à¦¼à¦¾" },
      versionId: "catver-property-rent-v1",
    },
    publicLocation: {
      id: "loc-uttara",
      label: { en: "Uttara", bn: "à¦‰à¦¤à§à¦¤à¦°à¦¾" },
      approximate: true,
    },
    sellerType: "INDIVIDUAL",
    createdAt: "2026-07-20T12:00:00.000Z",
    updatedAt: "2026-07-20T12:00:00.000Z",
  });
  await page.route("**/api/v1/ops/listing-reviews?**", async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const status = url.searchParams.get("status");
    const cursor = url.searchParams.get("cursor");
    const body =
      status === "APPROVED"
        ? { items: [], nextCursor: null, hasMore: false }
        : cursor
          ? { items: [item("case-2", "Second cursor page")], nextCursor: null, hasMore: false }
          : {
              items: [item("case-1", "First cursor page")],
              nextCursor: "opaque-page-2",
              hasMore: true,
            };
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        activeRole: "LISTING_REVIEWER",
        testDataLabel: "Demonstration data",
        ...body,
      }),
    });
  });

  await page.goto("/ops/listing-reviews");
  await expect(page.getByText("First cursor page", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Second cursor page", { exact: true })).toBeVisible();
  await expect(page.getByText("First cursor page", { exact: true })).toHaveCount(1);
  expect(requests.at(-1)?.searchParams.get("status")).toBe("QUEUED");
  expect(requests.at(-1)?.searchParams.get("cursor")).toBe("opaque-page-2");

  await page.getByLabel("Case status").selectOption("APPROVED");
  await expect(page.getByText("No cases match this status.", { exact: true })).toBeVisible();
  await expect(page.getByText("First cursor page", { exact: true })).toHaveCount(0);
  expect(requests.at(-1)?.searchParams.get("status")).toBe("APPROVED");
  expect(requests.at(-1)?.searchParams.has("cursor")).toBe(false);
});

test("mobile seller status works and operations controls stay read-only", async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(!isMobile, "This security presentation check runs in the mobile project.");
  test.setTimeout(120_000);
  if (!acceptanceCode) throw new Error("ACCEPTANCE_OTP_CODE is required for acceptance E2E.");
  const unique = (Date.now() + 17) % 1_000_000;
  await signIn(page, `01709${unique.toString().padStart(6, "0").slice(-6)}`);
  await page.getByLabel("Display name").fill("Synthetic mobile status seller");
  await page.getByText("Individual seller", { exact: true }).click();
  await page.getByRole("button", { name: "Complete onboarding" }).click();
  const title = `Synthetic mobile review status ${unique}`;
  const listingId = await createAndSubmit(page, title);
  await page.goto(`/seller/listings/${listingId}?lang=en`);
  await expect(
    page.getByText("Waiting for an operations reviewer", { exact: false }),
  ).toBeVisible();

  const reviewerContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    isMobile: true,
    hasTouch: true,
  });
  const reviewerPage = await reviewerContext.newPage();
  await signIn(reviewerPage, "01700000301", "/ops/listing-reviews");
  await expect(reviewerPage).toHaveURL(/\/ops\/listing-reviews/u);
  await expect(reviewerPage.getByRole("heading", { name: "Listing review queue" })).toBeVisible();
  const row = reviewerPage.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await Promise.all([
    reviewerPage.waitForURL(/\/ops\/listing-reviews\/[^/?]+(?:\?.*)?$/u),
    row.getByRole("link", { name: "Open exact snapshot" }).click(),
  ]);
  await expect(reviewerPage.getByRole("button", { name: "Claim case" })).toBeVisible();
  const exactCaseUrl = reviewerPage.url();

  await reviewerPage.setViewportSize({ width: 412, height: 915 });
  await reviewerPage.goto(exactCaseUrl);
  await expect(reviewerPage.getByText(/Review actions are read-only/)).toBeVisible();
  await expect(
    reviewerPage.getByRole("button", {
      name: /Claim case|Start review|Record immutable decision/,
    }),
  ).toHaveCount(0);
  await reviewerContext.close();
});
