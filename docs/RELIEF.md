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

For a sampled point `Q = (x, y, z)` on the outer sleeve and the emitter `S = (0, 0, h)`, the corresponding wall coordinates are `(x, y) × h/(h − z)`. Both artwork placements use bilinear sampling in this wall plane.

**Upper photo panel** preserves the entire upright photo inside the one carrier window centered at +y, between the ribs at 60° and 120°. Pixels beyond the photo receive the maximum sleeve thickness, including when the image is inverted. The measured transmission of that thickness determines how dark the surround appears. For the default round lamp with a 1.6 mm emitter, a square image occupies 64.4 × 64.4 mm centered 102.1 mm above the lamp axis. A 2:1 image occupies 84.8 × 42.4 mm centered 110.2 mm above the axis.

The solver keeps the lower edge above the projected baffle, electronics and inner annulus. It insets these limits by `max(2 mm, 3 × minimum feature) + 2 × emitter width`. The clear half-angle is 30° reduced by the angular allowance for the carrier half-rib, tessellation and source width. For trial width `w` and image aspect `a`, the rectangle height is `w/a`. Its bottom edge is the larger of the inner limit and `w / (2 tan(clear half-angle))`. Bisection finds the widest rectangle whose upper corners fall inside the inset outer circle or rounded square. The complete rectangle remains upright and aspect-preserving. Registered artwork quality still depends on mesh spacing, source penumbra and printed material response.

**Wall placement** centers artwork at the lamp axis, with its longer side spanning twice the design radius. The shorter side preserves its aspect ratio. Pixels outside the image bounds are white before inversion. The illuminated annulus intersects only part of the centered artwork. Projects saved without a placement value retain this mapping.

For a grayscale sample `g` between black (0) and white (1), the normal thickness is `t = t_min + (1 − g)(t_max − t_min)`. Inversion exchanges the endpoints. The allowed range is 0.4–3.2 mm. Choose endpoints after measuring the printed coupon. Changing measured transmission in the optical model leaves the printable geometry reproducible. With no uploaded image the generator uses a continuous harmonic scalar field. The two capture bands outside the active image smoothly return to the minimum thickness.

Fine sampling chooses an angular count from the fitted perimeter and rounds up to a multiple of eight, bounded at 768 sectors. With a requested 0.4 mm step the 91.3 mm round sleeve uses 720 sectors (0.398 mm per interval) and 33 active axial rings (0.396 mm spacing). The rounded square reaches the sector cap at 768, yielding 0.453 mm mean spacing and about 0.596 mm maximum spacing. Equal angular steps span greater distances near the corners. This sampling distance is independent of image sharpness and printer accuracy.

The unwrapped thickness grid starts at +x and increases counterclockwise. Its top row is nearest the front cap. It records fabricated normal offsets and the cosine of the incoming angle relative to the outer surface normal. Wall illumination also depends on the oblique optical path through the photopolymer or filament, angular source falloff, opaque carrier ribs, internal hardware, and scattering. Directional coupon readings should use the actual filament, layer settings, detector geometry and incidence angles. A ballistic transmission estimate covers direct rays. Print-induced scattering, internal reflections, surface texture and optical blur require physical measurements. [Coupon measurement guide](CALIBRATION_COUPON.md)

## Verification

The mathematical fixtures compare thickness with an analytic linear grayscale gradient in wall space, check source incidence, and compare a uniform round sleeve's volume with the exact polygonal-tube volume. Rounded-square tests measure the signed distance of each inner and outer vertex to the original bore for sharp, small-radius, ordinary and circular-limit corners. A forward shadow test verifies that a ray aimed through a carrier rib is blocked and a ray through its adjacent window reaches the wall. Portrait, landscape and square panel fixtures for both housing types verify all four source quadrants on the printable mesh. Nine finite-source samples across the full hardware and carrier give full visibility at all 289 wall locations per panel, including the four corners. JSON round trips reproduce the same vertex array.

The default round and rounded-square sleeves each have 38,400 triangles forming one closed, oriented surface. The independent binary STL reader checks opposite directed edges, vertex links, winding and positive signed volume. Independent 0.2 mm midpoint sectioning of the default meshes produced 155 nonempty layers per insert and 185 per carrier, all with closed contours. Midpoint volume was 10.699 cm³ for the round insert and 13.005 cm³ for the rounded-square insert. These measurements cover the digital designs. Fit, angular retention, material transmission and temperature still require printed prototypes.
