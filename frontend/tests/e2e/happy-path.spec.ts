import { expect, test } from "@playwright/test";

// 1x1 PNG buffer for testing browser photo compression & private upload
const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("Soily role-adaptive happy path: register -> soil/plan/harvest tabs -> voice/text Ask Soilly -> harvest modal on 360px", async ({
  page,
}) => {
  // 1. Language switcher & demo sign-in
  await page.goto("/login");
  await page.getByTestId("lang-am").click();
  await expect(page.getByTestId("translation-review-badge")).toContainText("NEEDS NATIVE REVIEW");
  await page.getByTestId("lang-om").click();
  await expect(page.getByTestId("translation-review-badge")).toContainText("NEEDS NATIVE REVIEW");
  await page.getByTestId("lang-en").click();
  await expect(page.getByTestId("demo-guidance-banner")).toBeVisible();
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");
  await expect(page.getByTestId("demo-guidance-banner")).toBeVisible();
  await expect(page.getByTestId("season-plan-card")).toBeVisible();

  // 2. Register a new plot (3-beat flow)
  await page.getByTestId("sidebar-toggle-btn").click();
  await page.getByTestId("register-plot-cta").click();
  await page.waitForURL("/plots/new");
  await expect(page.getByTestId("register-role-banner")).toBeVisible();

  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Tadesse Kebede");
  await page.getByTestId("village-input").fill("Lume Woreda");
  await page.getByTestId("consent-checkbox").check();
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByTestId("plot-name-input").fill("E2E Tef Field");
  await page.getByTestId("manual-coords-toggle").click();
  await page.getByTestId("manual-lat-input").fill("8.76");
  await page.getByTestId("manual-lon-input").fill("38.99");
  await page.getByTestId("manual-coords-apply").click();
  await page.getByTestId("map-mode-boundary").click();
  const map = page.getByTestId("plot-map");
  await expect(map).toBeVisible();
  const box = await map.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await map.click({ position: { x: Math.round(box.width * 0.3), y: Math.round(box.height * 0.3) } });
    await map.click({ position: { x: Math.round(box.width * 0.7), y: Math.round(box.height * 0.3) } });
    await map.click({ position: { x: Math.round(box.width * 0.5), y: Math.round(box.height * 0.7) } });
  }
  await expect(page.getByTestId("map-geometry-summary")).toContainText("3 corners");
  await page.getByTestId("map-finish-polygon-btn").click();
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByTestId("soil-photo-input").setInputFiles({
    name: "soil.png",
    mimeType: "image/png",
    buffer: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
  });
  await expect(page.getByTestId("photo-preview-card")).toBeVisible();
  await page.getByTestId("last-crop-input").fill("Chickpea");
  await page.getByTestId("inputs-used-input").fill("Compost");
  await page.getByTestId("problems-input").fill("Mild crusting");
  await page.getByTestId("submit-plot-btn").click();
  await page.waitForURL(/\/plots\/(?!new$)[^/]+$/);

  // 3. Soil tab directly visible via horizontal nav
  await page.getByTestId("artifact-tab-soil").click();
  await expect(page.getByTestId("soil-snapshot-card")).toBeVisible();
  await expect(page.getByTestId("soil-prop-ph")).toBeVisible();
  await expect(page.getByTestId("photo-cues-card")).toBeVisible();
  await page.getByTestId("cue-colour-select").selectOption("Reddish brown");
  await page.getByTestId("cue-confidence-select").selectOption("high");
  await page.getByTestId("save-cues-btn").click();
  await expect(page.getByTestId("photo-cues-confidence")).toContainText("High confidence");

  // 4. Season Plan tab & Belg toggle
  await page.getByTestId("artifact-tab-plan").click();
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await expect(page.getByTestId("plan-rules-source")).toContainText("SAMPLE");
  await expect(page.getByTestId("crop-option-tef")).toBeVisible();
  await page.getByTestId("season-btn-Belg").click();
  await expect(page.getByTestId("season-plan-card")).toContainText("SAMPLE-");

  // 5. Open Ask Soilly voice/text sheet on mobile & ask quick question
  await page.getByTestId("floating-ask-soilly-btn").click();
  await expect(page.getByTestId("explain-sample-warning")).toBeVisible();
  await page.getByTestId("chip-why-crop").click();
  await expect(page.getByTestId("msg-assistant").first()).toBeVisible();

  // 6. Record harvest via composer + action menu
  await page.getByTestId("composer-plus-btn").click();
  await page.getByTestId("composer-action-harvest").click();
  await page.getByTestId("harvest-yield-input").fill("14");
  await page.getByTestId("harvest-cost-input").fill("5000");
  await page.getByTestId("harvest-price-input").fill("5500");
  await page.getByTestId("harvest-est-input").fill("12");
  await page.getByTestId("save-harvest-btn").click();

  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q");
  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q vs 12 q");
});
