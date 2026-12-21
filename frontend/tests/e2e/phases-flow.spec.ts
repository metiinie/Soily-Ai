import { expect, test } from "@playwright/test";

test("Phases 2-7 E2E: Artifacts, Learning, Consent Center grant/revoke, Lender portal & Ops on 360px", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  await page.getByTestId("home-open-latest-plot").click();
  await page.waitForURL(/\/plots\/[^/]+$/);

  await page.getByTestId("inline-artifact-plan").click();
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
  await expect(page.getByText("Operations & Reliability")).toBeVisible();
  await page.goto("/admin/spend");
  await expect(page.getByTestId("admin-spend-cards")).toBeVisible();

  await page.goto("/login");
  await page.getByTestId("demo-lender-btn").click();
  await page.waitForURL("/partner");
  await expect(page.getByTestId("partner-empty-state")).toBeVisible();
});
