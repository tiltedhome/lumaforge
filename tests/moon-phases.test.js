import test from "node:test";
import assert from "node:assert/strict";
import { createPattern, PRESETS, supportsParameter } from "../src/patterns.js";
import { DEFAULT_PROJECT, parseProject } from "../src/state.js";

const TAU = 2 * Math.PI,
  step = TAU / 8,
  radius = 0.16;
const moon = { id: "moon-phases", phase: 0 };
function atDisk(field, index, x, y) {
  const angle = index * step;
  return field(
    0.76 * Math.sin(angle) + radius * x,
    0.76 * Math.cos(angle) + radius * y,
  );
}

test("clockwise phases follow the projected illuminated area and upright lunar terminator", () => {
  const field = createPattern(moon);
  for (let i = 0; i < 8; i++) {
    let area = 0,
      diskArea = 0,
      xMoment = 0,
      yMoment = 0;
    const cells = 192;
    for (let j = 0; j < cells; j++)
      for (let k = 0; k < cells; k++) {
        const x = (2 * k + 1) / cells - 1,
          y = (2 * j + 1) / cells - 1;
        if (x * x + y * y >= 1) continue;
        diskArea++;
        if (atDisk(field, i, x, y)) {
          area++;
          xMoment += x;
          yMoment += y;
        }
      }
    const expected = (1 - Math.cos(i * step)) / 2;
    assert.ok(
      Math.abs(area / diskArea - expected) < 0.0015,
      "phase " + i + " lit fraction " + area / diskArea,
    );
    if (i === 0) assert.equal(area, 0);
    if (i === 4) assert.equal(area, diskArea);
    if (i > 0 && i < 4) assert.ok(xMoment > 0);
    if (i > 4) assert.ok(xMoment < 0);
    assert.ok(
      Math.abs(yMoment) < 1e-8,
      "moon must remain upright at chart position " + i,
    );
    // Independent scan-line solution at three latitudes, including crescent horns.
    for (const y of [-0.72, 0, 0.72]) {
      const limb = Math.sqrt(1 - y * y),
        cos = Math.cos(i * step);
      for (const x of [-0.93, -0.8, -0.54, -0.16, 0.16, 0.54, 0.8, 0.93].map(
        (t) => t * limb,
      )) {
        const phaseLit =
          i === 4 ||
          (i > 0 && i < 4 ? x > limb * cos : i > 4 && x < -limb * cos);
        assert.equal(
          atDisk(field, i, x, y),
          phaseLit,
          "phase " + i + " at " + x + "," + y,
        );
      }
    }
  }
  assert.equal(field(0, 0), false);
  assert.equal(field(0, 1), false);
});
test("phase offset advances each station by a lunar eighth without shifting disk centers", () => {
  const base = createPattern(moon),
    next = createPattern({ ...moon, phase: 45 }),
    wrapped = createPattern({ ...moon, phase: 360 });
  for (let i = 0; i < 8; i++)
    for (const x of [-0.85, -0.2, 0.2, 0.85])
      for (const y of [-0.45, 0, 0.45]) {
        assert.equal(atDisk(next, i, x, y), atDisk(base, (i + 1) % 8, x, y));
        assert.equal(atDisk(wrapped, i, x, y), atDisk(base, i, x, y));
      }
  assert.equal(atDisk(base, 2, 0.86, 0), true);
  assert.equal(
    atDisk(createPattern({ ...moon, density: 0.2 }), 2, 0.86, 0),
    false,
  );
  assert.equal(supportsParameter(moon, "phase"), true);
  assert.equal(supportsParameter(moon, "density"), true);
  for (const key of ["symmetry", "apertureWidth", "negativeSpace"])
    assert.equal(supportsParameter(moon, key), false);
});
test("portable moon projects reproduce the same quarter and crescent masks", () => {
  const project = {
    ...DEFAULT_PROJECT,
    pattern: { ...DEFAULT_PROJECT.pattern, ...moon, phase: -45, density: 0.62 },
  };
  const reloaded = parseProject(JSON.stringify(project));
  assert.deepEqual(reloaded, project);
  assert.ok(
    PRESETS.some(
      (p) => p.id === "moon-phases" && p.family === "Celestial geometry",
    ),
  );
  const a = createPattern(project),
    b = createPattern(reloaded);
  for (let x = -49; x < 51; x++)
    for (let y = -49; y < 51; y++)
      assert.equal(a(x / 52, y / 52), b(x / 52, y / 52));
});
