import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROJECT, parseProject } from "../src/state.js";
import { readFileSync } from "node:fs";
test("shipped projects migrate missing optional fields and round trip", () => {
  for (const example of ["harmonic-bloom", "square-resonance"]) {
    const p = parseProject(
      readFileSync(
        new URL("../examples/" + example + "/project.json", import.meta.url),
        "utf8",
      ),
    );
    assert.equal(p.version, 2);
    assert.ok(p.led);
    assert.equal(p.printOrientation, "back");
    assert.deepEqual(parseProject(JSON.stringify(p)), p);
  }
});
test("user data cannot override undocumented project-level state", () => {
  const p = parseProject(
    JSON.stringify({ ...DEFAULT_PROJECT, server: "untrusted", title: "extra" }),
  );
  assert.equal(p.server, undefined);
});
test("invalid imports reject before replacing the current project", () => {
  for (const invalid of [
    { version: 0 },
    { lightExit: "front" },
    { lightExit: undefined },
    { shape: "triangle" },
    { diameter: -10 },
    { depth: "44" },
    { wallColor: "url(test)" },
    { pattern: { id: "equation", expression: "globalThis.alert(1)" } },
  ])
    assert.throws(() =>
      parseProject(JSON.stringify({ ...DEFAULT_PROJECT, ...invalid })),
    );
  assert.throws(() => parseProject(" ".repeat(2000001)));
});

test("new designs use the perimeter and old projects preserve rear-face geometry", () => {
  assert.equal(DEFAULT_PROJECT.lightExit, "side");
  const legacy = { ...DEFAULT_PROJECT, version: 1, shape: "square" };
  delete legacy.lightExit;
  const restored = parseProject(JSON.stringify(legacy));
  assert.equal(restored.version, 2);
  assert.equal(restored.lightExit, "rear");
  assert.equal(restored.shape, "square");
  assert.deepEqual(parseProject(JSON.stringify(restored)), restored);
  const converted = { ...restored, lightExit: "side" };
  assert.deepEqual(parseProject(JSON.stringify(converted)), converted);
});
