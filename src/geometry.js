// Right-handed millimetres. The wall is z=0 and the emitter faces -z.
export function rayAtPlane(source, target, planeZ) {
  const t = (planeZ - source[2]) / (target[2] - source[2]);
  if (!Number.isFinite(t) || t < 0 || t > 1) return null;
  return [source[0] + t * (target[0] - source[0]), source[1] + t * (target[1] - source[1]), planeZ];
}

export const GEOMETRY_DEFAULTS = Object.freeze({
  shape: 'round', diameter: 96, width: 96, cornerRadius: 11,
  depth: 44, thickness: 2, emitterZ: 32, buttonDiameter: 14, clearance: 0.3,
  substrateDiameter: 16, substrateThickness: 1.6, heatsinkDiameter: 23,
  heatsinkHeight: 5, pcbWidth: 10, pcbLength: 15, pcbThickness: 1.6,
  mountDiameter: 28, screwDiameter: 3.4, cableWidth: 5, minFeature: 0.9, bridgeWidth: 1.2,
});

const tau = Math.PI * 2;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

export function geometryDimensions(project = {}) {
  const p = {...GEOMETRY_DEFAULTS, ...project};
  for (const key of Object.keys(GEOMETRY_DEFAULTS)) {
    if (key !== 'shape' && !Number.isFinite(p[key])) throw new Error('Invalid dimension: ' + key);
  }
  const radius = (p.shape === 'square' ? p.width : p.diameter) / 2;
  const inner = p.mountDiameter / 2;
  const thickness = p.thickness;
  if (radius < 16 || radius > 180 || thickness < 0.6 || thickness > 8 ||
      p.emitterZ < 12 || p.emitterZ >= p.depth - thickness ||
      inner < 6 || inner > radius * .5 || p.clearance < 0 || p.clearance > 2 ||
      p.buttonDiameter <= 2 || p.buttonDiameter >= radius || p.minFeature <= 0 || p.bridgeWidth <= 0) {
    throw new Error('Housing, emitter or mounting dimensions leave insufficient space.');
  }
  for (const key of ['heatsinkHeight','heatsinkDiameter','pcbLength','pcbWidth','pcbThickness','substrateDiameter','substrateThickness','screwDiameter','cableWidth']) {
    if (p[key] <= 0 || p[key] >= radius * 2) throw new Error('Hardware dimension out of range: ' + key);
  }
  const zNear = p.emitterZ * .75;
  const zFar = zNear - thickness;
  const flare = (p.emitterZ - zFar) / (p.emitterZ - zNear);
  const apertureRadius = (radius - 2 * thickness) / flare;
  if (apertureRadius <= inner + 3 * thickness || zFar <= 3 * thickness ||
      inner <= 2 * thickness + p.clearance || p.screwDiameter + thickness >= inner ||
      p.cableWidth >= inner || p.heatsinkDiameter / 2 + p.clearance + thickness >= radius - 2 * thickness)
    throw new Error('Mask or mount has insufficient radial or axial clearance.');
  return {...p,radius,inner,zNear,zFar,flare,apertureRadius,wallRadius:4 * apertureRadius};
}

// Distance from origin to a rounded square boundary along a given angle.
function squareScale(cos, sin, half, corner) {
  const a = Math.max(Math.abs(cos), Math.abs(sin));
  const b = Math.min(Math.abs(cos), Math.abs(sin));
  const k = half - clamp(corner, 0, half);
  if (half*b/a <= k) return 1/a;
  const along = k*(a+b);
  return (along + Math.sqrt(Math.max(0,along*along - 2*k*k + (half-k)**2))) / half;
}

class MeshBuilder {
  constructor(name) {
    this.name=name; this.positions=[]; this.indices=[]; this.vertices=new Map();
  }
  vertex(p) {
    const key=p.map(x=>Math.round(x*1e6)).join(',');
    if (!this.vertices.has(key)) {
      this.vertices.set(key,this.positions.length / 3);
      this.positions.push(...p);
    }
    return this.vertices.get(key);
  }
  face(...points) {
    const ids=points.map(p=>this.vertex(p));
    for (let i=1;i<ids.length-1;i++) {
      if (new Set([ids[0],ids[i],ids[i+1]]).size === 3) this.indices.push(ids[0],ids[i],ids[i+1]);
    }
  }
  finish() {
    return {name:this.name,positions:Float32Array.from(this.positions),indices:Uint32Array.from(this.indices)};
  }
}

function makeRing(d, n) {
  const directions=Array.from({length:n},(_,i)=>{
    const x=Math.cos(tau*i/n), y=Math.sin(tau*i/n);
    return [x,y,d.shape==='square'? squareScale(x,y,d.radius,d.cornerRadius) : 1];
  });
  return (i,r,z,weight=1)=>{
    const [x,y,k]=directions[(i+n)%n];
    const s=r*(1+(k-1)*weight);
    return [s*x,s*y,z];
  };
}

function loft(builder,ring,n,profile,closed=true) {
  const end=closed?profile.length:profile.length-1;
  for (let j=0;j<end;j++) {
    const a=profile[j], b=profile[(j+1)%profile.length];
    for (let i=0;i<n;i++) builder.face(ring(i,...a),ring(i+1,...a),ring(i+1,...b),ring(i,...b));
  }
}

// Ensure one attached stencil and exclude point-only diagonal cell contacts.
function repairMask(cells,n,rows,bridgeCells) {
  const at=(j,i)=>j*n+(i+n)%n;
  const seen=new Uint8Array(cells.length), stack=[];
  function visit(index) {
    if (!seen[index] && cells[index]) { seen[index]=1;stack.push(index); }
  }
  function flood() {
    while (stack.length) {
      const index=stack.pop(), j=Math.floor(index/n), i=index%n;
      visit(at(j,i+1));visit(at(j,i-1));
      if (j>0) visit(index-n);
      if (j<rows-1) visit(index+n);
    }
  }
  visit(0);flood();
  // Start each island at its inward-most cell, then extend a printable radial bridge.
  for (let j=1;j<rows;j++) for (let i=0;i<n;i++) if (cells[at(j,i)] && !seen[at(j,i)]) {
    for (let k=j;k>=0 && !seen[at(k,i)];k--) {
      for(let w=0;w<bridgeCells;w++) cells[at(k,i+w)]=1;
      visit(at(k,i));
    }
    flood();
  }
  let changed;
  do {
    changed=false;
    for (let j=0;j<rows-1;j++) for(let i=0;i<n;i++) {
      const a=at(j,i), b=at(j,i+1), c=a+n, d=b+n;
      if (cells[a]===cells[d] && cells[b]===cells[c] && cells[a]!==cells[b]) {
        cells[cells[a]?b:a]=1;changed=true;
      }
    }
  } while(changed);
}

function makeHousing(d,target) {
  const feature=Math.max(.5,d.minFeature);
  const n=8*clamp(Math.round(tau*(d.inner+d.apertureRadius)/2/feature/8),8,32);
  const layers=clamp(Math.floor((d.apertureRadius-d.inner-d.thickness)/feature),5,72);
  const ring=makeRing(d,n), builder=new MeshBuilder('Housing');
  const bore=d.inner-d.thickness+d.clearance;
  const start=d.inner+d.thickness;
  const profile=[[bore,0],[start,1]];
  for (let j=1;j<=layers;j++) profile.push([start+(d.apertureRadius-start)*j/layers,1]);
  profile.push([d.radius-d.thickness,1],[d.radius,1]);
  const rows=profile.length-1, cells=new Uint8Array(rows*n);
  function point(j,i,top) {
    const [r,w]=profile[j];
    let low=r;
    if(j>0 && j<=layers+1) low*=d.flare;
    return ring(i,top?r:low,top?d.zNear:d.zFar,w);
  }
  let desired=0;
  for (let j=0;j<rows;j++) for(let i=0;i<n;i++) {
    let open=false;
    if (j>=1 && j<=layers) {
      const a=point(j,i,true), b=point(j+1,i+1,true);
      open=!!target(2*(a[0]+b[0]),2*(a[1]+b[1]));
    }
    cells[j*n+i]=open?0:1;
    if(open) desired++;
  }
  repairMask(cells,n,rows,clamp(Math.ceil(d.bridgeWidth/(tau*start/n)),1,8));
  const open=cells.reduce((a,v)=>a+(1-v),0);
  for (let j=0;j<rows;j++) for(let i=0;i<n;i++) {
    if (!cells[j*n+i]) continue;
    const p=[point(j,i,false),point(j+1,i,false),point(j+1,i+1,false),point(j,i+1,false)];
    const q=[point(j,i,true),point(j+1,i,true),point(j+1,i+1,true),point(j,i+1,true)];
    builder.face(...p.slice().reverse());
    if (j<rows-1) builder.face(...q);
    const blocked=[
      cells[j*n+(i+n-1)%n], j<rows-1 && cells[(j+1)*n+i],
      cells[j*n+(i+1)%n], j>0 && cells[(j-1)*n+i],
    ];
    for(let k=0;k<4;k++) if (!blocked[k]) {
      const m=(k+1)%4;builder.face(p[k],p[m],q[m],q[k]);
    }
  }
  const rim=d.depth-d.thickness;
  loft(builder,ring,n,[[d.radius,d.zNear],[d.radius,rim-.45],[d.radius-.35,rim],
    [d.radius-d.thickness,rim],[d.radius-d.thickness,d.zNear]],false);
  return {mesh:builder.finish(),mask:{zNear:d.zNear,zFar:d.zFar,wallRadius:d.wallRadius,
    sectors:n,rows:layers,desired,open,bridged:desired-open}};
}

function makeCap(d) {
  const n=128, ring=makeRing(d,n), shell=new MeshBuilder('Front cap');
  const hole=d.buttonDiameter/2+d.clearance, roof=d.depth-d.thickness;
  const lip=d.radius-d.thickness-d.clearance;
  const holder=Math.max(hole+1,d.heatsinkDiameter/2+d.clearance);
  const bezel=Math.min(2,d.thickness*.6);
  const collarFloor=Math.min(roof-.5,d.emitterZ+d.substrateThickness+d.heatsinkHeight);
  const profile=[[hole,roof,0],[holder,roof,0],[holder,collarFloor,0],
    [holder+d.thickness,collarFloor,0],[holder+d.thickness,roof,0],
    [lip-d.thickness,roof],[lip-d.thickness,roof-2],[lip,roof-2],[lip,roof],
    [d.radius-.35,roof],[d.radius,roof+.45],[d.radius,d.depth-bezel],[d.radius-.2,d.depth-bezel*.48],
    [d.radius-bezel,d.depth]];
  const outer=d.radius-bezel, inner=hole+1;
  for (let r=outer-1.5;r>inner+1;r-=1.5) {
    const w=clamp((r-inner)/(outer-inner),0,1);
    profile.push([r,d.depth,w],[r-.16,d.depth-.12,w],[r-.35,d.depth,w]);
  }
  profile.push([hole+.45,d.depth,0],[hole,d.depth-.35,0]);
  loft(shell,ring,n,profile);
  return shell.finish();
}

function makeMount(d) {
  const mesh=new MeshBuilder('Wall mount'), n=96, ring=makeRing(d,n);
  const r=d.inner,t=d.thickness,hole=d.screwDiameter;
  const radii=[r-2*t,r-t,r,r+t,r+t+hole,r+2*t+hole];
  const heights=[0,t,Math.max(t+.5,d.cableWidth),d.zFar,d.zNear];
  if (heights[2]>=d.zFar) throw new Error('Cable exit exceeds post height.');
  const rows=radii.length-1,bands=heights.length-1;
  const cells=new Uint8Array(n*rows*bands);
  const idx=(i,j,k)=>(k*rows+j)*n+(i+n)%n;
  const filled=(i,j,k)=>j>=0 && j<rows && k>=0 && k<bands && cells[idx(i,j,k)];
  const at=(i,j,k)=>ring(i,radii[j],heights[k],0);
  for (let k=0;k<bands;k++) for(let j=0;j<rows;j++) for(let i=0;i<n;i++) {
    const a=tau*(i+.5)/n;
    const radial=(radii[j]+radii[j+1])/2;
    const screwCut=j===3 && Math.abs(Math.sin(a))*radial<hole/2;
    const cableCut=k<2 && Math.sin(a)<0 && Math.abs(Math.cos(a))*radial<d.cableWidth/2;
    cells[idx(i,j,k)]=!screwCut && !cableCut && (k===0 || j===0 || (k<3 && j===1))?1:0;
  }
  for(let k=0;k<bands;k++) for(let j=0;j<rows;j++) for(let i=0;i<n;i++) {
    if(!filled(i,j,k)) continue;
    const a=[at(i,j,k),at(i,j+1,k),at(i+1,j+1,k),at(i+1,j,k)];
    const b=[at(i,j,k+1),at(i,j+1,k+1),at(i+1,j+1,k+1),at(i+1,j,k+1)];
    if(!filled(i,j,k-1)) mesh.face(...a.slice().reverse());
    if(!filled(i,j,k+1)) mesh.face(...b);
    const neighbors=[[i-1,j],[i,j+1],[i+1,j],[i,j-1]];
    neighbors.forEach(([ii,jj],side)=>{
      if(!filled(ii,jj,k)) {
        const m=(side+1)%4;mesh.face(a[side],a[m],b[m],b[side]);
      }
    });
  }
  return mesh.finish();
}

function cylinder(d,name,r,low,high) {
  const mesh=new MeshBuilder(name), ring=makeRing(d,64);
  loft(mesh,ring,64,[[0,low,0],[r,low,0],[r,high,0],[0,high,0]],false);
  return mesh.finish();
}

function box(name,w,h,low,high) {
  const mesh=new MeshBuilder(name);
  const plane=z=>[[-w/2,-h/2,z],[w/2,-h/2,z],[w/2,h/2,z],[-w/2,h/2,z]];
  const a=plane(low),b=plane(high);
  mesh.face(...a.slice().reverse());mesh.face(...b);
  for(let i=0;i<4;i++) mesh.face(a[i],a[(i+1)%4],b[(i+1)%4],b[i]);
  return mesh.finish();
}

export function buildGeometry(project={}, target=()=>false) {
  const d=geometryDimensions(project);
  const {mesh:housing,mask}=makeHousing(d,target);
  const mount=makeMount(d),cap=makeCap(d), components=[housing,mount,cap];
  const back=d.emitterZ+d.substrateThickness;
  const hardware=[
    cylinder(d,'LED substrate',d.substrateDiameter/2,d.emitterZ,back),
    cylinder(d,'Heatsink',d.heatsinkDiameter/2,back,back+d.heatsinkHeight),
    box('Driver',d.pcbWidth,d.pcbLength,4,4+d.pcbThickness),
    box('ESP32-S3',d.pcbWidth,d.pcbLength,8+d.pcbThickness,8+2*d.pcbThickness),
    cylinder(d,'Center button',d.buttonDiameter/2,d.depth-d.thickness,d.depth+.9),
  ];
  const warnings=[];
  if(back+d.heatsinkHeight>=d.depth-d.thickness) warnings.push('Heatsink intersects front cap.');
  if(Math.hypot(d.pcbWidth,d.pcbLength)/2 + d.clearance > d.inner-2*d.thickness)
    warnings.push('PCB corners exceed the mounting-post bore.');
  if(8+2*d.pcbThickness>=d.zFar) warnings.push('PCB stack exceeds post height.');
  if(mask.open===0) warnings.push('No projected cells remain open.');
  return {components,housing,mount,cap,hardware,source:[0,0,d.emitterZ],mask,
    stats:{triangles:components.reduce((a,m)=>a+m.indices.length/3,0),warnings,
      requestedApertures:mask.desired, openApertures:mask.open, bridgedCells:mask.bridged}};
}

export function validateMesh(mesh) {
  const {positions:v,indices:f}=mesh, edges=new Map(), count=v.length/3;
  const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
  const triangles=f.length/3, parents=Int32Array.from({length:triangles},(_,i)=>i);
  function root(x) {
    while(x!==parents[x]) {parents[x]=parents[parents[x]]; x=parents[x];}
    return x;
  }
  let volume=0,degenerate=0,finite=true,misoriented=0;
  for(let i=0;i<v.length;i++) {
    finite=finite && Number.isFinite(v[i]);
    bounds.min[i%3]=Math.min(bounds.min[i%3],v[i]);
    bounds.max[i%3]=Math.max(bounds.max[i%3],v[i]);
  }
  for(let k=0;k<f.length;k+=3) {
    const a=3*f[k], b=3*f[k+1], c=3*f[k+2];
    const ux=v[b]-v[a],uy=v[b+1]-v[a+1],uz=v[b+2]-v[a+2];
    const vx=v[c]-v[a],vy=v[c+1]-v[a+1],vz=v[c+2]-v[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    if(!(nx*nx+ny*ny+nz*nz>1e-16)) degenerate++;
    volume+=(v[a]*nx+v[a+1]*ny+v[a+2]*nz)/6;
    for(let j=0;j<3;j++) {
      const u=f[k+j], w=f[k+(j+1)%3], key=Math.min(u,w)*count+Math.max(u,w);
      const e=edges.get(key);
      if(e) { e.count++;e.sum+=u<w?1:-1;parents[root(k/3)]=root(e.triangle); }
      else edges.set(key,{count:1,sum:u<w?1:-1,triangle:k/3});
    }
  }
  let boundaryEdges=0,nonManifoldEdges=0;
  for(const e of edges.values()) {
    if(e.count===1) boundaryEdges++;
    if(e.count>2) nonManifoldEdges++;
    if(e.count===2 && e.sum!==0) misoriented++;
  }
  const shells=new Set(parents.map((_,i)=>root(i))).size;
  return {triangles,volume,bounds,finite,connected:shells===1,shells,watertight:boundaryEdges===0,
    manifold:!boundaryEdges&&!nonManifoldEdges&&!degenerate&&!misoriented&&finite,
    degenerate,boundaryEdges,nonManifoldEdges,misoriented};
}
