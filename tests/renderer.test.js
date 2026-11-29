import test from "node:test";
import assert from "node:assert/strict";
import {
  cameraTransform,
  toScreen,
  wallAtScreen,
} from "../src/render-camera.js";

test("orthographic front camera preserves wall dimensions and top-positive Y", () => {
  const camera = cameraTransform(
    { yaw: 0, pitch: 0, zoom: 1, pan: [0, 0], perspective: false },
    800,
    400,
    100,
  );
  assert.deepEqual(toScreen(camera, [30, 40, 0]).slice(0, 2), [460, 120]);
});

test("wall unprojection inverts perspective including pan, zoom and non-square viewports", () => {
  for (const [w, h] of [
    [390, 844],
    [1440, 900],
    [844, 390],
  ]) {
    const camera = cameraTransform(
      { yaw: 0.58, pitch: -0.42, zoom: 1.6, pan: [12, -7], perspective: true },
      w,
      h,
      174,
    );
    for (const point of [
      [80, 22, 0],
      [-140, 125, 0],
      [0, 0, 0],
    ]) {
      const [x, y] = wallAtScreen(camera, ...toScreen(camera, point));
      assert.ok(Math.hypot(x - point[0], y - point[1]) < 1e-8);
    }
  }
});

import { coat, meshesForScene } from "../src/render-materials.js";

test("display exposure scales with diffuse wall reflectance and retains spectral filtering", () => {
  assert.equal(coat({ wallColor: "#000000" }).exposure, 0);
  assert.ok(
    coat({ wallColor: "#aaaaaa" }).exposure >
      coat({ wallColor: "#555555" }).exposure,
  );
  const blue = coat({ wallColor: "#0000ff" }).light;
  assert.equal(blue[0] + blue[1], 0);
  assert.ok(blue[2] > 0);
});

test("hiding a printable component preserves hardware membership and exploded positions", () => {
  const housing = { name: "Housing" },
    hardware = { name: "Driver" };
  const state = {
    geometry: { components: [housing], hardware: [hardware] },
    project: {},
    view: "model",
    settings: { exploded: true, transparent: true },
  };
  const item = meshesForScene(state)[1];
  state.settings.visible = { Housing: false };
  assert.deepEqual(meshesForScene(state), [item]);
  assert.equal(item.transparent, false);
});

import { initialCamera } from "../src/render-camera.js";
import {
  beamExponent,
  prepareSurfaceLighting,
  sourceSamples,
  surfaceIrradiance,
} from "../src/surface-light.js";

test("side inspection projects physical depth vertically and removes foreshortening", () => {
  const side = initialCamera("side");
  side.centerZ = 22;
  const camera = cameraTransform(side, 400, 300, 75);
  const back = toScreen(camera, [0, -48, 0]);
  const front = toScreen(camera, [0, -48, 44]);
  assert.ok(Math.abs(back[0] - front[0]) < 1e-10);
  assert.ok(Math.abs(back[1] - front[1] - 88) < 1e-10);
  assert.deepEqual(toScreen(camera, [0, 0, 22]).slice(0, 2), [200, 150]);
  assert.equal(side.label, "Side");
});

test("inner facets receive direct-source visibility only along unblocked rays", () => {
  const quad = (x0, x1, z) => ({
    positions: Float32Array.from([x0, -4, z, x1, -4, z, x1, 4, z, x0, 4, z]),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  });
  const receiver = quad(-8, 8, 0),
    shield = quad(1, 8, 10),
    behind = quad(-9, 9, 22);
  const scene = {
    source: [0, 0, 20],
    components: [receiver],
    hardware: [shield, behind],
  };
  prepareSurfaceLighting(scene);
  assert.deepEqual([...receiver.sourceVisibility], [255, 0, 0, 255]);
  assert.deepEqual([...shield.sourceVisibility], [255, 255, 255, 255]);
  assert.deepEqual([...behind.sourceVisibility], [0, 0, 0, 0]);
  assert.ok(
    Math.abs(
      surfaceIrradiance(
        [20, 0, 0],
        [0, 0, 1],
        scene.source,
        beamExponent(120),
      ) - 0.25,
    ) < 1e-10,
  );
  assert.equal(
    surfaceIrradiance([20, 0, 0], [0, 0, -1], scene.source, beamExponent(120)),
    0,
  );
});

test("a half-die occultation and grazing aperture face retain directional sample weights", () => {
  const source = [0, 0, 10];
  const receiver = {
    positions: [0, 0, 0, 0.5, 0, 0, 0, 0.5, 0],
    indices: [0, 1, 2],
  };
  const shield = {
    positions: [0, -2, 5, 3, -2, 5, 3, 2, 5, 0, 2, 5],
    indices: [0, 1, 2, 0, 2, 3],
  };
  const model = { source, components: [receiver], hardware: [shield] };
  prepareSurfaceLighting(model, 1.6);
  assert.deepEqual([...receiver.sourceSamples.slice(0, 4)], [255, 0, 255, 0]);
  const point = [0, 0, 0],
    towardLeft = [-1, 0, 0],
    exponent = beamExponent(120);
  const samples = sourceSamples(source, 1.6);
  const mean = (normal) =>
    samples.reduce(
      (v, s, k) =>
        v +
        ((receiver.sourceSamples[k] / 255) *
          surfaceIrradiance(point, normal, s, exponent)) /
          4,
      0,
    );
  assert.equal(surfaceIrradiance(point, towardLeft, source, exponent), 0);
  assert.ok(mean(towardLeft) > 0.019 && mean(towardLeft) < 0.021);
  assert.equal(mean([1, 0, 0]), 0);
});
test("opening perspective retains wall vertical and exposes the sidewall in depth", () => {
  const camera = cameraTransform(initialCamera(), 390, 400, 135);
  const back = toScreen(camera, [0, 0, 0]),
    front = toScreen(camera, [0, 0, 44]),
    up = toScreen(camera, [0, 44, 0]);
  assert.ok(back[0] - front[0] > 50);
  assert.ok(Math.abs(back[1] - front[1]) < 15);
  assert.ok(up[1] < back[1] - 55 && Math.abs(up[0] - back[0]) < 1e-8);
});
