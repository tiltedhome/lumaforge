import test from "node:test";
import assert from "node:assert/strict";
import { projectionDetail } from "../src/detail.js";
import { buildGeometry } from "../src/geometry.js";

function close(a, b, eps = 1e-8) {
  assert.ok(
    Math.abs(a - b) < eps,
    "expected " + a + " within " + eps + " of " + b,
  );
}

test("sidewall detail agrees with finite differences of projected physical coordinates", () => {
  const radius = 100,
    skin = 46,
    height = 32,
    delta = 0.0001;
  const estimate = projectionDetail({}, null, radius).atRadius;
  const z = height * (1 - skin / radius);
  const wall = (z, y, sx = 0) => [
    sx + (height * (skin - sx)) / (height - z),
    (height * y) / (height - z),
  ];
  const axialDerivative =
    (wall(z + delta, 0)[0] - wall(z - delta, 0)[0]) / (2 * delta);
  const tangentialDerivative =
    (wall(z, delta)[1] - wall(z, -delta)[1]) / (2 * delta);
  close(estimate.radialMagnification, axialDerivative, 2e-8);
  close(estimate.tangentialMagnification, tangentialDerivative);
  close(estimate.penumbraMm, wall(z, 0, -0.8)[0] - wall(z, 0, 0.8)[0]);
  close(estimate.relativeIrradiance, Math.pow(32 / Math.hypot(32, 100), 4));
  assert.ok(estimate.radialDetailMm > estimate.tangentialDetailMm);
});

test("default practical stroke includes actual sample spacing and finite source", () => {
  const geometry = buildGeometry({}, () => false);
  const detail = projectionDetail({}, geometry, 100);
  assert.equal(detail.gridIncluded, true);
  const point = projectionDetail({ emitterSize: 0 }, geometry, 100);
  close(
    detail.atRadius.radialDetailMm - point.atRadius.radialDetailMm,
    detail.atRadius.penumbraMm,
  );
  const independentRadialPitch =
    (detail.outerReachMm - detail.innerReachMm) / geometry.mask.rows;
  close(
    point.atRadius.radialDetailMm,
    Math.max(point.atRadius.radialPrintMm, 2 * independentRadialPitch),
  );
  const angularPitch = (2 * Math.PI * 100) / geometry.mask.sectors;
  close(
    point.atRadius.tangentialDetailMm,
    Math.max(point.atRadius.tangentialPrintMm, 2 * angularPitch),
  );
  assert.ok(detail.far.radialDetailMm > detail.near.radialDetailMm);
  assert.ok(detail.far.relativeIrradiance < detail.near.relativeIrradiance);
});

test("nozzle and print orientation change the appropriate physical feature axes", () => {
  const p = { minFeature: 0.2, nozzle: 0.4, layerHeight: 0.2, emitterSize: 0 };
  const flat = projectionDetail(p, null, 100).atRadius;
  const side = projectionDetail(
    { ...p, printOrientation: "side" },
    null,
    100,
  ).atRadius;
  const wide = projectionDetail({ ...p, nozzle: 0.8 }, null, 100).atRadius;
  close(flat.radialPrintMm, 2 * 0.2 * flat.radialMagnification);
  close(flat.tangentialPrintMm, 2 * 0.4 * flat.tangentialMagnification);
  close(side.radialPrintMm, 2 * flat.radialPrintMm);
  close(wide.radialPrintMm, flat.radialPrintMm);
  close(wide.tangentialPrintMm, 2 * flat.tangentialPrintMm);
});

test("principal-axis reach, rounded-corner reach, and legacy projection differ", () => {
  const square = projectionDetail({ shape: "square" });
  close(square.innerReachMm, 64);
  close(square.outerReachMm, 144);
  close(square.cornerReachMm, 3 * (37 * Math.SQRT2 + 11));
  for (const r of [0, 63.99, 144.01, Infinity])
    assert.equal(projectionDetail({}, null, r).atRadius, null);
  for (const r of [64, 144])
    assert.equal(projectionDetail({}, null, r).atRadius.radiusMm, r);
  const rear = projectionDetail({ lightExit: "rear" });
  close(rear.outerReachMm, 140.8);
  close(rear.far.radialMagnification, 4);
  close(rear.far.tangentialMagnification, 4);
  close(rear.far.penumbraMm, 4.8);
  close(rear.far.radialDetailMm, rear.far.tangentialDetailMm);
});

test("increasing sidewall throw exchanges detail and irradiance for reach", () => {
  const short = projectionDetail({ throwRatio: 2 });
  const long = projectionDetail({ throwRatio: 6 });
  close(short.outerReachMm, 96);
  close(long.outerReachMm, 288);
  close(short.innerReachMm, long.innerReachMm);
  close(long.far.radialMagnification, 9 * short.far.radialMagnification);
  close(
    long.far.tangentialMagnification,
    3 * short.far.tangentialMagnification,
  );
  assert.ok(long.far.penumbraMm > short.far.penumbraMm);
  assert.ok(long.far.relativeIrradiance < short.far.relativeIrradiance);
});
