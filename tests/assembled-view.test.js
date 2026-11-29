import test from "node:test";
import assert from "node:assert/strict";
import { meshesForScene } from "../src/render-materials.js";

test("the assembled projection restores the sleeve and hardware hidden for model inspection", () => {
  const housing = { name: "Housing" },
    cap = { name: "Front cap" },
    led = { name: "3535 LED" };
  const state = {
    geometry: { components: [housing, cap], hardware: [led] },
    project: {},
    settings: {
      hardware: false,
      visible: { Housing: false },
      transparent: true,
      exploded: true,
    },
    view: "model",
  };
  assert.deepEqual(
    meshesForScene(state).map((part) => part.mesh),
    [cap],
  );
  state.view = "projection";
  const assembled = meshesForScene(state);
  assert.deepEqual(
    assembled.map((part) => part.mesh),
    [housing, cap, led],
  );
  assert.ok(assembled.every((part) => part.offset === 0 && !part.transparent));
});
