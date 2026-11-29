// Use the production worker entry and capture its final verified field in Node.
import { mkdir, writeFile } from "node:fs/promises";
import { DEFAULT_PROJECT } from "../src/state.js";

const results = [];
let configuration;
globalThis.self = {
  postMessage(result) {
    if (result.error) throw new Error(result.error);
    if (result.intermediate) return;
    const { illumination, analysis, report, geometry } = result;
    const { map, ...counts } = analysis;
    results.push({
      ...configuration,
      resolution: illumination.width,
      sourceSamples: illumination.samples,
      pixelPitchMm: (2 * illumination.extent) / illumination.width,
      relativePeak: illumination.peak,
      triangleCount: report.triangles,
      filledStencilCells: geometry.mask.bridged,
      ...counts,
    });
  },
};
await import("../src/generation.worker.js");
for (const shape of ["round", "square"]) {
  for (const [mode, emitterSize, precision] of [
    ["Ideal point", 0, false],
    ["Interactive", 1.6, false],
    ["Precision", 1.6, true],
  ]) {
    configuration = {
      shape,
      mode,
      emitterSizeMm: emitterSize,
      pattern: DEFAULT_PROJECT.pattern.id,
    };
    self.onmessage({
      data: {
        project: { ...DEFAULT_PROJECT, shape, emitterSize },
        precision,
        revision: results.length,
      },
    });
  }
}
await mkdir("reports", { recursive: true });
await writeFile(
  "reports/default-optics.json",
  JSON.stringify(results, null, 2) + "\n",
);
for (const r of results) console.log(r.shape, r.mode, r.visibleIoU);
