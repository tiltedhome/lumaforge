# Grayscale sleeve editor

Open the grayscale sleeve editor from Design Studio or directly at `relief.html`. It reads the current project's housing dimensions and computes a separate translucent insert with a matching opaque six-window carrier. A rear-exit project opens with the matching side-exit carrier dimensions. Editing the sleeve leaves the studio project intact. The sleeve tool stores its controls and a bounded grayscale copy of the most recent picture locally on the device.

## Source artwork and printable surfaces

Use the continuous contour demo or open a PNG or JPEG up to 2 MiB, 4096 px per side and 4 megapixels. Decode happens locally. The importer composites transparency over white and resamples to a maximum of 512 pixels per side. The upper picture panel fits a complete upright source in one upper window. Wall coordinates place the artwork across the larger wall field, so the housing, ribs and regions outside the usable annulus can remove detail. Both modes preserve the image aspect ratio. Dark tones request a thicker sleeve; Invert reverses the mapping.

The thickness map unwraps the sampled surface from 0° to 360°. Its top edge faces the room and its bottom edge faces the mounting wall. Color encodes nominal material thickness in millimeters. The 3D view displays the actual printable triangles with inspection lighting. Standard mesh detail uses 192 angular samples and 48 axial rows. Fine mode picks a denser grid near the selected nozzle width and reports the maximum actual perimeter spacing. Square profiles have nonuniform arc spacing for uniform angular increments.

Download the sleeve and carrier as individual binary STLs in millimeters. The insert sits inside the side-exit carrier and is retained axially by the rear seat and front cap. Use translucent stock for the insert and opaque stock for the carrier. The cap and mount downloads use the same housing project and coordinate system. Verify slicer placement, radial play, axial capture, screw access, local wall widths and temperatures on a prototype.

## Estimated direct wall light

Wall light projects the finite emitter through the canonical carrier, mount, cap, hardware and exported translucent sleeve. A ray's direct transmission is `T_per_mm ^ path_length_mm`, where the actual traversed material length includes oblique incidence. The default 50% per millimeter is an editable assumption. The display uses a fixed exponential exposure of 18 followed by a gamma of 2.2. The reported peak uses relative irradiance with an unobstructed on-axis reference of one. The regular field uses 192 × 192 pixels and Fine uses 320 × 320, with four emitter samples when area is positive.

Use the printable coupon in the material panel and measure transmitted direct light for a known band thickness. At normal incidence the per-millimeter estimate is `((I_band − I_covered) / (I_clear − I_covered)) ^ (1 / thickness_mm)`. Measure at the intended layer orientation, polymer, nozzle, temperature and LED spectrum. Replace the initial assumption with the measured percentage. Broad scattering in translucent printed plastics can soften detail substantially beyond this direct-light estimate. Measured luminous throughput, contrast and eye appearance depend on the physical material.

[Coupon dimensions and measurement procedure](CALIBRATION_COUPON.md)
