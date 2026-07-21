import { expect, test } from "@playwright/test";

const acceptanceCode = process.env.ACCEPTANCE_OTP_CODE;

function syntheticPhone(seed: number): string {
  return `01702${seed.toString().padStart(6, "0").slice(-6)}`;
}

test.describe("authenticated seller journey", () => {
  test.skip(({ isMobile }) => isMobile, "The complete journey runs once in the desktop project.");

  test("signs in, resumes an autosaved property-rent draft, previews, and submits it privately", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    if (!acceptanceCode) throw new Error("ACCEPTANCE_OTP_CODE is required for acceptance E2E.");
    await page.addInitScript(() => {
      const browserWindow = window as Window & { NavigationPrecommitController?: unknown };
      const nativePrecommitController = browserWindow.NavigationPrecommitController;
      Object.defineProperty(browserWindow, "NavigationPrecommitController", {
        configurable: true,
        get: () =>
          window.sessionStorage.getItem("kroybikroy:test:disable-precommit") === "true"
            ? undefined
            : nativePrecommitController,
      });
    });
    const unique = Date.now() % 1_000_000;
    const title = `Synthetic acceptance apartment ${unique}`;

    await page.goto("/sign-in?lang=en");
    await page.getByLabel("Bangladesh mobile number").fill(syntheticPhone(unique));
    await Promise.all([
      page.waitForURL(/\/verify-phone/),
      page.getByRole("button", { name: "Send verification code" }).click(),
    ]);
    await page.getByLabel("Verification code").fill(acceptanceCode);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByLabel("Display name").fill("Synthetic browser seller");
    await page.getByText("Individual seller", { exact: true }).click();
    await page.getByRole("button", { name: "Complete onboarding" }).click();

    await expect(page).toHaveURL(/\/post\?/, { timeout: 30_000 });
    await page.getByRole("link", { name: "Create a listing draft" }).click();
    await page.getByRole("button", { name: "Offer for rent" }).click();
    await page.getByRole("button", { name: /Residential property rent/ }).click();

    await expect(page.getByRole("heading", { name: "Listing details" })).toBeVisible({
      timeout: 30_000,
    });
    const editorUrl = new URL(page.url());
    const draftId = editorUrl.pathname.split("/").at(-1);
    if (!draftId) throw new Error("Draft route did not include an identifier.");
    await page.goto(`${editorUrl.pathname}/submitted?lang=en`);
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    await expect(page.getByRole("heading", { name: "Listing details" })).toBeVisible();
    let releaseFirstSave: () => void = () => undefined;
    let markFirstSaveStarted: () => void = () => undefined;
    const firstSaveStarted = new Promise<void>((resolve) => {
      markFirstSaveStarted = resolve;
    });
    const mayFinishFirstSave = new Promise<void>((resolve) => {
      releaseFirstSave = resolve;
    });
    let delayedFirstSave = false;
    await page.route("**/api/v1/listing-drafts/*", async (route) => {
      if (route.request().method() === "PATCH" && !delayedFirstSave) {
        delayedFirstSave = true;
        markFirstSaveStarted();
        await mayFinishFirstSave;
      }
      await route.continue();
    });
    await page.getByLabel("Title (English)").fill(`${title} first revision`);
    await firstSaveStarted;
    await page.getByLabel("Title (English)").fill(title);
    await page.getByRole("button", { name: "Leave and resume later" }).click();
    releaseFirstSave();
    await expect(page).toHaveURL(/\/post\?/);
    await expect(page.getByText(title)).toBeVisible();
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Title (English)")).toHaveValue(title);
    const description =
      "A complete synthetic browser listing used only for the acceptance journey.";
    await page.getByLabel("Description (English)").fill(description);
    await page.getByRole("link", { name: "KroyBikroy home" }).click();
    await expect(page).toHaveURL(/\/\?lang=en/);
    await page.goto("/post?lang=en");
    await expect(page.getByText(title)).toBeVisible();
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Description (English)")).toHaveValue(description);
    const historyDescription = `${description} Saved safely through browser history navigation.`;
    await page.getByLabel("Description (English)").fill(historyDescription);
    await page.goBack();
    await expect(page).toHaveURL(/\/post\?/);
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Description (English)")).toHaveValue(historyDescription);
    await page.getByRole("link", { name: "KroyBikroy home" }).click();
    await expect(page).toHaveURL(/\/\?lang=en/);
    await page.goBack();
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    const forwardDescription = `${historyDescription} Forward traversal also persists.`;
    await page.getByLabel("Description (English)").fill(forwardDescription);
    const forwardSave = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes(`/api/v1/listing-drafts/${draftId}`),
    );
    await page.evaluate(() => window.history.forward());
    expect((await forwardSave).ok()).toBe(true);
    await expect(page).toHaveURL(/\/\?lang=en/);
    await page.goto("/post?lang=en");
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Description (English)")).toHaveValue(forwardDescription);

    await page.getByRole("link", { name: "KroyBikroy home" }).click();
    await expect(page).toHaveURL(/\/\?lang=en/);
    await page.goBack();
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    let failNextSave = true;
    await page.route("**/api/v1/listing-drafts/*", async (route) => {
      if (route.request().method() === "PATCH" && failNextSave) {
        failNextSave = false;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "test.save_unavailable",
              messageKey: "errors.test.saveUnavailable",
              requestId: "synthetic-request",
              fieldErrors: [],
              retryable: true,
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    const retryDescription = `${forwardDescription} Retry after a synthetic failure.`;
    await page.getByLabel("Description (English)").fill(retryDescription);
    const failedForwardSave = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes(`/api/v1/listing-drafts/${draftId}`),
    );
    await page.evaluate(() => window.history.forward());
    expect((await failedForwardSave).status()).toBe(503);
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    await expect(page.getByLabel("Description (English)")).toHaveValue(retryDescription);
    await page.unroute("**/api/v1/listing-drafts/*");
    await page.getByRole("button", { name: "Leave and resume later" }).click();
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Description (English)")).toHaveValue(retryDescription);

    const conflictDescription = `${retryDescription} Must not overwrite a newer version.`;
    await page.evaluate(
      async ({ recoveryDraftId, recoveredDescription }) => {
        const response = await window.fetch(
          `http://localhost:4000/api/v1/listing-drafts/${recoveryDraftId}`,
          { credentials: "include" },
        );
        if (!response.ok) throw new Error("Could not load the draft for conflict recovery setup.");
        const loaded = (await response.json()) as {
          version: number;
          title: { en: string; bn: string };
          description: { en: string; bn: string };
          price: { amountMinor: number; period: string } | null;
          publicLocation: { id: string } | null;
          publicAttributes: Record<string, string | boolean>;
        };
        window.sessionStorage.setItem(
          `kroybikroy:draft-recovery:${recoveryDraftId}`,
          JSON.stringify({
            baseVersion: loaded.version - 1,
            form: {
              titleEn: loaded.title.en,
              titleBn: loaded.title.bn,
              descriptionEn: recoveredDescription,
              descriptionBn: loaded.description.bn,
              priceTaka: loaded.price ? String(loaded.price.amountMinor / 100) : "",
              pricePeriod: loaded.price?.period ?? "FIXED",
              publicLocationId: loaded.publicLocation?.id ?? "",
              publicAttributes: loaded.publicAttributes,
            },
          }),
        );
      },
      { recoveryDraftId: draftId, recoveredDescription: conflictDescription },
    );
    await page.reload();
    await expect(
      page.getByText("This draft changed elsewhere. Reload it before continuing."),
    ).toBeVisible();
    await expect(page.getByLabel("Description (English)")).toHaveValue(conflictDescription);
    let conflictPatchCount = 0;
    await page.route("**/api/v1/listing-drafts/*", async (route) => {
      if (route.request().method() === "PATCH") conflictPatchCount += 1;
      await route.continue();
    });
    await page.getByRole("button", { name: "Leave and resume later" }).click();
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    expect(conflictPatchCount).toBe(0);
    await page.unroute("**/api/v1/listing-drafts/*");

    let markConflictReloadStarted: () => void = () => undefined;
    let releaseConflictReload: () => void = () => undefined;
    const conflictReloadStarted = new Promise<void>((resolve) => {
      markConflictReloadStarted = resolve;
    });
    const mayFinishConflictReload = new Promise<void>((resolve) => {
      releaseConflictReload = resolve;
    });
    let conflictReloadCount = 0;
    await page.route("**/api/v1/listing-drafts/*", async (route) => {
      if (route.request().method() === "PATCH") conflictPatchCount += 1;
      await route.continue();
    });
    await page.route("**/api/v1/seller/listings/*", async (route) => {
      if (
        route.request().method() !== "GET" ||
        !route.request().url().includes(`/api/v1/seller/listings/${draftId}`)
      ) {
        await route.continue();
        return;
      }
      conflictReloadCount += 1;
      if (conflictReloadCount !== 1) {
        await route.continue();
        return;
      }
      markConflictReloadStarted();
      await mayFinishConflictReload;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "test.conflict_reload_unavailable",
            messageKey: "errors.test.conflictReloadUnavailable",
            requestId: "synthetic-conflict-reload-request",
            fieldErrors: [],
            retryable: true,
          },
        }),
      });
    });
    const failedConflictReload = page.waitForResponse(
      (response) =>
        response.status() === 503 &&
        response.request().method() === "GET" &&
        response.url().includes(`/api/v1/seller/listings/${draftId}`),
    );
    await page.getByRole("button", { name: "Reload draft" }).click();
    await conflictReloadStarted;
    await page.getByRole("button", { name: "Leave and resume later" }).click();
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    expect(conflictPatchCount).toBe(0);
    releaseConflictReload();
    await failedConflictReload;
    await expect(
      page.getByText("This draft changed elsewhere. Reload it before continuing."),
    ).toBeVisible();
    await expect(page.getByLabel("Description (English)")).toHaveValue(conflictDescription);
    await page.getByRole("button", { name: "Leave and resume later" }).click();
    await page.waitForTimeout(500);
    expect(conflictPatchCount).toBe(0);
    await page.getByRole("button", { name: "Reload draft" }).click();
    await expect(page.getByLabel("Description (English)")).toHaveValue(retryDescription);
    await page.unroute("**/api/v1/listing-drafts/*");
    await page.unroute("**/api/v1/seller/listings/*");

    await page.evaluate(() =>
      window.sessionStorage.setItem("kroybikroy:test:disable-precommit", "true"),
    );
    await page.reload();
    await expect(page.getByRole("heading", { name: "Listing details" })).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          typeof (window as Window & { NavigationPrecommitController?: unknown })
            .NavigationPrecommitController,
      ),
    ).toBe("undefined");
    let fallbackSaveCount = 0;
    let markFallbackSaveStarted: () => void = () => undefined;
    let releaseFallbackSave: () => void = () => undefined;
    const fallbackSaveStarted = new Promise<void>((resolve) => {
      markFallbackSaveStarted = resolve;
    });
    const mayFinishFallbackSave = new Promise<void>((resolve) => {
      releaseFallbackSave = resolve;
    });
    await page.route("**/api/v1/listing-drafts/*", async (route) => {
      if (route.request().method() !== "PATCH") {
        await route.continue();
        return;
      }
      fallbackSaveCount += 1;
      if (fallbackSaveCount === 1) {
        markFallbackSaveStarted();
        await mayFinishFallbackSave;
        await route.continue();
        return;
      }
      if (fallbackSaveCount === 2) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "test.fallback_save_unavailable",
              messageKey: "errors.test.fallbackSaveUnavailable",
              requestId: "synthetic-fallback-request",
              fieldErrors: [],
              retryable: true,
            },
          }),
        });
        return;
      }
      await route.continue();
    });
    const firstFallbackDescription = `${retryDescription} First WebKit-compatible save.`;
    const fallbackDescription = `${firstFallbackDescription} Latest recovery survives a queued failure.`;
    await page.getByLabel("Description (English)").fill(firstFallbackDescription);
    await fallbackSaveStarted;
    await page.getByLabel("Description (English)").fill(fallbackDescription);
    const failedFallbackSave = page.waitForResponse(
      (response) =>
        response.status() === 503 &&
        response.request().method() === "PATCH" &&
        response.url().includes(`/api/v1/listing-drafts/${draftId}`),
    );
    const recoveredFallbackSave = page.waitForResponse(
      (response) =>
        response.ok() &&
        response.request().method() === "PATCH" &&
        response.url().includes(`/api/v1/listing-drafts/${draftId}`) &&
        (response.request().postDataJSON() as { descriptionEn?: unknown }).descriptionEn ===
          fallbackDescription,
    );
    await page.evaluate(() => window.history.back());
    releaseFallbackSave();
    await failedFallbackSave;
    await expect(page).toHaveURL(
      new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\?lang=en`),
    );
    await expect(page.getByLabel("Description (English)")).toHaveValue(fallbackDescription);
    await recoveredFallbackSave;
    expect(fallbackSaveCount).toBeGreaterThanOrEqual(3);
    await page.unroute("**/api/v1/listing-drafts/*");
    await page.getByLabel("Price (BDT)").fill("25000");
    await page.getByLabel("Price period").selectOption("MONTH");
    await page.getByRole("combobox", { name: /Property Type/ }).selectOption("Apartment");
    await page.getByLabel(/Bedrooms/).fill("2");
    await page.getByLabel(/Bathrooms/).fill("2");
    await page.getByLabel(/Size Sqft/).fill("950");
    await expect(page.getByText("Saving…")).toBeVisible();
    await expect(page.getByText("All changes saved")).toBeVisible();

    await page.goto("/post?lang=en");
    await expect(page.getByText(title)).toBeVisible();
    await page.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Title (English)")).toHaveValue(title);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Canonical public location").selectOption("loc-mirpur");
    await expect(page.getByText("Saving…")).toBeVisible();
    await expect(page.getByText("All changes saved")).toBeVisible();
    await Promise.all([
      page.waitForURL(
        new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\/preview\\?lang=en`),
      ),
      page.getByRole("button", { name: "Preview listing" }).click(),
    ]);

    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText(/remains private until a future review/)).toBeVisible();
    await Promise.all([
      page.waitForURL(
        new RegExp(`${editorUrl.pathname.replaceAll("/", "\\/")}\\/submitted\\?lang=en`),
      ),
      page.getByRole("button", { name: "Submit for review" }).click(),
    ]);
    await expect(page.getByRole("heading", { name: "Listing submitted for review" })).toBeVisible();
    await expect(page.getByText(/not published or searchable/)).toBeVisible();
    await Promise.all([
      page.waitForURL(/\/seller\/listings\?lang=en/u),
      page.getByRole("link", { name: "My listings" }).click(),
    ]);
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByText("Submitted for review", { exact: true })).toBeVisible();

    await page.goto(`/search?q=${unique}&lang=en`);
    await expect(
      page.getByRole("heading", { name: "No demonstration listings found" }),
    ).toBeVisible();
  });

  test("shows Bangla labels across the critical account and posting entry points", async ({
    page,
  }) => {
    await page.goto("/sign-in?lang=bn");
    await expect(page.getByRole("heading", { name: "ফোন নম্বর দিয়ে সাইন ইন করুন" })).toBeVisible();
    await expect(page.getByRole("button", { name: "যাচাইকরণ কোড পাঠান" })).toBeVisible();
  });
});

test("mobile Post navigation enters the authenticated posting boundary", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "This behavior is specific to the mobile project.");
  await page.goto("/?lang=en");
  await Promise.all([
    page.waitForURL(/\/sign-in/),
    page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Post" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "Sign in with your phone" })).toBeVisible();
});
