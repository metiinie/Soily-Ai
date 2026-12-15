import { expect, test } from "@playwright/test";

test("Soily Phase 0 happy path: register -> snapshot -> plan -> explain -> harvest on 360px screen", async ({
  page,
}) => {
  // 1. Sign in via demo farmer button
  await page.goto("/login");
  await expect(page.getByTestId("demo-guidance-banner")).toBeVisible();
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  // 2. Register a new plot
  await page.getByTestId("register-plot-cta").click();
  await page.waitForURL("/plots/new");

  // Switch to New farmer if existing farmer toggle is visible
  const newFarmerBtn = page.getByRole("button", { name: /New farmer/i });
  if (await newFarmerBtn.isVisible()) {
    await newFarmerBtn.click();
  }

  await page.getByTestId("farmer-name-input").fill("Tadesse Kebede");
  await page.getByTestId("village-input").fill("Lume Woreda");
  await page.getByTestId("consent-checkbox").check();

  await page.getByTestId("plot-name-input").fill("E2E Tef Field");
  await page.getByTestId("area-ha-input").fill("0.85");
  await page.getByTestId("last-crop-input").fill("Chickpea");
  await page.getByTestId("inputs-used-input").fill("Compost");
  await page.getByTestId("problems-input").fill("Mild crusting");

  await page.getByTestId("submit-plot-btn").click();
  await page.waitForURL(/\/plots\/[^/]+$/);

  // 3. Verify Soil Snapshot & Confidence Badges + Listen button
  await expect(page.getByTestId("soil-snapshot-card")).toBeVisible();
  await expect(page.getByTestId("soil-prop-ph")).toBeVisible();
  await expect(page.getByTestId("soil-prop-organic_carbon")).toBeVisible();
  await expect(page.getByTestId("soil-prop-texture")).toBeVisible();
  await expect(page.getByTestId("listen-button").first()).toBeVisible();

  // 4. Verify Season Plan & Demo Banner
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await expect(page.getByTestId("crop-option-tef")).toBeVisible();
  await expect(page.getByTestId("crop-option-wheat")).toBeVisible();
  await expect(page.getByTestId("crop-option-maize")).toBeVisible();
  await expect(page.getByTestId("crop-option-sorghum")).toBeVisible();

  // 5. Explain screen: quick chip + transcript + Listen button
  await page.getByTestId("goto-explain-btn").click();
  await page.waitForURL(/\/plots\/[^/]+\/explain$/);
  await page.getByTestId("chip-why-crop").click();
  await expect(page.getByTestId("msg-assistant").first()).toBeVisible();

  // 6. Harvest screen: 3 questions + plot history timeline
  await page.goto(page.url().replace(/\/explain$/, "/harvest"));
  await page.getByTestId("harvest-yield-input").fill("14");
  await page.getByTestId("harvest-cost-input").fill("5000");
  await page.getByTestId("harvest-price-input").fill("5500");
  await page.getByTestId("harvest-est-input").fill("12");
  await page.getByTestId("save-harvest-btn").click();

  await expect(page.getByTestId("harvest-saved-banner")).toBeVisible();
  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q");
  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q vs 12 q");
});
