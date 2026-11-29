export function color3(value, fallback) {
  if (typeof value !== 'string' || !/^#[a-f0-9]{6}$/i.test(value)) return fallback;
  return [1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255);
}

export function surfaceColor(name='', material='Graphite') {
  const part = name.toLowerCase();
  if (part.includes('fastener') || part.includes('spacer')) return [.52,.50,.43];
  if (part.includes('heatsink')) return [.44,.46,.45];
  if (part.includes('esp') || part.includes('driver')) return [.10,.34,.24];
  if (part.includes('led')) return [.64,.58,.39];
  if (part.includes('button')) return [.20,.205,.20];
  const colors = {graphite:[.218,.222,.216],chalk:[.73,.72,.67],ivory:[.73,.72,.67],brass:[.59,.44,.25],bronze:[.50,.35,.21],slate:[.24,.29,.33]};
  return colors[String(material).toLowerCase()] || color3(material, colors.graphite);
}

export function lightColor(temperature=2700) {
  const t = Math.min(1,Math.max(0,(temperature-2200)/4300));
  return [1, .575+.425*t, .245+.755*t];
}

export function coat(project) {
  return {
    wall:color3(project.wallColor,[.255,.228,.196]),
    light:lightColor(project.temperature),
    ambient:Math.min(2,Math.max(0,project.ambient ?? .25)),
    exposure:Math.min(8,Math.max(.01,project.exposure ?? 1)),
  };
}

export function meshesForScene(state) {
  const {geometry,project,view,settings}=state;
  if (!geometry) return [];
  const hardware = settings.hardware !== false ? geometry.hardware || [] : [];
  return [...geometry.components,...hardware].filter(mesh=>settings.visible?.[mesh.name]!==false).map((mesh,i)=>{
    const name=(mesh.name||'').toLowerCase();
    const inspect = view === 'model';
    let offset=0;
    if (inspect && settings.exploded) {
      if (name.includes('cap')) offset=48;
      else if (name.includes('button')) offset=62;
      else if (name.includes('mount')) offset=-22;
      else if (i>=geometry.components.length) offset=12+(i-geometry.components.length)*7;
    }
    return {mesh,offset, color:surfaceColor(name,project.finish || project.material), hardware:i>=geometry.components.length,
      button:name.includes('button'),transparent:inspect && settings.transparent && i<geometry.components.length};
  });
}
