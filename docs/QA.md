# Verification

## Reproduce the release checks

Use Node 24 and Python 3. A clean install of the locked 86 development packages completed. npm audit reported zero known vulnerabilities on 2026-11-29. Install the development graph with `npm ci --ignore-scripts`, run `npm run check` and `npm run build`, then install browsers with `npx --no-install playwright install --with-deps chromium firefox webkit`. Run `npm run test:browser` for the browser matrix. Without a PLAYWRIGHT_BASE_URL, the test runner serves the production build. To verify a Pages subpath, set the variable to its full URL, including its trailing slash. The offline verifier opens the generated single-file application with network requests disabled.

Run `npm run benchmark` to time the geometry, worker’s viewport-sized four-sample preview, sixteen-sample precision image and binary STL encoding. Each shape gets three consecutive runs. A physical short edge of at most 640 px uses 512² for preview and 768² for precision. Above 640 px these fields use 768² and 1024². Timing is wall time within a Node process. Resident set size includes all allocations held by that process. `scripts/browser-benchmark.js` measures navigation to a ready model and keyboard orbit frame intervals. It accepts the same PLAYWRIGHT_BASE_URL variable.

## Numerical verification

Run the kernel, serialization, geometry, worker, renderer, optical and export checks with `node --test --test-isolation=none tests/*.test.js`. A Python standard-library reader reconstructs facets and oriented edges from binary STL and 3MF and reads GLB chunks. The shipped examples are regenerated from their project files and audited for intersecting faces.

An independent sidewall test slices the binary STL with 16 horizontal planes through the peripheral emission band. At each height it samples 192 outward radial transects. Every transect intersected the uncut sleeve. On the eight-petal pattern, 535 of 3,072 transects cleared the round housing and 431 cleared the rounded-square housing. These counts describe open passages across the physical wall. The optical solver separately accounts for the direction of each ray from the emitter and its passage through both skins.

The analytic aperture fixture achieved 1.000 point-source silhouette IoU. A 257 × 257 fixture tested complete round and square models, including all opaque parts, against a feasible half-annulus beyond the lamp footprint. The side-emission models scored 0.99572 and 0.99659 respectively. The 16-sample finite-area straight-edge test compared visibility with continuous integration and measured mean absolute error 0.01313. These measurements apply to those fixtures. The Manufacturing view computes a separate score for each selected design. [Optical fixtures and scope](optics.md)

## Browser verification

The camera fixture keeps the cap, hardware, wall irradiance and camera fixed while replacing the printed sleeve with a sealed control. A second comparison zeros the wall field and toggles the LED on both models. After subtracting the sealed model's response, the test counts pixels where the open model's red channel brightened by more than 12 of 255 levels. It requires more than 125 such pixels per shape at a normalized 360 px short edge. This isolates source-dependent light at the visible openings from ambient shading and wall illumination. Each browser includes its real CSS viewport size in the `visible-sidewall-cuts.json` attachment.

The previous opening scene, Harmonic bloom at commit `23e7dfb`, produced 119 directly lit opening pixels on the round lamp and 55 on the rounded-square lamp at 1440 × 900. Keeping that renderer and substituting only Radial fan gave 345 and 230. The revised opening camera and surface lighting with Radial fan gave 845 and 878. At 360 × 800 the counts were 873 and 898. At 390 × 844 they were 900 and 914. Front view fits the whole projection for inspection. Perspective prioritizes the rim openings.

The targeted acceptance run passed 14 cases across desktop Chromium, emulated 360 px Chromium and emulated 390 px WebKit. Five cases were skipped by project filters. The Light path dialog and both phone pages fit their viewport without horizontal overflow.

The complete CI matrix covers 360×800, 390×844, 412×915, 844×390, 768×1024 and 1440×900. Mobile input is emulated. User journeys compare actual canvas pixels for LED switching and camera operations, author and re-import artwork, reject bad equations, check saved state, independently decode the downloaded STL, and exercise keyboard, sheet and model controls. The accessibility test records WCAG A/AA findings from axe. Manual screen-reader and physical-device validation remain outstanding.

Browser screenshots use a deterministic pattern and fixed virtual viewports. The eight checked-in optical baselines cover round lit/unlit views, square sectioned models and square side elevations on desktop and mobile at a downsampled width of 256 px. The per-pixel difference threshold is 0.18, with at most 1.5% changed pixels. Independent optical tests enforce the physical silhouette threshold. On renderer or geometry changes, inspect actual screenshots before intentionally replacing baselines. The full-browser HTML report retains successful captures plus failure video, screenshot and trace. [Desktop capture](screenshots/desktop.png) · [Mobile capture](screenshots/mobile.png) · [Round enclosure inspection](screenshots/desktop-sidewall.png) · [Square side elevation](screenshots/mobile-sidewall.png) · [Light path on a phone](screenshots/mobile-light-path.png)

The workflow builds and uploads the Pages artifact after verification. The browser measurements below came from local release verification. Hosted results and the post-deployment illumination test are recorded in the [Pages workflow history](https://github.com/tiltedhome/lumaforge/actions/workflows/pages.yml).

## Measured performance

Node 24.22.3 on Linux x64, Intel Xeon Platinum 8573C. Median wall time of three consecutive kernel pipeline runs per housing using the Radial fan starter. Timings exclude UI, structured-clone delivery, mechanical validation and downloading the bytes. Raw per-run results are in `reports/benchmark.json`.

| Housing | Solid generation | Preview 512² | Precision 768² | Preview 768² | Precision 1024² | STL encoding | STL bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Round | 185.89 ms | 81.68 ms | 315.54 ms | 85.51 ms | 410.68 ms | 21.33 ms | 3,279,484 |
| Square | 163.92 ms | 61.48 ms | 451.72 ms | 82.83 ms | 404.69 ms | 27.00 ms | 3,365,884 |

The earlier Radial fan release at `2af7c3b` used the ANGLE/Vulkan SwiftShader software adapter on a shared CPU. Navigation to an illuminated model took 1.616 s at 1440×900 and 1.523 s at 390×844. During 32 alternating camera-orbit frames, the desktop run measured 13.72 FPS and the mobile emulation measured 11.50 FPS. Their 95th-percentile frame intervals were 150 and 183 ms respectively. Chromium reported 10.0 and 10.0 MB of JS heap. Physical desktop and mobile GPU performance still needs measurement against the 60/30 FPS targets. Raw observations are in `reports/browser-performance.json`.

## Published release identity

The Pages build assigns the browser application a SHA-256 fingerprint of its sorted HTML, module, stylesheet and image paths and bytes. Both the lamp studio and relief editor keep stable entry URLs. Each built HTML document loads assets under `./releases/<fingerprint>/`. Relative module imports and nested worker URLs inherit the same fingerprint. An old HTML document whose versioned module has expired retries the document URL once with a fresh query. Browser history, downloads and project storage continue to use the project origin. Open a project JSON to reproduce a saved design.

Select **GitHub Actions** as the repository's Pages source to publish the verified artifact. GitHub's branch publisher also serves the repository root when Pages is configured for a legacy branch source. That mode serves source modules at stable URLs and may cache an older release for its 600-second freshness interval. The deployed workflow compares the public HTML and every runtime asset byte-for-byte with the checkout, recognizes either publisher, and retries stale responses for up to eleven minutes. Its output identifies the active publisher and fingerprint. To rerun the same check against a URL from the matching checkout, use `node scripts/verify-publication.js https://tiltedhome.github.io/lumaforge/`.

## Aperture detail, edge relief and band height

The browser fixture downloads four binary housing STLs from the same Radial fan project. An independent reader sums the signed tetrahedra and checks the actual top surface. Standard used 39,024 facets and Refined used 124,208 with the same 42 mm top. Enabling edge relief removed 43.65 mm³ of material from the refined shell. Making its band taller raised the top surface to 50 mm. The journey also checks that the temporary Flower of life example produces illuminated wall pixels and leaves the edited project's settings intact. Desktop Chromium and emulated Chromium and WebKit phones passed the download and reload checks.

## Grayscale sleeve inspection

Chromium showed the contour-study sleeve at 1440 × 900 and 390 × 844 without horizontal overflow. At the default 50% normal-incidence transmission per millimeter, the 192 × 192 direct wall field had a relative peak of 0.0190. At 10% it fell to 0.00395 on both screen sizes. The display kept the same exposure. This verifies the direction of attenuation in the model. Real filament requires a measured transmission coupon. [Unwrapped thickness map](screenshots/relief-map.png) · [Direct wall light](screenshots/relief-wall.png) · [Phone mesh inspection](screenshots/relief-mobile.png)
