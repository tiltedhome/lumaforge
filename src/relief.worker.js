import {
  buildRelief,
  buildReliefAssembly,
  fineReliefSampling,
} from "./relief.js";
import { renderReliefProjection } from "./relief-optics.js";

let model, geometryKey, sleeve, project, generation, lightResolution;
self.onmessage = ({ data }) => {
  try {
    if (data.action === "build") {
      const key = JSON.stringify(data.project);
      if (key !== geometryKey) {
        model = buildReliefAssembly(data.project);
        geometryKey = key;
      }
      project = data.project;
      const fine =
        data.quality === "fine"
          ? fineReliefSampling(project, {
              clearance: data.options.clearance,
              spacing: project.nozzle,
            })
          : null;
      const options = fine
        ? {
            ...data.options,
            radialSamples: fine.radialSamples,
            axialSamples: fine.axialSamples,
          }
        : data.options;
      lightResolution = fine ? 320 : 192;
      sleeve = buildRelief(project, options);
      generation = data.revision;
      self.postMessage({
        action: "built",
        revision: generation,
        sleeve,
        fine,
        carrier: model.housing,
        mount: model.mount,
        cap: model.cap,
      });
    } else if (data.action === "light" && generation === data.revision) {
      const field = renderReliefProjection(sleeve.mesh, model, {
        transmissionPerMm: data.transmission,
        resolution: lightResolution,
        samples: 4,
        emitterSize: project.emitterSize,
        beamAngle: project.beamAngle,
      });
      self.postMessage(
        {
          action: "light",
          revision: generation,
          sequence: data.sequence,
          field,
        },
        [field.data.buffer],
      );
    }
  } catch (error) {
    self.postMessage({
      action: "error",
      revision: data.revision,
      sequence: data.sequence,
      message: error.message,
    });
  }
};
