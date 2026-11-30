import test from "node:test";
import assert from "node:assert/strict";
import {
  irradianceLevels,
  sampleIrradiance,
  wallResolution,
} from "../src/wall-sampling.js";
import { renderProjection } from "../src/optics.js";

test("minifying a wall field conserves its linear mean, including odd last rows and columns", () => {
  for (const [w, h] of [
    [512, 512],
    [768, 768],
    [257, 19],
    [1, 7],
  ]) {
    const data = Float32Array.from({ length: w * h }, (_, i) =>
      i % w === w - 1 || Math.floor(i / w) === h - 1 ? 0.0625 : 0,
    );
    const expected = data.reduce((a, b) => a + b, 0) / data.length;
    const levels = irradianceLevels({ width: w, height: h, data });
    for (const level of levels) {
      const mean = level.data.reduce((a, b) => a + b, 0) / level.data.length;
      assert.ok(Math.abs(mean - expected) < 1e-7);
    }
    assert.ok(
      Math.abs(sampleIrradiance(levels, 0.3, 0.81, 32) - expected) < 1e-7,
    );
    assert.equal(sampleIrradiance(levels, -0.001, 0.5, 32), 0);
  }
  const alternating = irradianceLevels({
    width: 8,
    height: 1,
    data: new Float32Array([0, 1, 0, 1, 0, 1, 0, 1]),
  });
  assert.equal(sampleIrradiance(alternating, 0.125, 0.5, 0), 0.5);
  assert.equal(sampleIrradiance(alternating, 0.71, 0.2, 2), 0.5);
});

test("wall refinement decreases measured displacement of an independently defined diagonal shadow edge", () => {
  const extent = 120,
    slope = 0.59,
    intercept = 0.037;
  const positions = [];
  for (const [x, y] of [
    [-500, -100],
    [-100 * slope + intercept / 2, -100],
    [100 * slope + intercept / 2, 100],
    [-500, 100],
  ])
    positions.push(x, y, 10);
  const model = {
    source: [0, 0, 20],
    components: [{ positions, indices: [0, 1, 2, 0, 2, 3] }],
  };
  function rms(resolution) {
    const field = renderProjection(model, {
      resolution,
      extent,
      samples: 1,
      emitterSize: 0,
    });
    const levels = [
      { width: resolution, height: resolution, data: field.visibility },
    ];
    let error = 0;
    for (let i = 0; i < 1600; i++) {
      const y = -40 + (80 * (i + 0.5)) / 1600,
        expected = y * slope + intercept;
      let lo = expected - 2,
        hi = expected + 2;
      for (let j = 0; j < 16; j++) {
        const x = (lo + hi) / 2;
        if (
          sampleIrradiance(
            levels,
            0.5 + x / (2 * extent),
            0.5 - y / (2 * extent),
            0,
          ) < 0.5
        )
          lo = x;
        else hi = x;
      }
      error += ((lo + hi) / 2 - expected) ** 2;
    }
    return Math.sqrt(error / 1600);
  }
  const values = [
    384,
    wallResolution(360),
    wallResolution(400, true),
    wallResolution(900, true),
  ].map(rms);
  console.log(
    "Diagonal edge RMS displacement (mm), 384 / 512 / 768 / 1024:",
    values.map((v) => v.toFixed(5)).join(" / "),
  );
  assert.ok(values[0] > 0.07 && values[0] < 0.2);
  for (let i = 1; i < values.length; i++)
    assert.ok(values[i] < values[i - 1] * 0.82);
  assert.equal(wallResolution(900), 768);
  assert.equal(wallResolution(Infinity, true), 768);
});
