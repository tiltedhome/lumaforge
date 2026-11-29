# Mechanical design and fit checks

Dimensions are millimeters. The default 96 mm shell uses a detachable front cap and a hollow post that screws to the wall. The mount carries the annular housing. The cap carries the metal LED assembly. Open the unpowered assembly from the front for access.

## Housing and wall mount

The default mounting post is 28 mm OD with a 20 mm bore. Two opposed through-slots in its flange accept nominal 3 mm hardware with 3.4 mm modeled clearance. Slot centers lie on a 35.4 mm bolt circle. Check washer and screw-head clearance in the slicer and choose anchors for the substrate. A 5 mm radial outlet carries the low-voltage lead to the wall edge. The cable angle is measured counterclockwise from the global +X axis. Moving it also rotates the mounting holes to keep both screw locations intact.

The housing slips over a reduced post neck and seats on the shoulder. Four split fingers project through its inner bore. Their tapered beads engage the front of the annular mask. Squeeze the fingers inward with the cover removed to release the housing. Prototype the joint on a short coupon, check the retention force with the selected material and mounting angle, and confirm that the fingers can deflect without cracking. The raw print geometry does not establish a load rating.

The cap has four interrupted rim tabs with lead-in bevels. Press the tabs into the shallow circumferential catch inside the housing rim. Flex the wall locally and lift by the cap edge for servicing. Radial clearance defaults to 0.3 mm, with 0.28 mm local snap engagement. Select an appropriate polymer, layer orientation and fit after checking a coupon. Do not rely on an untested snap fit above occupied space.

## LED and heat carrier

The model uses one 3.5 × 3.5 × 0.7 mm LED package envelope on a 16 × 1.6 mm metal-core substrate. Its emitting face is at z = 32 and points toward the wall. The stock heatsink envelope is a 23 mm diameter, 5 mm thick machined metal disc. These are design envelopes for a custom assembly. Measure purchased parts and account for pads, wires, tolerances and insulation.

Four cap slots align with the metal carrier's M2 fasteners. The bolt circle diameter is the sum of the button bore radius and heatsink radius (18.8 mm by default). Mount the sink from behind the cap using four threaded mounting points and insulating or metal spacers chosen for the actual thermal design. The drawing models nominal through bores, plain shanks and low heads. Threads, recess tooling and the assembly torque belong to the actual fastener design. With default dimensions the back surface of the sink lies at z = 39.3 mm, leaving 2.7 mm of spacer height to the cap underside. The metal plate contacts the substrate. Use the LED supplier's specified board retention and thermal interface. Maintain electrical isolation, strain relief and safe separation from the polymer. The modeled sink has no characterized thermal resistance.

Inspect screw length against the mounted board and bottom face of the sink. A fastener protruding into the source-side light volume can change the projection. If the button and sink diameters leave too little mounting land, the generator suppresses the carrier perforations and reports the condition. Resize the conflicting parts before fabrication.

## Electronics

The 10 × 15 × 1.6 mm driver and controller envelopes represent two custom stacked PCBs. The default post bore is large enough for their 18.03 mm diagonal and the 0.3 mm radial clearance. A stock ESP32-S3 development board can exceed this envelope. A component-specific insulating PCB cradle, switch retainer, wire harness, USB-C breakout or strain relief, and MCPCB retention must be selected and checked for the actual hardware. The front center button model is an actuator envelope. Verify its travel and rear packaging with the chosen momentary switch. The electronics meshes are assembly references and are excluded from printable exports.

The 3 W value identifies an LED class. Allowable continuous power depends on the selected emitter, custom sink, ventilation and measured temperatures. A closed printed shell can trap substantial heat. Test the actual thermal path and USB-C power system before continuous operation.
