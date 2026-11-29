# Translucent relief insert

The relief editor makes a continuous, removable grayscale sleeve for the side-exit lamp. An image controls the thickness on its inner surface. The smooth outer surface sets the mechanical fit. Use the companion six-window carrier to expose most of the active band. The ordinary patterned housing accepts the same insert and continues to cast its own stencil shadows. Both arrangements reuse the matching central mount, front cap, button and single wall-facing LED.

## Dimensions and assembly

| Default 96 mm round design | Nominal dimension |
| --- | --- |
| Housing wall and bore diameter | 2.0 mm wall, 92.0 mm bore |
| Sleeve outside diameter | 91.3 mm |
| Sleeve thickness range | 0.8–2.0 mm |
| Sleeve height and assembled z range | 30.95 mm, z = 7.00–37.95 mm |
| Active band on the smooth outer surface | z = 9.175–21.856 mm |
| Radial and axial play | 0.35 mm each |
| Overlap of front tabs with outer insert radius | 1.95 mm |

For a rounded square, the side dimension is measured across the flats. The generator erodes the rounded-square bore by the requested clearance and erodes that contour again to form its inner face. The corner radius decreases with each offset until the inner corner becomes sharp. The same table applies to the 96 mm square defaults, with the sampled optical band starting at z = 9.133 mm.

1. In the side-exit design, generate a relief insert and its companion carrier with identical housing, emitter and mount dimensions. Print the cap and wall mount from that same project. For an aperture-plus-relief experiment, keep the ordinary housing.
2. Print the insert upright in translucent material. Put its flat rear end on the bed using the slicer's drop-to-bed operation. The mesh retains assembly coordinates, so the rear end starts above z = 0 in its STL. Match coupon and insert wall toolpaths. Inspect the true extrusion widths and unsupported inward growth before printing.
3. With the electronics unpowered, remove the front cap. Lower the insert into the carrier until the rear ring seats against the internal baffle. The cap tabs capture the opposite ring with axial clearance. Ensure the insert can slide past the rim and the cap can latch. Printed dimensional errors can consume the available clearance.
4. Align asymmetric artwork with the wall coordinates. Positive x points right in the front view, and positive y points up. Round sleeves have free angular play. During prototyping, index both pieces with alignment marks and verify retention under gravity. A square fit limits rotation to the four possible assembly orientations.
5. Check the thermal margin again in this configuration. A continuous insert changes enclosure airflow, reflection and absorbed power. For optical measurements use one current-regulated LED, the actual LED mount/heatsink and a thermally characterized drive setting.

## Optical mapping and material response

For a sampled point `Q = (x, y, z)` on the outer sleeve and the emitter `S = (0, 0, h)`, the corresponding wall coordinates are `(x, y) × h/(h − z)`. The source image is centered on that wall plane, with its longer side spanning twice the design radius. The shorter side preserves its aspect ratio. Bilinear sampling selects a grayscale value and pixels outside the image bounds are white. This mapping makes an ordinary rectangular photo visible only in the portion intercepted by the illuminated wall annulus. Place its important features in that annulus before importing.

For a grayscale sample `g` between black (0) and white (1), the normal thickness is `t = t_min + (1 − g)(t_max − t_min)`. Inversion exchanges the endpoints. The allowed range is 0.4–3.2 mm. Choose endpoints after measuring the printed coupon. Changing measured transmission in the optical model leaves the printable geometry reproducible. With no uploaded image the generator uses a continuous harmonic scalar field. The two capture bands outside the active image smoothly return to the minimum thickness.

Fine sampling chooses an angular count from the fitted perimeter and rounds up to a multiple of eight, bounded at 768 sectors. With a requested 0.4 mm step the 91.3 mm round sleeve uses 720 sectors (0.398 mm per interval) and 33 active axial rings (0.396 mm spacing). The rounded square reaches the sector cap at 768, yielding 0.453 mm mean spacing and about 0.596 mm maximum spacing. Equal angular steps span greater distances near the corners. This sampling distance is independent of image sharpness and printer accuracy.

The unwrapped thickness grid starts at +x and increases counterclockwise. Its top row is nearest the front cap. It records fabricated normal offsets and the cosine of the incoming angle relative to the outer surface normal. Wall illumination also depends on the oblique optical path through the photopolymer or filament, angular source falloff, opaque carrier ribs, internal hardware, and scattering. Directional coupon readings should use the actual filament, layer settings, detector geometry and incidence angles. A ballistic transmission estimate covers direct rays. Print-induced scattering, internal reflections, surface texture and optical blur require physical measurements. [Coupon measurement guide](CALIBRATION_COUPON.md)

## Verification

The mathematical fixtures compare thickness with an analytic linear grayscale gradient in wall space, check source incidence, and compare a uniform round sleeve's volume with the exact polygonal-tube volume. Rounded-square tests measure the signed distance of each inner and outer vertex to the original bore for sharp, small-radius, ordinary and circular-limit corners. A forward shadow test verifies that a ray aimed through a carrier rib is blocked and a ray through its adjacent window reaches the wall.

The default round and rounded-square sleeves each have 38,400 triangles forming one closed, oriented surface. The independent binary STL reader checks opposite directed edges, vertex links, winding and positive signed volume. Independent 0.2 mm midpoint sectioning of the default meshes produced 155 nonempty layers per insert and 185 per carrier, all with closed contours. Midpoint volume was 10.699 cm³ for the round insert and 13.005 cm³ for the rounded-square insert. These measurements cover the digital designs. Fit, angular retention, material transmission and temperature still require printed prototypes.
