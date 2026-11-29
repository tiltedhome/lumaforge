import { test, expect } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

async function ready(page) {
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
}
async function lightControls(page) {
  if (await page.locator("#adjust").isVisible())
    await page.locator("#adjust").click();
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Light", exact: true })
    .click();
}
test("wall reach responds to the physical throw and material coupon exports calibrated dimensions", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Desktop and mobile optical planning",
  );
  await page.goto("./");
  await ready(page);
  const workspaceLink = page
    .locator(".project-row")
    .getByRole("link", { name: "Grayscale sleeve editor" });
  await expect(workspaceLink).toBeInViewport();
  await info.attach("Opening tool navigation", {
    body: await page.locator(".project-row").screenshot(),
    contentType: "image/png",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await lightControls(page);
  const controls = page.locator("#controls");
  await expect(controls.locator(".reach-primary")).toContainText("144 mm");
  const probe = controls.getByLabel("Target radius on wall (mm)");
  await probe.fill("200");
  await expect(controls.getByText(/Outside axial reach/)).toBeVisible();
  const ratio = controls.getByRole("spinbutton", {
    name: "Wall radius / housing radius value",
  });
  await ratio.fill("5");
  await ratio.press("Tab");
  await ready(page);
  await expect(controls.locator(".reach-primary")).toContainText("240 mm");
  await expect(controls.getByText("Radial stroke guide")).toBeVisible();
  const original = await controls
    .locator(".planning-values dd")
    .first()
    .textContent();
  await probe.fill("90");
  expect(
    await controls.locator(".planning-values dd").first().textContent(),
  ).not.toBe(original);
  await controls.getByRole("button", { name: "Use far edge" }).click();
  await expect(probe).toHaveValue("240");
  await expect(
    controls.getByRole("link", { name: "Grayscale sleeve editor" }),
  ).toHaveAttribute("href", "./relief.html");
  await controls
    .getByRole("button", { name: "Calibration coupon", exact: true })
    .click();
  const dialog = page.locator("#dialog");
  const width = dialog.getByLabel("Slicer extrusion line width (mm)");
  await width.fill("0.05");
  await expect(
    dialog.getByRole("button", { name: "Download coupon STL" }),
  ).toBeDisabled();
  await width.fill("0.6");
  await expect(dialog).toContainText("0.6 / 1.2 / 1.8 / 2.4 / 3 / 3.6 mm");
  await info.attach("Configured calibration coupon", {
    body: await dialog.screenshot(),
    contentType: "image/png",
  });
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download coupon STL" }).click();
  const file = await pending,
    filePath = info.outputPath("coupon.stl");
  expect(file.suggestedFilename()).toContain("0.6mm");
  await file.saveAs(filePath);
  const { stdout } = await run("python3", ["tests/read_models.py", filePath]);
  const decoded = JSON.parse(stdout)[0];
  expect(decoded.watertight).toBe(true);
  expect(decoded.signed_volume).toBeGreaterThan(1000);
  await dialog.locator("#close").click();
  if (await page.locator("#mobile-sheet").isVisible())
    await page.locator("#dismiss-sheet").click();
  await page
    .locator("#views")
    .getByRole("button", { name: "Manufacturing" })
    .click();
  await expect(page.locator("#manufacturing table")).toContainText("240 mm");
  await expect(
    page
      .locator("#manufacturing")
      .getByRole("button", { name: "Calibration coupon" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await expect(dialog.locator(".release-info")).toContainText(
    "Sidewall & grayscale",
  );
  const build = await page.evaluate(
    () => document.querySelector('meta[name="lumaforge-build"]')?.content,
  );
  if (build)
    await expect(dialog.locator(".release-info")).toContainText(
      "Build " + build.slice(0, 10),
    );
  await dialog.locator("#close").click();
  await workspaceLink.click();
  await expect(page).toHaveURL(/\/relief\.html$/);
  await expect(
    page.getByRole("heading", { name: "Grayscale sleeve", exact: true }),
  ).toBeVisible();
  await expect(page.locator("#download")).toBeEnabled();
});
test("opening a rear-mask project preserves its mode until explicit conversion and supports undo", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Legacy geometry migration",
  );
  await page.addInitScript(() =>
    localStorage.setItem(
      "lumaforge-project",
      JSON.stringify({ version: 1, pattern: { id: "harmonic-bloom" } }),
    ),
  );
  await page.goto("./");
  await ready(page);
  await expect(page.locator("#light-info")).toContainText("Rear-face exit");
  await lightControls(page);
  const exit = page.locator("#controls").getByLabel("Light exits");
  await expect(exit).toHaveValue("rear");
  await expect(page.getByText(/This design cuts the rear face/)).toBeVisible();
  await expect(
    page
      .locator("#controls")
      .getByRole("link", { name: "Grayscale sleeve editor" }),
  ).toBeVisible();
  await expect(page.locator("#undo")).toBeDisabled();
  await exit.selectOption("side");
  await ready(page);
  await expect(
    page.getByRole("button", { name: "Inspect sidewall" }),
  ).toBeVisible();
  await page.locator("#undo").click();
  await ready(page);
  await expect(exit).toHaveValue("rear");
  await expect(page.locator("#light-info")).toContainText("Rear-face exit");
});
