import { test, expect } from "@playwright/test";
import { PNG } from "pngjs";

async function waitForModel(page) {
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
}
function visibleDifference(first, last) {
  const a = PNG.sync.read(first),
    b = PNG.sync.read(last);
  let n = 0;
  for (let i = 0; i < a.data.length; i += 16)
    n += Math.abs(a.data[i] - b.data[i]) > 18 ? 1 : 0;
  return n / (a.data.length / 16);
}
test("camera input, emitter settings and optical regeneration remain interactive", async ({
  page,
  browserName,
}, info) => {
  test.skip(
    ![
      "desktop-chromium",
      "mobile-412",
      "desktop-firefox",
      "desktop-webkit",
    ].includes(info.project.name),
    "Representative engine and touch configurations",
  );
  await page.goto("./");
  await waitForModel(page);
  const scene = page.locator("#scene"),
    initial = await scene.screenshot();
  const [x, y] = await scene.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width * 0.45, r.top + r.height * 0.45];
  });
  if (info.project.name === "mobile-412") {
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + 32, y: y + 20 }],
    });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await client.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 48, y + 28, { steps: 6 });
    await page.mouse.up();
  }
  expect(visibleDifference(initial, await scene.screenshot())).toBeGreaterThan(
    0.005,
  );
  await page.locator("#reset").click();
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  for (const [label, value] of [
    ["Complexity", "5"],
    ["Symmetry", "7"],
  ]) {
    const field = page.getByLabel(label + " value", { exact: true });
    await field.fill(value);
    await field.press("Tab");
    await waitForModel(page);
  }
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Light", exact: true })
    .click();
  const emitter = page.getByLabel("Emitting area width value");
  await emitter.fill("2.4");
  await emitter.press("Tab");
  await page.locator("#quality").click();
  // The inspector must remain operable while the higher sample count runs in a worker.
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Housing", exact: true })
    .click();
  await expect(page.getByLabel("Housing shape")).toBeEnabled();
  await waitForModel(page);
  await expect(page.locator("#quality")).toContainText("16");
  expect(visibleDifference(initial, await scene.screenshot())).toBeGreaterThan(
    0.005,
  );
  await page
    .locator("#views")
    .getByRole("button", { name: "Model", exact: true })
    .click();
  for (const label of ["Wireframe", "Cross-section", "Exploded assembly"]) {
    const before = await scene.screenshot();
    await page.getByLabel(label, { exact: true }).check();
    const after = await scene.screenshot();
    expect(
      visibleDifference(before, after),
      label + " should affect rendered geometry",
    ).toBeGreaterThan(0.001);
    await info.attach(label, { body: after, contentType: "image/png" });
    await page.getByLabel(label, { exact: true }).uncheck();
  }
});
test("software-rendered optical and model image baselines", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360"].includes(info.project.name),
    "Reference Chromium fixtures",
  );
  await page.goto("./?renderer=software");
  await waitForModel(page);
  const scene = page.locator("#scene");
  async function baseline(name) {
    const original = PNG.sync.read(await scene.screenshot());
    const w = 256,
      h = Math.round((256 * original.height) / original.width);
    const small = new PNG({ width: w, height: h });
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i =
          (Math.floor((y * original.height) / h) * original.width +
            Math.floor((x * original.width) / w)) *
          4;
        original.data.copy(small.data, (y * w + x) * 4, i, i + 4);
      }
    expect(PNG.sync.write(small)).toMatchSnapshot(name + ".png", {
      threshold: 0.18,
      maxDiffPixelRatio: 0.015,
    });
  }
  await baseline("round-light");
  await page.locator("#led").click();
  await baseline("round-dark");
  await page.locator("#led").click();
  await page
    .locator("#views")
    .getByRole("button", { name: "Model", exact: true })
    .click();
  if (!(await page.locator("#controls-tabs").isVisible()))
    await page.locator("#sheet").click();
  await page.getByLabel("Housing shape").selectOption("square");
  await waitForModel(page);
  await page.getByLabel("Cross-section", { exact: true }).check();
  await baseline("square-section");
  await page.getByLabel("Cross-section", { exact: true }).uncheck();
  await page
    .locator("#controls-tabs")
    .getByRole("button", { name: "Light", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Inspect sidewall", exact: true })
    .click();
  await expect(page.locator("#caption")).toHaveText(/SIDE/);
  await baseline("square-sidewall");
});
