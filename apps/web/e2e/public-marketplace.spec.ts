import { expect, test } from "@playwright/test";

test.describe("public marketplace critical flow", () => {
  test("desktop user can choose a location, search, filter, and open a detail", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.getByRole("navigation", { name: "Primary" })).toContainText("Buy");
    await expect(page.getByText("Demonstration data").first()).toBeVisible();

    await page.getByRole("link", { name: /Choose location/i }).click();
    await page.getByLabel("Search locations").fill("Mirpur");
    await page.getByRole("button", { name: "Find location" }).click();
    await page
      .getByRole("link", { name: /Mirpur/i })
      .first()
      .click();
    await expect(page.getByRole("link", { name: /Mirpur/i }).first()).toBeVisible();

    const searchInput = page.getByRole("searchbox", { name: "Search marketplace" });
    await expect(searchInput).toHaveAttribute("data-hydrated", "true");
    await searchInput.fill("mobile");
    await expect(page.getByLabel("Search suggestions")).toBeVisible();
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/search/);
    await expect(page.getByText("1 demonstration listing")).toBeVisible();
    await page.getByRole("link", { name: /Demo smartphone/i }).click();
    await expect(page).toHaveURL(/\/listing\/demo-smartphone-mirpur/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1, name: /Demo smartphone/i })).toBeVisible();
    await expect(page.getByText("Repair history")).toBeVisible();
    await expect(page.getByText("Demonstration data").first()).toBeVisible();
  });

  test("language switch changes public interface content", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "বাংলা" }).click();
    await expect(page.getByRole("heading", { name: /আপনার প্রয়োজনের মার্কেটপ্লেস/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "কিনুন" })).toBeVisible();
  });

  test("zero-result state provides honest rescue actions", async ({ page }) => {
    await page.goto("/search?q=no-such-demonstration-listing-92817");
    await expect(
      page.getByRole("heading", { name: "No demonstration listings found" }),
    ).toBeVisible();
    await expect(
      page.locator(".zero-state").getByRole("link", { name: "Clear filters" }),
    ).toBeVisible();
    await expect(page.getByText("Demonstration data").first()).toBeVisible();
  });
});

test.describe("responsive public navigation", () => {
  test("mobile layout exposes the five approved bottom destinations", async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("mobile"), "Mobile-only navigation assertion");
    await page.goto("/");

    const navigation = page.getByRole("navigation", { name: "Mobile" });
    await expect(navigation).toBeVisible();
    for (const label of ["Home", "Search", "Post", "Messages", "Account"]) {
      await expect(navigation.getByRole("link", { name: label, exact: true })).toBeVisible();
    }
    await Promise.all([
      page.waitForURL(/\/sign-in\?.*returnTo=%2Faccount%2Fmessages/u),
      navigation.getByRole("link", { name: "Messages", exact: true }).click(),
    ]);
    await expect(page.getByRole("heading", { name: "Sign in with your phone" })).toBeVisible();
  });
});
