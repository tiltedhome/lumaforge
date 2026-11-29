# Measure sidewall transmission

This upright coupon measures how much light reaches one detector through a chosen filament, color and printed thickness. The sidewall studio uses a wall-facing emitter. Its rays cross a vertical sleeve at a downward angle. Print and illuminate the coupon in that orientation.

[Download the 0.4 mm line-width coupon](../examples/calibration-coupon-0.4mm.stl)

## Print and identify the bays

The default coupon is one 117.6 × 12 × 20 mm solid with an open top and a common foot. Lay the foot on the bed. Use the lamp’s filament spool, layer height, actual extrusion width, wall count, temperatures, speed and cooling. Check the slicer's toolpaths through the middle of each panel. A 0.4 mm nozzle may lay a different line width; choose the width in the slicer when generating the coupon. Measure the as-printed samples with calipers.

Find the notch on the foot. Moving away from it, the clear 12 mm-wide bay is followed by six panels of increasing thickness. At the default width the panels are 0.4, 0.8, 1.2, 1.6, 2.0 and 2.4 mm thick. All panels share one flat measurement face. The last bay has two vertical guide grooves. Insert a verified opaque sheet to create the covered reference. For the default coupon cut the insert to 14 × 21 mm, up to 0.5 mm thick. An opaque metal shim with a matte surface facing the detector limits stray reflections. The blank holder transmits light until the insert is installed. The STL contains the printed stand and samples; supply the insert separately.

## Take readings

1. Stabilize one LED at the intended drive current, PWM setting and temperature. Fix the source, coupon height, detector position, background and surrounding illumination. Use a meter with a baffled field of view confined to the middle of one bay. A camera requires linear raw data, fixed exposure, fixed gain and a consistent measurement region. Avoid saturation and automatic processing.
2. Set the incidence angle to match the chosen wall ray. For the default round lamp, rays cross the sleeve 12.5°…26.6° below horizontal. A wall location 96 mm from the lamp center corresponds to approximately 18.4°. Set the receiving surface or detector orientation to match the intended measurement. Record both distance and angle.
3. Translate the coupon along its long axis so each bay occupies the **same source–detector path**. Align the center 9 mm above the foot's top. Record the clear reading, all six sample readings, and the covered reading with the insert installed. A separate verified opaque cover over the clear bay should reproduce the covered reading within repeatability. Repeat at least three times, including a final clear and covered pair to check for drift.
4. With all readings in the same linear units, compute each transmission fraction as `(sample − covered) / (clear − covered)`. Record raw measurements, spread across repeats, actual thicknesses, instrument settings, incident angle and filament batch. Investigate indistinguishable references, saturation, readings outside the reference interval or unstable temperatures before fitting a curve.

An example calculation with illustrative instrument readings of 1002 clear, 202 sample and 2 covered gives a directional transmission of 0.20. No material curve is included with the printable coupon. If several thicknesses produce readings indistinguishable from the covered reference, those thicknesses are unresolved at this detector's sensitivity. Repeat measurements at representative angles for the intended design. A narrow detector measures light arriving within its acceptance angle; it cannot characterize scattering into other wall locations or predict image sharpness on its own.

For the relief editor’s **Transmission per mm** field, a sample of measured thickness `t` at normal incidence has path length `L = t`. At angle `a` from the surface normal, the straight-ray estimate is `L = t / cos(a)`. Enter `100 × ((sample − covered) / (clear − covered))^(1/L)` as a percentage. Compare estimates from several thicknesses and angles. Large differences indicate that a single attenuation coefficient does not describe the measured print.
