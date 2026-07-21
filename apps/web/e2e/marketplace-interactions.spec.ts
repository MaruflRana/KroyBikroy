import { expect, test, type Page } from "@playwright/test";

const acceptanceCode = process.env.ACCEPTANCE_OTP_CODE;
const buyerPhonePrefix = "01703";
const seededBuyerPhone = "01700000201";
const seededSellerPhone = "01700000202";
const listingSlug = "demo-family-apartment-uttara";
const listingTitle = "Demo family apartment in Uttara";
const apiBaseUrl = "http://localhost:4000/api/v1";

function syntheticPhone(seed: number): string {
  return `${buyerPhonePrefix}${seed.toString().padStart(6, "0").slice(-6)}`;
}

async function signIn(
  page: Page,
  phone: string,
  options: {
    name?: string;
    accountPath?: "Individual account" | "Individual seller";
    returnTo?: string;
  } = {},
) {
  if (!acceptanceCode) throw new Error("ACCEPTANCE_OTP_CODE is required for acceptance E2E.");
  const returnTo = options.returnTo ?? "/account?lang=en";
  await page.goto(`/sign-in?lang=en&returnTo=${encodeURIComponent(returnTo)}`);
  await page.getByLabel("Bangladesh mobile number").fill(phone);
  await Promise.all([
    page.waitForURL(/\/verify-phone/),
    page.getByRole("button", { name: "Send verification code" }).click(),
  ]);
  await page.getByLabel("Verification code").fill(acceptanceCode);
  const returnToPattern = new RegExp(returnTo.split("?")[0].replaceAll("/", "\\/"));
  await Promise.all([
    page.waitForURL(options.name ? /\/onboarding/ : returnToPattern),
    page.getByRole("button", { name: "Continue" }).click(),
  ]);
  if (options.name) {
    await page.getByLabel("Display name").fill(options.name);
    await page
      .getByRole("radio", { name: options.accountPath ?? "Individual account", exact: true })
      .check();
    await Promise.all([
      page.waitForURL(returnToPattern),
      page.getByRole("button", { name: "Complete onboarding" }).click(),
    ]);
  }
  await expect(page).toHaveURL(returnToPattern);
}

async function createRequirement(
  page: Page,
  description: string,
  visibility: "Private — only you" | "Matching sellers — qualified inventory only",
) {
  await page.goto("/account/requirements/new?lang=en");
  await expect(page.getByRole("heading", { name: "Post a requirement" })).toBeVisible();
  await page.getByLabel("Category").selectOption("cat-property-rent");
  await page.getByLabel("Canonical location").selectOption("loc-uttara");
  await page.getByLabel("Minimum budget (paisa)").fill("1000000");
  await page.getByLabel("Maximum budget (paisa)").fill("10000000");
  await page.getByLabel("Price period").selectOption("MONTH");
  await page.getByLabel("Description in English").fill(description);
  await page
    .getByLabel("Expiry")
    .fill(new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString().slice(0, 16));
  await page.getByText(visibility, { exact: true }).click();
  await Promise.all([
    page.waitForURL(/\/account\/requirements\/(?!new(?:\?|$))[^/?]+\?lang=en/),
    page.getByRole("button", { name: "Save private draft" }).click(),
  ]);
  await page.getByRole("button", { name: "Activate" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();
}

test("buyer and seller complete a private marketplace interaction", async ({
  browser,
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "The complete story runs once on desktop.",
  );
  test.setTimeout(360_000);
  const unique = Date.now() % 1_000_000;
  const buyerPhone = syntheticPhone(unique);
  const privateRequirement = `Private browser requirement ${unique}`;
  const sharedRequirement = `Shared browser requirement ${unique}`;
  const requestNote = `Synthetic browser visit request ${unique}`;
  const sellerMessage = `Synthetic seller reply ${unique}`;
  const buyerMessage = `Synthetic buyer follow-up ${unique}`;

  await signIn(page, buyerPhone, {
    name: `Synthetic browser buyer ${unique}`,
    accountPath: "Individual account",
  });

  await page.goto(`/listing/${listingSlug}?lang=en`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: /Saved/ })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/account?lang=en");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/?\?lang=en/);
  await signIn(page, buyerPhone);
  await page.goto("/account/saved?lang=en");
  await expect(page.getByRole("heading", { name: listingTitle })).toBeVisible();

  await page.goto(`/listing/${listingSlug}?lang=en`);
  await page.getByRole("button", { name: "Request a visit" }).click();
  await page.getByLabel("Private note (optional)").fill(requestNote);
  await Promise.all([
    page.waitForURL(/\/account\/requests\/.+\?lang=en/),
    page.getByRole("button", { name: "Send request" }).click(),
  ]);
  const requestId = new URL(page.url()).pathname.split("/").at(-1);
  if (!requestId) throw new Error("Created request route did not contain an identifier.");
  await expect(page.getByText(requestNote)).toBeVisible();
  const conversationHref = await page
    .getByRole("link", { name: /Open messages/ })
    .getAttribute("href");
  const conversationId = conversationHref?.split("/").at(-1)?.split("?")[0];
  if (!conversationId) throw new Error("Created request did not expose its conversation.");

  const sellerContext = await browser.newContext();
  const sellerPage = await sellerContext.newPage();
  await signIn(sellerPage, seededSellerPhone, { returnTo: "/seller/leads?lang=en" });
  const newLeadDetails = sellerPage.locator(`a[href="/seller/leads/${requestId}?lang=en"]`);
  await expect(newLeadDetails).toBeVisible();
  await expect(newLeadDetails.locator("..", { hasText: listingTitle })).toBeVisible();
  await Promise.all([
    sellerPage.waitForURL(new RegExp(`/seller/leads/${requestId}\\?lang=en$`, "u")),
    newLeadDetails.click(),
  ]);
  await expect(sellerPage.getByText(requestNote)).toBeVisible();
  await sellerPage.getByRole("button", { name: "Accept" }).click();
  await expect(sellerPage.getByText("Accepted", { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText("Accepted", { exact: true }).first()).toBeVisible();

  await sellerPage.goto(`/account/messages/${conversationId}?lang=en`);
  await expect(sellerPage.locator('[data-conversation-ready="true"]')).toBeVisible();
  await sellerPage.getByPlaceholder("Write a plain-text message").fill(sellerMessage);
  await sellerPage.getByRole("button", { name: "Send message" }).click();
  await expect(sellerPage.getByText(sellerMessage)).toBeVisible();

  await page.goto(`/account/messages/${conversationId}?lang=en`);
  await expect(page.getByText(sellerMessage)).toBeVisible();
  await page.getByPlaceholder("Write a plain-text message").fill(buyerMessage);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(buyerMessage)).toBeVisible();
  await sellerPage.reload();
  await expect(sellerPage.getByText(buyerMessage)).toBeVisible();

  await createRequirement(page, privateRequirement, "Private — only you");
  await createRequirement(page, sharedRequirement, "Matching sellers — qualified inventory only");

  await sellerPage.goto("/seller/requirements?lang=en");
  await expect(sellerPage.getByText(sharedRequirement)).toBeVisible();
  await expect(sellerPage.getByText(privateRequirement)).toHaveCount(0);

  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  await signIn(outsiderPage, syntheticPhone((unique + 1) % 1_000_000), {
    name: `Synthetic nonparticipant ${unique}`,
    accountPath: "Individual seller",
  });
  await outsiderPage.goto(`/account/messages/${conversationId}?lang=en`);
  await expect(outsiderPage.getByText("This conversation is unavailable.")).toBeVisible();
  await outsiderPage.goto("/seller/requirements?lang=en");
  await expect(outsiderPage.getByText(sharedRequirement)).toHaveCount(0);
  await expect(outsiderPage.getByText(privateRequirement)).toHaveCount(0);
  await expect(
    outsiderPage.getByText("No shared requirements match your currently public inventory."),
  ).toBeVisible();

  await expect
    .poll(
      async () => {
        await sellerPage.goto("/account/notifications?lang=en");
        return sellerPage.getByRole("heading", { name: "New marketplace request" }).count();
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  const markSellerRead = sellerPage.getByRole("button", { name: /Mark all read/ });
  await markSellerRead.click();
  await expect(markSellerRead).toHaveCount(0);

  await expect
    .poll(
      async () => {
        await page.goto("/account/notifications?lang=en");
        return page.getByRole("heading", { name: "Request updated" }).count();
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
  const markBuyerRead = page.getByRole("button", { name: /Mark all read/ });
  await markBuyerRead.click();
  await expect(markBuyerRead).toHaveCount(0);

  await page.goto("/account/saved?lang=bn");
  await expect(page.getByRole("heading", { name: "সংরক্ষিত তালিকা" })).toBeVisible();
  await page.goto("/account/messages?lang=bn");
  await expect(page.getByRole("heading", { name: "বার্তা" })).toBeVisible();
  await page.goto("/account/requirements?lang=bn");
  await expect(page.getByRole("heading", { name: "আপনার চাহিদা" })).toBeVisible();

  await outsiderContext.close();
  await sellerContext.close();
});

test("a browser-created non-public draft cannot receive a new request", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "This contract runs once on desktop.");
  const unique = Date.now() % 1_000_000;
  await signIn(page, syntheticPhone((unique + 20) % 1_000_000), {
    name: `Synthetic draft seller ${unique}`,
    accountPath: "Individual seller",
  });
  const sellerCsrf = (await page.context().cookies()).find(({ name }) => name === "kb_csrf")?.value;
  if (!sellerCsrf) throw new Error("Seller browser session is missing its CSRF cookie.");
  const draft = await page.request.post(`${apiBaseUrl}/listing-drafts`, {
    headers: {
      origin: "http://localhost:3000",
      "x-csrf-token": sellerCsrf,
      "idempotency-key": `browser-draft-${unique}`,
    },
    data: { intent: "RENT", categoryId: "cat-property-rent" },
  });
  expect(draft.status()).toBe(201);
  const draftBody = (await draft.json()) as { id: string };

  await page.goto("/account?lang=en");
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, syntheticPhone((unique + 21) % 1_000_000), {
    name: `Synthetic draft buyer ${unique}`,
    accountPath: "Individual account",
  });
  const buyerCsrf = (await page.context().cookies()).find(({ name }) => name === "kb_csrf")?.value;
  if (!buyerCsrf) throw new Error("Buyer browser session is missing its CSRF cookie.");
  const attempt = await page.request.post(`${apiBaseUrl}/interaction-requests`, {
    headers: {
      origin: "http://localhost:3000",
      "x-csrf-token": buyerCsrf,
      "idempotency-key": `browser-request-${unique}`,
    },
    data: { listingId: draftBody.id, requestType: "CONTACT" },
  });
  expect(attempt.status()).toBe(404);
  expect(await attempt.json()).toMatchObject({
    error: { code: "interaction.request_not_found" },
  });
});

test("saved, request, and message surfaces fit a mobile viewport", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "mobile-chromium",
    "This is the mobile-only interaction check.",
  );
  test.setTimeout(120_000);
  await signIn(page, seededBuyerPhone, { returnTo: "/account/saved?lang=en" });
  await expect(page.getByRole("heading", { name: "Saved listings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Demo smartphone in Mirpur" })).toBeVisible();

  await page.goto(`/listing/${listingSlug}?lang=en`);
  await expect(page.getByRole("button", { name: "Request a visit" })).toBeVisible();
  await page.getByRole("button", { name: "Request a visit" }).click();
  await expect(page.getByLabel("Private note (optional)")).toBeVisible();

  await page.goto("/account/requests?lang=en");
  await expect(page.getByRole("heading", { name: "Your requests" })).toBeVisible();
  await page.goto("/account/messages/demo-conversation-individual?lang=en");
  await expect(page.locator('[data-conversation-ready="true"]')).toBeVisible();
  await expect(page.getByPlaceholder("Write a plain-text message")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
});
