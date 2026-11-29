import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";

async function phaseField(page, info, name) {
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await expect(page.locator("#stage-error")).toBeHidden();
  await page.locator("#export").click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Projection PNG/ }).click();
  const file = info.outputPath(name + ".png");
  await (await pending).saveAs(file);
  if (await page.locator("#dialog").isVisible())
    await page.locator("#close").click();
  const bytes = await readFile(file);
  await info.attach(name, { body: bytes, contentType: "image/png" });
  return PNG.sync.read(bytes);
}

// The disk at twelve o'clock is dark at zero offset and full half a cycle
// later. Count lit wall pixels in a vertical strip through the opposing disks.
// Exclude the center and both adjacent diagonals.
function poleCounts({ width, height, data }) {
  let top = 0,
    bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = Math.ceil(0.46 * width); x < 0.54 * width; x++) {
      if (data[4 * (y * width + x)] <= 32) continue;
      if (y < 0.35 * height) top++;
      if (y > 0.65 * height) bottom++;
    }
  }
  return { top, bottom };
}

test("Moon phases projects the lunar cycle from the library and preserves the edited phase", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Desktop Chromium and touch WebKit lunar journey",
  );
  await page.goto("./");
  await page.locator("#browse").click();
  const gallery = page.locator("#dialog");
  await gallery.getByRole("button", { name: /^Moon phases/ }).click();
  await expect(gallery).toBeHidden();
  await expect(page.locator("h1")).toHaveText("Moon phases");
  await expect(page.locator("#exit-mode")).toHaveText("SIDEWALL EXIT");
  const initial = poleCounts(await phaseField(page, info, "zero-offset"));
  expect(initial.bottom).toBeGreaterThan(100);
  expect(initial.top).toBeLessThan(initial.bottom * 0.25);
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Pattern", exact: true })
    .click();
  const offset = page.getByLabel("Lunar phase offset value", { exact: true });
  await expect(offset).toHaveValue("0");
  await offset.fill("180");
  await offset.press("Tab");
  const half = await phaseField(page, info, "half-cycle");
  const reversed = poleCounts(half);
  expect(reversed.top).toBeGreaterThan(100);
  expect(reversed.bottom).toBeLessThan(reversed.top * 0.25);
  // A gallery example opens independently of the user's edited, persisted project.
  await page.goto("./?example=moon-phases");
  await expect(page.locator("h1")).toHaveText("Moon phases");
  await expect(page.locator("#caption")).toContainText("FRONT");
  const example = poleCounts(await phaseField(page, info, "shared-example"));
  expect(example).toEqual(initial);
  await page.goto("./");
  await expect(page.locator("h1")).toHaveText("Moon phases");
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  await expect(offset).toHaveValue("180");
  const restored = await phaseField(page, info, "restored-project");
  expect(restored.width).toBe(half.width);
  expect(restored.height).toBe(half.height);
  expect(Buffer.compare(restored.data, half.data)).toBe(0);
});
