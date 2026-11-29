# Example projects and printable samples

Open either project JSON in LumaForge to inspect geometry, change settings and regenerate the exports. STL files use millimeters. The coordinates preserve the assembly pose. Print parts separately after selecting their orientations and supports in a slicer.

| Project | Pattern | Printable parts |
| --- | --- | --- |
| [Harmonic bloom](harmonic-bloom/project.json) | Eight swept polar petals, 96 mm circular body | [Housing](harmonic-bloom/housing.stl), [front cap](harmonic-bloom/front-cap.stl), [wall mount](harmonic-bloom/wall-mount.stl) |
| [Square resonance](square-resonance/project.json) | Orbital curves, 96 mm rounded-square body | [Housing](square-resonance/housing.stl), [front cap](square-resonance/front-cap.stl), [wall mount](square-resonance/wall-mount.stl) |

Run `node scripts/examples.js` from the repository root to reproduce both projects and all six files. Run `node tests/exports.test.js` for node assertions and independent Python standard-library re-import of the representative round and square export fixtures. The tests compare every triangle against the canonical indexed coordinates, check edge winding by coordinate, and verify 3MF units, object references, GLB framing, meter scaling and assembly ZIP CRCs.

[Assembly and prototype qualification](../docs/ASSEMBLY.md)

The shipped parts are also compared byte-for-byte with a new export in `node tests/surface-audit.test.js`. The same test performs a bounding-volume hierarchy triangle audit of each solid for crossing faces and coplanar area overlap at a 0.00001 mm screening tolerance.
