import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

async function ready(page) {
  await expect(page.locator("#download")).toBeEnabled();
}
async function downloaded(page, id, path) {
  const download = page.waitForEvent("download");
  await page.locator(id).click();
  await (await download).saveAs(path);
}
function portrait() {
  const png = new PNG({ width: 64, height: 80 });
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 64; x++) {
      const shade = Math.floor((255 * (x + 2 * y)) / (63 + 2 * 79));
      png.data.set([shade, shade, shade, 255], 4 * (x + 64 * y));
    }
  return PNG.sync.write(png);
}

test("grayscale sleeve imports a photograph, predicts direct light and exports its printable carrier", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const start = Date.now();
  await page.goto("relief.html");
  await ready(page);
  const launchMs = Date.now() - start;
  const original = await page.locator("#map").evaluate((c) => c.toDataURL());
  await page.locator("#file").setInputFiles({
    name: "tonal-portrait.png",
    mimeType: "image/png",
    buffer: portrait(),
  });
  await expect(page.locator("#source-name")).toHaveText("tonal-portrait.png");
  await ready(page);
  await expect(page.locator("#placement")).toHaveValue("panel");
  const photo = await page.locator("#map").evaluate((c) => c.toDataURL());
  expect(photo).not.toBe(original);
  await page.locator("#shape").selectOption("square");
  await ready(page);
  await page.getByRole("button", { name: "Wall light", exact: true }).click();
  const peak = async () =>
    Number(
      (await page.locator("#light-scale").innerText()).match(
        /relative peak ([\d.e+-]+)/,
      )?.[1],
    );
  await expect(page.locator("#light-scale")).toContainText("relative peak");
  const initialPeak = await peak();
  expect(initialPeak).toBeGreaterThan(0);
  await page.locator("#transmission").fill("10");
  await expect.poll(peak).toBeLessThan(initialPeak * 0.85);
  await page.getByRole("button", { name: "3D sleeve", exact: true }).click();
  await expect(page.locator("#mesh")).toBeVisible();
  const paths = ["sleeve", "carrier"].map((id) => info.outputPath(id + ".stl"));
  await downloaded(page, "#download", paths[0]);
  await downloaded(page, "#carrier", paths[1]);
  const stats = JSON.parse(
    execFileSync("python3", ["tests/read_models.py", ...paths], {
      encoding: "utf8",
    }),
  );
  for (const mesh of stats) {
    expect(mesh.triangles).toBeGreaterThan(3000);
    expect(mesh.watertight).toBe(true);
    expect(mesh.vertex_manifold).toBe(true);
    expect(mesh.signed_volume).toBeGreaterThan(0);
  }
  expect(stats[0].digest).not.toBe(stats[1].digest);
  await page.reload();
  await ready(page);
  await expect(page.locator("#source-name")).toHaveText("tonal-portrait.png");
  await expect(page.locator("#shape")).toHaveValue("square");
  await expect(page.locator("#transmission")).toHaveValue("10");
  const restored = info.outputPath("restored.stl");
  await downloaded(page, "#download", restored);
  expect((await readFile(restored)).equals(await readFile(paths[0]))).toBe(
    true,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
  await info.attach("sleeve-verification.json", {
    body: JSON.stringify({ launchMs, initialPeak, stats }),
    contentType: "application/json",
  });
});

test("sleeve JPEG input, fine mesh sampling, coupon download and invalid settings", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-390"].includes(info.project.name),
    "Detailed desktop and touch input coverage",
  );
  await page.goto("relief.html");
  await ready(page);
  const jpeg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 100;
    c.height = 80;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#333";
    ctx.fillRect(0, 0, 100, 80);
    ctx.fillStyle = "#ddd";
    ctx.fillRect(15, 8, 40, 50);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await page.locator("#file").setInputFiles({
    name: "shadow.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(jpeg, "base64"),
  });
  await expect(page.locator("#source-name")).toHaveText("shadow.jpg");
  await ready(page);
  const count = async () =>
    Number(
      (await page.locator("#triangles").textContent()).replace(/[^\d]/g, ""),
    );
  const coarse = await count();
  await page.locator("#quality").selectOption("fine");
  await ready(page);
  expect(await count()).toBeGreaterThan(coarse);
  await page.locator("#min-t").fill("3.2");
  await expect(page.locator("#download")).toBeDisabled();
  await page.locator("#min-t").fill("0.8");
  await ready(page);
  await page.locator("#file").setInputFiles({
    name: "broken.png",
    mimeType: "image/png",
    buffer: Buffer.from("invalid image"),
  });
  await expect(page.locator("#status")).toHaveAttribute("data-error", "");
  await expect(page.locator("#source-name")).toHaveText("shadow.jpg");
  await page.locator("#calibration summary").click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "calibration coupon" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/coupon.*stl/);
});
