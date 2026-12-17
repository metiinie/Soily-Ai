import { expect, test } from "@playwright/test";

// 1x1 PNG buffer for testing browser photo compression & private upload
const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("Soily Phase 0 happy path: register (boundary + photo + 3 answers) -> snapshot -> plan -> explain -> harvest on 360px", async ({
  page,
}) => {
  // 1. Verify i18n switcher (EN / AM / OM + NEEDS NATIVE REVIEW) and sign in via demo farmer button
  await page.goto("/login");
  await page.getByTestId("lang-am").click();
  await expect(page.getByTestId("translation-review-badge")).toContainText("NEEDS NATIVE REVIEW");
  await page.getByTestId("lang-om").click();
  await expect(page.getByTestId("translation-review-badge")).toContainText("NEEDS NATIVE REVIEW");
  await page.getByTestId("lang-en").click();
  await expect(page.getByTestId("demo-guidance-banner")).toBeVisible();
  await page.getByTestId("demo-farmer-btn").click();
  await page.waitForURL("/");

  // 2. Register a new plot (Phase 1)
  await page.getByTestId("register-plot-cta").click();
  await page.waitForURL("/plots/new");
  await expect(page.getByTestId("register-role-banner")).toBeVisible();

  // Switch to New farmer (since demo farmer already has a self farmer record)
  await page.getByTestId("farmer-mode-new").click();
  await page.getByTestId("farmer-name-input").fill("Tadesse Kebede");
  await page.getByTestId("village-input").fill("Lume Woreda");
  await page.getByTestId("consent-checkbox").check();

  await page.getByTestId("plot-name-input").fill("E2E Tef Field");

  // Draw a 3-corner boundary on the lazy-loaded Leaflet map and verify auto-area
  await page.getByTestId("map-mode-boundary").click();
  const map = page.getByTestId("plot-map");
  await expect(map).toBeVisible();
  await map.scrollIntoViewIfNeeded();
  const box = await map.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await map.click({ position: { x: Math.round(box.width * 0.3), y: Math.round(box.height * 0.3) } });
    await map.click({ position: { x: Math.round(box.width * 0.7), y: Math.round(box.height * 0.3) } });
    await map.click({ position: { x: Math.round(box.width * 0.5), y: Math.round(box.height * 0.7) } });
  }
  await expect(page.getByTestId("map-geometry-summary")).toContainText("3 corners");
  await page.getByTestId("map-finish-polygon-btn").click();

  // Upload one soil photo (compressed in browser)
  await page.getByTestId("soil-photo-input").setInputFiles({
    name: "soil.png",
    mimeType: "image/png",
    buffer: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
  });
  await expect(page.getByTestId("photo-preview-card")).toBeVisible();

  // Fill the 3 answers (typed fallback; mic buttons also visible)
  await page.getByTestId("last-crop-input").fill("Chickpea");
  await page.getByTestId("inputs-used-input").fill("Compost");
  await page.getByTestId("problems-input").fill("Mild crusting");

  await page.getByTestId("submit-plot-btn").click();
  await page.waitForURL(/\/plots\/[^/]+$/);

  // 3. Verify registered field answers + Soil Snapshot + Confidence Badges + Photo Cues confidence + Listen button
  await expect(page.getByTestId("registered-context-card")).toContainText("Chickpea");
  await expect(page.getByTestId("soil-snapshot-card")).toBeVisible();
  await expect(page.getByTestId("soil-prop-ph")).toBeVisible();
  await expect(page.getByTestId("soil-prop-organic_carbon")).toBeVisible();
  await expect(page.getByTestId("soil-prop-texture")).toBeVisible();
  await expect(page.getByTestId("photo-cues-card")).toBeVisible();
  await expect(page.getByTestId("photo-cues-confidence")).toContainText(/confidence/i);
  await page.getByTestId("cue-colour-select").selectOption("Reddish brown");
  await page.getByTestId("cue-confidence-select").selectOption("high");
  await page.getByTestId("save-cues-btn").click();
  await expect(page.getByTestId("photo-cues-confidence")).toContainText("High confidence");
  await expect(page.getByTestId("listen-button").first()).toBeVisible();

  // 4. Verify Season Plan, Rules Source & Demo Banner + Belg season toggle
  await expect(page.getByTestId("season-plan-card")).toBeVisible();
  await expect(page.getByTestId("plan-rules-source")).toContainText("SAMPLE");
  await expect(page.getByTestId("crop-option-tef")).toBeVisible();
  await expect(page.getByTestId("crop-option-wheat")).toBeVisible();
  await expect(page.getByTestId("crop-option-maize")).toBeVisible();
  await expect(page.getByTestId("crop-option-sorghum")).toBeVisible();
  await page.getByTestId("season-btn-Belg").click();
  await expect(page.getByTestId("season-plan-card")).toContainText("SAMPLE-");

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
  await expect(page.getByTestId("harvest-analytics-card")).toBeVisible();
  await expect(page.getByTestId("harvest-analytics-card")).toContainText("ETB");
  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q");
  await expect(page.getByTestId("harvest-history-timeline")).toContainText("14 q vs 12 q");
});

test("Development agent can register a plot on behalf of a farmer on 360px", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("demo-agent-btn").click();
  await page.waitForURL("/");

  await page.getByTestId("register-plot-cta").click();
  await page.waitForURL("/plots/new");
  await expect(page.getByTestId("register-role-banner")).toContainText("Development Agent");

  await page.getByTestId("farmer-name-input").fill("Hailu Tesfaye");
  await page.getByTestId("village-input").fill("Bako Tibe");
  await page.getByTestId("consent-checkbox").check();
  await page.getByTestId("plot-name-input").fill("Hailu Maize Plot");
  await page.getByTestId("area-ha-input").fill("0.9");
  await page.getByTestId("last-crop-input").fill("Maize");
  await page.getByTestId("inputs-used-input").fill("NPS + Urea");
  await page.getByTestId("problems-input").fill("Sheet erosion");

  await page.getByTestId("submit-plot-btn").click();
  await page.waitForURL(/\/plots\/[^/]+$/);
  await expect(page.getByTestId("registered-context-card")).toContainText("Maize");
});
