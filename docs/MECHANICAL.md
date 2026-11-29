# Mechanical design and fit checks

Dimensions are millimeters. The default 96 mm shell uses a detachable front cap and a hollow post that screws to the wall. The mount carries a closed rear plate, a patterned peripheral sleeve and an opaque hood over the central service bore. The cap carries the metal LED assembly. Open the unpowered assembly from the front for access.

## Housing and wall mount

The default mounting post is 28 mm OD with a 20 mm bore. Two opposed through-slots in its flange accept nominal 3 mm hardware with 3.4 mm modeled clearance. Slot centers lie on a 35.4 mm bolt circle. Check washer and screw-head clearance in the slicer and choose anchors for the substrate. A 5 mm radial outlet carries the low-voltage lead to the wall edge. The cable angle is measured counterclockwise from the global +X axis. Moving it also rotates the mounting holes to keep both screw locations intact.

The housing slips over a reduced post neck and seats on the shoulder. Four split fingers project through its inner bore. Their tapered beads engage the front of the rear plate. Remove the cover and reach through the hood’s lateral openings to squeeze the fingers inward to release the housing. Prototype the joint on a short coupon, check the retention force with the selected material and mounting angle, and confirm that the fingers can deflect without cracking. The raw print geometry does not establish a load rating.

The cap has four interrupted rim tabs with lead-in bevels. Press the tabs into the shallow circumferential catch inside the housing rim. Flex the wall locally and lift by the cap edge for servicing. Radial clearance defaults to 0.3 mm, with 0.28 mm local snap engagement. Select an appropriate polymer, layer orientation and fit after checking a coupon. Do not rely on an untested snap fit above occupied space.

## Sidewall light path

The default round shell spans 96 mm across. Its rear plate occupies z = 5…7 mm. A four-strut blind hood above the mounting bore covers direct sightlines from the source to the wire exit and mounting clearances. Peripheral apertures connect the inner and outer sleeve surfaces. A solid band above the apertures supports the front snap cap. The rear-exit selection and version 1 project imports reproduce the former annular mask.

For a desired point on the mounting wall at radial distance ρ and angle θ, the outer and inner sleeve intersections have heights

```
zOuter = emitterZ * (1 − outerRadius(θ) / ρ)
zInner = emitterZ * (1 − innerRadius(θ) / ρ)
```

The centered source faces the wall. The 48 mm outside radius and 46 mm inside radius map wall distances of 64…144 mm onto outer heights of 8…21.33 mm for the default 32 mm source height. At ρ = 96 mm, the ray travels from z = 16.67 mm on the inner surface to z = 16 mm on the outer surface. Rounded-square profiles scale the radial bounds with angle to keep all openings on the physical sleeve. The solid baffle and hood interrupt direct rear escape. A finite-area emitter gives softer boundaries than the ideal point fixture. These direct rays leave a round sleeve at 12.5°…26.6° below the horizontal, or 63.4°…77.5° off the wall-facing LED axis. For the default 120° full-width half-maximum cosine source, distance, emitter angle and wall incidence together give about 4.0% of unobstructed axial irradiance at the inner bound and 0.22% at the outer bound. Display exposure makes the preview legible. Actual lux depends on emitter flux, its angular distribution, drive, wall reflectance and assembly tolerances.

For rear-down printing, inspect the aperture roofs and the flat underside of the central hood. The rear service bore permits removal of supports before assembly. Slice the actual material, check the longest unsupported spans, and prototype the sidewall before committing electronics. The 5 mm wide cable-exit channel has 4.7 mm nominal vertical clearance in the default short post.

## LED and heat carrier

The model uses one 3.5 × 3.5 × 0.7 mm LED package envelope on a 16 × 1.6 mm metal-core substrate. Its emitting face is at z = 32 and points toward the wall. The stock heatsink envelope is a 23 mm diameter, 5 mm thick machined metal disc. These are design envelopes for a custom assembly. Measure purchased parts and account for pads, wires, tolerances and insulation.

Four cap slots align with the metal carrier's M2 fasteners. The bolt circle diameter is the sum of the button bore radius and heatsink radius (18.8 mm by default). Mount the sink from behind the cap using four threaded mounting points and insulating or metal spacers chosen for the actual thermal design. The drawing models nominal through bores, plain shanks and low heads. Threads, recess tooling and the assembly torque belong to the actual fastener design. With default dimensions the back surface of the sink lies at z = 39.3 mm, leaving 2.7 mm of spacer height to the cap underside. The metal plate contacts the substrate. Use the LED supplier's specified board retention and thermal interface. Maintain electrical isolation, strain relief and safe separation from the polymer. The modeled sink has no characterized thermal resistance.

Inspect screw length against the mounted board and bottom face of the sink. A fastener protruding into the source-side light volume can change the projection. If the button and sink diameters leave too little mounting land, the generator suppresses the carrier perforations and reports the condition. Resize the conflicting parts before fabrication.

## Electronics

The 10 × 15 × 1.6 mm driver and controller envelopes represent two custom stacked PCBs. The default post bore is large enough for their 18.03 mm diagonal and the 0.3 mm radial clearance. A stock ESP32-S3 development board can exceed this envelope. A component-specific insulating PCB cradle, switch retainer, wire harness, USB-C breakout or strain relief, and MCPCB retention must be selected and checked for the actual hardware. The front center button model is an actuator envelope. Verify its travel and rear packaging with the chosen momentary switch. The electronics meshes are assembly references and are excluded from printable exports.

The 3 W value identifies an LED class. Allowable continuous power depends on the selected emitter, custom sink, ventilation and measured temperatures. A closed printed shell can trap substantial heat. Test the actual thermal path and USB-C power system before continuous operation.

## Aperture contour and sampled web width

The generator samples the target in a wall-plane annulus. Each change between neighboring samples brackets a target boundary. Five bounded bisections refine the crossing. A dual contour fits the shared mesh vertices to those crossings within 0.43 of a cell. Positive-area tessellation checks limit moves that could fold the mesh. The same rays define the physical surfaces on both sides of the sleeve. The generator preserves the coordinates of inserted structural bridge cells and records their wall-projected quads for optical diagnostics.

On the sidewall, geometry checks use the segment-to-segment distances between the opposing boundaries of axial and circumferential runs, including runs several cells wide. The measurements cover both the inner and outer surfaces. If a sampled web falls below the requested threshold, the generator grows material into an adjacent opening, repairs connectivity and refits the remaining contours. Severe deficiencies grow on both sides. Up to eight bounded passes run before export. Remaining sampled deficiencies appear in manufacturing diagnostics. The reported minima include terminal tips. Unresolved sub-grid openings and arbitrary nonlocal or diagonal restrictions still require inspection in a slicer.

The reference round Harmonic bloom example with a 0.9 mm threshold has a minimum sampled web of 0.921 mm and a minimum sampled opening of 0.557 mm. Its nine distinct opening contours have at least 1.720 mm clearance from one another on the inner skin and 1.795 mm on the outer skin, as independently bounded from the indexed reveal edges. These figures describe mesh dimensions. Actual printed width depends on nozzle, layer height, shrinkage, extrusion and orientation.

The point-source curved-contour fixtures in tests/geometry.test.js use a 601 × 601 wall raster spanning ±155 mm. One disk of radius 18 mm sits at (100,10). An eight-lobed ring has median radius 96 + 20 cos(8θ) mm and radial half-width 6 mm. Both targets lie outside the housing silhouette. The complete side-exit assembly achieved silhouette IoUs of 0.9940 and 0.9837 respectively. The same fixtures on the legacy rear mask achieved 0.9862 and 0.9630.
