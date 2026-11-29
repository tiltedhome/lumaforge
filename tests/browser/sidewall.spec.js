import { test, expect } from "@playwright/test";

// Hold wall irradiance, cap, hardware, camera and material fixed. The only
// difference between these two images is the material removed from the sleeve.
test("the opening camera reveals physical cuts in the opaque side shell", async ({
  page,
}, info) => {
  test.skip(
    !["desktop-chromium", "mobile-360", "mobile-390"].includes(
      info.project.name,
    ),
    "Desktop and phone visibility fixtures",
  );
  await page.goto("./");
  await expect(page.locator("#views button")).toHaveCount(4);
  await expect(page.locator("#stage")).not.toHaveClass(/loading/);
  const results = await page.evaluate(async () => {
    const entry = document.querySelector('script[type="module"][src]').src;
    // Resolve from the visible app so the fixture follows its published graph.
    const runtime = (name) => import(new URL(name, entry).href);
    const { buildGeometry, geometryDimensions } = await runtime("geometry.js");
    const { createPattern } = await runtime("patterns.js");
    const { renderProjection } = await runtime("optics.js");
    const { createRenderer } = await runtime("renderer.js");
    const { prepareSurfaceLighting } = await runtime("surface-light.js");
    const { freshProject } = await runtime("state.js");
    const area = document.querySelector("#scene").getBoundingClientRect();
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;left:-10000px;top:0;pointer-events:none;";
    canvas.style.width = area.width + "px";
    canvas.style.height = area.height + "px";
    document.body.append(canvas);
    const renderer = createRenderer(canvas);
    const probe = document.createElement("canvas");
    const scale = 360 / Math.min(area.width, area.height);
    probe.width = Math.round(area.width * scale);
    probe.height = Math.round(area.height * scale);
    const ctx = probe.getContext("2d");
    async function pixels() {
      const image = new Image();
      image.src = renderer.snapshot();
      await image.decode();
      ctx.drawImage(image, 0, 0, probe.width, probe.height);
      return ctx.getImageData(0, 0, probe.width, probe.height).data;
    }
    const metrics = [];
    try {
      for (const shape of ["round", "square"]) {
        const project = { ...freshProject(), shape };
        const d = geometryDimensions(project),
          p = createPattern(project.pattern);
        const open = buildGeometry(project, (x, y) =>
          p(x / d.wallRadius, y / d.wallRadius),
        );
        const sealed = buildGeometry(project, () => false);
        prepareSurfaceLighting(open, project.emitterSize);
        prepareSurfaceLighting(sealed, project.emitterSize);
        const illumination = renderProjection(open, {
          extent: d.wallRadius * (shape === "square" ? 1.48 : 1.16),
          resolution: 384,
          samples: 4,
          emitterSize: project.emitterSize,
        });
        for (const view of ["projection", "model"]) {
          renderer.update({ project, geometry: open, illumination, view });
          const apertures = await pixels();
          renderer.update({ geometry: sealed });
          const closed = await pixels();
          let changed = 0;
          for (let i = 0; i < apertures.length; i += 4) {
            if (
              Math.abs(closed[i] - apertures[i]) +
                Math.abs(closed[i + 1] - apertures[i + 1]) +
                Math.abs(closed[i + 2] - apertures[i + 2]) >
              30
            )
              changed++;
          }
          let litAperturePixels = 0;
          if (view === "projection") {
            // A zero wall field removes rays returning from the wall. Subtract
            // LED-off from LED-on for each housing to remove ambient shading.
            // The sealed control then removes directly lit surfaces visible
            // in both housings, leaving light revealed by the physical cuts.
            const blankWall = {
              ...illumination,
              data: new Float32Array(illumination.data.length),
              peak: 0,
            };
            const direct = [];
            for (const geometry of [open, sealed]) {
              for (const led of [true, false]) {
                renderer.update({
                  project: { ...project, led },
                  geometry,
                  illumination: blankWall,
                  view,
                });
                direct.push(await pixels());
              }
            }
            for (let i = 0; i < direct[0].length; i += 4) {
              const excess =
                direct[0][i] - direct[1][i] - direct[2][i] + direct[3][i];
              if (excess > 12) litAperturePixels++;
            }
          }
          metrics.push({
            shape,
            view,
            changed,
            litAperturePixels,
            capture: [probe.width, probe.height],
            viewportCSS: [area.width, area.height],
            backend: canvas.dataset.renderer,
            pixels: probe.width * probe.height,
          });
        }
      }
    } finally {
      renderer.dispose();
      canvas.remove();
    }
    return metrics;
  });
  await info.attach("visible-sidewall-cuts.json", {
    body: JSON.stringify(results),
    contentType: "application/json",
  });
  for (const m of results) {
    // Normalize the smaller viewport dimension to 360 px. Require visible cuts
    // and a larger inspection patch when the camera frames the model alone.
    expect(
      m.changed,
      m.shape + " " + m.view + " aperture pixels",
    ).toBeGreaterThan(m.view === "model" ? 500 : 100);
    if (m.view === "projection")
      expect(
        m.litAperturePixels,
        m.shape + " directly illuminated opening",
      ).toBeGreaterThan(125);
  }
});
