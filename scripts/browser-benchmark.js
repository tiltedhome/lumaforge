import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const url = process.env.PLAYWRIGHT_BASE_URL;
if (!url) throw Error("Set PLAYWRIGHT_BASE_URL to the application URL");
await mkdir("reports", { recursive: true });
await mkdir("docs/screenshots", { recursive: true });
const browser = await chromium.launch();
const results = [];
try {
  for (const [name, width, height] of [
    ["desktop", 1440, 900],
    ["mobile", 390, 844],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      isMobile: name === "mobile",
      hasTouch: name === "mobile",
    });
    await p.goto(url);
    await p.waitForFunction(
      () =>
        document.querySelectorAll("#views button").length === 4 &&
        !document.querySelector("#stage").classList.contains("loading"),
    );
    const startup = await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(performance.now())),
          ),
        ),
    );
    await p.screenshot({ path: "docs/screenshots/" + name + ".png" });
    const result = await p.evaluate(async () => {
      const canvas = document.querySelector("#scene"),
        samples = [];
      let previous = performance.now();
      for (let i = 0; i < 36; i++) {
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: i % 2 ? "ArrowRight" : "ArrowLeft",
            bubbles: true,
          }),
        );
        const now = await new Promise((resolve) =>
          requestAnimationFrame(resolve),
        );
        if (i >= 4) samples.push(now - previous);
        previous = now;
      }
      const sorted = samples.slice().sort((a, b) => a - b);
      const gl =
        canvas.dataset.renderer === "webgl2"
          ? canvas.getContext("webgl2")
          : null;
      const gpu = gl?.getExtension("WEBGL_debug_renderer_info");
      return {
        backend: canvas.dataset.renderer,
        graphicsAdapter: gpu
          ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL)
          : null,
        stall95Ms: sorted[Math.floor(sorted.length * 0.95)],
        animationFPS:
          (1000 * samples.length) / samples.reduce((a, b) => a + b, 0),
        jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
      };
    });
    results.push({
      name,
      width,
      height,
      browser: browser.version(),
      startupMs: startup,
      ...result,
    });
    if (name === "mobile") {
      await p.getByRole("button", { name: "Light path", exact: true }).click();
      const dialog = p.locator("#dialog");
      await dialog.locator("svg").first().waitFor();
      await p.screenshot({ path: "docs/screenshots/mobile-light-path.png" });
      await dialog.locator("#close").click();
    }
    // Reopen the default perspective without the last orbit or its reduced raster.
    await p.reload();
    await p
      .locator("#views")
      .getByRole("button", { name: "Model", exact: true })
      .click();
    if (name === "mobile") {
      if (!(await p.locator("#controls-tabs").isVisible()))
        await p.locator("#sheet").click();
      await p.getByLabel("Housing shape").selectOption("square");
      await p
        .locator("#controls-tabs")
        .getByRole("button", { name: "Light", exact: true })
        .click();
      await p
        .getByRole("button", { name: "Inspect sidewall", exact: true })
        .click();
    }
    await p.waitForFunction(
      () => !document.querySelector("#stage").classList.contains("loading"),
    );
    await p.locator("#scene").scrollIntoViewIfNeeded();
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await p
      .locator("#scene")
      .screenshot({ path: "docs/screenshots/" + name + "-sidewall.png" });
    await p.close();
  }
} finally {
  await browser.close();
}
const report = {
  method:
    "One fresh Chromium context per emulated viewport. Navigation origin to first processed model plus two animation frames. FPS measures requestAnimationFrame during 32 alternating keyboard orbit frames. Headless software GPU environment. JS heap reading may be quantized.",
  results,
};
await writeFile(
  "reports/browser-performance.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(report);
