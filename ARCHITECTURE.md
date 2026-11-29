# Optical and software architecture

## Coordinates and optical contract

Lengths are millimeters. The wall lies at z = 0. Positive z points out of the wall, +x points right and +y points up in the front view. One LED faces the wall from source S. Its substrate and heatsink sit behind its emitting plane. A target point P on the wall maps to a point on a planar mask at z = h by Q = S + ((Sz − h) / Sz)(P − S). The projected magnification is Sz / (Sz − h). Both faces of a finite-thickness aperture use that mapping. The front cap hides the central footprint. Grazing exterior rays and blocked rays limit the usable field.

A rear-facing annular mask between wall and emitter gives direct coverage of a surrounding annulus. An outward-facing LED with a flat front mask would light the room instead. A reflector would add at least one more surface whose measured scattering, shape and alignment must enter both solvers. The first model therefore uses direct emission. A circular or rounded-square perimeter constrains the grid. A finite area emitter softens edges in proportion to its linear size times the mask-to-wall distance divided by the emitter-to-mask gap.

Pattern functions describe the requested wall opening. The solid generator samples it, applies manufacturability constraints, then emits indexed triangles. Optical verification consumes the resulting geometry. LED state and camera affect presentation. They do not alter printable solids. Separate components retain their identity in exports. Raw STL coordinates use millimeters by project convention. 3MF carries its unit.

## Technology decision record

Package versions below were retrieved from the npm registry's latest distribution tags on 2026-11-29. Release dates are an activity signal. They do not establish contributor diversity, security, or computational correctness. No third-party runtime CAD kernel or JS framework is required by this architecture.

| Area | Alternatives evaluated | Engineering decision |
| --- | --- | --- |
| UI and build | React 19.3.1, Svelte 5.59.2 and Vite 8.4.0 (MIT); TypeScript 7.0.2 (Apache-2.0) | Native modules and native form controls reduce shipped code, avoid hydration and preserve static Pages subpaths. Test tooling runs under Node. Component frameworks would help a larger authoring team but introduce a build chain for each deploy. |
| Interactive rendering | Three 0.187.0 (MIT), Babylon 9.38.0 (Apache-2.0), native WebGL2, Canvas 2D | Prefer a small renderer with CPU optical reference. Three supports WebGPU with WebGL2 fallback, Babylon provides a larger engine and scene graph. WebGPU remains hardware- and browser-dependent. A lit preview must also work without GPU compute. |
| Geometry | Manifold 3.5.5 (Apache-2.0), OpenCascade.js 1.1.1 (LGPL-2.1-only), native indexed ring tessellation | Exploit the restricted printable topology. Build connected grid boundaries explicitly and validate incidences and winding. Manifold is a robust future choice for arbitrary triangle booleans. OCCT supports CAD surfaces and STEP, at the cost of a WASM build and broader modeling surface. Its npm latest tag is dated 2020; separate prerelease/custom builds require explicit qualification. |
| Computation | Module workers, shared-memory WASM, GPU compute | A worker can be cancelled and replaced with no cross-origin isolation requirement. Static Pages does not supply custom COOP/COEP headers. Sharing immutable typed arrays within a result gives display and export the same coordinates. |
| Storage | IndexedDB, JSON files, browser storage | Use a versioned local project with portable JSON for transfer. Import needs structural and computational bounds; imported text must remain data. Device storage may be evicted. |
| Verification | Built-in Node tests, Vitest 5.1.2, fast-check 4.11.0, Playwright 1.65.1, axe integration 4.14.1 | Deterministic fixtures plus seeded sweeps in Node avoid duplicating the runtime in a test transform. Browser matrix and accessibility rules need dedicated tools. Store screenshots and measured reports separately from numerical tolerances. |

Three, Babylon, Manifold, Svelte, Vite, Vitest, fast-check and Playwright had npm releases in October or November 2026. Current licenses refer to top-level packages. Lock all development dependencies, use minimum CI token permissions, audit the installed graph, and publish only allowlisted static assets. Treat arbitrary source evaluation, active SVG, huge rasters, unbounded recursive generators and imported project dimensions as attack surfaces.

[Registry metadata](https://registry.npmjs.org/) · [Three renderer backends](https://threejs.org/docs/pages/WebGPURenderer.html) · [WebGPU availability](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) · [Manifold's topology contract](https://github.com/elalish/manifold) · [OpenCascade.js custom builds](https://ocjs.org/) · [Pages Actions deployment](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
