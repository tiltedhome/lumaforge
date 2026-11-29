# Direct-emission optical model

The wall is z = 0 mm. Positive z points out of the wall. A single planar emitter at S faces toward negative z. The heat spreader and electronics occupy explicitly modeled positions. One direct optical path avoids reflector losses and unknown commercial reflector profiles. Light reflected or scattered by plastic is outside this model.

A wall point P corresponds to R(t) = S + t(P − S). For a horizontal aperture plane at height z, t = (S.z − z)/S.z. A taper with the same t-dependent scale on both faces preserves a ray bundle through its entire thickness. At S.z = 32 mm and z = 24 mm, a point on the mask projects with 4× linear magnification.

For verification the solver projects every triangle of each printable and hardware mesh from an emitter sample onto the wall. A triangle overlapping the pixel center obstructs that ray. Triangles crossing the source or wall plane are clipped before perspective division. This equivalence to segment–triangle intersection assumes opaque, two-sided facets, no refraction, and a planar wall. An independent segment–triangle implementation in the tests verifies shadows when facets cross the source plane.

The specified beam angle is the full width at half maximum. Emission follows cos(theta)^m, where m = log(0.5)/log(cos(beamAngle/2)). Irradiance includes a wall incidence cosine and inverse-square distance attenuation. Values are relative to an unobstructed on-axis pixel at the nominal emitter height, with a dimensionless brightness multiplier. Rendering exposure and wall color are display transforms. No calibrated lumen output, absolute lux, or thermal conclusion follows from this model.

The interactive preview uses a 2 × 2 quadrature of a uniformly emitting square die at 384 × 384 wall samples. Precision publishes that preview immediately when cached, then refines to a 4 × 4 quadrature at 512 × 512. Each result uses an independent, complete sample grid. A one-sample solver request uses the die center for ideal-source validation. Geometry remains identical between modes. Pixel-center sampling and finite quadrature introduce spatial aliasing and banding near small apertures. The finite-source regression compares visibility to an independently integrated rectangular source across a straight edge.

## Default lamp operating envelope

At z = 32 mm, a ray reaching 64 mm wall radius leaves the die 63.4 degrees off axis. At 140.8 mm the angle is 77.2 degrees. For the 120-degree beam setting, unobstructed irradiance at those points is respectively 4.00% and 0.241% of on-axis irradiance. The 16.6× variation across the annulus makes the edges of large images much dimmer. Calibration should measure the actual LED package at these high emission angles, where its lens, substrate lip and encapsulant geometry matter most.

The nominal 1.6 mm effective emitter projects a 4.8 mm full-width edge transition through the upper mask plane (1.6 × 24 / 8), and 3.52 mm through the lower plane (1.6 × 22 / 10). Thin strokes approach this resolution limit even when their printed boundaries are dimensionally accurate. Scene exposure controls brighten the simulated wall. They do not increase physical output.

## Fixture results

Measured on a 257 × 257 wall field spanning ±180 mm with one emitter sample. A physically feasible half-annulus extends from 64 to 140.8 mm in the round housing. The rounded-square variant uses concentric rounded-square boundaries at the same half-widths. Both include all printed parts and all electronic occluders. The analysis excludes the opaque central housing footprint, which contains zero desired pixels in each fixture. All other raster samples count, including aperture edges. Round silhouette IoU is 0.98770. Square silhouette IoU is 0.99528.

A separate 173 × 173 analytic rectangular aperture measured point-source IoU 1.000. For a 4 mm square emitting area with 16 samples, visibility MAE in the center strip was 0.01313 against exact continuous edge integration. These controlled measurements evaluate the solver. Detailed artwork can lose substantially more coverage to the aperture grid, structural bridges, central mount and source blur. Run `node tests/optics.test.js` to reproduce the fixture measurements.

## Manufacturing map

The map compares wall pixels with the desired field. A transmitted pixel receives at least half of the sampled source area. Stray pixels meet that threshold outside the requested pattern. Missed pixels fall below it inside the pattern. The map labels desired regions hidden by the housing separately. For misses within the nominal point-source footprint of a cell filled during structural repair, the map shows a stencil-bridge label. The bridge label locates the overlap with a physical repair. Other hardware may obstruct some of the same paths. The reported visible IoU counts each missed pixel once.

The shipping eight-petal artwork can be regenerated with `node scripts/optical-report.js`. The script captures both housing shapes directly from the production worker and writes the desired, achieved, missed, stray, bridge-overlap and hidden counts to `reports/default-optics.json`. The round point-source, interactive and precision scores were 0.71140, 0.67019 and 0.69611 respectively. The rounded-square scores were 0.70897, 0.67607 and 0.69829. The two finite-source modes use different wall resolutions and quadrature grids. Their scores are independent estimates.
