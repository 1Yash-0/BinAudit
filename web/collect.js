/* BinAudit Collect: scan the wall label, then photograph the bin. Everything stays on this device. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const DB='binaudit-collect-v1',STORE='photos';
const W=()=>window.BinAuditWarden;
const day=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const hhmm=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const buzz=p=>{try{navigator.vibrate&&navigator.vibrate(p);}catch{}};
let stream=null,track=null,label=null,busy=false,isOpen=false,camBlocked=false;
let gen=0,loop=0,timer=0,flip=false,lastBad=0,detector=null;
let undoTimer=0,opener=null,navState=null,inerted=[],thumbs=[];

// ---------- storage (IndexedDB, this device only)
function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:'id'});s.createIndex('day','day');};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
async function tx(mode,fn){const d=await db();return new Promise((ok,no)=>{const t=d.transaction(STORE,mode),s=t.objectStore(STORE);const req=fn(s);t.oncomplete=()=>{d.close();ok(req&&'result' in req?req.result:req);};t.onerror=t.onabort=()=>{d.close();no(t.error);};});}
const put=rec=>tx('readwrite',s=>s.put(rec));
const del=id=>tx('readwrite',s=>s.delete(id));
const todays=()=>tx('readonly',s=>s.index('day').getAll(day()));

// ---------- labels
const cap=s=>String(s).toLowerCase().replace(/(^|[-\s])[a-z]/g,m=>m.toUpperCase());
function readTag(text){
  const w=W();if(!w||typeof text!=='string')return null;
  const v2=w.decodeSelfTag&&w.decodeSelfTag(text);
  if(v2)return {tag:text,block:v2.station.block,floor:+v2.station.floor,wet:v2.station.stream===1,wing:v2.wing.name,code:v2.station.code};
  if(/^BA1:ST-[A-F0-9]{12}$/.test(text)){const s=w.getStation&&w.getStation(text.slice(4)),g=s&&w.getWing&&w.getWing(s.wingId);
    if(s&&g)return {tag:'',legacy:text,block:s.block,floor:+s.floor,wet:s.stream===1,wing:g.name,code:s.code};}
  return null;
}
const floorText=l=>l.floor===0?'Ground floor':'Floor '+l.floor;
const place=l=>'Block '+l.block+' · '+floorText(l);
const kind=l=>(l.wet?'Wet':'Dry')+' bin · '+cap(l.wing)+' wing';
const nice=l=>place(l)+' · '+kind(l);
const fileName=(l,t)=>(l.tag?l.tag.replace(/:/g,'_'):String(l.code||'BIN').replace(/[^A-Za-z0-9-]/g,''))+'__'+day()+'_'+new Date(t).toTimeString().slice(0,8).replace(/:/g,'')+'.jpg';
function whyBad(text){
  if(/^BA1:/.test(text))return 'This is an older label this phone does not know. Ask the warden for a new label.';
  if(/^BA2:/.test(text))return 'This label could not be read fully. Move closer and hold still.';
  return 'That code is not a BinAudit bin label.';
}

// ---------- QR reading: the phone's own reader when it has one, jsQR otherwise
if('BarcodeDetector' in window){try{BarcodeDetector.getSupportedFormats().then(f=>{if(f.includes('qr_code'))detector=new BarcodeDetector({formats:['qr_code']});}).catch(()=>{});}catch{}}
function jsqr(canvas){const g=canvas.getContext('2d',{willReadFrequently:true}),d=g.getImageData(0,0,canvas.width,canvas.height);
  const q=window.jsQR&&window.jsQR(d.data,d.width,d.height,{inversionAttempts:'dontInvert'});return q&&q.data||null;}
function pick(texts){texts=texts.filter(Boolean);return texts.find(t=>readTag(t))||texts[0]||null;}
async function readFrame(v){
  if(detector){try{return pick((await detector.detect(v)).map(r=>r.rawValue));}catch{detector=null;}}
  // jsQR: alternate the whole frame with a closer look at its middle, so small labels further away still read
  const vw=v.videoWidth,vh=v.videoHeight,crop=flip=!flip,f=crop?.6:1,sw=vw*f,sh=vh*f,k=Math.min(1,640/Math.max(sw,sh)),c=$('collectScanCanvas');
  c.width=Math.round(sw*k);c.height=Math.round(sh*k);
  c.getContext('2d',{willReadFrequently:true}).drawImage(v,(vw-sw)/2,(vh-sh)/2,sw,sh,0,0,c.width,c.height);
  return jsqr(c);
}
async function bitmap(file){
  if(window.createImageBitmap){try{return await createImageBitmap(file,{imageOrientation:'from-image'});}catch{}}
  const url=URL.createObjectURL(file);
  try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);return c;}
  finally{URL.revokeObjectURL(url);}
}
async function drawFile(file,max){
  const bmp=await bitmap(file),k=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');
  c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close&&bmp.close();return c;
}
async function readFile(file){
  const c=await drawFile(file,1600);
  if(detector){try{const t=pick((await detector.detect(c)).map(r=>r.rawValue));if(t)return t;}catch{}}
  return jsqr(c);
}
// photos picked from files are saved as JPEG, at most 2560 px, like the live camera photos
async function toJpeg(file){
  const c=await drawFile(file,2560),b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));if(!b)throw Error('encode');return b;
}

// ---------- screen state
const COPY={
  start:['Scan the label on the wall','Point the camera at the label above the bin. It reads by itself.'],
  scan:['Scan the label on the wall','Point the camera at the label above the bin. It reads by itself.'],
  photo:['Now photograph the bin','Hold the phone over the bin and fit the opening in the square.'],
  nocam:['Take two photos','First a photo of the label on the wall, then a photo of the bin.'],
  nocamBin:['Now photograph the bin','From straight above, with the bin opening in the middle of the photo.']};
function stage(s){
  const el=$('collect');el.dataset.stage=s;el.dataset.step=label?'2':'1';
  const copy=COPY[s==='nocam'&&label?'nocamBin':s]||['',''];
  $('collectStep').textContent=copy[0];$('collectHint').textContent=copy[1];
  $('collectShutter').hidden=s!=='photo';$('collectGuide').hidden=s!=='photo';$('collectTarget').hidden=s!=='scan';
  $('collectFallback').hidden=s!=='nocam';$('collectCamera').hidden=s==='nocam';
  $('collectLabelWait').hidden=!!label;
  $('collectSample').hidden=!!label||!(s==='scan'||s==='nocam'||s==='start');
  $('collectLabelPick').classList.toggle('done',!!label);$('collectLabelPickText').textContent=label?'Photograph another label':'Photograph the label';
  $('collectBinFile').disabled=!label;$('collectBinPick').classList.toggle('off',!label);
  $('collectBinPickText').textContent=label?'Photograph the bin':'Photograph the bin (label first)';
}
function showLabel(l){label=l;$('collectLabel').hidden=!l;const t=$('collectLabelText');t.replaceChildren();
  if(l){const a=document.createElement('strong'),b=document.createElement('small');a.textContent=place(l);b.textContent=kind(l);t.append(a,' ',b);}}
function say(msg,undo){
  const t=$('collectToast');clearTimeout(undoTimer);t.hidden=!msg;$('collectToastText').textContent=msg||'';
  const u=$('collectUndo');u.hidden=!undo;u.onclick=null;
  if(undo)u.onclick=async()=>{clearTimeout(undoTimer);t.hidden=true;
    try{await del(undo.id);}catch{say('The photo could not be removed.');return;}
    await paintCount();
    if(!label&&isOpen){lock(undo.label,true);say('Photo removed. Take it again.');}else say('Photo removed.');};
  if(msg)undoTimer=setTimeout(()=>{t.hidden=true;},undo?6000:3200);
}
async function paintCount(){let list=[];try{list=await todays();}catch{}
  const n=list.length;$('collectCount').textContent=n===1?'1 bin today':n+' bins today';
  $('collectReview').disabled=!n;$('collectShare').hidden=!n||!(navigator.canShare&&navigator.share);
  thumbs.forEach(u=>URL.revokeObjectURL(u));thumbs=[];
  const ul=$('collectList');ul.replaceChildren();
  list.sort((a,b)=>b.takenAt-a.takenAt).slice(0,6).forEach((r,i)=>{
    const li=document.createElement('li'),img=document.createElement('img'),txt=document.createElement('span'),tm=document.createElement('time');
    if(r.blob){const u=URL.createObjectURL(r.blob);thumbs.push(u);img.src=u;}img.alt='';img.decoding='async';
    txt.textContent=r.text;tm.textContent=hhmm(r.takenAt);tm.dateTime=new Date(r.takenAt).toISOString();
    li.append(img,txt,tm);if(i===0&&Date.now()-r.takenAt<8000)li.className='new';ul.append(li);});
  if(n>6){const li=document.createElement('li');li.className='more';li.textContent='and '+(n-6)+' more';ul.append(li);}
  paintNotice(list);return list;}
function paintNotice(list){const p=$('collectedNotice');if(!p)return;const n=list.length;p.hidden=!n;
  const t=$('collectedText');if(t)t.textContent=n===1?'1 bin photo collected on this device today.':n+' bin photos collected on this device today.';}

// ---------- camera
function camError(e){const n=e&&e.name;
  if(n==='NotAllowedError'||n==='SecurityError')return 'Camera access is off for this site. You can still take photos below, or allow the camera in the browser settings.';
  if(n==='NotFoundError'||n==='OverconstrainedError')return 'No camera was found. You can still add photos below.';
  if(n==='NotReadableError'||n==='AbortError')return 'Another app is using the camera. Close it and try again, or take photos below.';
  return 'The live camera could not start. You can still take photos below.';}
function noCam(msg){stopCamera();stage('nocam');$('collectWhy').textContent=msg;}
async function startCamera(){
  stopCamera();const my=++gen;camBlocked=false;
  if(!navigator.mediaDevices?.getUserMedia||!window.isSecureContext){camBlocked=true;noCam('This browser cannot open the live camera here. You can still take photos below.');return;}
  $('collectFrame').dataset.state='starting';stage(label?'photo':'scan');
  const gum=v=>navigator.mediaDevices.getUserMedia({audio:false,video:v});let s=null,err=null;
  try{s=await gum({facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}});}
  catch(e){err=e;if(e&&e.name==='OverconstrainedError'){try{s=await gum(true);err=null;}catch(e2){err=e2;}}}
  if(my!==gen||!isOpen){s&&s.getTracks().forEach(t=>t.stop());return;}
  if(!s){camBlocked=!!err&&(err.name==='NotAllowedError'||err.name==='SecurityError');noCam(camError(err));return;}
  stream=s;track=s.getVideoTracks()[0]||null;
  track&&track.addEventListener('ended',()=>{if(stream===s&&isOpen&&!document.hidden)noCam('The camera stopped. Try the live camera again, or take photos below.');});
  const v=$('collectVideo');v.srcObject=s;await v.play().catch(()=>{});
  if(my!==gen)return;
  if(!v.videoWidth)await new Promise(r=>{v.addEventListener('loadedmetadata',r,{once:true});setTimeout(r,1500);});
  if(my!==gen)return;
  $('collectFrame').dataset.state='live';torchSetup();
  stage(label?'photo':'scan');if(!label)startScan();
}
function stopCamera(){gen++;loop++;clearTimeout(timer);
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}track=null;
  const v=$('collectVideo');if(v&&v.srcObject){v.pause();v.srcObject=null;}
  const f=$('collectFrame');if(f)f.dataset.state='starting';
  const b=$('collectTorch');if(b){b.hidden=true;b.setAttribute('aria-pressed','false');}}
function torchSetup(){const b=$('collectTorch');let caps={};try{caps=track&&track.getCapabilities?track.getCapabilities():{};}catch{}
  b.hidden=!caps.torch;b.setAttribute('aria-pressed','false');}
async function torch(){const b=$('collectTorch'),on=b.getAttribute('aria-pressed')!=='true';
  try{await track.applyConstraints({advanced:[{torch:on}]});b.setAttribute('aria-pressed',String(on));}catch{b.hidden=true;}}

// one read at a time; slow phones read less often instead of piling up work
function startScan(){const id=++loop;clearTimeout(timer);tick(id);}
async function tick(id){
  if(id!==loop||!stream||label||!isOpen||document.hidden)return;
  const v=$('collectVideo'),t0=performance.now();
  if(v.readyState>=2&&v.videoWidth){
    let text=null;try{text=await readFrame(v);}catch{}
    if(id!==loop||label||!stream)return;
    if(text){const l=readTag(text);if(l){lock(l);return;}
      if(Date.now()-lastBad>3000){lastBad=Date.now();say(whyBad(text));}}
  }
  timer=setTimeout(()=>tick(id),Math.max(90,Math.min(500,(performance.now()-t0)*2)));
}
const focusInside=()=>$('collect').contains(document.activeElement)||document.activeElement===document.body;
function lock(l,quiet){loop++;clearTimeout(timer);showLabel(l);if(!quiet)buzz(60);
  const c=$('collectLabel');c.classList.remove('pop');void c.offsetWidth;c.classList.add('pop');
  stage(stream?'photo':'nocam');
  if(focusInside())(stream?$('collectShutter'):$('collectBinFile')).focus({preventScroll:true});}
function rescan(){showLabel(null);stage(stream?'scan':'nocam');if(stream)startScan();$('collectStep').focus({preventScroll:true});}

async function save(blob,l){
  const t=Date.now(),id=t+'-'+Math.random().toString(16).slice(2,8);
  await put({id,day:day(),takenAt:t,tag:l.tag,legacy:l.legacy||'',text:nice(l),name:fileName(l,t),blob});
  buzz([30,40,30]);
  if(label===l){showLabel(null);stage(stream?'scan':'nocam');if(stream)startScan();}
  await paintCount();
  say('Saved. '+place(l)+', '+(l.wet?'wet':'dry')+' bin.',{id,label:l});
  if(focusInside())$('collectStep').focus({preventScroll:true});
}
async function shoot(){
  const v=$('collectVideo');
  if(busy||!label||!stream||!v.videoWidth)return;busy=true;const l=label,b=$('collectShutter');b.disabled=true;
  try{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);
    const f=$('collectFrame');f.classList.remove('flash');void f.offsetWidth;f.classList.add('flash');
    const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));if(!blob)throw Error('encode');await save(blob,l);}
  catch{say('The photo could not be saved on this device.');}
  finally{busy=false;b.disabled=false;}
}

// ---------- no live camera: photo of the label, then photo of the bin
async function labelFromFile(file){
  if(busy)return;busy=true;
  try{const text=await readFile(file),l=text&&readTag(text);
    if(l)lock(l);else say(text?whyBad(text):'No label found in that photo. Take it again, closer to the label.');}
  catch{say('That photo could not be read. Try again.');}
  finally{busy=false;}
}
async function binFromFile(file){
  if(busy)return;if(!label){say('Photograph the label first.');return;}busy=true;const l=label;
  try{await save(await toJpeg(file),l);}catch{say('The photo could not be saved on this device.');}
  finally{busy=false;}
}

// ---------- open / close (a full-screen dialog: the page behind is inert while it is open)
function setInert(on){
  if(on){inerted=[...document.body.children].filter(n=>n!==$('collect')&&!/^(SCRIPT|STYLE|LINK|TEMPLATE|DIALOG)$/.test(n.tagName)&&!n.inert);inerted.forEach(n=>n.inert=true);}
  else{inerted.forEach(n=>n.inert=false);inerted=[];}
}
async function open(){
  if(isOpen)return;isOpen=true;
  opener=document.activeElement;const el=$('collect');el.hidden=false;el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');
  document.body.dataset.collect='open';setInert(true);
  navState=[...document.querySelectorAll('.app-nav button')].map(b=>[b,b.getAttribute('aria-current')]);
  navState.forEach(([b])=>b.setAttribute('aria-current',String(b.id==='collectTab')));
  if(location.hash!=='#collect')history.pushState({binAuditCollect:true},'',location.pathname+'?view=collect#collect');
  showLabel(null);stage('start');paintCount();$('collectTitle').focus({preventScroll:true});
  await startCamera();
}
function close(fromHistory){
  if(!isOpen)return;isOpen=false;stopCamera();showLabel(null);say('');
  $('collect').hidden=true;delete document.body.dataset.collect;setInert(false);
  if(navState)navState.forEach(([b,v])=>v===null?b.removeAttribute('aria-current'):b.setAttribute('aria-current',v));
  $('collectTab').setAttribute('aria-current','false');navState=null;
  thumbs.forEach(u=>URL.revokeObjectURL(u));thumbs=[];$('collectList').replaceChildren();
  if(!fromHistory&&location.hash==='#collect')history.back();
  if(opener&&opener.isConnected&&opener.focus)opener.focus({preventScroll:true});opener=null;
}
async function review(){
  let list=[];try{list=await todays();}catch{}
  if(!list.length){say('No photos yet today.');return;}
  const desk=window.BinAuditDesk;
  if(!desk||!desk.importCollected){say('Open Review and add the photos there.');return;}
  const items=list.sort((a,b)=>a.takenAt-b.takenAt).map(r=>({file:new File([r.blob],r.name,{type:'image/jpeg',lastModified:r.takenAt}),tag:r.tag,id:r.id}));
  if(isOpen){if(location.hash==='#collect')history.replaceState(null,'',location.pathname);close(true);}
  setTimeout(()=>{desk.importCollected(items);},60);
}
async function share(){
  let list=[];try{list=await todays();}catch{}
  if(!list.length)return;
  const files=list.map(r=>new File([r.blob],r.name,{type:'image/jpeg',lastModified:r.takenAt}));
  if(!(navigator.canShare&&navigator.canShare({files}))){say('This phone cannot send photos from here. Use Review instead.');return;}
  try{await navigator.share({files,title:'BinAudit photos '+day()});}
  catch(e){if(!e||e.name!=='AbortError')say('Sending did not work. Try again or use Review.');}
}

function init(){
  if(!$('collect'))return;
  $('collectTab').addEventListener('click',open);
  document.querySelectorAll('[data-collect-open]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();open();}));
  $('collectClose').addEventListener('click',()=>close(false));
  $('collectShutter').addEventListener('click',shoot);$('collectRescan').addEventListener('click',rescan);
  $('collectSample').addEventListener('click',()=>{const l=readTag('BA2:ORCHID-HOSTEL:B:3:EAST:W:0123456789AB');if(l){lock(l);say('Sample label: Block B · Floor 3, wet bin. Use your own wall labels for real rounds.');}});
  $('collectReview').addEventListener('click',review);$('collectShare').addEventListener('click',share);
  $('collectRetry').addEventListener('click',startCamera);$('collectTorch').addEventListener('click',torch);
  $('collectLabelFile').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)labelFromFile(f);});
  $('collectBinFile').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)binFromFile(f);});
  document.addEventListener('keydown',e=>{if(isOpen&&e.key==='Escape'){e.preventDefault();close(false);}});
  // the camera is off whenever this screen is not in front of the person
  document.addEventListener('visibilitychange',()=>{if(!isOpen)return;if(document.hidden)stopCamera();else if(!camBlocked&&$('collect').dataset.stage!=='nocam')startCamera();});
  window.addEventListener('pagehide',()=>{if(isOpen)stopCamera();});
  window.addEventListener('pageshow',e=>{if(e.persisted&&isOpen&&!camBlocked&&$('collect').dataset.stage!=='nocam')startCamera();});
  window.addEventListener('popstate',()=>{if(isOpen&&location.hash!=='#collect')close(true);else if(!isOpen&&location.hash==='#collect')open();});
  $('collectedReview')&&$('collectedReview').addEventListener('click',review);
  todays().then(paintNotice).catch(()=>{});
  if(location.hash==='#collect')open();
}
window.BinAuditCollect={open,close};
if(document.readyState==='loading')window.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
