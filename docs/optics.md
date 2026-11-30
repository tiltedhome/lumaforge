# Direct-emission optical model

The wall is z = 0 mm. Positive z points out of the wall. A single planar emitter at S faces toward negative z. The heat spreader and electronics occupy explicitly modeled positions. One direct optical path avoids reflector losses and unknown commercial reflector profiles. Light reflected or scattered by plastic is outside this model.

## Mapping the wall to the sleeve

The default design uses openings in the perimeter sidewall and carries a solid rear deck. For a target at wall radius r and azimuth θ, let R(θ) be the distance to the outer sidewall along the same azimuth. For a circular housing R is constant. The rounded-square housing uses its rounded-square boundary in place of the circle. On the line S + t(P − S), the outer-surface intersection occurs at t = R(θ)/r and height h = Sz × (1 − R(θ)/r). The inner-surface intersection substitutes its smaller perimeter radius. Connecting corresponding inner and outer boundaries makes a directional channel through the full thickness. Geometric occlusion is reevaluated after stencil repairs and after hardware is installed in the model.

Version 1 projects preserve their rear annular stencil on import. That configuration uses the horizontal-plane formula t = (Sz − h)/Sz, giving 4× magnification at Sz = 32 mm and h = 24 mm.

For verification the solver projects every triangle of each printable and hardware mesh from an emitter sample onto the wall. A triangle overlapping the pixel center obstructs that ray. Triangles crossing the source or wall plane are clipped before perspective division. This equivalence to segment–triangle intersection assumes opaque, two-sided facets, no refraction, and a planar wall. An independent segment–triangle implementation in the tests verifies shadows when facets cross the source plane.

The specified beam angle is the full width at half maximum. Emission follows cos(theta)^m, where m = log(0.5)/log(cos(beamAngle/2)). Irradiance includes a wall incidence cosine and inverse-square distance attenuation. Values are relative to an unobstructed on-axis pixel at the nominal emitter height, with a dimensionless brightness multiplier. Rendering exposure and wall color are display transforms. No calibrated lumen output, absolute lux, or thermal conclusion follows from this model.

The interactive preview uses a 2 × 2 quadrature of a uniformly emitting square die at 512 × 512 or 768 × 768 wall samples. Precision publishes that preview immediately when cached, then refines to a 4 × 4 quadrature at 768 × 768 or 1024 × 1024. The higher tier uses a viewport short edge above 640 device pixels at generation time, with device pixel ratio capped at two. Each result uses an independent, complete sample grid. A one-sample solver request uses the die center for ideal-source validation. Geometry remains identical between modes. Pixel-center sampling and finite quadrature introduce spatial aliasing and banding near small apertures. The finite-source regression compares visibility to an independently integrated rectangular source across a straight edge.

## Default lamp operating envelope

At z = 32 mm, a ray reaching 64 mm wall radius leaves the die 63.4 degrees off axis. At 144 mm the angle is 77.5 degrees. For the 120-degree beam setting, unobstructed irradiance at those points is 4.00% and 0.221% of on-axis irradiance respectively. The range spans an 18.1× variation in brightness even before clipping by the housing. Calibrate the actual LED package at high emission angles, where its encapsulant, substrate lip and primary lens affect the measured profile.

The round sleeve's nominal outer radius is 48 mm and its inner radius is 46 mm. Wall targets between radii 64 and 144 mm intersect the outer sleeve between z = 8 and 21.33 mm. Local radial magnification changes with distance. At a fixed azimuth, dr/dh = r²/(Sz R). One millimeter of axial displacement at the outer slot corresponds to 2.67 mm on the inner part of this wall band and 13.50 mm on the outer part. Print layer placement and narrow webs therefore have a pronounced effect on artwork far from the lamp.

A finite lateral emitter offset translates the projected image of an individual edge by the offset times (1 − r/R). A 1.6 mm square die gives approximately 0.53–3.20 mm of full transition across an axis-aligned edge on the outer sleeve, and 0.63–3.41 mm for the inner face. Diagonal edges sample the projected width of the square source along their normal. The solver accounts for clipping by both faces and neighboring apertures. Display exposure adjusts the rendered brightness.

## Printable detail at a given wall distance

The detail guide measures distance from the center of the lamp on the mounting wall, along the positive X axis. On a rounded square this axis crosses the middle of a flat side. A separate diagonal reach gives the distance to the farthest rounded corner. The nominal band gives the extent of permitted stencil placement. Actual artwork coverage, obstruction and brightness come from the forward solver.

For a stroke near wall radius r, let Ri be the inner sleeve radius and S the emitter height. A small axial change in a sidewall slot moves the projection radially by r²/(S Ri) per millimeter. A tangential change moves the projection by r/Ri per millimeter. These local slopes on the inner surface give the larger magnification of the two skins. For the planar rear stencil, both axes use S/(S − h) on the source-facing mask plane. The full width of the axis-aligned square-die edge transition is the effective emitting width times (tangential magnification − 1).

The guide budgets two nominal extrusion widths for an in-plane feature, or two layers for a feature running along the build axis, and enforces the chosen minimum feature width. When the generated mesh is available, it also budgets two radial rows or two angular sectors at the requested position. The projected stroke estimate is the larger of the physical-feature budget and the mesh-sampling budget, plus one full penumbra width. This conservative design target allows a printable stroke core and a complete transition across each edge. Interference, overhang collapse, line-width calibration and a measured contrast threshold require a sliced part and a bench test.

For the 96 mm round housing, 0.4 mm nozzle, 0.2 mm layers, 0.9 mm minimum feature and 1.6 mm source, the default sleeve spans 64–144 mm on the wall. The same-width rounded square reaches 190.0 mm on its diagonal. Its +X-axis results match the round case. The following calculated widths use the default 26 radial rows and 336 sectors.

| Wall radius | Radial stroke guide | Tangential stroke guide | Full edge spread | Unobstructed irradiance relative to axis |
| --- | --- | --- | --- | --- |
| 64 mm | 6.78 mm | 3.02 mm | 0.63 mm | 4.00% |
| 100 mm | 8.03 mm | 5.62 mm | 1.88 mm | 0.863% |
| 144 mm | 16.09 mm | 8.79 mm | 3.41 mm | 0.221% |

For the same lamp and print settings, a throw setting of 2× extends the main-axis band to 96 mm, where the radial and tangential stroke guides are 7.37 and 5.33 mm. At 6×, the band extends to 288 mm, and those estimates become 59.13 and 19.19 mm. Unobstructed irradiance at 288 mm is 0.0149% of the axial reference. These values quantify the resolution and brightness cost of the larger footprint.

## Fixture results

Measured on a 257 × 257 wall field spanning ±180 mm with one emitter sample. A physically feasible half-annulus extends from 64 to 144 mm in the round housing. The rounded-square variant uses concentric rounded-square boundaries at the same half-widths. Both include all printed parts and all electronic occluders. The analysis excludes the opaque central housing footprint, which contains zero desired pixels in each fixture. All other raster samples count, including aperture edges. Round silhouette IoU is 0.99572. Square silhouette IoU is 0.99659.

The light path was checked by adding two independent test stops to the canonical assembly. Wrapping the sidewall with an opaque band extinguished every wall sample across the 360 × 360 mm test field, including all samples directly behind the mount. Adding a disk solely behind the rear deck changed zero pixels. The checks passed at one and 16 source samples, on both the half-annulus fixtures and the eight-petal artwork, for both housing shapes. The band and disk are test fixtures and are excluded from exported solids.

A separate Möller–Trumbore segment reader sampled 48 transmitted rays per housing and target. Every ray cleared the manufactured openings and intersected the sleeve of an otherwise identical uncut copy. As a positive control, the same experiment with the version 1 rear stencil kept the visible projection intact under the sleeve cover and extinguished it under the rear disk. The checks address direct light through the ideal CAD assembly. Physical gaps, layer translucency, wall reflections and cable routing require prototype measurements.

An analytic rectangular aperture at 173 × 173 measured point-source IoU 1.000. For a 4 mm square emitting area with 16 samples, visibility MAE in the center strip was 0.01313 against exact continuous edge integration. A separate thick sidewall edge at x = 5 and 6 mm measured MAE 0.04463 and maximum absolute error 0.11343 among partial-transmission pixels against independent area integration for a 1.6 mm die. Run `node tests/optics.test.js` to reproduce these fixtures. Fine penumbrae can show quantization at 16 samples.

## Manufacturing map

The map compares wall pixels with the desired field. A transmitted pixel receives at least half of the sampled source area. Stray pixels meet that threshold outside the requested pattern. Missed pixels fall below it inside the pattern. The map labels desired regions hidden by the housing separately. For misses within the nominal point-source footprint of a cell filled during structural repair, the map shows a stencil-bridge label. The bridge label locates the overlap with a physical repair. Other hardware may obstruct some of the same paths. The reported visible IoU counts each missed pixel once.

The shipping eight-petal artwork can be regenerated with `node scripts/optical-report.js`. The script captures both housing shapes directly from the production worker and writes the desired, achieved, missed, stray, bridge-overlap and hidden counts to `reports/default-optics.json`. With post-fit web strengthening enabled, the round point-source, interactive and precision scores were 0.80731, 0.78159 and 0.80141 respectively. The rounded-square scores were 0.75932, 0.73374 and 0.75839. The same command writes side/rear cover counts and independent ray-hit results to `reports/sidewall-paths.json`. The two finite-source modes use different wall resolutions and quadrature grids. Their scores are independent estimates.

## Grayscale wall preview

The relief solver traces the assembled sleeve, open-window carrier and opaque reference hardware in their shared millimeter coordinates. It integrates the path inside the closed relief mesh for each ray. Projected triangles contribute signed entry and exit distances with perspective-correct depth interpolation. Shared triangle edges use a half-open coverage rule. Summing distances gives the total polymer chord, including oblique passages. The sleeve is exported from the same indexed triangles.

For a measured directional transmission of T per millimeter, the ideal direct fraction through a chord of length L millimeters is T raised to the power L. The solver multiplies this fraction by the geometric irradiance for each unblocked emitter sample and averages the results. It assumes a uniform attenuating material and straight rays. Air gaps, scattering by infill and layers, surface refraction and reflections can reduce contrast or add stray light. The display cannot predict those effects from a filament color or nozzle diameter. To estimate T, use the clear and dark references on the coupon and measure at the intended wall distance and incidence angle. Check more than one thickness; if estimates disagree, the material does not follow this simple model over that range.

Unit fixtures compare the computed attenuation with the exact chord through 0.4, 1 and 2.4 mm plates across the image, including shared edges. A vertical plate extends above the source to exercise near-plane clipping. Another fixture installs constant 0.4 mm and 2 mm round sleeves in the six-window carrier and checks the transmitted rays against independent cylinder chords with an absolute transmission tolerance of 0.001. These tests verify the calculation. A printed coupon and projected image are needed to characterize the real filament.

## Inspecting a light path

Open **Light path** in Projection to inspect a vertical section through the emitting point. The mounting wall appears upright at the left and the positive depth axis points into the room. Printed components and hardware are sliced from their indexed triangles. The opening inset magnifies the same section and rays fourfold. The scale bar applies to the full section.

**Auto section** uses the computed transmission field to choose a radial plane. The angle slider lets you inspect any azimuth independently. Within that plane, each triangle intersection is a line segment. Projecting the segment from the die center gives a blocked interval on the wall. The diagram chooses up to twelve representative rays within the remaining open intervals and checks their paths against the section before drawing them. A dashed blocked ray terminates at its first physical intersection. Disabling the emitter removes both types of ray. A fully opaque section can show zero transmitted paths even when a different azimuth is illuminated.

The diagram describes center-source geometry. Ray count and line color are display conventions. Use Projection and Manufacturing for finite-source intensity and silhouette coverage. The section regression tests check its rays against an independent three-dimensional triangle intersection on both shapes and both exit modes, including a deliberately inconsistent all-bright input field over a sealed housing.

## Flower of life edge measurements

The shared Flower of life project has a 52 mm housing depth, a 40 mm emitter height, a 1.6 mm effective die, a refined 64-row × 672-sector sidewall, and interior edge relief. The standard 44 mm housing and 32 mm emitter use 26 rows × 336 sectors. The taller sleeve gives the same target band more physical height for the cut.

The following comparisons use a fixed 384 × 384 wall raster, the same 0.9 mm web constraint, and independent mathematical circles on a triangular lattice. The round field spans ±167.04 mm and the square field ±213.12 mm. Visible-wall scores count every visible pixel in the field. Reachable-band scores restrict the comparison to the annulus permitted by the sleeve, using the rounded-square annulus for that housing. Thresholded finite-source scores use at least half of the 16 emitter samples.

| Housing and settings | Point, visible wall | Point, reachable band | Finite source, visible wall | Finite source, reachable band |
| --- | ---: | ---: | ---: | ---: |
| Round, standard | 0.5037 | 0.7244 | 0.5086 | 0.7289 |
| Round, taller and refined | 0.5273 | 0.7598 | 0.5311 | 0.7626 |
| Square, standard | 0.5692 | 0.7448 | 0.5739 | 0.7496 |
| Square, taller and refined | 0.5862 | 0.7692 | 0.5883 | 0.7708 |

An isolated circular aperture separates mesh faceting from the emitter and the screen. The test projects the outer throat's actual facet edges onto a 19.7 mm radius circle centered at (101, 7) mm on the wall. The standard contour has 68 edges and 0.07186 mm length-weighted RMS radial error. The refined contour has 136 edges and 0.02264 mm RMS error. The Flower pattern also contains structural bridges. In the taller example the narrowest sampled webs measure 0.902 mm round and 0.901 mm square. Some opening tips taper below 0.06 mm and may close in a physical print.

Enlarging the interior mouths while keeping the 0.8 mm outer land preserved the point-source image on both taller housings at 384 × 384 across ±160 mm. The 16-sample integrated irradiance increased by 0.238% round and 0.256% square compared with the same meshes with relief disabled. The finite die still spreads the projected edges. On the taller round example, transmission error averaged 0.0784 at four samples and 0.0262 at 16 samples across partially illuminated pixels, relative to an 8 × 8 emitter-sample reference on the same wall grid. A higher-resolution preview can render this transition more smoothly without changing the printable throat.

Run `node tests/flower-optics.test.js` for the controlled contour, quadrature, exact point-source preservation and taller-chamber regression fixtures.
