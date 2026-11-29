import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseProject } from "../src/state.js";
import { createPattern } from "../src/patterns.js";
import { buildGeometry, geometryDimensions } from "../src/geometry.js";
import { encodeSTL } from "../src/exports.js";

// Digests were computed from the six released binary files at 00ae444.
const cases = JSON.parse(
  readFileSync(new URL("./fixtures/v1/exports.json", import.meta.url), "utf8"),
);
for (const { project, sha256 } of cases) {
  test(
    project.name +
      " v1 import reproduces all original printable parts byte for byte",
    () => {
      const restored = parseProject(JSON.stringify(project));
      assert.equal(restored.lightExit, "rear");
      const radius = geometryDimensions(restored).wallRadius;
      const pattern = createPattern(restored.pattern);
      const solids = buildGeometry(restored, (x, y) =>
        pattern(x / radius, y / radius),
      );
      for (const [part, expected] of Object.entries(sha256))
        assert.equal(
          createHash("sha256").update(encodeSTL(solids[part])).digest("hex"),
          expected,
          part,
        );
    },
  );
}
