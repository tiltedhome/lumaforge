import { test, expect } from "@playwright/test";

// An independent viewport fixture runs against the same relative module URLs as
// the application, without editor controls changing the pixel comparisons.
test("front viewport displays the optical solver in correct wall coordinates", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Renderer fixture runs on Chromium; user journeys cover other browsers.",
  );
  await page.route("**/render-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0"><canvas style="width:480px;height:480px;display:block"></canvas></body>',
    }),
  );
  for (const mode of ["webgl2", "software"]) {
    await page.goto("render-fixture?renderer=" + mode);
    const metrics = await page.evaluate(async () => {
      const { createRenderer } = await import("./src/renderer.js");
      const { buildGeometry } = await import("./src/geometry.js");
      const { renderProjection } = await import("./src/optics.js");
      const canvas = document.querySelector("canvas");
      const target = (x, y) =>
        x > 0 && Math.hypot(x, y) > 64 && Math.hypot(x, y) < 140.8;
      const geometry = buildGeometry({}, target);
      const illumination = renderProjection(geometry, {
        extent: 180,
        resolution: 257,
        samples: 1,
      });
      const renderer = createRenderer(canvas);
      renderer.setCamera("front");
      renderer.update({
        geometry,
        illumination,
        project: { led: true },
        view: "projection",
      });
      const getPixels = async () => {
        const image = new Image();
        image.src = renderer.snapshot();
        await image.decode();
        const copy = document.createElement("canvas");
        copy.width = 480;
        copy.height = 480;
        const ctx = copy.getContext("2d");
        ctx.drawImage(image, 0, 0, 480, 480);
        return ctx.getImageData(0, 0, 480, 480).data;
      };
      const on = await getPixels();
      renderer.update({ project: { led: false } });
      const off = await getPixels();
      let iou = 0,
        union = 0,
        pixelCount = 0;
      for (let y = 0; y < 480; y++)
        for (let x = 0; x < 480; x++) {
          const wx = ((x + 0.5) / 240 - 1) * 180 * 1.045,
            wy = (1 - (y + 0.5) / 240) * 180 * 1.045;
          // Front-view occlusion ends at 48 mm. The fixture requires light beyond 64 mm.
          if (Math.hypot(wx, wy) < 50) continue;
          const actual = on[(y * 480 + x) * 4] - off[(y * 480 + x) * 4] > 28;
          const expected = target(wx, wy);
          iou += Number(actual && expected);
          union += Number(actual || expected);
          pixelCount += Number(actual);
        }
      const result = { iou: iou / union, pixelCount, ...renderer.metrics };
      renderer.dispose();
      return result;
    });
    expect(metrics.backend).toBe(mode);
    expect(metrics.iou).toBeGreaterThanOrEqual(0.95);
    expect(metrics.pixelCount).toBeGreaterThan(10000);
    await info.attach(mode + " comparison", {
      body: JSON.stringify(metrics),
      contentType: "application/json",
    });
  }
});

test("default assembled projection survives GPU context loss and restoration", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Forced GPU reset uses the WebGL loss extension.",
  );
  await page.route("**/render-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0"><div style="position:relative;width:850px;height:650px"><canvas style="width:100%;height:100%;display:block"></canvas></div></body>',
    }),
  );
  await page.goto("render-fixture");
  await page.evaluate(async () => {
    const { createRenderer } = await import("./src/renderer.js");
    const { DEFAULT_PROJECT } = await import("./src/state.js");
    const worker = new Worker("./src/generation.worker.js", { type: "module" });
    const model = await new Promise((res, rej) => {
      worker.onmessage = (e) =>
        e.data.error ? rej(Error(e.data.error)) : res(e.data);
      worker.onerror = rej;
      worker.postMessage({ project: DEFAULT_PROJECT, revision: 1 });
    });
    worker.terminate();
    const canvas = document.querySelector("canvas"),
      r = createRenderer(canvas);
    r.update({ ...model, project: DEFAULT_PROJECT });
    r.snapshot();
    window.lose = canvas
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context");
  });
  const canvas = page.locator("canvas").first();
  await expect(canvas).toHaveAttribute("data-renderer", "webgl2");
  await info.attach("Default GPU projection", {
    body: await canvas.screenshot(),
    contentType: "image/png",
  });
  await page.evaluate(() => window.lose.loseContext());
  await expect(canvas).toHaveAttribute("data-renderer", "software");
  await expect(page.locator("canvas")).toHaveCount(2);
  await info.attach("Recovered software projection", {
    body: await page.locator("canvas").last().screenshot(),
    contentType: "image/png",
  });
  await page.evaluate(() => window.lose.restoreContext());
  await expect(canvas).toHaveAttribute("data-renderer", "webgl2");
  await expect(page.locator("canvas")).toHaveCount(1);
});
