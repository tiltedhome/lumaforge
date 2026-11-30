import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";

async function ready(page) {
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await expect(page.locator("#stage-error")).toBeHidden();
}

async function housingControls(page) {
  await ready(page);
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Housing", exact: true })
    .click();
}

async function exportBytes(page, label) {
  await ready(page);
  await page.locator("#export").click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: new RegExp("^" + label) }).click();
  const output = await (await pending).path();
  if (await page.locator("#dialog").isVisible())
    await page.locator("#close").click();
  return readFile(output);
}

// Integrate signed tetrahedra independently from the studio's mesh and mass report.
function measureSTL(bytes) {
  const facets = bytes.readUInt32LE(80);
  expect(bytes.length).toBe(84 + 50 * facets);
  let sixVolume = 0,
    top = -Infinity;
  for (let i = 0; i < facets; i++) {
    const p = 84 + 50 * i + 12;
    const ax = bytes.readFloatLE(p),
      ay = bytes.readFloatLE(p + 4),
      az = bytes.readFloatLE(p + 8);
    const bx = bytes.readFloatLE(p + 12),
      by = bytes.readFloatLE(p + 16),
      bz = bytes.readFloatLE(p + 20);
    const cx = bytes.readFloatLE(p + 24),
      cy = bytes.readFloatLE(p + 28),
      cz = bytes.readFloatLE(p + 32);
    top = Math.max(top, az, bz, cz);
    sixVolume +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
  }
  return { facets, top, volume: Math.abs(sixVolume) / 6 };
}

async function bandHeight(page) {
  const text = await page.getByText(/^The cut band is /).innerText();
  return Number(text.match(/cut band is ([\d.]+) mm/)[1]);
}

test("Sharper sidewall controls refine apertures, relieve edges and grow the printable band", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Desktop and phone manufacturing fixtures",
  );
  test.slow(); // Multiple complete worker generations and binary downloads on emulated mobile.
  await page.goto("./");
  await housingControls(page);
  const detail = page.getByLabel("Aperture detail", { exact: true }),
    relief = page.getByRole("checkbox", { name: "Relieve aperture edges" }),
    depth = page.getByLabel("Depth value", { exact: true });
  await expect(detail).toHaveValue("standard");
  const depthBefore = Number(await depth.inputValue()),
    bandBefore = await bandHeight(page);
  await detail.selectOption("standard");
  await relief.uncheck();
  const stl = async () => measureSTL(await exportBytes(page, "Housing STL"));
  const standard = await stl();
  await detail.selectOption("refined");
  const refined = await stl();
  expect(refined.facets).toBeGreaterThan(standard.facets);
  expect(refined.top).toBeCloseTo(standard.top, 4);
  await relief.check();
  const relieved = await stl();
  expect(relieved.volume).toBeLessThan(refined.volume - 0.1);
  expect(relieved.top).toBeCloseTo(refined.top, 4);
  await page.getByRole("button", { name: "Make pattern band taller" }).click();
  const taller = await stl();
  expect(taller.top - refined.top).toBeCloseTo(8, 3);
  expect(await bandHeight(page)).toBeGreaterThan(bandBefore);
  await info.attach("housing-measurements.json", {
    body: JSON.stringify({ standard, refined, relieved, taller }),
    contentType: "application/json",
  });

  await page.goto("./?example=flower");
  await expect(page.locator("h1")).toHaveText("Flower of life");
  await expect(page.locator("#saved")).toContainText("Temporary example");
  await housingControls(page);
  await expect(detail).toHaveValue("refined");
  await expect(relief).toBeChecked();
  const image = PNG.sync.read(await exportBytes(page, "Projection PNG"));
  let illuminated = 0;
  for (let i = 0; i < image.data.length; i += 4)
    if (image.data[i] > 32) illuminated++;
  expect(illuminated).toBeGreaterThan(100);
  await page.goto("./");
  await expect(page.locator("h1")).toHaveText("Radial fan");
  await housingControls(page);
  await expect(detail).toHaveValue("refined");
  await expect(relief).toBeChecked();
  await expect(depth).toHaveValue(String(depthBefore + 8));
  expect(await bandHeight(page)).toBeGreaterThan(bandBefore);
});
