import { wallResolution } from "./wall-sampling.js";
import { prepareSurfaceLighting } from "./surface-light.js";
import { buildGeometry, geometryDimensions } from "./geometry.js";
import { createPattern } from "./patterns.js";
import { renderProjection, analyzeProjection } from "./optics.js";
import { manufacturingReport } from "./validation.js";

let cached;

function designFor(project) {
  const {
    pattern,
    brightness,
    temperature,
    led,
    ambient,
    exposure,
    wallColor,
    emitterSize,
    beamAngle,
    finish,
    ...design
  } = project;
  const key = JSON.stringify([design, pattern, emitterSize]);
  if (cached?.key === key) return cached;

  const dims = geometryDimensions(project);
  const field = createPattern(pattern);
  const target = (x, y) => field(x / dims.wallRadius, y / dims.wallRadius);
  const geometry = buildGeometry(project, target);
  prepareSurfaceLighting(geometry, emitterSize);
  const report = manufacturingReport(geometry, project);
  const extent = dims.wallRadius * (dims.shape === "square" ? 1.48 : 1.16);

  function footprint(x, y) {
    if (dims.shape === "round") return Math.hypot(x, y) <= dims.radius;
    const corner = Math.min(dims.cornerRadius, dims.radius);
    const dx = Math.abs(x) - dims.radius + corner;
    const dy = Math.abs(y) - dims.radius + corner;
    return (
      Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
        Math.min(Math.max(dx, dy), 0) <=
      corner
    );
  }

  cached = { key, target, geometry, report, extent, footprint, preview: null };
  return cached;
}

function simulate(design, light, resolution, samples) {
  const illumination = renderProjection(design.geometry, {
    ...light,
    extent: design.extent,
    resolution,
    samples,
  });
  const analysis = analyzeProjection(illumination, design.target, {
    footprint: design.footprint,
    bridgeWallQuads: design.geometry.mask.bridgeWallQuads,
  });
  return { illumination, analysis };
}

self.onmessage = ({ data: { project, precision, revision, pixelDemand } }) => {
  try {
    const design = designFor(project);
    const { geometry, report } = design;
    const { emitterSize, beamAngle, brightness } = project;
    const light = { emitterSize, beamAngle, brightness };
    const resolution = wallResolution(pixelDemand);
    const lightKey = JSON.stringify([light, resolution]);
    if (design.preview?.lightKey !== lightKey) {
      design.preview = { lightKey, ...simulate(design, light, resolution, 4) };
    }
    const { illumination, analysis } = design.preview;
    // Keep cached buffers attached. A subsequent precision request can present
    // the previous preview immediately, including exactly its printed solids.
    self.postMessage({
      revision,
      intermediate: !!precision,
      geometry,
      report,
      illumination,
      analysis,
    });
    if (!precision) return;

    const final = simulate(
      design,
      light,
      wallResolution(pixelDemand, true),
      16,
    );
    // The 4x4 quadrature has different sample locations from the 2x2 one.
    // Mixing both estimates would double-count portions of the emitting area.
    self.postMessage(
      { revision, intermediate: false, geometry, report, ...final },
      [
        final.illumination.data.buffer,
        final.illumination.visibility.buffer,
        final.analysis.map.buffer,
      ],
    );
  } catch (error) {
    self.postMessage({ revision, intermediate: false, error: error.message });
  }
};
