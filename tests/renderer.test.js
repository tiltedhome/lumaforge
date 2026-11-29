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
