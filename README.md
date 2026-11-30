# LumaForge

LumaForge is a browser-local design studio for a wall-mounted, single-emitter projection lamp. New lamps open on Radial fan. Eight broad light fans leave through windows in the perimeter sleeve and land on the mounting wall. Choose a pattern, inspect its prediction on the wall, configure a round or rounded-square housing, and export printable parts. The optical solver casts shadows from the same indexed triangles used for STL and 3MF export.

![LumaForge optical workspace](docs/screenshots/desktop.png)

## Open the studio

Open the [live studio](https://tiltedhome.github.io/lumaforge/) in a phone, tablet or desktop browser. On a phone, tap **Adjust** to open the bottom sheet and pinch the viewport to zoom. On desktop, the inspector stays beside the viewport.

The web distribution serves `index.html` at its root. For a local preview, serve the repository with `python3 -m http.server 3000` and open it on that computer at `http://localhost:3000/`. A separate single-file edition, `lumaforge-offline.html`, is available for desktop use without a server. The static site supports repository subpaths. The application has no runtime package downloads, backend, accounts or external compute.

1. Start in **Projection**. Tap the center button or **LED on** to switch the source. Drag to orbit, scroll or pinch to zoom, and Shift-drag or use two fingers to pan. The camera controls include a front view and reset.
2. Open **Pattern library**. Choose **Stencil lettering**, **Polar equation** or **Vector emblem** to enter text, an equation or artwork. Apply the editor, then use the Pattern view to inspect the requested wall mask. Advanced controls include recursive Boolean layers. **Animate** rotates the target preview while preserving the printable design.
3. Open **Housing** in the inspector for the perimeter, dimensions and hardware. In **Light**, choose **Light exits → Sidewall**, then **Inspect sidewall** for an edge-on view of the printable part. On mobile, **Adjust** opens the inspector over the viewport.
4. Switch to **Model** for wireframe, section, transparency and exploded views. On desktop the comparison button places the model beside the projection. Switch to **Manufacturing** for geometric checks, support estimates and a map of optical misses.
5. Use **Export design** for individual binary STLs, an assembled STL, millimeter 3MF, GLB, the assembly ZIP, target SVG or PNG, wall irradiance SVG or PNG, and editable JSON. Print parts separately. Use the 3MF for explicit units and part identity.

Choose **Moon phases** in the pattern library for a clockwise lunar cycle. Its [standalone example](https://tiltedhome.github.io/lumaforge/?example=moon-phases) opens in front view.

Under **Housing → Sidewall pattern**, choose **Refined** to sample curved cuts more densely in the exported mesh. **Relieve aperture edges** opens the interior of each cut where the surrounding web has room, leaving a printable outer lip. **Make pattern band taller** increases the housing depth and LED height together so the housing has more axial room for the same wall coverage. [Try the taller, refined Flower of life](https://tiltedhome.github.io/lumaforge/?example=flower)

**Grayscale relief** opens a separate designer for a removable, variable-thickness sidewall sleeve and its windowed carrier. Import a grayscale image or try the procedural example. Compare the printable thickness map with the estimated direct light on the wall, then download the sleeve and carrier. Measure transmission for the chosen filament using the [0.4 mm calibration coupon](examples/calibration-coupon-0.4mm.stl) and [measurement guide](docs/CALIBRATION_COUPON.md). [Open the relief designer](https://tiltedhome.github.io/lumaforge/relief.html)

**Projection reach** adjusts the physical opening heights. On the default round lamp the outer radius can go from 96 to 288 mm. A 0.4 mm nozzle can produce thin perimeters. At 100 mm radius, the default opaque-stencil design has conservative stroke estimates of 5.62 mm tangentially and 8.03 mm radially. Source size, the angle to the wall and the sampled sleeve geometry all affect the result. [Detail estimates and assumptions](docs/optics.md)

Open **Light path** below the Projection viewport to see a section through the actual lamp. The diagram traces rays from the LED through the housing to the wall. In a saved rear-exit design, **Use sidewall openings** rebuilds the lamp and **Undo** restores it. The [Radial fan example](https://tiltedhome.github.io/lumaforge/?example=radial-fan) opens separately from the saved project. Its [light-path section](https://tiltedhome.github.io/lumaforge/?example=radial-fan&inspect=path) opens directly.

Projects autosave on this device. **Project → Download project** creates a portable copy containing artwork pixels and all design parameters. **Open project** restores it. The library can save named local presets and explore seeded variations.

## Physical model

| Design envelope | Opening settings |
| --- | --- |
| Housing | 96 mm diameter, 44 mm front depth, 2 mm nominal wall |
| Source | One 3.5 × 3.5 mm LED package, 1.6 mm effective square emitting area |
| Light | 2700 K display setting, 120° full-width half-maximum beam |
| Emitter position | 32 mm in front of the wall, facing the wall |
| Optical openings | Ray-aligned channels through the perimeter sleeve, with a solid rear light shield |
| Thermal carrier | 16 mm metal-core substrate and custom 23 × 5 mm metal heatsink envelope |
| Controls | Central momentary button, two custom 10 × 15 mm PCB envelopes for a PWM-capable constant-current driver and an ESP32-S3 controller |
| Mounting | Detachable post, two flange slots, configurable cable exit and front-accessible removable cap |

The LED faces the wall from inside the cap. Its oblique rays pass through slots in the sides and continue to the wall beyond the housing. The rear shield intercepts direct backward rays. A slot closer to the emitting plane sends its light farther out across the wall. The physical center and hardware consume part of the field. Stencil bridges and manufacturing resolution remove more. Wall illumination includes angular emission, incidence, inverse-square falloff, hardware blockage and finite-source blur. Display exposure is adjustable. Exported irradiance PNGs normalize the peak for inspection.

The modeled dimensions are starting envelopes. USB-C power input, board retention, cable strain relief, safe current regulation, actual heatsink performance and appropriate wall anchors require hardware-specific engineering. The 3 W class designation is not a tested continuous operating point. Test retention, heat, projected sharpness and brightness on a physical prototype before installation. See the [mechanical drawings and dimensions](docs/MECHANICAL.md) and [assembly procedure](docs/ASSEMBLY.md).

## Development and deployment

Use Node 24 and Python 3. Run the following from the checkout.

```sh
npm ci --ignore-scripts
npm run check
npm run benchmark
npm run build
npx --no-install playwright install --with-deps chromium firefox webkit
npm run test:browser
```

The production output is `dist/`. The Pages workflow verifies the build, retains test reports and sample models, uploads the static artifact, deploys from main and runs a live illumination smoke test. Select **GitHub Actions** as the repository's Pages source. The public [source repository](https://github.com/tiltedhome/lumaforge) contains the project history. The [Pages workflow](https://github.com/tiltedhome/lumaforge/actions/workflows/pages.yml) reports the deployment URL and live smoke-test result after successful publication.

## Evidence and limitations

- The closed-mesh checks cover finite coordinates, winding, connected solids, vertex/edge topology and independent file re-import. The sample audit also checks intersecting triangles and coplanar overlaps. Printer calibration, overhang screening and nominal thickness checks do not prove every imported design will print successfully. [Examples and printable parts](examples/README.md)
- Ideal point-source tests use analytic target shapes, and finite-source edge error is measured separately. Manufactured artwork has its own reported IoU, lost pixels, stray pixels and obscured targets. [Mathematics and optical measurements](docs/optics.md)
- Indexed browser geometry, native WebGL2, a software fallback, cancellable module workers and IndexedDB keep the studio self-contained. Rendering requests frames when the camera or design changes. [Architecture and dependency research](ARCHITECTURE.md) · [Viewport and controls](docs/viewer.md)
- Fifteen presets cover the twelve requested families and an equation editor. Imported SVG is reconstructed from allowed geometry and properties. Text, equations, image dimensions, layers and recursion are bounded. [Pattern authoring](docs/PATTERNS.md)
- Production review still needs physical-device performance, calibrated LED photometry, hardware thermal validation and a printed fit test. The studio uses relative illumination, bounded contour fitting and a direct-emission mask. General-purpose CAD Boolean editing, photorealistic multi-bounce reflection, STEP, PCB fabrication files and firmware are outside this implementation.

## Verification records

In simulated cover tests on both housing shapes, covering the patterned sidewall extinguished every sampled illuminated wall pixel. Covering the back changed zero wall samples. The tests included the mounting bore and a finite-area emitter. The round and rounded-square point-source half-annulus fixtures achieved 0.99572 and 0.99659 silhouette IoU. The round Radial fan starter scored 0.985 with 16 emitter samples. The earlier Harmonic bloom design scored 0.801 for round and 0.758 for square in precision mode. Inspect a project’s own diagnostic map before printing. A real print’s seams, material transmissivity and surface reflections require prototype measurements.

The offline edition has also been exercised from a single local file with HTTP requests blocked. [Offline verification](docs/OFFLINE.md) · [Browser and performance measurements](docs/QA.md) · [Release checklist](IMPLEMENTATION_PLAN.md)
