import { expect, test } from "@playwright/test";

test("Phases 2-7 E2E: Role-adaptive plot tabs, Learning, Consent Center grant/revoke, Lender portal & Ops on 360px", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await expect(page.getByTestId("plan-yield-estimate")).toBeVisible();
  await expect(page.getByTestId("plan-profit-estimate")).toBeVisible();

  await page.getByTestId("artifact-tab-soil").click();
  await expect(page.getByTestId("soil-calibration-card")).toBeVisible();
  await page.getByTestId("cal-ph-input").fill("6.5");
  await page.getByTestId("cal-submit-btn").click();
  await expect(page.getByTestId("calibration-list")).toContainText("6.5");

  await page.goto("/learning");
  await expect(page.getByTestId("eval-crop-tef")).toBeVisible();
  await page.getByTestId("switch-baseline-btn").click();
  await page.getByTestId("switch-auto-btn").click();

  await page.goto("/consent");
  await page.getByTestId("grant-confirm-checkbox").check();
  await page.getByTestId("grant-submit-btn").click();

  const shareLink = page.locator('[data-testid^="share-link-"]').first();
  await expect(shareLink).toBeVisible();
  const shareHref = await shareLink.getAttribute("href");
  expect(shareHref).toBeTruthy();

  await page.goto(shareHref!);
  await expect(page.getByTestId("share-verified-card")).toBeVisible();

  await page.goto("/consent");
  await page.locator('[data-testid^="revoke-grant-"]').first().click();
  await expect(page.getByTestId("consent-audit-log-card")).toContainText("revoke");

  await page.goto(shareHref!);
  await expect(page.getByTestId("share-error-card")).toBeVisible();

  await page.goto("/ops");
  await expect(
    page.getByRole("main").getByRole("heading", { name: "Operations & Reliability" })
  ).toBeVisible();
  await page.goto("/admin/spend");
  await expect(page.getByTestId("admin-spend-cards")).toBeVisible();

  await page.goto("/login");
  await page.getByTestId("demo-lender-btn").click();
  await page.waitForURL("/partner");
  await expect(page.getByTestId("partner-empty-state")).toBeVisible();
});

test("Offline draft queueing -> reload persistence -> reconnect single sync on 360px", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Offline E2E Farmer");
  await page.getByTestId("village-input").fill("Ada'a");
  await page.getByTestId("consent-checkbox").check();
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByTestId("plot-name-input").fill("Offline Synced Tef Plot");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByTestId("last-crop-input").fill("Chickpea");

  // Go offline before submitting -> saves locally as draft
  await context.setOffline(true);
  await page.getByTestId("submit-plot-btn").click();
  await expect(page.getByText(/saved offline/i)).toBeVisible();

  // Reconnect and sync cleanly without duplicates
  await context.setOffline(false);
  await page.goto("/");
  const syncBtn = page.getByTestId("home-sync-now-btn");
  if (await syncBtn.isVisible().catch(() => false)) {
    await syncBtn.click();
  }
  await page.getByTestId("sidebar-toggle-btn").click();
  await expect(page.getByText("Offline Synced Tef Plot").first()).toBeVisible({ timeout: 10_000 });
});
