export function color3(value, fallback) {
  if (typeof value !== "string" || !/^#[a-f0-9]{6}$/i.test(value))
    return fallback;
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
}

export function surfaceColor(name = "", material = "Graphite") {
  const part = name.toLowerCase();
  if (part.includes("fastener") || part.includes("spacer"))
    return [0.52, 0.5, 0.43];
  if (part.includes("heatsink")) return [0.44, 0.46, 0.45];
  if (part.includes("esp") || part.includes("driver")) return [0.1, 0.34, 0.24];
  if (part.includes("led")) return [0.64, 0.58, 0.39];
  if (part.includes("button")) return [0.2, 0.205, 0.2];
  const colors = {
    graphite: [0.218, 0.222, 0.216],
    chalk: [0.73, 0.72, 0.67],
    ivory: [0.73, 0.72, 0.67],
    brass: [0.59, 0.44, 0.25],
    bronze: [0.5, 0.35, 0.21],
    slate: [0.24, 0.29, 0.33],
  };
  return (
    colors[String(material).toLowerCase()] || color3(material, colors.graphite)
  );
}

export function lightColor(temperature = 2700) {
  const t = Math.min(1, Math.max(0, (temperature - 2200) / 4300));
  return [1, 0.575 + 0.425 * t, 0.245 + 0.755 * t];
}

export function coat(project) {
  const wall = color3(project.wallColor, [0.255, 0.228, 0.196]);
  const albedo = Math.max(...wall);
  const light = lightColor(project.temperature).map((v, i) =>
    albedo ? v * Math.sqrt(wall[i] / albedo) : 0,
  );
  return {
    wall,
    light,
    ambient: Math.min(2, Math.max(0, project.ambient ?? 0.25)),
    exposure:
      (Math.min(8, Math.max(0.01, project.exposure ?? 1)) * albedo) / 0.255,
  };
}

export function meshesForScene(state) {
  const { geometry, project, view, settings } = state;
  if (!geometry) return [];
  const inspect = view === "model";
  const hardware =
    inspect && settings.hardware === false ? [] : geometry.hardware || [];
  return [...geometry.components, ...hardware]
    .map((mesh, i) => {
      const name = (mesh.name || "").toLowerCase();
      let offset = 0;
      if (inspect && settings.exploded) {
        if (name.includes("cap")) offset = 48;
        else if (name.includes("button")) offset = 62;
        else if (name.includes("mount")) offset = -22;
        else if (i >= geometry.components.length)
          offset = 12 + (i - geometry.components.length) * 7;
      }
      return {
        mesh,
        offset,
        color: surfaceColor(name, project.finish || project.material),
        hardware: i >= geometry.components.length,
        button: name.includes("button"),
        transparent:
          inspect && settings.transparent && i < geometry.components.length,
      };
    })
    .filter((item) => !inspect || settings.visible?.[item.mesh.name] !== false);
}
