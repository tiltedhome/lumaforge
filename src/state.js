import {GEOMETRY_DEFAULTS,geometryDimensions} from './geometry.js';
import {DEFAULT_PATTERN,createPattern} from './patterns.js';
export const DEFAULT_PROJECT={...GEOMETRY_DEFAULTS,version:1,pattern:{...DEFAULT_PATTERN}, led:true,brightness:1,temperature:2700,ambient:.25,exposure:1,wallColor:'#413a32',finish:'Graphite',material:'PETG',printOrientation:'back',emitterSize:1.6,beamAngle:120,nozzle:.4,layerHeight:.2,buildVolume:220};
export function parseProject(raw){
 if(typeof raw!=='string'||raw.length>2000000) throw Error('Project exceeds the 2 MB limit.');
 const data=JSON.parse(raw);
 if(data.version!==1||!data.pattern||typeof data.pattern!=='object')throw Error('A version 1 LumaForge project is required.');
 const project={...DEFAULT_PROJECT};
 for(const [key,value] of Object.entries(DEFAULT_PROJECT)){
   if(key==='pattern'||key==='version'||data[key]===undefined)continue;
   if(typeof data[key]!==typeof value||(typeof value==='number'&&!Number.isFinite(data[key])))throw Error('Invalid project value for '+key);
   project[key]=data[key];
 }
 if(!['round','square'].includes(project.shape)||!/^#[0-9a-f]{6}$/i.test(project.wallColor))throw Error('Invalid housing shape or wall color.');
 project.pattern={...DEFAULT_PATTERN,...data.pattern};
 geometryDimensions(project);createPattern(project.pattern);return project;
}
function openDB(){return new Promise((resolve,reject)=>{const request=indexedDB.open('lumaforge',1);request.onupgradeneeded=()=>request.result.createObjectStore('projects');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
let db;
async function database(){return db??=await openDB()}
export async function loadProject(){try{const d=await database();const value=await new Promise((res,rej)=>{const r=d.transaction('projects').objectStore('projects').get('current');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});if(value)return parseProject(value)}catch{}try{return parseProject(localStorage.getItem('lumaforge-project'))}catch{return structuredClone(DEFAULT_PROJECT)}}
export async function saveProject(p){const raw=JSON.stringify(p);try{const d=await database();await new Promise((res,rej)=>{const t=d.transaction('projects','readwrite');t.objectStore('projects').put(raw,'current');t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}catch{localStorage.setItem('lumaforge-project',raw)}}
