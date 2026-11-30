# Lamp prototype assembly

## Before printing

The wall lies at z = 0 mm. The source faces the wall. In the side-exit design, off-axis rays pass through the curved or rounded-square peripheral sleeve and strike the surrounding wall. The rear baffle screens the wall behind the lamp. Four struts carry a blind hood over the central bore, blocking direct sight from the die through the mounting post. The front cover carries the LED assembly and closes the room-facing side. A legacy rear-exit project uses a patterned annular rear mask. Inspect the actual component geometry of the project you intend to build. A sealed prototype needs a thermal test under its final mounting conditions.

Inspect each component independently in a slicer. Import STL coordinates as millimeters. The 3MF records millimeters and component identities. The GLB uses meters and a Y-up viewing frame. The geometry is preserved in assembly coordinates, so arrange individual components on the print bed and select orientations before slicing. Preview every first layer, bridge and overhang. The print time in the studio estimates extrusion travel from nominal deposited volume; your slicer will account for supports, infill, travel, acceleration and cooling.

## Fit and mounting

1. Measure the actual metal-core LED board, sink, driver, development board, switch, connector, fasteners and insulated leads. Include the connector plug and cable bend allowance. Adjust envelopes and print a fit coupon before making the housing.
2. Print the mount, housing and cover separately. Remove supports, deburr the light openings, and check the central bore, mount and cover fit while the assembly is unpowered. Select wall anchors and fasteners for the actual substrate and weight. Check that screw heads clear the baffle and that leads routed through the center leave the inside of the slotted sleeve unobstructed.
3. Fit the LED board to a metal heatsink using its specified interface material, electrical isolation and mechanical attachment. The LED emitting face points toward the wall. Keep the heatsink and wiring clear of the designed rays. The board's solder pads must clear the metal body. Use an actual component carrier and fasteners matched to the purchased hardware.
4. Secure the driver, ESP32-S3 board and central momentary switch. Insulate exposed conductors, prevent the switch actuator from loading the LED board, and add strain relief and abrasion protection at the cable exit. Confirm that the USB-C plug can be inserted and removed with the lamp mounted.
5. Verify the enclosure can be opened for service, that the wall mount has positive retention, and that the electronics cannot shift into the apertures. Any attachment or routing detail missing from the model must be engineered before mounting or energizing.

## Electrical and thermal commissioning

Use one nominal 3535-footprint, 3 W-class LED on a suitable metal-core board. The footprint and power class alone do not establish rated current, forward voltage, polarity, beam profile, junction temperature or heatsink requirements. Obtain those values from the selected parts.

A current-regulated driver supplies the LED. Connect the dimming input according to its logic-level and polarity specifications. The ESP32-S3 provides a PWM control signal and reads a debounced momentary switch. Select a USB-C sink implementation with the required current advertisement or negotiation, supply protection and regulator margins. Check the entire power budget and USB-C input rating. The studio supplies mechanical envelopes, without PCB layout or firmware.

Power the electronics first from a protected current-limited supply. Check polarity and driver regulation at low output. Record board, heatsink, enclosure and wall temperatures at maximum intended continuous output and highest intended ambient temperature through thermal equilibrium. Estimate junction temperature using measured board temperature and the LED manufacturer's thermal resistance. Verify material softening, touch temperatures, electrical insulation, enclosure retention and fire safety against the intended application. Print plastics, especially thin dark sections near the source, require validation. Optical and mesh checks alone cannot establish electrical, structural or thermal safety.

## Estimate assumptions

Mesh volume uses the signed tetrahedron sum on each closed part. Estimated mass assumes 100% solid deposition and a density of 1.24 g/cm³ for PLA, 1.27 for PETG, 1.04 for ABS, or 1.07 for ASA. The extrusion-only time estimate divides part volume by nozzle diameter × layer height × 45 mm/s. It excludes non-extruding moves, acceleration, supports, brim, purge and heating. CAD orientation in the 3MF/STL pack is the assembled pose. Place and orient parts in your slicer before printing. Edge incidence, winding and shell connectivity checks do not certify minimum local thickness or rule out every possible surface self-intersection.

## Physical build readiness review

The side-exit housing joins the rear baffle to the patterned peripheral sleeve. A removable cap provides the central switch opening and carrier fastener slots. The hollow mounting post has a wall flange, screw slots and cable relief. These are the three printable components. Visualized electronics are dimensional envelopes. Their component silhouettes do not represent the detailed purchasing or wiring specifications of an actual electronics kit.

| Interface | What must be established on a prototype |
| --- | --- |
| Wall flange and mounting post | Choose anchors, fastener head profile and driver access. The housing locks on the four split post fingers. Test the engagement, pull-off force, flex life and torsional capacity before hanging it. |
| Front cap | Four rim tabs locate in a circumferential catch. Check engagement, removal force and repeated flex in the actual material and print orientation. |
| Emitter and heatsink | Four M2 slots locate the heatsink on spacers behind the cap. Machine the carrier, verify screw length, and select an MCPCB attachment and thermal interface that preserve the modeled source position. The optical solver assumes an accurately centered, wall-facing emitting plane. |
| Driver and controller | The default two 10 × 15 × 1.6 mm PCB envelopes represent custom compact modules. Many assembled development boards exceed them. Add bosses and insulation suited to the purchased module, including connector, components, antenna keep-out and wiring. |
| Button and cable | The cap provides an actuator opening and the post has a cable exit. Switch travel, latch retention, USB-C connector support and strain relief require hardware-specific implementation. |
| Optics and heat | A large fraction of the surrounding annulus requires high-angle LED flux. Verify the actual LED intensity distribution and wall reflectance, and compare the projected pattern, blur and illuminance on a test wall. Verify heatsink and enclosure temperatures at full continuous output. |

[Mechanical dimensions, bolt circles, snap details and spacer stack](MECHANICAL.md)

The digital examples support geometry and optical prototyping. A physically qualified, unattended wall fixture requires closing these mechanical and thermal items and testing a complete assembly. No measured load capacity, junction temperature, electrical approval or illuminance specification accompanies these models.

The overhang screen sums triangular surface area with outward normals within 45° of the downward build direction. It excludes surfaces on the part's lowest build plane and reports flat bed contact in that orientation. A slicer must evaluate actual bridges, supports and motion paths. A flat or downward-facing surface can have support under it elsewhere on the part.

The offline regression suite independently audits triangles of each shipped example for crossings and coplanar area overlap with a 0.00001 mm geometric screening tolerance. It validates individual solids in their canonical pose. Inter-part contacts, elastic snap behavior, threads, slicer toolpaths and physical durability require separate verification.

## Prototype measurements

For an initial thermal budget, use the upper bound `P_heat ≤ V_LED × I_LED` for the emitter and account for driver and controller heat separately. If a project selects a 55 °C sink limit, 25 °C ambient and a conservative 3 W emitter heat load, its allowable steady-state sink-to-ambient resistance is at most `(55 − 25) / 3 = 10 K/W`. This example defines a measurement target. The enclosed metal disc has no measured thermal resistance. Check junction temperature from the manufacturer's specified temperature reference and thermal resistance. Reduce drive current or revise the heat path when the measured assembly exceeds the chosen limits.

To measure optical fidelity, fix the lamp to a matte test panel with four fiducial marks at surveyed millimeter coordinates. Record the assembled die-to-wall distance, printed aperture or sleeve dimensions, source current and thermal steady state. Lock the camera's focus and exposure. Capture linearized LED-on and LED-off images with no clipped highlights, subtract the ambient frame, and rectify the panel coordinates against the four marks. Compare the same unobscured wall region with the exported field. Record the threshold used for silhouette IoU and the inner and outer radii used for intensity measurements. A straight aperture edge provides a separate edge-spread measurement for checking finite-source blur.

## Slicing the sleeve

Place the side-exit housing with its rear baffle on the bed as the first orientation to evaluate. Inspect the slicer's layer preview across each side opening. A thin web can vanish when the extrusion width exceeds its local width, and an opening roof can droop into the light path. Check the span under the blind hood as well as the slots in the sleeve. Place breakaway supports only where a tool can reach them through the bore, strut gaps or open front. Verify removal in a trial print before closing the lamp. Confirm that the baffle lies flat, the sleeve remains round or square as designed, the cap still latches, and no support material blocks the optical paths. Orient the separate wall mount and cap for their own contact areas and snap-finger strength. Optical and manufacturing results in the example reports describe the nominal CAD model.

For curved apertures, **Refined** can use up to twice as many angular and axial samples. Mesh resolution and extrusion width are independent. Keep the minimum web compatible with your slicer's extrusion width. Inspect narrow aperture tips in the slicer, since a connected STL can contain gaps too small to reproduce. A smaller layer height helps preserve changes along the vertical axis when the rear face is down. Edge relief retains an outer lip of at least two nozzle diameters and checks the sampled interior webs before accepting the local chamfers. For a 0.4 mm nozzle and a 2 mm wall, the lip is 0.8 mm deep in the radial profile. Rounded-square corners follow the scaled sleeve profile.

The example generator independently intersects each exported STL with horizontal planes at the midpoint of its 0.2 mm print layers. It joins intersection endpoints by shared mesh edges and checks that every section forms closed loops. Its layer-volume estimate uses midpoint sampling and can differ from the exact signed volume, particularly across the grooves on the front cover. This geometric slice audit does not generate G-code, model extrusion compensation, or establish that an unsupported bridge will survive printing.
