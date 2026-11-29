import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROJECT, parseProject } from "../src/state.js";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { renderProjection } from "../src/optics.js";

for (const shape of ["round", "square"]) {
  test(
    shape + " extended sleeve transmits a target beyond the original cutoff",
    () => {
      const p = { ...DEFAULT_PROJECT, shape, throwRatio: 6 };
      const aperture = (x, y) => Math.hypot(x - 208, y) < 28;
      const sample = (model) => {
        const image = renderProjection(model, {
          extent: 256,
          resolution: 129,
          samples: 1,
          emitterSize: 0,
        });
        const column = Math.floor(((208 / 256 + 1) * 129) / 2);
        return image.visibility[64 * 129 + column];
      };
      const extended = buildGeometry(p, aperture);
      assert.equal(extended.mask.wallRadius, 288);
      assert.ok(sample(extended) > 0);
      assert.equal(sample(buildGeometry({ ...p, throwRatio: 3 }, aperture)), 0);
    },
  );
}
test("fine sleeve sampling spans the 0.4 mm nozzle and projects reload with their reach", () => {
  const p = { ...DEFAULT_PROJECT, minFeature: 0.4, throwRatio: 4.25 };
  assert.deepEqual(parseProject(JSON.stringify(p)), p);
  const model = buildGeometry(p, (x, y) => x > 0 && y > 0);
  const d = geometryDimensions(p);
  assert.ok((2 * Math.PI * d.radius) / model.mask.sectors <= 0.4);
  assert.equal(d.wallRadius, 204);
  assert.throws(() => geometryDimensions({ ...p, throwRatio: 100 }));
});
