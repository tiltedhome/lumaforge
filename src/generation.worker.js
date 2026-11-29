import {buildGeometry,geometryDimensions} from './geometry.js';
import {createPattern} from './patterns.js';
import {renderProjection,analyzeProjection} from './optics.js';
import {manufacturingReport} from './validation.js';
let cached;
self.onmessage=({data:{project,precision,revision}})=>{
 try{
  const {pattern,brightness,temperature,led,ambient,exposure,wallColor,emitterSize,beamAngle,finish,...design}=project;
  const key=JSON.stringify([design,pattern]);
  if(cached?.key!==key){
   const d=geometryDimensions(project), fn=createPattern(pattern);
   const target=(x,y)=>fn(x/d.wallRadius,y/d.wallRadius);
   const geometry=buildGeometry(project,target);
   cached={key,d,target,geometry,report:manufacturingReport(geometry,project)};
  }
  const {geometry,report,target,d}=cached;
  const extent=d.wallRadius*(project.shape==='square'?1.48:1.16);
  const samples=precision?16:4;
  const illumination=renderProjection(geometry,{extent,resolution:precision?512:384,samples,emitterSize,beamAngle,brightness});
  const footprint=(x,y)=>{if(d.shape==='round')return Math.hypot(x,y)<=d.radius;
    const c=Math.min(d.cornerRadius,d.radius),dx=Math.abs(x)-d.radius+c,dy=Math.abs(y)-d.radius+c;return Math.hypot(Math.max(dx,0),Math.max(dy,0))+Math.min(Math.max(dx,dy),0)<=c};
  const analysis=analyzeProjection(illumination,target,{footprint});
  self.postMessage({revision,geometry,report,illumination,analysis});
 }catch(error){self.postMessage({revision,error:error.message})}
};
