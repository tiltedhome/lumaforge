# Example projects and printable samples

These version 2 example projects use the side-exit optical path. Their peripheral sleeves carry the openings, and each rear baffle shields the central wall. Open a project JSON in LumaForge to inspect geometry, change settings and regenerate the exports. STL files use millimeters. The coordinates preserve the assembly pose. Print parts separately after selecting their orientations and supports in a slicer.

| Project | Pattern | Printable parts |
| --- | --- | --- |
| [Radial fan](radial-fan/project.json) | Opening design, eight widening rays, 96 mm round body | [Housing](radial-fan/housing.stl), [shared front cap](harmonic-bloom/front-cap.stl), [shared wall mount](harmonic-bloom/wall-mount.stl) |
| [Harmonic bloom](harmonic-bloom/project.json) | Eight swept polar petals, 96 mm circular body | [Housing](harmonic-bloom/housing.stl), [front cap](harmonic-bloom/front-cap.stl), [wall mount](harmonic-bloom/wall-mount.stl) |
| [Square resonance](square-resonance/project.json) | Orbital curves, 96 mm rounded-square body | [Housing](square-resonance/housing.stl), [front cap](square-resonance/front-cap.stl), [wall mount](square-resonance/wall-mount.stl) |

The [Radial fan report](radial-fan/manufacturing.json), [Harmonic bloom report](harmonic-bloom/manufacturing.json) and [square manufacturing report](square-resonance/manufacturing.json) give signed volumes, PETG masses, extrusion-only minutes, support-screening areas and layer checks for the exported parts. Mass assumes 1.27 g/cm³ at 100% deposition. Time assumes a 0.4 mm nozzle, 0.2 mm layer and 45 mm/s extrusion speed.

| Side-exit assembly | Triangles | Exact volume | Estimated PETG | Extrusion time | Narrowest sampled web / opening |
| --- | ---: | ---: | ---: | ---: | ---: |
| Radial fan | 65,588 | 51.98 cm³ | 66.02 g | 241 min | 17.896 / 0.433 mm |
| Harmonic bloom | 70,536 | 52.28 cm³ | 66.40 g | 242 min | 0.921 / 0.557 mm |
| Square resonance | 72,984 | 65.83 cm³ | 83.60 g | 305 min | 1.490 / 0.613 mm |

The projects request a 0.9 mm minimum feature. Measured web width is a screen of sampled sleeve strips. The rear baffle, blind hood, narrow openings, snap fingers and cap fasteners still require slicer inspection and a physical fit test.

Run `node scripts/examples.js` from the repository root to reproduce all three projects, seven distinct STL files and their reports. Run `node tests/exports.test.js` for node assertions and independent Python standard-library re-import of the representative round and square export fixtures. The tests compare every triangle against the canonical indexed coordinates, check edge winding by coordinate, and verify 3MF units, object references, GLB framing, meter scaling and assembly ZIP CRCs.

[Assembly and prototype qualification](../docs/ASSEMBLY.md)

The shipped parts are also compared byte-for-byte with a new export in `node tests/surface-audit.test.js`. The same test performs a bounding-volume hierarchy triangle audit of each solid for crossing faces and coplanar area overlap at a 0.00001 mm screening tolerance.

Each printed surface is also checked for a single closed triangle fan at each vertex. The horizontal slice audit verifies closed section loops through every nonempty print layer. Its independent reader checks the reported exact mass and time estimates against the signed volumes of the shipped STL facets.

The Radial fan project comes directly from the same defaults that initialize a new studio workspace. Its 39,024-facet housing has 185 closed horizontal sections at 0.2 mm layer height. The shared mount and cap match the opening assembly's exported STL bytes. A 241 × 241 wall calculation with four emitter samples found 9,952 lit exterior pixels for the round fan and 5,688 for the square variant. Covering the peripheral sleeve removed every lit pixel. Covering the rear left every pixel's visibility unchanged. The comparison uses a ±167.04 mm field for round and ±213.12 mm for square.

## Grayscale sidewall prototype

The [translucent sleeve](grayscale-sleeve/sleeve.stl) varies continuously from the nominal 0.8 to 2.0 mm thickness settings. The [six-window opaque carrier](grayscale-sleeve/carrier.stl) uses the same [front cap](harmonic-bloom/front-cap.stl) and [wall mount](harmonic-bloom/wall-mount.stl) as the default 96 mm round design. Seat the sleeve inside the carrier before closing the cap. Print the sleeve upright in millimeters, using the slicer’s drop-to-bed command for its assembled Z offset. Check the filament first with the [line-width transmission coupon](calibration-coupon-0.4mm.stl).

Run `node scripts/relief-example.js` to regenerate the two dedicated parts. Independent STL import found 38,400 sleeve triangles and 18,496 carrier triangles, closed vertex fans and positive signed volumes. All 340 sampled layers produced closed slice contours at 0.2 mm layer height. These measurements verify the files. Material transmission, mechanical capture and thermal behavior need prototype testing.
