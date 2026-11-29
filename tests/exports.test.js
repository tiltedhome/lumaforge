import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildGeometry } from "../src/geometry.js";
import {
  encodeSTL,
  encode3MF,
  encodeGLB,
  encodeKit,
  encodePatternSVG,
} from "../src/exports.js";
import { manufacturingReport } from "../src/validation.js";

const tetra = {
  name: "A&B <mount>",
  positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]),
  indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]),
};
function digest(mesh, toGLTF = false) {
  const bytes = Buffer.alloc(mesh.indices.length * 12);
  for (let i = 0; i < mesh.indices.length; i++) {
    const start = mesh.indices[i] * 3;
    const [x, y, z] = mesh.positions.subarray(start, start + 3);
    const p = toGLTF ? [x / 1000, z / 1000, -y / 1000] : [x, y, z];
    for (let k = 0; k < 3; k++) bytes.writeFloatLE(p[k], 12 * i + 4 * k);
  }
  return createHash("sha256").update(bytes).digest("hex");
}
function temporary(fn) {
  const dir = mkdtempSync(join(tmpdir(), "lumaforge-export-"));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}
function python(args) {
  const result = spawnSync("python3", args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  return result.stdout;
}

for (const shape of ["round", "square"]) {
  test(`${shape} decoder re-imports every canonical triangle of STL, 3MF and GLB`, () => {
    const geometry = buildGeometry(
      { shape },
      (x, y) => Math.sin(x / 16) * Math.cos(y / 11) > 0.25,
    );
    temporary((dir) => {
      const { components } = geometry;
      const paths = components.map((m, i) => {
        const path = join(dir, `${i}.stl`);
        writeFileSync(path, encodeSTL(m));
        return path;
      });
      const threeMF = join(dir, "assembly.3mf"),
        glb = join(dir, "assembly.glb");
      writeFileSync(threeMF, encode3MF(components));
      writeFileSync(glb, encodeGLB(components));
      const decoded = JSON.parse(
        python(["tests/read_models.py", ...paths, threeMF, glb]),
      );
      for (let i = 0; i < components.length; i++) {
        const stl = decoded[i],
          mf = decoded[components.length][i],
          gl = decoded[components.length + 1][i];
        assert.equal(stl.digest, digest(components[i]));
        assert.equal(mf.digest, stl.digest);
        assert.equal(gl.digest, digest(components[i], true));
        for (const stats of [stl, mf, gl]) {
          assert.equal(stats.triangles, components[i].indices.length / 3);
          assert.equal(stats.watertight, true);
          assert.equal(stats.vertex_manifold, true);
          assert(stats.signed_volume > 0);
        }
        assert(
          Math.abs((gl.signed_volume * 1e9) / stl.signed_volume - 1) < 1e-5,
        );
      }
    });
  });
}

test("ZIP independently verifies CRCs, parts, millimeter model and portable project", () => {
  temporary((dir) => {
    const path = join(dir, "kit.zip"),
      project = {
        version: 2,
        lightExit: "side",
        pattern: { text: "<flower>🌷" },
      };
    writeFileSync(path, encodeKit({ components: [tetra] }, project));
    const data = JSON.parse(
      python([
        "-c",
        `from zipfile import ZipFile
import sys,json
from io import BytesIO
with ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 assert b'slotted outer sleeve' in z.read('ASSEMBLY.txt')
 assert any(n.endswith('.stl') for n in z.namelist())
 with ZipFile(BytesIO(z.read('assembly.3mf'))) as m:
  assert b'A&amp;B &lt;mount&gt;' in m.read('3D/3dmodel.model')
 print(z.read('project.json').decode())`,
        path,
      ]),
    );
    assert.deepEqual(data, project);
  });
});

test("diagnostics identify open surfaces and report mass from signed geometry", () => {
  const geometry = { components: [tetra] };
  const report = manufacturingReport(geometry, { material: "PLA" });
  assert.equal(report.triangles, 4);
  assert.equal(report.printable, true);
  assert(Math.abs(report.massG - 1.24 / 6) < 1e-8);
  assert.equal(
    manufacturingReport(geometry, { buildVolume: 3 }).printable,
    false,
  );
  assert.equal(
    manufacturingReport({
      components: [{ ...tetra, indices: tetra.indices.slice(3) }],
    }).printable,
    false,
  );
  assert.throws(() => encodeSTL({ ...tetra, indices: [0, 1, 12] }));
  assert.throws(() => encodeSTL({ ...tetra, indices: [1, 1, 1] }));
});

test("SVG row runs preserve up and down orientation and bound expensive exports", () => {
  const svg = encodePatternSVG((x, y) => x < 0 && y > 0, { resolution: 8 });
  assert(svg.includes("M0 0h4v1H0ZM0 1h4v1H0ZM0 2h4v1H0ZM0 3h4v1H0Z"));
  assert(!svg.includes("M0 4"));
  assert.throws(() => encodePatternSVG(() => false, { resolution: 40000 }));
});

test("support screening excludes the bed and responds to print direction", () => {
  const mesh = {
    name: "Stepped fixture",
    positions: new Float32Array([
      0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 0, 2, 0, 2, 2, 2, 0, 2,
    ]),
    indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
  };
  const back = manufacturingReport(
    { components: [mesh] },
    { printOrientation: "back" },
  ).parts[0];
  assert.equal(back.support.areaMm2, 2);
  assert.equal(back.support.bedContactMm2, 2);
  const front = manufacturingReport(
    { components: [mesh] },
    { printOrientation: "front" },
  ).parts[0];
  assert.equal(front.support.areaMm2, 0);
  assert.equal(front.support.bedContactMm2, 0);
});

test("independent STL vertex audit detects two closed solids joined only at a point", () => {
  temporary((dir) => {
    const opposite = {
      ...tetra,
      positions: tetra.positions.map((value) => -value),
      indices: new Uint32Array(tetra.indices),
    };
    for (let i = 0; i < opposite.indices.length; i += 3) {
      const a = opposite.indices[i];
      opposite.indices[i] = opposite.indices[i + 1];
      opposite.indices[i + 1] = a;
    }
    const path = join(dir, "point-contact.stl");
    writeFileSync(path, encodeSTL([tetra, opposite]));
    const [stats] = JSON.parse(python(["tests/read_models.py", path]));
    assert.equal(stats.watertight, true);
    assert.equal(stats.vertex_manifold, false);
  });
});

test("horizontal print layers expose the open edge of a missing facet", () => {
  temporary((dir) => {
    const path = join(dir, "open-facet.stl");
    writeFileSync(
      path,
      encodeSTL({ ...tetra, indices: tetra.indices.slice(0, -3) }),
    );
    const [slices] = JSON.parse(
      python(["scripts/slice_audit.py", "0.2", path]),
    );
    assert.equal(slices.layers, 50);
    assert.equal(slices.layersWithBrokenLoops, 50);
  });
});
