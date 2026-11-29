# Verification

## Reproduce the release checks

Use Node 24 and Python 3. A clean install of the locked 86 development packages completed. npm audit reported zero known vulnerabilities on 2026-11-29. Install the development graph with `npm ci --ignore-scripts`, run `npm run check` and `npm run build`, then install browsers with `npx --no-install playwright install --with-deps chromium firefox webkit`. Run `npm run test:browser` for the browser matrix. Without a PLAYWRIGHT_BASE_URL, the test runner serves the production build. To verify a Pages subpath, set the variable to its full URL, including its trailing slash. The offline verifier opens the generated single-file application with network requests disabled.

Run `npm run benchmark` to time the geometry, 384² four-sample preview, 512² sixteen-sample precision image, and binary STL encoding. Each shape gets three consecutive runs. Timing is wall time within a Node process. Resident set size includes all allocations held by that process. `scripts/browser-benchmark.js` measures navigation to a ready model and keyboard orbit frame intervals. It accepts the same PLAYWRIGHT_BASE_URL variable.

## Numerical verification

The test run on 2026-11-29 passed 46 kernel, serialization, geometry, worker, renderer, optical and export assertions/test cases. Reproduce the individually named results with `node --test --test-isolation=none tests/*.test.js`. A Python standard-library reader reconstructs facets and oriented edges from binary STL and 3MF and reads GLB chunks. The shipped examples are regenerated from their project files and audited for intersecting faces.

The analytic aperture fixture achieved 1.000 point-source silhouette IoU. A 257 × 257 fixture tested complete round and square models, including all opaque parts, against a feasible half-annulus beyond the lamp footprint. Both exceeded 0.95. The 16-sample finite-area straight-edge test compared visibility with continuous integration and measured mean absolute error 0.01313. These measurements apply to those fixtures. The Manufacturing view computes a separate score for each selected design. [Optical fixtures and scope](optics.md)

## Browser verification

The local HTTP build ran in Chromium 159.0.8154.6, Firefox 159.0 and WebKit 27.2 on Linux. Across eight browser/viewport configurations, 50 applicable cases passed after corrections. The initial matrix yielded 47 passes and three failures. Two mobile accessibility failures shared an accessible-name mismatch, and a sheet test needed an exact label match for housing width. All three passed on correction. The 24 remaining combinations were outside the declared scope of desktop, touch or screenshot fixtures. The release evidence includes each case and its original and latest outcomes in `reports/browser-verification.json`. The responsive matrix covers 360×800, 390×844, 412×915, 844×390, 768×1024 and 1440×900. Mobile input is emulated. User journeys compare actual canvas pixels for LED switching and camera operations, author and re-import artwork, reject bad equations, check saved state, independently decode the downloaded STL, and exercise keyboard, sheet and model controls. The accessibility test records WCAG A/AA findings from axe. Manual screen-reader and physical-device validation remain outstanding.

Browser screenshots use a deterministic pattern and fixed virtual viewports. The six checked-in optical baselines cover round lit/unlit and square sectioned models on desktop and mobile at a downsampled width of 256 px. The per-pixel difference threshold is 0.18, with at most 1.5% changed pixels. Independent optical tests enforce the physical silhouette threshold. On renderer or geometry changes, inspect actual screenshots before intentionally replacing baselines. The full-browser HTML report retains successful captures plus failure video, screenshot and trace. [Desktop capture](screenshots/desktop.png) · [Mobile capture](screenshots/mobile.png)

The workflow builds and uploads the Pages artifact after verification. The browser measurements below came from local release verification. Hosted results and the post-deployment illumination test are recorded in the [Pages workflow history](https://github.com/tiltedhome/lumaforge/actions/workflows/pages.yml).

## Measured performance

Node 24.22.3 on Linux x64, Intel Xeon Platinum 8573C. Median wall time of three consecutive kernel pipeline runs per housing using the default Harmonic bloom field. Timings exclude UI, structured-clone delivery, mechanical validation and downloading the bytes. Raw per-run results are in `reports/benchmark.json`.

| Housing | Solid generation | Interactive irradiance | Precision irradiance | STL encoding | STL bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Round | 155.52 ms | 51.54 ms | 183.02 ms | 17.96 ms | 2,224,484 |
| Square | 112.73 ms | 30.29 ms | 147.69 ms | 13.63 ms | 2,244,084 |

Chromium WebGL2 reported ANGLE/Vulkan SwiftShader, a software graphics adapter. With a fresh browser context per viewport, measured startup to an illuminated scene was 1.143 s at 1440×900 and 0.676 s at 390×844. The 32-frame alternating-orbit benchmark measured 20.21 and 18.64 FPS respectively. Reported JS heap sizes were 11.9 MB and 10.0 MB. The 95th-percentile frame intervals were 100 ms and 133 ms. Neither emulation run met the 60/30 FPS design targets. Physical desktop and mobile GPU performance needs measurement. The release includes the adapter string and unrounded observations in `reports/browser-performance.json`.
