import { test, expect } from "@playwright/test";
test("split comparison uses a distinct canvas and named presets restore the original design", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop comparison fixture",
  );
  await page.goto("./");
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await page
    .getByRole("button", { name: "Compare projection and printable model" })
    .click();
  await expect(page.locator("#compare-scene")).toBeVisible();
  const halves = await page
    .locator("#compare-scene")
    .evaluate((c) => [
      c.getBoundingClientRect().width,
      c.parentNode.getBoundingClientRect().width,
    ]);
  expect(halves[0] / halves[1]).toBeCloseTo(0.5, 2);
  await page.locator("#browse").click();
  await page.getByRole("button", { name: "Saved presets" }).click();
  await page.getByLabel("Preset name").fill("My fan");
  await page.getByRole("button", { name: "Save current" }).click();
  await page.locator("#close").click();
  await page
    .locator("#cards")
    .getByRole("button", { name: /Orbital resonance/ })
    .click();
  await expect(page.locator("h1")).toHaveText("Orbital resonance");
  await page.locator("#browse").click();
  await page.getByRole("button", { name: "Saved presets" }).click();
  await page.getByRole("button", { name: "My fan" }).click();
  await expect(page.locator("h1")).toHaveText("Radial fan");
});
test("mobile bottom sheet edits the active housing and returns to the projection", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-360", "Mobile bottom sheet fixture");
  await page.goto("./");
  await page.locator("#adjust").click();
  const sheet = page.locator("#mobile-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Housing", exact: true }).click();
  await sheet.getByLabel("Housing shape").selectOption("square");
  await sheet.getByLabel("Width value", { exact: true }).fill("102");
  await sheet.getByLabel("Width value", { exact: true }).press("Tab");
  await sheet.getByRole("button", { name: "Close inspector" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#dimension")).toContainText("102 □");
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await expect(page.locator("#scene")).toBeVisible();
});

test("Reset to defaults restores and saves the default design in one undoable action", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Reset controls on desktop and touch browsers",
  );
  const expectDesign = async (pattern, dimensions, led) => {
    await expect(page.locator("h1")).toHaveText(pattern);
    await expect(page.locator("#dimension")).toHaveText(dimensions);
    await expect(page.locator("#led")).toHaveAttribute("aria-pressed", led);
    await expect(page.locator("#stage")).not.toHaveClass(/loading/);
    await expect(page.locator("#stage-error")).toBeHidden();
  };
  await page.goto("./");
  await expect(page.locator("#views button")).toHaveCount(4);
  const reset = page.getByRole("button", { name: "Reset to defaults" });
  await expect(reset).toBeInViewport();
  await page.getByRole("button", { name: "Project", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Open project/ }).click();
  await (
    await chooser
  ).setFiles({
    name: "custom-design.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 2,
        lightExit: "side",
        led: false,
        shape: "square",
        width: 102,
        pattern: { id: "moon-phases", phase: 45 },
      }),
    ),
  });
  await expectDesign("Moon phases", "102 □ × 44 mm", "false");
  await reset.click();
  await expectDesign("Radial fan", "Ø 96 × 44 mm", "true");
  await reset.click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expectDesign("Moon phases", "102 □ × 44 mm", "false");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expectDesign("Radial fan", "Ø 96 × 44 mm", "true");
  await expect(page.locator("#saved")).toHaveText("Saved locally");
  await page.reload();
  await expectDesign("Radial fan", "Ø 96 × 44 mm", "true");
});

test("opening an original project preserves rear exit and converting exposes the sidewall", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Project migration and side inspection",
  );
  await page.goto("./");
  await expect(page.getByLabel("Light exits")).toHaveValue("side");
  await page.locator("#projects").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Open project/ }).click();
  await (
    await chooser
  ).setFiles({
    name: "original.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ version: 1, pattern: { id: "harmonic-bloom" } }),
    ),
  });
  await expect(page.getByLabel("Light exits")).toHaveValue("rear");
  await page.getByLabel("Light exits").selectOption("side");
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Light", exact: true })
    .click();
  await page.getByRole("button", { name: "Inspect sidewall" }).click();
  await expect(
    page.locator("#views").getByRole("button", { name: "Model", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#caption")).toHaveText(/SIDE/);
  await page
    .locator("#views")
    .getByRole("button", { name: "Projection", exact: true })
    .click();
  await expect(page.locator("#caption")).toHaveText(/PERSPECTIVE/);
  await page.reload();
  await expect(page.getByLabel("Light exits")).toHaveValue("side");
});
