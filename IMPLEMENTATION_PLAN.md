# Implementation and release checklist

## Optical proof and design contract

- [x] Compare browser, geometry and test stacks, licensing, release activity and deployment constraints in ARCHITECTURE.md.
- [x] Define right-handed millimeter coordinates and a directly emitting, wall-facing source with both mask faces projected through the same point.
- [x] Verify a tractable fixture before implementing the studio. The initial 10,000-point two-plane proof is commit 3780401.
- [x] Exercise both housing types through the full single-emitter solver with hardware obstruction. Preserve separate finite-source and feasible point-source measurements.

## End-to-end slices

- [x] Connect the four views to a cancellable worker and a single canonical indexed solid representation.
- [x] Generate, inspect, export and independently re-import printable STL/3MF and GLB fixtures.
- [x] Implement all twelve generator families, bounded equations, artwork import, project persistence, undo/redo and reusable presets.
- [x] Add fitted aperture contours, structural repair maps, removable parts, parameterized hardware and manufacturing estimates.
- [x] Provide a responsive mobile inspector sheet, desktop comparison and offline single-file build.
- [x] Configure the locked CI, browser tests, accessibility checks, release artifacts, Pages deploy and post-deploy smoke test.
- [x] Measure browser and computational performance; report software rendering/emulation separately from physical hardware.
- [ ] Publish to GitHub Pages and run its live smoke test. Repository creation was refused for both requested owners.
- [ ] Qualify a printed lamp against a photographed wall target and measured component temperatures. No physical prototype was available.
- [ ] Confirm sustained 60 FPS desktop / 30 FPS mobile on representative physical devices.

## Verification records

The analytic threshold is IoU ≥ 0.95 for feasible ideal-source fixtures. Keep missed, stray, obscured and repaired pixels visible. Report the achieved default-artwork result separately. Optical details are in docs/optics.md and docs/MECHANICAL.md. Use the browser report for frame rate, startup timing, visual regressions and test scope. Complete production qualification requires the outstanding checks above.
