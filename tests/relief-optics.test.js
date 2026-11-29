import test from "node:test";
import assert from "node:assert/strict";
import { renderProjection } from "../src/optics.js";
import { renderReliefProjection } from "../src/relief-optics.js";
import { buildRelief, buildReliefCarrier } from "../src/relief.js";
import { buildGeometry } from "../src/geometry.js";

function block(x0, x1, y0, y1, z0, z1) {
  const positions = [
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1,
  ];
  const indices = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2,
    3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ];
  return { positions, indices };
}
const model = { source: [0, 0, 20], components: [], hardware: [] };
const options = {
  resolution: 65,
  extent: 16,
  emitterSize: 0,
  transmissionPerMm: 0.6,
};
test("printed optical chord predicts calibrated transmission across a millimeter plate, including its shared diagonal", () => {
  const clear = renderProjection(model, options);
  for (const thickness of [0.4, 1, 2.4]) {
    const image = renderReliefProjection(
      block(-20, 20, -20, 20, 7, 7 + thickness),
      model,
      options,
    );
    let maxError = 0;
    for (let y = 0; y < 65; y++)
      for (let x = 0; x < 65; x++) {
        const wx = ((x - 32) * 32) / 65,
          wy = ((y - 32) * 32) / 65;
        const length = (thickness * Math.hypot(wx, wy, 20)) / 20;
        const k = 65 * y + x;
        maxError = Math.max(
          maxError,
          Math.abs(image.data[k] / clear.data[k] - 0.6 ** length),
        );
      }
    assert.ok(maxError < 1e-5, "max transmission error " + maxError);
  }
});
test("vertical relief above emitter clips correctly and opaque stops still extinguish light", () => {
  const plate = block(4, 5, -100, 100, 0.1, 30);
  const image = renderReliefProjection(plate, model, options);
  const clear = renderProjection(model, options);
  const column = 52,
    k = 32 * 65 + column,
    x = ((column - 32) * 32) / 65;
  const ratio = image.data[k] / clear.data[k];
  assert.ok(Math.abs(ratio - 0.6 ** (Math.hypot(x, 20) / x)) < 1e-5);
  assert.equal(image.data[k - 40], clear.data[k - 40]);
  const stopped = renderReliefProjection(
    plate,
    { ...model, components: [block(-25, 25, -25, 25, 2, 3)] },
    { ...options, emitterSize: 1.6, samples: 4 },
  );
  assert.equal(stopped.peak, 0);
});
test("carrier casts real shadows and thickness changes measured light through its open bays", () => {
  const project = { shape: "round" };
  const assembly = buildGeometry(project);
  assembly.components = [
    buildReliefCarrier(project),
    ...assembly.components.slice(1),
  ];
  const settings = {
    extent: 160,
    resolution: 161,
    emitterSize: 0,
    samples: 1,
    transmissionPerMm: 0.5,
  };
  const clear = renderProjection(assembly, settings);
  const thin = buildRelief(project, {
    minThickness: 0.4,
    maxThickness: 0.4,
  }).mesh;
  const thick = buildRelief(project, { minThickness: 2, maxThickness: 2 }).mesh;
  const a = renderReliefProjection(thin, assembly, settings);
  const b = renderReliefProjection(thick, assembly, settings);
  let rays = 0,
    dark = 0;
  for (let y = 0; y < 161; y++)
    for (let x = 0; x < 161; x++) {
      const i = y * 161 + x;
      const radius = (Math.hypot(x - 80, y - 80) * 320) / 161;
      if (radius < 85 || radius > 110) continue;
      if (clear.data[i] === 0) {
        assert.equal(a.data[i] + b.data[i], 0);
        dark++;
      } else {
        const pathFactor = Math.hypot(32, radius) / radius;
        for (const [result, nominal] of [
          [a, 0.4],
          [b, 2],
        ])
          assert.ok(
            Math.abs(
              result.data[i] / clear.data[i] - 0.5 ** (pathFactor * nominal),
            ) < 0.001,
          );
        rays++;
      }
    }
  assert.ok(rays > 1000 && dark > 10);
});
