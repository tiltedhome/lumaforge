import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { arch, cpus, platform } from "node:os";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { createPattern } from "../src/patterns.js";
import { renderProjection } from "../src/optics.js";
import { encodeSTL } from "../src/exports.js";
import { DEFAULT_PROJECT } from "../src/state.js";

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
const round = (n) => Math.round(n * 100) / 100;
for (const shape of ["round", "square"]) {
  const measurements = [];
  for (let run = 0; run < 3; run++) {
    const start = performance.now();
    const project = { ...DEFAULT_PROJECT, shape };
    const size = geometryDimensions(project).wallRadius;
    const p = createPattern(project.pattern);
    const model = buildGeometry(project, (x, y) => p(x / size, y / size));
    const built = performance.now();
    const preview = renderProjection(model, {
      resolution: 384,
      samples: 4,
      extent: size * (shape === "square" ? 1.48 : 1.16),
    });
    const illuminated = performance.now();
    const precision = renderProjection(model, {
      resolution: 512,
      samples: 16,
      extent: size * (shape === "square" ? 1.48 : 1.16),
    });
    const sampled = performance.now();
    const stl = encodeSTL(model.components);
    const done = performance.now();
    if (!(precision.peak > 0 && preview.peak > 0))
      throw new Error("Benchmark model is dark");
    measurements.push({
      run: run + 1,
      geometryMs: round(built - start),
      previewMs: round(illuminated - built),
      precisionMs: round(sampled - illuminated),
      stlMs: round(done - sampled),
      stlBytes: stl.byteLength,
      processRSSMiB: round(process.memoryUsage().rss / 1048576),
    });
  }
  report.fixtures.push({
    shape,
    pattern: DEFAULT_PROJECT.pattern.id,
    previewResolution: 384,
    precisionResolution: 512,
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
