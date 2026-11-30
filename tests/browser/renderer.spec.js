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

test("only a visible LED path changes the radiance of an interior surface", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "The controlled shader fixture checks both viewport backends.",
  );
  await page.route("**/light-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<body style="margin:0"><canvas style="width:320px;height:320px;display:block"></canvas></body>',
    }),
  );
  for (const mode of ["webgl2", "software"]) {
    await page.goto("light-fixture?renderer=" + mode);
    const readings = await page.evaluate(async () => {
      const { createRenderer } = await import("./src/renderer.js");
      const { prepareSurfaceLighting } = await import("./src/surface-light.js");
      const quad = (name, a, b, halfHeight, z) => ({
        name,
        positions: Float32Array.from([
          a,
          -halfHeight,
          z,
          b,
          -halfHeight,
          z,
          b,
          halfHeight,
          z,
          a,
          halfHeight,
          z,
        ]),
        indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
      });
      const geometry = {
        source: [0, 0, 20],
        components: [
          quad("Left receiver", -16, -8, 3, 6),
          quad("Right receiver", 8, 16, 3, 6),
        ],
        hardware: [quad("Opaque shield", 3.8, 8.2, 1.8, 13)],
      };
      prepareSurfaceLighting(geometry);
      const r = createRenderer(document.querySelector("canvas"));
      r.setCamera("front");
      r.update({
        geometry,
        illumination: {
          width: 1,
          height: 1,
          data: new Float32Array(1),
          extent: 20,
          peak: 0,
        },
        project: { led: true },
      });
      async function sample() {
        const img = new Image();
        img.src = r.snapshot();
        await img.decode();
        const copy = document.createElement("canvas");
        copy.width = 320;
        copy.height = 320;
        const ctx = copy.getContext("2d");
        ctx.drawImage(img, 0, 0, 320, 320);
        const read = (x) =>
          ctx.getImageData(
            Math.round(160 + (160 * x) / (20 * 1.045)),
            160,
            1,
            1,
          ).data[0];
        return [read(-12), read(12)];
      }
      const on = await sample();
      r.update({ project: { led: false } });
      const off = await sample();
      const result = {
        backend: r.metrics.backend,
        open: on[0] - off[0],
        shielded: on[1] - off[1],
      };
      r.dispose();
      return result;
    });
    expect(readings.backend).toBe(mode);
    expect(readings.open).toBeGreaterThan(100);
    expect(readings.shielded).toBeLessThanOrEqual(1);
  }
});

test("small projected stripes retain their average wall lighting in both renderers", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Fixed GPU/software comparison",
  );
  await page.route("**/filter-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<canvas style="display:block;width:128px;height:128px"></canvas>',
    }),
  );
  for (const mode of ["webgl2", "software"]) {
    await page.goto("filter-fixture?renderer=" + mode);
    const result = await page.evaluate(async () => {
      const { createRenderer } = await import("./src/renderer.js");
      const renderer = createRenderer(document.querySelector("canvas"));
      renderer.setCamera("front");
      const project = { led: true, wallColor: "#404040", ambient: 0.3 };
      const width = 1024;
      async function read(striped) {
        const intensity = 0.0005;
        const field = Float32Array.from({ length: width * width }, (_, i) =>
          striped ? (i % 2) * intensity * 2 : intensity,
        );
        renderer.update({
          project,
          view: "projection",
          illumination: {
            extent: 100,
            width,
            height: width,
            data: field,
            peak: intensity * (striped ? 2 : 1),
          },
        });
        const image = new Image();
        image.src = renderer.snapshot();
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0, 128, 128);
        return ctx.getImageData(20, 20, 88, 88).data;
      }
      const reference = await read(false),
        filtered = await read(true);
      let maxError = 0,
        mean = 0;
      for (let i = 0; i < reference.length; i += 4) {
        maxError = Math.max(maxError, Math.abs(reference[i] - filtered[i]));
        mean += reference[i] / (reference.length / 4);
      }
      const backend = renderer.metrics.backend;
      renderer.dispose();
      return { backend, maxError, mean };
    });
    expect(result.backend).toBe(mode);
    expect(result.mean).toBeGreaterThan(105);
    expect(result.maxError).toBeLessThanOrEqual(2);
  }
});
