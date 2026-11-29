import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PNG } from "pngjs";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

function change(a, b) {
  const left = PNG.sync.read(a),
    right = PNG.sync.read(b);
  expect(right.width).toBe(left.width);
  expect(right.height).toBe(left.height);
  let brighter = 0,
    darker = 0,
    compared = 0;
  const diameter = Math.min(left.height, left.width);
  for (let y = 0; y < left.height; y++)
    for (let x = 0; x < left.width; x++) {
      const r = Math.hypot(
        (x - left.width / 2) / diameter,
        (y - left.height / 2) / diameter,
      );
      if (r < 0.15 || r > 0.45) continue;
      const i = 4 * (y * left.width + x);
      const delta =
        [0, 1, 2].reduce(
          (n, k) => n + left.data[i + k] - right.data[i + k],
          0,
        ) / 3;
      brighter += delta > 8 ? 1 : 0;
      darker += delta < -8 ? 1 : 0;
      compared++;
    }
  return { brighter: brighter / compared, darker: darker / compared };
}
async function ready(page) {
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}
async function open(page) {
  await page.goto("./");
  await ready(page);
}
async function capture(page, info, name) {
  const shot = await page.screenshot({ animations: "disabled" });
  await info.attach(name, { body: shot, contentType: "image/png" });
}
async function exportFile(page, info, button, filename) {
  await page.locator("#export").click();
  const action = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await action;
  const path = info.outputPath(filename);
  await file.saveAs(path);
  if (await page.locator("#dialog").isVisible())
    await page.locator("#close").click();
  return path;
}
test("wall illumination changes outside the housing when the LED switches off", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  const scene = page.locator("#scene");
  const lit = await scene.screenshot();
  await capture(page, info, "illuminated-round");
  await page.locator("#led").click();
  await expect(page.locator("#led")).toHaveText(/off/i);
  await ready(page);
  const delta = change(lit, await scene.screenshot());
  expect(
    delta.brighter,
    "area of the visible wall darkened by switching off the lamp",
  ).toBeGreaterThan(0.005);
  expect(delta.darker).toBeLessThan(delta.brighter * 0.1);
  await capture(page, info, "unlit-round");
  await page.locator("#led").click();
  await ready(page);
  const recovered = change(lit, await scene.screenshot());
  expect(recovered.brighter + recovered.darker).toBeLessThan(0.01);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
  await info.attach("optical-toggle", {
    body: JSON.stringify(delta),
    contentType: "application/json",
  });
});
test("mobile inspector, view switching, keyboard navigation and accessibility", async ({
  page,
}, info) => {
  await open(page);
  const inspector = page.locator("#controls-tabs");
  const before = await inspector.isVisible();
  await page.locator("#sheet").click();
  await expect(inspector).toBeVisible({ visible: !before });
  await page.locator("#sheet").click();
  for (const name of ["Pattern", "Model", "Manufacturing", "Projection"]) {
    await page
      .locator("#views")
      .getByRole("button", { name, exact: true })
      .click();
    await ready(page);
    if (name === "Pattern") await expect(page.locator("#target")).toBeVisible();
    if (name === "Manufacturing") {
      const map = page.getByRole("region", { name: "Optical fidelity" }),
        image = map.locator(".om-image");
      const original = await image.getAttribute("src");
      const missed = map.getByRole("button", { name: /Missed/ });
      await missed.click();
      await expect(missed).toHaveAttribute("aria-pressed", "true");
      expect(await image.getAttribute("src")).not.toBe(original);
      await missed.click();
      expect(await image.getAttribute("src")).toBe(original);
    }
    if (name === "Model") await capture(page, info, "model");
  }
  await page.locator("#led").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#led")).toHaveText(/off/i);
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  await info.attach("axe.json", {
    body: JSON.stringify(audit.violations),
    contentType: "application/json",
  });
  expect(
    audit.violations.map((v) => [
      v.id,
      ...v.nodes.map((n) => n.target.join(" ")),
    ]),
  ).toEqual([]);
});
test("housing changes survive save, undo, redo and produce an independently readable STL", async ({
  page,
}, info) => {
  await open(page);
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Housing", exact: true })
    .click();
  await page.getByLabel("Housing shape").selectOption("square");
  await ready(page);
  const square = await page.locator("#scene").screenshot();
  await capture(page, info, "square");
  await page.locator("#undo").click();
  await ready(page);
  const delta = change(square, await page.locator("#scene").screenshot());
  expect(delta.brighter + delta.darker).toBeGreaterThan(0.005);
  await page.locator("#redo").click();
  await ready(page);
  await page.reload();
  await ready(page);
  const saved = await exportFile(page, info, "Project JSON", "square.json");
  const project = JSON.parse(await readFile(saved, "utf8"));
  expect(project.shape).toBe("square");
  const stl = await exportFile(page, info, "Housing STL", "square.stl");
  const [mesh] = JSON.parse(
    execFileSync("python3", ["tests/read_models.py", stl], {
      encoding: "utf8",
    }),
  );
  expect(mesh.watertight).toBe(true);
  expect(mesh.signed_volume).toBeGreaterThan(0);
  await page.locator("#projects").click();
  await page.getByRole("button", { name: /New design/ }).click();
  await ready(page);
  await expect(page.locator("#dimension")).toHaveText(/Ø/);
  await page.locator("#projects").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Open project/ }).click();
  await (await chooser).setFiles(saved);
  await ready(page);
  await expect(page.locator("#dimension")).toHaveText(/□/);
  await page.locator("#theme").click();
  await capture(page, info, "alternate-theme-square");
});
