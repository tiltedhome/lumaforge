import {icon,icons} from './icons.js';
import {PRESETS,DEFAULT_PATTERN,createPattern} from './patterns.js';
import {geometryDimensions} from './geometry.js';
import {createRenderer} from './renderer.js';
import {DEFAULT_PROJECT,loadProject,saveProject,parseProject} from './state.js';
import {drawPattern,thumbnail} from './previews.js';
import {encodeSTL,encodeGLB,encode3MF,encodeKit,encodePatternSVG} from './exports.js';
import {renderPatternEditor} from './editors.js';
import {renderOpticalMap} from './optical-map.js';

const $=s=>document.querySelector(s);
const el=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=content;return n};
function btn(label,fn,cls='toolbtn'){const b=el('button',cls,label);b.onclick=fn;return b}
let project=await loadProject(),view='Projection',section='Pattern',precision=false,perspective=true;
let revision=0,timer,worker,result,dirty=false,toastTimer,viewOptions={hardware:true},generationError='',pendingSave=0;
const past=[],future=[];
const views=['Projection','Pattern','Model','Manufacturing'];
const featured=['harmonic-bloom','orbit','flower','waves'];
const preset=id=>PRESETS.find(x=>x.id===id)||PRESETS[0];
const renderer=createRenderer($('#scene'),{onToggle:()=>toggleLED(),onCameraChange:name=>{perspective=name==='Perspective';$('#caption').textContent=name.toUpperCase()}});
try{document.documentElement.classList.toggle('light',localStorage.getItem('lumaforge-theme')==='light')}catch{}
function notify(message){$('#toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',4200)}
function save(){const seq=++pendingSave;$('#saved').innerHTML='<i></i>Saving…';saveProject(project).then(()=>{if(seq===pendingSave)$('#saved').innerHTML='<i></i>Saved locally'}).catch(()=>{$('#saved').textContent='Storage unavailable'})}
function record(){past.push(JSON.stringify(project));if(past.length>60)past.shift();future.length=0}
function update(patch,{pattern=false,rebuild=true,ui=true,remember=true}={}){
 const next=pattern?{...project,pattern:{...project.pattern,...patch}}:{...project,...patch};
 if(JSON.stringify(next)===JSON.stringify(project))return;
 try{geometryDimensions(next);if(pattern)createPattern(next.pattern)}catch(e){notify(e.message);syncUI();return}
 if(remember)record();project=next;save();
 if(ui){const opened=[...$('#controls').querySelectorAll('details[open]')].map(d=>d.querySelector('summary')?.textContent);syncUI();for(const d of $('#controls').querySelectorAll('details'))if(opened.includes(d.querySelector('summary')?.textContent))d.open=true}else updateHeader();
 if(rebuild)schedule();else refreshScene();
}
function schedule(immediate=false){
 dirty=true;generationError='';$('#stage').classList.add('loading');revision++;clearTimeout(timer);
 if(worker?.busy){worker.terminate();worker=null}
 timer=setTimeout(()=>{
  if(!worker){
   worker=new Worker(new URL('./generation.worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(data.revision!==revision)return;
    worker.busy=false;$('#stage').classList.remove('loading');
    if(data.error){generationError=data.error;notify(data.error);return}
    result=data;dirty=false;refreshScene();if(view==='Manufacturing')diagnostics();updateHeader()
   };
   worker.onerror=e=>{generationError='Generation failed. Change a parameter to retry.';$('#stage').classList.remove('loading');notify(generationError);worker?.terminate();worker=null;console.error(e.message)}
  }
  worker.busy=true;worker.postMessage({project,precision,revision});
 },immediate?0:90)
}
function refreshScene(){
 if(result&&['Projection','Model'].includes(view))renderer.update({geometry:result.geometry,illumination:result.illumination,project:{...project,material:project.finish},view:view.toLowerCase()});
 if(view==='Pattern')targetPreview();
}
function targetPreview(){const canvas=$('#target'),box=$('#stage').getBoundingClientRect(),w=Math.min(900,Math.round(box.width)),h=Math.round(w*box.height/box.width);if(w&&h)drawPattern(canvas,project.pattern,{width:w,height:h,fit:.83})}
function updateHeader(){
 $('#project-name').textContent=preset(project.pattern.id).name;
 $('#undo').disabled=!past.length;$('#redo').disabled=!future.length;
 $('#dimension').textContent=(project.shape==='round'?'Ø '+project.diameter:project.width+' □')+' × '+project.depth+' mm';
 $('#light-info').textContent=project.temperature+' K';
 $('#led').classList.toggle('off',!project.led);$('#led').innerHTML='<i></i>LED '+(project.led?'on':'off');$('#led').setAttribute('aria-pressed',String(project.led));
}
function toggleLED(){update({led:!project.led},{rebuild:false,ui:false})}
function chooseView(name){
 view=name;
 $('#views').querySelectorAll('button').forEach(n=>{const selected=n.dataset.name===name;n.classList.toggle('active',selected);n.setAttribute('aria-pressed',String(selected))});
 $('#scene').hidden=!['Projection','Model'].includes(view);$('#target').hidden=view!=='Pattern';$('#manufacturing').hidden=view!=='Manufacturing';
 $('#camera').hidden=$('#scene').hidden;$('#stage-legend').hidden=view==='Manufacturing';$('#stage-badges').hidden=view==='Manufacturing';$('#quality').hidden=view!=='Projection';
 $('#live').innerHTML='<i></i>'+({Projection:'LIVE PREVIEW',Pattern:'TARGET MASK',Model:'PRINTABLE MESH'}[view]||'');
 $('#caption').textContent=view==='Pattern'?'WALL COORDINATES':perspective?'PERSPECTIVE':'FRONT VIEW';
 if(view==='Pattern')selectSection('Pattern');else if(view==='Model')selectSection('Housing');else if(view==='Manufacturing')selectSection('Print');else selectSection(section==='Print'?'Pattern':section);
 refreshScene();if(view==='Manufacturing')diagnostics()
}
function selectSection(name){section=name;const tabs=$('#controls-tabs');tabs.replaceChildren();for(const s of (view==='Manufacturing'?['Print','Housing','Light']:['Pattern','Housing','Light'])){const b=btn(s,()=>selectSection(s),section===s?'active':'');b.setAttribute('aria-pressed',String(section===s));tabs.append(b)}renderControls()}
function fieldset(parent,title){const group=el('div','fieldset'),h=el('div','field-section',title.toUpperCase());group.append(h);parent.append(group);return group}
function range(parent,label,key,min,max,step,unit='',isPattern=false,rebuild=true){
 const field=el('div','field'),line=el('div','field-top'),caption=el('label',null,label),box=el('span','number-box'),num=el('input'),slider=el('input');
 const val=(isPattern?project.pattern:project)[key]??min;let last=val;
 slider.id='range-'+key;caption.htmlFor=slider.id;num.setAttribute('aria-label',label+' value');
 for(const n of [num,slider]){n.min=min;n.max=max;n.step=step;n.value=val}
 num.type='number';slider.type='range';slider.value=val;
 const paint=v=>slider.style.setProperty('--pct',Math.min(100,Math.max(0,(v-min)/(max-min)*100))+'%');paint(val);
 slider.oninput=()=>{const v=+slider.value;num.value=v;paint(v);if(!rebuild){update({[key]:v},{pattern:isPattern,rebuild:false,ui:false,remember:last===val});last=v}};
 function apply(v){if(!Number.isFinite(v)||v<min||v>max){notify(label+' must be between '+min+' and '+max);num.value=val;return}update({[key]:v},{pattern:isPattern,rebuild,ui:true})}
 slider.onchange=()=>apply(+slider.value);num.onchange=()=>apply(num.valueAsNumber);
 box.append(num,document.createTextNode(unit));line.append(caption,box);field.append(line,slider);parent.append(field)
}
function select(parent,label,key,values,isPattern=false,rebuild=true){
 const wrap=el('label','inline-control',label),s=el('select');s.setAttribute('aria-label',label);
 for(const item of values){const [v,name]=Array.isArray(item)?item:[item,item];const option=el('option',null,name);option.value=v;s.append(option)}
 s.value=(isPattern?project.pattern:project)[key];s.onchange=()=>update({[key]:s.value},{pattern:isPattern,rebuild});wrap.append(s);parent.append(wrap)
}
function toggle(parent,label,checked,fn){const l=el('label','inline-control',label),input=el('input','toggle');input.type='checkbox';input.checked=checked;input.onchange=()=>fn(input.checked);l.append(input);parent.append(l)}
function advanced(parent,title='Advanced parameters'){const d=el('details'),s=el('summary',null,title);d.append(s);parent.append(d);return d}
function renderControls(){
 const c=$('#controls');c.replaceChildren();
 if(section==='Pattern'){
  const g=fieldset(c,'Active preset'),r=el('div','select-row'),p=preset(project.pattern.id),name=btn('',gallery,'select-item'),img=el('img');img.src=thumbnail(p.id,Math.max(0,featured.indexOf(p.id)));img.alt='';name.append(img,el('span',null,p.name));name.insertAdjacentHTML('beforeend',icon('down'));r.append(name);
  const shuffle=btn('',randomize);shuffle.innerHTML=icon('shuffle');shuffle.title='Randomize variation';shuffle.setAttribute('aria-label','Randomize variation');r.append(shuffle);g.append(r);
  const edit=el('div');g.append(edit);renderPatternEditor(edit,project,patch=>update(patch,{pattern:true}),notify);
  const f=fieldset(c,'Pattern parameters');
  range(f,'Symmetry','symmetry',2,24,1,'',true);range(f,'Complexity','complexity',1,8,1,'',true);range(f,'Rotation','rotation',-180,180,1,'°',true);range(f,'Aperture width','apertureWidth',.015,.18,.001,'',true);
  const a=advanced(f);for(const spec of [['Density','density',.1,1,.01],['Scale','scale',.5,1.5,.01],['Phase','phase',-180,180,1,'°'],['Harmonics','harmonics',1,8,1],['Curvature','curvature',.3,2,.05],['Randomness','randomness',0,1,.01],['Recursion depth','recursionDepth',1,5,1],['Negative space','negativeSpace',.1,.9,.01],['Seed','seed',1,99999,1]])range(a,...[...spec.slice(0,5),spec[5]||'',true]);
  const l=fieldset(c,'Light source');lightSummary(l);
 }else if(section==='Housing'){
  const g=fieldset(c,'Enclosure');select(g,'Housing shape','shape',[['round','Round'],['square','Square']]);range(g,project.shape==='round'?'Diameter':'Width',project.shape==='round'?'diameter':'width',60,160,1,'mm');if(project.shape==='square')range(g,'Corner radius','cornerRadius',0,30,.5,'mm');
  range(g,'Depth','depth',36,75,1,'mm');range(g,'Wall thickness','thickness',1,4,.1,'mm');select(g,'Housing finish','finish',['Graphite','Chalk','Brass','Slate'],false,false);
  const a=advanced(g,'Hardware and clearances');
  for(const spec of [['Printer clearance','clearance',0,1,.05],['Button diameter','buttonDiameter',6,24,.5],['Mount diameter','mountDiameter',20,36,.5],['Screw bore','screwDiameter',2,6,.1],['Cable exit','cableWidth',3,10,.1],['Substrate diameter','substrateDiameter',8,26,.5],['Substrate thickness','substrateThickness',.6,4,.1],['Heatsink diameter','heatsinkDiameter',14,42,.5],['Heatsink height','heatsinkHeight',2,12,.5],['PCB width','pcbWidth',6,22,.5],['PCB length','pcbLength',6,30,.5],['PCB thickness','pcbThickness',.6,3,.1]])range(a,...spec,'mm');
  if('cableAngle' in project)range(a,'Cable exit direction','cableAngle',0,359,1,'°');
  if(view==='Model'){const f=fieldset(c,'Model inspection');for(const [label,key] of [['Wireframe','wireframe'],['Transparent shell','transparent'],['Cross-section','section'],['Exploded assembly','exploded'],['Hardware','hardware']])toggle(f,label,!!viewOptions[key],v=>{viewOptions={...viewOptions,[key]:v};renderer.options(viewOptions)});
   if(result){const a=advanced(f,'Component visibility');for(const m of result.geometry.components)toggle(a,m.name,viewOptions.visible?.[m.name]!==false,v=>{viewOptions.visible={...viewOptions.visible,[m.name]:v};renderer.options(viewOptions)})}
  }
 }else if(section==='Light'){
  const g=fieldset(c,'Single LED');toggle(g,'Emitter enabled',project.led,toggleLED);range(g,'Brightness','brightness',.1,2,.05,'×');range(g,'Color temperature','temperature',2200,6500,50,'K',false,false);range(g,'Emitting area width','emitterSize',0,3.5,.1,'mm');range(g,'Emitter height','emitterZ',22,40,.5,'mm');range(g,'Beam angle (FWHM)','beamAngle',60,175,1,'°');
  const w=fieldset(c,'Wall and exposure');range(w,'Exposure','exposure',.1,5,.1,'×',false,false);range(w,'Ambient light','ambient',.02,1,.01,'',false,false);const l=el('label','inline-control','Wall color'),i=el('input');i.type='color';i.value=project.wallColor;i.onchange=()=>update({wallColor:i.value},{rebuild:false});l.append(i);w.append(l);
 }else{
  const g=fieldset(c,'Print settings');select(g,'Material','material',['PETG','PLA','ASA','ABS']);select(g,'Print orientation','printOrientation',[['back','Wall side down'],['front','Front side down'],['side','Side down']]);
  for(const spec of [['Nozzle diameter','nozzle',.2,1,.05],['Layer height','layerHeight',.08,.4,.01],['Minimum feature','minFeature',.5,3,.1],['Stencil bridge','bridgeWidth',.8,3,.1],['Build volume per axis','buildVolume',80,350,5]])range(g,...spec,'mm');
 }
}
function lightSummary(g){const item=el('div','source-summary');item.innerHTML='<span class="emitter-symbol">'+icon('projection')+'</span><div><strong>Single LED</strong><small>3535 footprint · 3 W class</small></div>';const b=btn('',()=>selectSection('Light'),'iconbtn');b.innerHTML=icon('chevron');b.setAttribute('aria-label','Edit light source');item.append(b);g.append(item)}
function randomize(){const buf=new Uint32Array(3);crypto.getRandomValues(buf);update({seed:1+buf[0]%99999,symmetry:4+buf[1]%15,phase:buf[2]%180},{pattern:true})}
function card(id,index){const p=preset(id),b=btn('',()=>{update({id},{pattern:true});if($('#dialog').open)$('#dialog').close()},'card'+(project.pattern.id===id?' selected':''));const img=el('img','thumb');img.src=thumbnail(id,index);img.alt='';b.append(img,el('strong',null,p.name),el('small',null,p.family));return b}
function cards(){const area=$('#cards');area.replaceChildren(...featured.map((id,i)=>card(id,i)))}
function modal(title){const d=$('#dialog');$('#dialog-title').textContent=title;const body=$('#dialog-body');body.replaceChildren();if(!d.open)d.showModal();return body}
function gallery(){
 const container=modal('Pattern library'),search=el('input','search'),grid=el('div','gallery');search.type='search';search.placeholder='Search patterns or families';search.setAttribute('aria-label',search.placeholder);container.append(search,grid);
 const filter=()=>grid.replaceChildren(...PRESETS.filter(p=>(p.name+' '+p.family).toLowerCase().includes(search.value.toLowerCase())).map((p,i)=>card(p.id,i)));
 search.oninput=filter;filter()
}
function diagnostics(){
 const box=$('#manufacturing');box.replaceChildren();box.append(el('h2',null,'Manufacturing review'));if(!result){box.append(el('p','note','Generating print geometry…'));return}
 const r=result.report,metrics=el('div','metrics');
 for(const [label,value] of [['Solid volume',r.volumeCm3.toFixed(1)+' cm³'],['Solid mass',r.massG.toFixed(1)+' g'],['Extrusion time',Math.round(r.minutes)+' min']]){const b=el('div','metric');b.append(el('small',null,label),el('strong',null,value));metrics.append(b)}
 box.append(metrics,el('p','note',`Estimates use solid ${project.material} at ${r.assumptions.densityGcm3} g/cm³ and 45 mm/s. Slicer travel, supports and infill change the result.`));
 const map=el('div');box.append(map);renderOpticalMap(map,result);
 for(const check of r.checks){const row=el('div','check '+check.status);row.append(el('b',null,check.status.toUpperCase()),document.createTextNode(check.label),el('p',null,check.detail));box.append(row)}
}
function download(bytes,name,type){const blob=bytes instanceof Blob?bytes:new Blob([bytes],{type}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function action(body,label,detail,fn){const b=btn('',async()=>{try{await fn()}catch(e){notify(e.message)}},'dialog-action');b.append(el('strong',null,label),el('small',null,detail));body.append(b)}
function slug(){return 'lumaforge-'+project.pattern.id}
function jsonExport(){download(JSON.stringify(project,null,2),slug()+'.json','application/json')}
function exportDialog(){
 const body=modal('Export design');const make=(label,ext,fn,type='application/octet-stream')=>action(body,label,ext.toUpperCase(),()=>{if(dirty||!result)throw Error(generationError||'Geometry is updating. Try again when the preview is ready.');download(fn(),slug()+'-'+label.toLowerCase().split(' ').join('-')+'.'+ext,type)});
 make('Housing STL','stl',()=>encodeSTL(result.geometry.housing));make('Wall mount STL','stl',()=>encodeSTL(result.geometry.mount));make('Front cap STL','stl',()=>encodeSTL(result.geometry.cap));make('Assembly STL','stl',()=>encodeSTL(result.geometry.components));make('Assembly 3MF','3mf',()=>encode3MF(result.geometry.components));make('Visualization GLB','glb',()=>encodeGLB(result.geometry.components));make('Print kit ZIP','zip',()=>encodeKit(result.geometry,project));
 action(body,'Target mask SVG','SVG',()=>download(encodePatternSVG(createPattern(project.pattern)),slug()+'-target.svg','image/svg+xml'));action(body,'Target mask PNG','PNG',async()=>{const c=el('canvas');drawPattern(c,project.pattern,{grid:false,width:768,height:768,fit:1,color:'#ffffff'});download(await new Promise(r=>c.toBlob(r)),slug()+'-target.png','image/png')});
 action(body,'Projection PNG','PNG',()=>{if(dirty||!result)throw Error('Wait for the current projection.');const {width,height,irradiance,peak}=result.illumination,c=el('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d'),im=ctx.createImageData(width,height);irradiance.forEach((v,i)=>{const n=project.led?Math.sqrt(v/(peak||1)):0;im.data.set([255*n,184*n,102*n,255],i*4)});ctx.putImageData(im,0,0);c.toBlob(blob=>download(blob,slug()+'-irradiance.png','image/png'))});
 action(body,'Project JSON','JSON',jsonExport)
}
function filePick(accept,fn){const file=$('#file');file.accept=accept;file.value='';file.onchange=async()=>{try{if(file.files[0])await fn(file.files[0])}catch(e){notify(e.message)}};file.click()}
function replaceProject(next){record();project=next;save();syncUI();schedule(true)}
function projectDialog(){const b=modal('Project');action(b,'Download project','JSON',jsonExport);action(b,'Open project','JSON',()=>filePick('.json',async f=>{if(f.size>2000000)throw Error('Project exceeds 2 MB.');const next=parseProject(await f.text());replaceProject(next);$('#dialog').close()}));action(b,'New design','Default settings',()=>{replaceProject(structuredClone(DEFAULT_PROJECT));$('#dialog').close()});action(b,'Find a setting','Search inspector',settingsSearch)}
function settingsSearch(){const b=modal('Find a setting'),i=el('input','search'),list=el('div');i.type='search';i.placeholder='Search parameter names';i.setAttribute('aria-label','Search settings');b.append(i,list);const old=section,items=[];for(const sec of ['Pattern','Housing','Light','Print']){section=sec;renderControls();for(const l of $('#controls').querySelectorAll('label')){const label=l.childNodes[0]?.textContent;if(label)items.push([label,sec])}}section=old;renderControls();
 function draw(){list.replaceChildren();for(const [label,sec] of items.filter(([l])=>l.toLowerCase().includes(i.value.toLowerCase())).slice(0,35))action(list,label,sec,()=>{$('#dialog').close();chooseView(sec==='Print'?'Manufacturing':'Projection');selectSection(sec);$('#inspector').classList.remove('collapsed');const l=[...$('#controls').querySelectorAll('label')].find(n=>n.childNodes[0]?.textContent===label);if(l){const d=l.closest('details');if(d)d.open=true;l.scrollIntoView({block:'center'});(l.control||l.querySelector('input,select'))?.focus()}})}i.oninput=draw;draw()}
function historyMove(from,to){if(!from.length)return;to.push(JSON.stringify(project));project=parseProject(from.pop());save();syncUI();schedule(true)}
function syncUI(){updateHeader();cards();selectSection(section);refreshScene()}
for(const v of views){const b=btn(v,()=>chooseView(v),'viewtab');b.dataset.name=v;b.insertAdjacentHTML('afterbegin',icon(v.toLowerCase()));$('#views').append(b)}
$('#led').onclick=toggleLED;$('#undo').onclick=()=>historyMove(past,future);$('#redo').onclick=()=>historyMove(future,past);$('#export').onclick=exportDialog;$('#projects').onclick=projectDialog;$('#browse').onclick=gallery;$('#close').onclick=()=>$('#dialog').close();
$('#dialog').onclick=e=>{if(e.target===$('#dialog')&&e.offsetX<0)$('#dialog').close()};
$('#theme').onclick=()=>{const light=document.documentElement.classList.toggle('light');try{localStorage.setItem('lumaforge-theme',light?'light':'dark')}catch{}};
$('#sheet').onclick=()=>{const closed=$('#inspector').classList.toggle('collapsed');$('#sheet').setAttribute('aria-expanded',String(!closed))};$('#sheet').setAttribute('aria-expanded','true');
$('#quality').onclick=()=>{precision=!precision;$('#quality').innerHTML=(precision?'Precision · 16 rays':'Real-time')+icon('down');schedule(true)};
$('#zin').onclick=()=>renderer.zoom(1.2);$('#zout').onclick=()=>renderer.zoom(1/1.2);$('#orbit').onclick=()=>{perspective=!perspective;renderer.setCamera(perspective?'perspective':'front');$('#caption').textContent=perspective?'PERSPECTIVE':'FRONT VIEW'};$('#reset').onclick=()=>{perspective=false;renderer.reset();renderer.setCamera('front');$('#caption').textContent='FRONT VIEW'};
$('#fullscreen').onclick=async()=>{const stage=$('#stage');if(document.fullscreenElement)await document.exitFullscreen();else if(stage.requestFullscreen)try{await stage.requestFullscreen()}catch{stage.classList.toggle('fake-full')}else stage.classList.toggle('fake-full')};
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#stage').classList.remove('fake-full');if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea')){e.preventDefault();if(e.shiftKey)historyMove(future,past);else historyMove(past,future)}});
new ResizeObserver(()=>{if(view==='Pattern')targetPreview()}).observe($('#stage'));
icons();cards();updateHeader();chooseView('Projection');schedule(true);
