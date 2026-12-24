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

test("Offline draft queueing -> partial failure retry without duplicate -> reload persistence -> DA org consent & withdrawal on 360px", async ({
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
  // Explicit consent required: clicking Next without consent blocks progression & shows error
  const nextBtn = page.getByRole("button", { name: "Next" });
  await nextBtn.click();
  await expect(page.getByText("Please check consent to continue.")).toBeVisible();
  await page.getByTestId("consent-checkbox").check();
  await nextBtn.click();

  await page.getByTestId("plot-name-input").fill("Offline Synced Tef Plot");
  await nextBtn.click();
  await page.getByTestId("last-crop-input").fill("Chickpea");

  // Go offline before submitting -> saves locally as draft
  await context.setOffline(true);
  await page.getByTestId("submit-plot-btn").click();
  await expect(page.getByText(/saved offline/i)).toBeVisible();

  // Simulate one transient 500 server failure during reconnect sync -> draft preserved as failed
  let failOnce = true;
  await page.route("**/api/plots", async (route) => {
    if (failOnce && route.request().method() === "POST") {
      failOnce = false;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Simulated transient outage" }),
      });
      return;
    }
    await route.continue();
  });

  await context.setOffline(false);
  await page.goto("/");
  await page.getByTestId("sync-details-toggle").click();
  await expect(page.getByTestId("sync-drafts-popover")).toBeVisible();
  await expect(page.getByTestId("draft-last-error")).toContainText("Simulated transient outage");

  // Retry succeeds cleanly via idempotency key without duplicates
  await page.getByTestId("draft-retry-btn").click();
  await expect(page.getByTestId("sync-status-bar")).toBeHidden({ timeout: 10_000 });
  await page.unroute("**/api/plots");

  // Reload and confirm single persisted plot survives full reload
  await page.reload();
  await page.getByTestId("sidebar-toggle-btn").click();
  await expect(page.locator("aside").getByText("Offline Synced Tef Plot")).toHaveCount(1, {
    timeout: 10_000,
  });

  // Consent withdrawal removes the newly created farmer cleanly
  await page.goto("/privacy");
  page.once("dialog", (d) => d.accept());
  const withdrawBtn = page
    .locator("div.flex.items-center.justify-between", { hasText: "Offline E2E Farmer" })
    .locator('[data-testid^="withdraw-farmer-"]');
  await expect(withdrawBtn).toBeVisible();
  await withdrawBtn.click();
  await expect(page.getByText("Deleted records for Offline E2E Farmer.")).toBeVisible();

  // DA login & organization selection with org consent unchecked by default
  await page.goto("/login");
  await page.getByTestId("demo-agent-btn").click();
  await page.waitForURL("/");
  await page.goto("/plots/new");
  await page.getByTestId("farmer-mode-new").click();
  const orgSelect = page.getByTestId("org-select");
  await expect(orgSelect).toBeVisible();
  await orgSelect.selectOption({ index: 1 });
  const orgConsent = page.getByTestId("org-consent-checkbox");
  await expect(orgConsent).toBeVisible();
  await expect(orgConsent).not.toBeChecked();
});
