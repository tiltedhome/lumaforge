import { beamExponent } from "./surface-light.js";
import { coat, lightColor, meshesForScene } from "./render-materials.js";

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 visibility;
out vec4 incidentVisibility;
uniform mat4 camera;
uniform float offsetZ;
out vec3 p,n,edge;
void main(){
  p=position+vec3(0.,0.,offsetZ);
  n=normal;
  incidentVisibility=visibility;
  edge=vec3(gl_VertexID%3==0,gl_VertexID%3==1,gl_VertexID%3==2);
  gl_Position=camera*vec4(p,1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 p,n,edge;
in vec4 incidentVisibility;
uniform sampler2D beam;
uniform vec3 wall,light,surface,eye,source,emitted;
uniform float sourceGain,exponent,dieOffset;
uniform float extent,gain,ambient,exposure,radius,shape,buttonRadius;
uniform float isWall,model,wire,section,alpha,button,cap,fast;
out vec4 result;
float hash(vec2 q) {
  vec3 a=fract(vec3(q.xyx)*.1031);
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float grain(vec2 q){
  vec2 ip=floor(q), f=fract(q); f=f*f*(3.-2.*f);
  return mix(mix(hash(ip),hash(ip+vec2(1,0)),f.x),mix(hash(ip+vec2(0,1)),hash(ip+1.),f.x),f.y);
}
void main(){
  if(isWall>.5){
    vec2 uv=vec2(.5+p.x/(2.*extent),.5-p.y/(2.*extent));
    float irradiance=0.;
    if(all(greaterThanEqual(uv,vec2(0))) && all(lessThanEqual(uv,vec2(1)))) irradiance=pow(texture(beam,uv).r,4.)*gain;
    float speckle=hash(floor(p.xy*4.));
    float stone=fast>.5 ? .015+speckle*.024 : grain(p.xy*.36)*.023+grain(p.xy*.041)*.020+speckle*.024;
    vec3 wallBase=wall*(.34+.52*sqrt(ambient));
    vec2 shadowPosition=p.xy-vec2(.17,-.30)*radius;
    float radial=mix(length(shadowPosition),max(abs(shadowPosition.x),abs(shadowPosition.y)),shape);
    float occlusion=smoothstep(.55*radius,1.67*radius,radial);
    float centre=1.-smoothstep(radius,6.*radius,length(p.xy));
    float roomLight=exp(-dot((p.xy-vec2(-1.3,1.65)*radius)/radius,(p.xy-vec2(-1.3,1.65)*radius)/radius)*.052);
    vec3 bg=wallBase*(.41+.18*centre+.37*roomLight+stone+.27*occlusion)+stone*.41;
    float intensity=1.-exp(-29.*sqrt(max(0.,irradiance*exposure)));
    vec3 litColor=mix(light,sqrt(light),pow(intensity,2.)*.85);
    vec3 rgb=mix(bg,litColor,intensity*(.95+stone*.60));
    if(model>.5){
      float dist=length(fract(p.xy/10.+.5)-.5);
      float dotAlpha=1.-smoothstep(.035,.065,dist);
      rgb=mix(vec3(.112,.127,.126)+stone*.28,vec3(.26,.29,.27),dotAlpha*.7);
    }
    result=vec4(rgb,1);
    return;
  }
  if(section>.5 && p.x>0.) discard;
  vec3 N=wire>.5 ? normalize(n) : normalize(cross(dFdx(p),dFdy(p)))*(gl_FrontFacing ? 1. : -1.);
  if(cap>.5 && N.z>.64) {
    // Subpixel grooves average to the underlying front normal.
    float footprint=max(length(dFdx(p.xy)),length(dFdy(p.xy)));
    N=normalize(mix(N,vec3(0.,0.,1.),smoothstep(.18,.8,footprint)*.94));
  }
  vec3 key=normalize(vec3(.98*radius-p.x,-1.32*radius-p.y,1.46*radius));
  float lambert=max(dot(N,key),0.);
  float spec=pow(max(dot(normalize(eye+key),N),0.),12.);
  float studio=clamp(.55+.38*(-p.x+p.y)/radius,0.,1.);
  float ringLight=pow(abs(dot(normalize(p.xy+vec2(.001)),vec2(-.71,.704))),5.);
  float fresnel=pow(1.-abs(dot(eye,N)),3.);
  float radial=length(p.xy);
  float grainScale=max(fwidth(radial),.001);
  float fine=.014*cos(radial*9.)*(1.-smoothstep(.15,.5,grainScale))*abs(N.z);
  float side=.018*cos(p.z*7.)*(1.-abs(N.z))*(1.-smoothstep(.18,.56,fwidth(p.z)));
  float rough=(hash(floor(p.xy*7.)+p.z)-.5)*.016;
  vec3 rgb=surface*(.24+.78*lambert+.15*sqrt(ambient)+studio*.18)+vec3(spec*.11+fine*.35+side+rough*.35);
  rgb+=vec3(.048,.043,.034)*ringLight*abs(N.z);
  rgb+=fresnel*.034;
  if (sourceGain>0. && dot(incidentVisibility,vec4(1.))>0.){
    float irradiance=0.;
    for(int k=0;k<4;k++){
      vec2 corner=vec2(k%2==0 ? -1.:1., k<2 ? -1.:1.);
      vec3 toLED=source+vec3(corner*dieOffset,0.)-p;
      float d2=max(dot(toLED,toLED),.0001);
      vec3 L=toLED*inversesqrt(d2);
      irradiance+=.25*sourceGain*incidentVisibility[k]*pow(max(L.z,0.),exponent)*max(dot(N,L),0.)*source.z*source.z/d2;
    }
    // Reflectance and a shared tone curve turn incident power into display RGB.
    float albedo=max(surface.r,max(surface.g,surface.b));
    vec3 reflected=emitted*sqrt(surface/max(.0001,albedo));
    float intensity=1.-exp(-29.*sqrt(max(0.,irradiance*albedo/.255)));
    rgb=mix(rgb,mix(reflected,sqrt(reflected),intensity*intensity*.85),intensity);
  }
  if(button>.5 && N.z>.9){
    // High-contrast on/off marking on the physical push-button face.
    vec2 q=p.xy/buttonRadius;
    float rim=1.-smoothstep(.012,.045,abs(length(q)-.91));
    float aa=max(fwidth(q.x)*.75,.014);
    float arc=abs(length(q)-.30)-.035;
    if(q.y>0. && abs(q.x)<.11) arc=1.;
    float bar=length(vec2(q.x,q.y-clamp(q.y,.05,.39)))-.04;
    float ink=1.-smoothstep(-aa,aa,min(arc,bar));
    rgb=rgb*.68+vec3(.08)*rim+vec3(.52,.49,.42)*ink;
  }
  if(wire>.5) {
    vec3 widths=fwidth(edge)*1.0;
    vec3 coverage=smoothstep(vec3(0.),widths,edge);
    rgb=mix(vec3(.68,.78,.73),rgb,min(min(coverage.x,coverage.y),coverage.z));
  }
  result=vec4(rgb,alpha);
}`;

function createProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  return program;
}

function expand(mesh) {
  const { positions, indices } = mesh,
    out = new Float32Array(indices.length * 6);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3,
      b = indices[t + 1] * 3,
      c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a],
      uy = positions[b + 1] - positions[a + 1],
      uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a],
      vy = positions[c + 1] - positions[a + 1],
      vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    for (let k = 0; k < 3; k++) {
      const j = indices[t + k] * 3,
        o = (t + k) * 6;
      out[o] = positions[j];
      out[o + 1] = positions[j + 1];
      out[o + 2] = positions[j + 2];
      out[o + 3] = nx / length;
      out[o + 4] = ny / length;
      out[o + 5] = nz / length;
    }
  }
  return out;
}

export function webglBackend(gl) {
  const program = createProgram(gl);
  const uniform = Object.fromEntries(
    [
      "camera",
      "offsetZ",
      "extent",
      "gain",
      "ambient",
      "exposure",
      "isWall",
      "wire",
      "section",
      "alpha",
      "button",
      "surface",
      "eye",
      "wall",
      "light",
      "radius",
      "model",
      "shape",
      "buttonRadius",
      "fast",
      "cap",
      "source",
      "sourceGain",
      "exponent",
      "dieOffset",
      "emitted",
    ].map((key) => [key, gl.getUniformLocation(program, key)]),
  );
  const buffers = new Map();
  let previousGeometry,
    previousLight,
    peak = 1;
  const texture = gl.createTexture(),
    backdropKey = {};
  function upload(key, data, indices = null, visibility = null) {
    const vao = gl.createVertexArray(),
      vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let ebo = null;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, indices ? 12 : 24, 0);
    if (indices) {
      ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    } else {
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    }
    gl.vertexAttrib4f(2, 0, 0, 0, 0);
    let lightBuffer = null;
    if (visibility) {
      lightBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, lightBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, visibility, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    }
    buffers.set(key, {
      lightBuffer,
      vao,
      vbo,
      ebo,
      count: indices ? indices.length : data.length / 6,
    });
  }
  function release(key) {
    const { vao, vbo, ebo, lightBuffer } = buffers.get(key);
    if (lightBuffer) gl.deleteBuffer(lightBuffer);
    if (ebo) gl.deleteBuffer(ebo);
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(vbo);
    buffers.delete(key);
  }
  upload(
    backdropKey,
    new Float32Array(
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ].flatMap(([x, y]) => [x * 8000, y * 8000, -0.05, 0, 0, 1]),
    ),
  );
  function paint(state, camera) {
    if (gl.isContextLost()) return;
    const { width, height } = camera;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.1, 0.105, 0.096, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const { geometry, illumination, project, view, settings } = state;
    if (illumination !== previousLight || previousLight === undefined) {
      previousLight = illumination ?? null;
      const array = illumination?.data || illumination?.irradiance;
      peak = illumination?.peak || 1;
      const encoded = array
        ? Uint8Array.from(array, (i) =>
            Math.round(
              255 * Math.pow(Math.min(1, Math.max(0, i / peak)), 0.25),
            ),
          )
        : new Uint8Array([0]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        illumination?.width || 1,
        illumination?.height || 1,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        encoded,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (geometry !== previousGeometry) {
      for (const key of buffers.keys()) if (key !== backdropKey) release(key);
      previousGeometry = geometry;
    }
    const palette = coat(project),
      model = view === "model";
    gl.uniform3fv(uniform.wall, palette.wall);
    gl.uniform3fv(uniform.light, palette.light);
    gl.uniform3fv(uniform.eye, camera.normal);
    gl.uniform3fv(uniform.source, geometry?.source || [0, 0, 32]);
    gl.uniform3fv(uniform.emitted, lightColor(project.temperature));
    gl.uniformMatrix4fv(uniform.camera, false, camera.matrix);
    const params = {
      extent: illumination?.extent || 160,
      gain: project.led !== false && !model ? peak : 0,
      ambient: palette.ambient,
      exposure: palette.exposure,
      isWall: 1,
      wire: 0,
      section: 0,
      alpha: 1,
      button: 0,
      cap: 0,
      sourceGain:
        project.led !== false && !model
          ? (project.brightness ?? 1) * (project.exposure ?? 1)
          : 0,
      dieOffset: (geometry?.surfaceEmitterSize ?? 0) / 4,
      exponent: beamExponent(project.beamAngle),
      fast: Number(!!state.interacting),
      offsetZ: 0,
      buttonRadius: (project.buttonDiameter || 14) / 2,
      radius:
        ((project.shape === "square" ? project.width : project.diameter) ||
          96) / 2,
      model: Number(model),
      shape: Number(project.shape === "square"),
    };
    for (const [key, v] of Object.entries(params))
      gl.uniform1f(uniform[key], v);
    function draw(key) {
      const { vao, count, ebo } = buffers.get(key);
      gl.bindVertexArray(vao);
      if (ebo) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, count);
    }
    if (model) gl.depthMask(false);
    draw(backdropKey);
    gl.depthMask(true);
    gl.uniform1f(uniform.isWall, 0);
    gl.uniform1f(uniform.wire, Number(model && !!settings.wireframe));
    gl.uniform1f(uniform.section, Number(model && !!settings.section));
    const meshes = meshesForScene(state).sort(
      (a, b) =>
        Number(a.transparent) - Number(b.transparent) ||
        Number(b.mesh.name === "Front cap") -
          Number(a.mesh.name === "Front cap"),
    );
    const wired = model && settings.wireframe;
    for (const item of meshes) {
      const key = wired ? item.mesh.indices : item.mesh;
      if (!buffers.has(key)) {
        if (wired) upload(key, expand(item.mesh));
        else
          upload(
            key,
            item.mesh.positions,
            item.mesh.indices,
            item.mesh.sourceSamples,
          );
      }
      if (item.transparent || (model && settings.section))
        gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);
      gl.uniform1f(uniform.cap, Number(item.mesh.name === "Front cap"));
      gl.uniform3fv(uniform.surface, item.color);
      gl.uniform1f(uniform.button, Number(item.button));
      gl.uniform1f(uniform.offsetZ, item.offset);
      gl.uniform1f(uniform.alpha, item.transparent ? 0.29 : 1);
      if (item.transparent) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      }
      draw(key);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
  return {
    paint,
    dispose() {
      for (const k of buffers.keys()) release(k);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}
