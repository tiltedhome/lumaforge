import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { arch, cpus, platform } from "node:os";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { renderProjection } from "../src/optics.js";
import { wallResolution } from "../src/wall-sampling.js";
import { encodeSTL } from "../src/exports.js";
import { freshProject } from "../src/state.js";

const report = {
  date: new Date().toISOString(),
  node: process.version,
  platform: platform(),
  architecture: arch(),
  processor: cpus()[0]?.model,
  methodology:
    "Three consecutive runs per housing in one Node process, worker kernels called synchronously. Includes cold startup on first invocation. Memory is process RSS, not per-model allocation.",
  fixtures: [],
};
const compactPreview = wallResolution(640);
const compactPrecision = wallResolution(640, true);
const largePreview = wallResolution(900);
const largePrecision = wallResolution(900, true);
const round = (n) => Math.round(n * 100) / 100;
for (const shape of ["round", "square"]) {
  const measurements = [];
  const project = { ...freshProject(), shape };
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    const size = geometryDimensions(project).wallRadius;
    const p = createPattern(project.pattern);
    const model = buildGeometry(project, (x, y) => p(x / size, y / size));
    const built = performance.now();
    const preview = renderProjection(model, {
      resolution: compactPreview,
      samples: 4,
      extent: size * (shape === "square" ? 1.48 : 1.16),
    });
    const illuminated = performance.now();
    const precision = renderProjection(model, {
      resolution: compactPrecision,
      samples: 16,
      extent: size * (shape === "square" ? 1.48 : 1.16),
    });
    const sampled = performance.now();
    const extent = size * (shape === "square" ? 1.48 : 1.16);
    const largeInteractive = renderProjection(model, {
      resolution: largePreview,
      samples: 4,
      extent,
    });
    const largeIlluminated = performance.now();
    const largeAccurate = renderProjection(model, {
      resolution: largePrecision,
      samples: 16,
      extent,
    });
    const largeSampled = performance.now();
    const stl = encodeSTL(model.components);
    const done = performance.now();
    if (
      ![preview, precision, largeInteractive, largeAccurate].every(
        (field) => field.peak > 0,
      )
    )
      throw new Error("Benchmark model is dark");
    measurements.push({
      run: run + 1,
      geometryMs: round(built - start),
      previewMs: round(illuminated - built),
      precisionMs: round(sampled - illuminated),
      largePreviewMs: round(largeIlluminated - sampled),
      largePrecisionMs: round(largeSampled - largeIlluminated),
      stlMs: round(done - largeSampled),
      stlBytes: stl.byteLength,
      processRSSMiB: round(process.memoryUsage().rss / 1048576),
    });
  }
  report.fixtures.push({
    shape,
    pattern: project.pattern.id,
    previewResolution: compactPreview,
    precisionResolution: compactPrecision,
    largePreviewResolution: largePreview,
    largePrecisionResolution: largePrecision,
    previewSamples: 4,
    precisionSamples: 16,
    measurements,
  });
}
await mkdir("reports", { recursive: true });
await writeFile(
  "reports/benchmark.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
