/* Local collection desk. Scan pixels and decisions come only from the native scanner. */
(() => {
'use strict';
const $=id=>document.getElementById(id), W=()=>window.BinAuditWarden;
const rows=[], pageSize=12;
let reading=false, binding=null, roundId='', roundDate='', pageNo=0, selectedId=null, previewUrl='', counter=0, view='solo';
const alive=s=>s&&s.active!==false;
const today=()=>{const n=new Date();return [n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')};
const validDay=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&s<=today()&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const fmt=(s,w)=>s?(s.code+' · '+(w?.name||'Unassigned wing')+(s.hostelName?' · '+s.hostelName:'')+' · Block '+s.block+', Floor '+s.floor+' · '+(['Dry','Wet'][Number(s.stream)]||'Unknown')):'';
const getRecords=()=>{const value=JSON.parse(localStorage.getItem('binaudit-v1')||'[]');if(!Array.isArray(value))throw Error('Saved history could not be opened.');return value;};
function notice(s){$('wardenQueueNotice').textContent=s||'';}
function node(tag,txt,cls){const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}
function btn(t,cb,cls){const b=node('button',t,cls);b.type='button';b.addEventListener('click',cb);return b;}
function releasePreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl='';}}
function setView(v){
 view=v;document.body.dataset.wardenView=v;
 $('home').hidden=v!=='landing';$('wardenWorkspace').hidden=v!=='home';$('wardenReviewHead').hidden=v!=='review';
 $('wardenOpen').setAttribute('aria-current',String(v==='home'||v==='review'));
 if(v==='home'||v==='landing'){ $('report').hidden=true;$('scanTab').setAttribute('aria-current','false');$('floorTab').setAttribute('aria-current','false'); }
 if(v==='landing')$('brandHome').setAttribute('aria-current','page');else $('brandHome').removeAttribute('aria-current');
 delete document.documentElement.dataset.binauditBoot;
}
const activeItems=()=>rows.filter(r=>!['saved','already-saved','skipped','duplicate'].includes(r.status));
const registry=()=>W().getConfig();
function refreshSelectors(){try{
 const sources=[...registry().stations.filter(alive),...rows.filter(r=>r.station&&r.status!=='blocked').map(r=>r.station),...getRecords().map(r=>r?.warden?.scope).filter(Boolean)];
 for(const s of sources){
  for(const [key,id] of [['block','block'],['floor','floor'],['block','reportBlock'],['floor','reportFloor']]){
   const e=$(id);if(e&&s[key]!==undefined&&!Array.from(e.options).some(o=>o.value===String(s[key])))e.add(new Option(String(s[key]),String(s[key])));
  }
 }
}catch{}}
function paneFromURL(){
 const u=new URL(location.href);
 if(u.hash==='#tools')return 'tools';
 if(u.hash==='#demo')return 'demo';
 if(u.searchParams.get('guide')==='photo')return 'guide';
 const p=u.searchParams.get('pane');return ['labels','reminders'].includes(p)?p:'collection';
}
function routeDesk(target='collection',push=false){
 const u=new URL(location.href);u.searchParams.delete('guide');u.searchParams.delete('pane');
 if(target==='tools'){u.searchParams.delete('view');u.hash='tools';}
 else{
   u.searchParams.set('view','warden');u.hash=target==='demo'?'demo':target==='guide'?'photo-guide':'';
   if(target==='guide')u.searchParams.set('guide','photo');
   if(target==='labels'||target==='reminders')u.searchParams.set('pane',target);
 }
 if(u.href!==location.href)history[push?'pushState':'replaceState']({},'',u);
}
function home(message='',{target='collection',push=false,focus=false,preserveAddress=false}={}){
 if(!preserveAddress)routeDesk(target,push);
 if(target==='collection')try{localStorage.setItem('binaudit-desk-visited-v1','yes');}catch{}
 setView('home');setDeskPane(target,focus);refreshSelectors();render();if(message)notice(message);window.scrollTo(0,0);
}
function landing({focus=true,preserveAddress=false}={}){
 if(binding){askReviewLeave(()=>{leaveHome();landing({focus,preserveAddress});});return;}
 if(!preserveAddress||!location.search&&!location.hash){
   const u=new URL(location.href);for(const key of ['view','pane','guide'])u.searchParams.delete(key);u.hash='home';
   if(u.href!==location.href)history[preserveAddress?'replaceState':'pushState']({},'',u);
 }
 if(view!=='landing'){leaveHome();setView('landing');}
 if($('preview').open)$('preview').close();
 window.scrollTo(0,0);if(focus)$('r5HomeTitle').focus({preventScroll:true});
}
const states={pending:'Waiting',checking:'Reading label',located:'Label read',scanning:'Scanning',estimated:'Estimate',paused:'Paused',untagged:'No location',blocked:'Held for retake',duplicate:'Copy in this folder','already-saved':'Already saved',skipped:'Skipped',error:'Needs attention',saved:'Saved',reviewing:'In review'};
const canReview=r=>['estimated','paused','ready'].includes(r.status);
const needsAttention=r=>['untagged','blocked','error'].includes(r.status);
const manuallySkipped=r=>r.status==='skipped'&&r.skippedByWarden;
const needsPreflight=()=>rows.some(r=>r.status==='pending'||r.status==='checking');
let pane='collection',extraImport=false,paintedRows=[],deskReturn=null,reviewLeave=null;
function setDeskPane(next,focus=false,saveRoute=false){
 if(saveRoute)routeDesk(next,true);
 pane=next;document.body.dataset.wardenPane=next;
 const coll=next==='collection',demo=next==='demo',labels=next==='labels',tools=next==='tools',guide=next==='guide';
 $('wardenCollectionNav').hidden=coll;$('wardenCollectionPane').hidden=!(coll||demo||tools||guide);$('wardenDaily').hidden=!coll;
 $('r6ToolsPanel').hidden=!tools;$('wardenPhotoGuidePane').hidden=!guide;if(guide&&$('photo-guide'))$('photo-guide').open=true;
 $('wardenSetupBox').hidden=!labels;$('wardenReminderPane').hidden=next!=='reminders';if(labels)$('wardenSetupBox').open=true;
 document.querySelectorAll('[data-wr-pane]').forEach(b=>{if(b.dataset.wrPane===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 paintLedger();
 if(focus){
   const dest=demo?$('readyDemoTitle')||$('wardenTitle'):$('wardenTitle');
   if(!dest.hasAttribute('tabindex'))dest.tabIndex=-1;
   dest.focus({preventScroll:true});window.scrollTo(0,0);
 }
}
function paintLedger(){
 const head=$('wardenTitle'),desc=$('wardenIntro'),count=k=>rows.filter(r=>r.status===k).length;
 const pending=count('pending')+count('located'), estimates=count('estimated'), reviewable=rows.filter(canReview).length, saved=count('saved'), held=rows.filter(needsAttention).length,total=rows.length;
 const reviewed=total>0&&!reading&&!pending&&!reviewable, completed=reviewed&&!held;
 const skipped=rows.filter(manuallySkipped).length;
 paintCompletion(reviewed,{saved,older:count('already-saved'),skipped,ignored:count('skipped')-skipped+count('duplicate'),held});
 const batch=$('wardenBatchStatus');
 batch.hidden=!batch.textContent||(reviewed&&batch.dataset.state==='finished');
 $('readyDemo').hidden=pane!=='demo';
 $('wardenImportCard').hidden=!!total&&!extraImport;$('wardenImportCard').classList.toggle('wr-inline-import',!!total);
 $('wardenQueueCard').hidden=!total;
 $('wardenFilters').hidden=!!reading || total<=3&&!held&&$('wardenFilter').value==='all'&&!$('wardenSearch').value;
 $('wardenBatchRun').hidden=!pending||reading;$('wardenBatchRun').disabled=folderReading||!!binding;
 $('wardenBatchRun').textContent=estimates||count('paused')?'Scan remaining photos':'Scan '+pending+' '+(pending===1?'photo':'photos');
 $('wardenStop').hidden=!reading;$('wardenStop').disabled=stopBatch;
 $('wardenContinue').hidden=!reviewable||!!pending||reading||needsPreflight();$('wardenResolve').hidden=!!reviewable||!!pending||reading||held===0;
 $('wardenContinue').textContent=saved?'Review next photo':'Review first photo';
 $('wardenRoundReminder').hidden=!(saved&&completed);
 $('wardenSavedReport').hidden=!saved||reading||!!pending||!!reviewable;$('wardenSavedReport').dataset.roundId=roundId;
 $('wardenSavedReport').classList.toggle('wr-primary',completed&&!!saved);
 $('wardenNew').classList.toggle('wr-primary',completed&&!saved);
 $('wardenShowMoreImport').hidden=!!reading;$('wardenShowMoreImport').setAttribute('aria-expanded',String(extraImport));$('wardenShowMoreImport').textContent=extraImport?'Hide import':'Add photos';
 const kicker=$('wardenKicker');kicker.hidden=true;
 if(pane==='labels'){head.textContent='Bin labels';desc.textContent='Print one QR label for the wall above each bin.';return;}
 if(pane==='reminders'){head.textContent='Wing reminders';desc.textContent='Draft a WhatsApp or email reminder for a wing from its checked photos.';return;}
 if(pane==='demo'){head.textContent='Example collection';desc.textContent='A finished round with sample photos. Nothing here goes into your reports.';return;}
 if(pane==='tools'||pane==='guide'){head.textContent=pane==='tools'?'Tools':'Photo guide';desc.textContent=pane==='tools'?'Set up the wall labels, learn the photo routine, and try the app with sample photos.':'How to photograph a bin so the scan works.';return;}
 let stage='review';
 if(!total){stage='folder';head.textContent='Review today’s photos';desc.textContent='Check each bin photo before it counts in the report. Photos from Collect on this phone appear here. Add photos from another phone below.';}
 else if(reading){stage='scan';head.textContent='Scanning today’s photos';desc.textContent='';}
 else if(pending){stage='scan';head.textContent='Ready to scan';desc.textContent='';}
 else if(reviewable){head.textContent='Check the photos';desc.textContent='Open each photo, check the orange marks, then save.';}
 else if(held){head.textContent='Needs a look';desc.textContent='These photos have no readable label. Retake or skip them.';}
 else{stage=saved?'report':'review';head.textContent=saved?'All photos checked':'No new scans';desc.textContent=saved?saved+' '+(saved===1?'photo':'photos')+' saved. Open the floor report to see each wing.':'Check the photo list for copies or skips.';}
 for(const item of $('wardenSteps').children){
   if(item.dataset.stage===stage)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
 }
 if(total&&roundDate){kicker.textContent='Collected '+new Intl.DateTimeFormat(undefined,{day:'numeric',month:'long',year:'numeric'}).format(new Date(roundDate+'T12:00:00'));kicker.hidden=false;}
 paintImport();
}
let paintedRound='';
function paintCompletion(show,{saved,older,skipped,ignored,held}){
 const box=$('wardenCompletion');box.hidden=!show;
 const key=show?[roundId,saved,older,skipped,ignored,held].join('/'):'';
 if(paintedRound===key)return;paintedRound=key;
 $('wardenCompletionWings').replaceChildren();
 if(!show)return;
 $('wardenCompletionCounts').textContent=[saved+' saved',older+' already saved',skipped+' skipped',...(ignored?[ignored+' ignored']:[]),held+' need a look'].join(' · ');
 if(!saved||typeof window.BinAuditWardenReminder?.renderWingSummary!=='function')return;
 try{
   const history=getRecords(), round=history.filter(r=>r?.warden?.roundId===roundId&&r.warden.reviewed===true);
   window.BinAuditWardenReminder?.renderWingSummary?.($('wardenCompletionWings'),{history,rows:round,formatScore:percent,allowReminder:true,showScope:true});
 }catch{}
}
function paintImport(){
 const mobile=matchMedia('(max-width:680px) and (pointer:coarse)').matches||!!navigator.maxTouchPoints&&innerWidth<=680;
 const native=!mobile&&typeof window.showDirectoryPicker==='function';
 const connect=$('wardenConnect'),reread=$('wardenReread'),folder=$('wardenFolderOption'),photos=$('wardenFilesOption');
 const primary=$('wardenImportPrimary'),alternate=$('wardenImportAlternate');
 function place(el,action){const target=action?primary:alternate;if(el.parentNode!==target)target.append(el);el.classList.toggle('wr-primary',action);}
 connect.hidden=!native;
 reread.hidden=!native||!connectedDirectory;
 connect.textContent=connectedDirectory?'Change folder':'Connect folder';
 reread.textContent='Read connected folder';
 $('wardenFolderLabel').textContent='Choose folder';
 place(connect,native&&!connectedDirectory);place(reread,native&&!!connectedDirectory);place(folder,!native&&!mobile);place(photos,mobile);
 const date=$('wardenDate').value;
 $('wardenDateSummary').textContent=date===today()?'Collection date: today':date?'Collection date: '+new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'}).format(new Date(date+'T12:00:00')):'Set collection date';
}
function groupOf(r){
 if(r.status==='already-saved')return {key:'~saved',name:'Already saved',place:''};
 if(!r.station||r.status==='blocked'&&r.tagVersion===2&&r.message?.startsWith('The same bin ID'))return {key:'~',name:'Needs a look',place:''};
 const s=r.station,w=r.wing,hostel=s.hostelName||w?.hostelName||'';
 return {key:[hostel,s.block,s.floor,w?.name,s.stream].join(' • '),name:(w?.name||'Wing')+' · Floor '+s.floor,place:[hostel,'Block '+s.block,s.stream===1?'Wet bin':'Dry bin'].filter(Boolean).join(' · ')};
}
function formatGroup(group,items){
 const counts=[['estimated','estimated'],['saved','saved'],['paused','paused']].map(([status,label])=>[items.filter(r=>r.status===status).length,label]).filter(x=>x[0]);
 const held=items.filter(r=>['blocked','untagged','error'].includes(r.status)).length;
 if(held)counts.push([held,'need attention']);
 const header=node('div',null,'wr-floor-group');header.dataset.group=group.key;
 header.append(node('h3',group.name),node('p',[group.place,counts.map(([n,label])=>n+' '+label).join(' · ')].filter(Boolean).join(' / ')));
 return header;
}
function focusImportAction(){
 const primary=$('wardenImportPrimary').querySelector('.wr-primary:not([hidden])');
 (primary?.querySelector('input')||primary||$('wardenTitle')).focus();
}
function focusRoundAction(){
 const dest=['wardenBatchRun','wardenContinue','wardenResolve','wardenSavedReport','wardenNew','wardenTitle'].map($).find(el=>el&&!el.disabled&&el.getClientRects().length);if(dest)dest.focus();
}
function returnToLedgerFocus(prev){
 if(!prev)return;const visible=Array.from(document.querySelectorAll('[data-row-id]'));const retained=visible.find(n=>n.dataset.rowId===prev.id)||visible[Math.min(prev.position,visible.length-1)];if(!retained){focusRoundAction();return;}
 const controls=Array.from(retained.querySelectorAll('button'));const target=controls.find(b=>b.textContent===prev.text)||controls[0]||retained;
 if(!controls.includes(target))target.tabIndex=-1;target.focus({preventScroll:true});
}

function render(){
 const q=$('wardenQueue'), focused=document.activeElement, focusRow=focused?.closest('[data-row-id]'), priorFocus=focusRow?{id:focusRow.dataset.rowId,text:focused.textContent,position:Array.from(q.children).filter(n=>n.hasAttribute('data-row-id')).indexOf(focusRow)}:null;q.replaceChildren();releasePreview();
 const count=n=>rows.filter(r=>r.status===n).length;
 $('wardenCount').textContent=rows.length?[
  [rows.length,rows.length===1?'file':'files'],[count('estimated'),'estimated'],[count('saved'),'saved'],[count('paused'),'paused'],[rows.filter(needsAttention).length,'need attention'],[count('already-saved'),'already saved'],[count('duplicate'),count('duplicate')===1?'copy':'copies']
 ].filter(([n])=>n).map(([n,label])=>n+' '+label).join(' · '):'No photos selected';
 $('wardenDate').disabled=reading||folderReading||rows.length>0;
 $('wardenConnect').disabled=$('wardenReread').disabled=$('wardenFolder').disabled=$('wardenFiles').disabled=reading||folderReading||!!binding;
 $('wardenContinue').disabled=reading||needsPreflight()||!rows.some(canReview)||!!binding;
 $('wardenNew').hidden=!rows.length;$('wardenNew').disabled=reading||folderReading||!!binding;
 const query=$('wardenSearch').value.toLowerCase().trim();const filter=$('wardenFilter').value;
 const list=rows.filter(r=>(filter==='all'||(filter==='attention'?['untagged','blocked','error'].includes(r.status):r.status===filter))&&(!query||(r.file.name+' '+(r.scopeText||'')+' '+(r.message||'')).toLowerCase().includes(query)));
 const groups=new Map();
 for(const r of list){const g=groupOf(r);if(!groups.has(g.key))groups.set(g.key,{g,items:[]});groups.get(g.key).items.push(r);}
 const keyed=r=>groupOf(r).key;
 const attention=r=>needsAttention(r)?0:r.status==='paused'?1:2;
 const groupRank=key=>Math.min(...groups.get(key).items.map(attention));
 list.sort((a,b)=>groupRank(keyed(a))-groupRank(keyed(b))||keyed(a).localeCompare(keyed(b),undefined,{numeric:true})||attention(a)-attention(b));
 paintedRows=list;
 let last=null;
 pageNo=Math.max(0,Math.min(pageNo,Math.ceil(list.length/pageSize)-1));
 if(!list.length){q.append(node('p',rows.length?(filter==='attention'&&!query?'No photos left needing attention.':'No matching photos.'):'Your collection appears here. Nothing is saved until you check a photo.','wr-muted'));} 
 for(const r of list.slice(pageNo*pageSize,(pageNo+1)*pageSize)){
   const group=groups.get(keyed(r));if(group.g.key!==last){last=group.g.key;q.append(formatGroup(group.g,group.items));}
   const line=node('div',null,'wr-item');line.dataset.rowId=r.id;line.dataset.status=r.status;line.dataset.fileName=r.file.name;
   const info=node('div',null,'wr-info');
   info.append(node('strong',r.displayName||r.file.name),...(r.station&&group.g.key!=='~'?[node('small',r.station.code,'wr-filename')]:[]));
   if(r.status==='estimated'&&Number.isFinite(r.estimate))info.append(node('small',percent(r.estimate)+' of visible waste marked misplaced','wr-estimate'));
   if(r.status==='estimated'&&r.unsure>=0.04)info.append(node('small','Check first: the model is unsure about parts of this photo','wr-unsure'));
   if(r.message)info.append(node('small',r.message));
   line.append(info,node('span',states[r.status]||r.status,'wr-pill'));
   const acts=node('div',null,'wr-actions');line.append(acts);
   if(!reading&&!binding){
    if(canReview(r)&&!needsPreflight())acts.append(btn('Review',()=>start(r)));
    if(r.status==='untagged')acts.append(btn('Add retake',()=>{$('wardenFiles').click();}));
    if(r.status==='blocked')acts.append(btn('Add retake',()=>{$('wardenFiles').click();}));
    if(r.status==='error')acts.append(btn('Try again',()=>retry(r)));
    if(!['duplicate','already-saved','saved','skipped','pending','checking','scanning'].includes(r.status))acts.append(btn('Skip',()=>{r.status='skipped';r.skippedByWarden=true;r.message='Not saved.';if(selectedId===r.id)selectedId=null;render()}));
   }
   q.append(line);
 }
 $('wardenPage').textContent=list.length?'Page '+(pageNo+1)+' of '+Math.ceil(list.length/pageSize):'';
 $('wardenPrev').disabled=pageNo===0;$('wardenNext').disabled=(pageNo+1)*pageSize>=list.length;
 $('wardenPager').hidden=list.length<=pageSize;paintLedger();returnToLedgerFocus(priorFocus);
}
function locationOf(r){
 if(r.tagVersion===2)return {s:r.station,w:r.wing};
 const s=r.stationId&&W().getStation(r.stationId),w=s&&W().getWing(s.wingId);return {s,w};
}
function setMatched(r,s,source,w=W().getWing(s.wingId),tag){
 r.stationId=s.id;r.matchSource=source;r.station={...s};r.wing={...w};
 if(tag){r.tagVersion=tag.tagVersion;r.tagPayload=tag.tagPayload;}
 r.scopeText=fmt(s,w);r.status='located';r.message='';
}
async function inspectOne(r,seen,archived){
 r.status='checking';r.message='';r.scopeText='';r.stationId=null;render();
 try{
  if(!/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(r.file.name)&&!/^image\//i.test(r.file.type)){r.status='skipped';r.message='Not an image.';return;}
  const sig=await W().sha256(r.file);if(!/^[a-f0-9]{64}$/i.test(sig))throw Error('File fingerprint unavailable.');
  r.hash=String(sig).toLowerCase();
  if(archived.has(r.hash)){r.status='already-saved';r.message='No new scan added.';return;}
  if(seen.has(r.hash)){r.status='duplicate';r.message='Same photo appears in this collection.';return;}
  const known=r.knownTag||tagFromName(r.file.name),kt=known&&W().decodeSelfTag(known);
  if(kt){setMatched(r,kt.station,'collector-scan',kt.wing,kt);seen.add(r.hash);return;}
  const out=await W().inspect(r.file);
  const hasV2=out.tagVersion===2&&out.station&&out.wing;
  const s=hasV2?out.station:out.stationId&&W().getStation(out.stationId),w=hasV2?out.wing:s&&W().getWing(s.wingId);
  if(out.status==='matched'&&!out.blocked&&alive(s)&&alive(w)){
   setMatched(r,s,hasV2?'self-describing-tag':'printed-tag',w,hasV2?out:undefined);
  }else if(out.status==='untagged'&&!out.blocked){r.status='untagged';r.message='No readable location label. Retake or skip.';}
  else{r.status='blocked';r.message=out.issue||'Could not verify one bin label. Retake the photo.';}
  seen.add(r.hash);
 }catch(e){r.status='error';r.message=e?.message||'Could not read photo. Choose a JPEG or PNG.';}
}
// Photos from the Collect screen carry the label scanned on the wall, in the row or in the file name.
function tagFromName(name){const m=/^(BA2_[A-Z0-9-]+_[A-Z0-9-]+_-?[0-9]{1,3}_[A-Z0-9-]+_[DW]_[0-9A-F]{12})__/.exec(String(name||''));return m?m[1].replace(/_/g,':'):'';}
let stopBatch=false,enginePromise=null,connectedDirectory=null,folderReading=false;
function verifyScopes(history){
 const tags=new Map();
 function claim(id,payload){
  if(!id||!payload)return;const last=tags.get(id);
  if(last===false)return;tags.set(id,last===undefined||last===payload?payload:false);
 }
 for(const x of history){const r=x?.warden;if(r?.tagVersion===2)claim(r.stationId,r.tagPayload);}
 for(const r of rows)if(r.tagVersion===2)claim(r.stationId,r.tagPayload);
 for(const r of rows){
  if(r.tagVersion!==2||tags.get(r.stationId)!==false||['saved','skipped'].includes(r.status))continue;
  r.status='blocked';r.estimate=null;r.message='The same bin ID names different locations. Check and replace the printed label; no estimate is shown.';
 }
}
function engine(){
 if(enginePromise)return enginePromise;
 enginePromise=new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe');frame.hidden=true;frame.inert=true;frame.title='Local collection scanner';
  const timer=setTimeout(()=>{frame.remove();enginePromise=null;reject(Error('The local scanner could not start.'));},12000);
  frame.addEventListener('load',()=>{
   clearTimeout(timer);const tool=frame.contentWindow?.BinAuditCollectionEngine;
   if(tool){resolve(tool);return;}
   frame.remove();enginePromise=null;reject(Error('The local scanner did not load.'));
  },{once:true});
  frame.src='./index.html?engine=collection#inspect';document.body.append(frame);
 });
 return enginePromise;
}
const batchStatus=(message,state='working')=>{const out=$('wardenBatchStatus');out.dataset.state=state;out.textContent=message||'';out.hidden=!message;};
async function runBatch(){
 if(reading||binding||!rows.some(r=>['pending','located'].includes(r.status)))return;
 let history;try{history=getRecords();}catch{batchStatus('Saved scans could not be checked. No photos were processed.');return;}
 const focusScan=document.activeElement===document.body||document.activeElement=== $('wardenBatchRun')||document.activeElement=== $('wardenReread');
 reading=true;stopBatch=false;render();notice('');
 if(focusScan&&view==='home'&&pane==='collection')$('wardenStop').focus({preventScroll:true});
 try{
  const archived=new Set(history.map(x=>x?.warden?.fileSHA256).filter(Boolean));
  const seen=new Set(rows.filter(r=>!['pending','error','skipped','duplicate'].includes(r.status)).map(r=>r.hash).filter(Boolean));
  const pending=rows.filter(r=>r.status==='pending');
  for(let i=0;i<pending.length&&!stopBatch;i++){
   batchStatus('Reading label '+(i+1)+' of '+pending.length+' · '+pending[i].file.name);
   await inspectOne(pending[i],seen,archived);render();
  }
  verifyScopes(history);render();
  if(!stopBatch){
   const eligible=rows.filter(r=>r.status==='located');let model=null;
   for(let i=0;i<eligible.length&&!stopBatch;i++){
    const r=eligible[i],stage=(s)=>batchStatus('Scan '+(i+1)+' of '+eligible.length+' · '+s+' · '+r.file.name);
    r.status='scanning';render();
    try{
     if(!model){stage('Starting the local scanner');model=await engine();}
     const out=await model.run(r.file,r.station,stage);
     r.status=out.kind;r.inReviewCount=canReview(r);r.estimate=out.kind==='estimated'?out.score:null;r.unsure=out.unsure||0;r.message=out.note||'';
    }catch(e){r.status='error';r.message=e?.message||'This photo could not be scanned.';}
    render();
   }
  }
  const estimated=rows.filter(r=>r.status==='estimated').length, paused=rows.filter(r=>r.status==='paused').length, held=rows.filter(needsAttention).length;
  if(stopBatch)batchStatus('Stopped. Photos already processed stay in this tab.','stopped');
  else batchStatus([estimated?estimated+' estimated':'No photos estimated',...(paused?[paused+' paused']:[]),...(held?[held+' need attention']:[])].join(' · ')+'.','finished');

 }finally{
  reading=false;render();if(pane==='collection'&&view==='home'&&(!document.activeElement?.getClientRects().length||document.activeElement===document.body||document.activeElement.id==='wardenStop'))focusRoundAction();
 }
}
function retry(r){if(reading||binding)return;r.status=r.stationId&&r.station?'located':'pending';r.message='';render();runBatch();}
function add(files){
 if(reading||binding||folderReading||!files.length)return;
 const d=$('wardenDate').value;try{if(!validDay(d))throw Error();}catch{$('wardenDateOptions').open=true;$('wardenDate').focus();notice('Choose today or an earlier date.');return;}
 if(!W()||typeof W().inspect!=='function'){notice('The local label reader did not load. Refresh this page before importing.');return;}
 try{getRecords();}catch{notice('Local storage is unavailable, so no round was started.');return;}
 if(!roundId){roundId=crypto.randomUUID();roundDate=d;}
 if(roundDate!==d){notice('Start a new collection to use a different date.');return;}
 extraImport=false;const added=Array.from(files).map(f=>{const r=f instanceof Blob?{file:f,id:++counter,status:'pending'}:{file:f.file,knownTag:f.tag||'',collectedId:f.id||'',id:++counter,status:'pending'};const m=/__\d{4}-\d\d-\d\d_(\d\d)(\d\d)\d\d\.jpg$/.exec(r.file.name||'');if(m)r.displayName='Bin photo · '+m[1]+':'+m[2];return r;});rows.push(...added);
 batchStatus('');notice('');render();if(pane==='collection'&&view==='home'&&(!document.activeElement?.getClientRects().length||document.activeElement===document.body))focusRoundAction();
}
async function gatherFrom(handle,scan=false){
 if(reading||binding||folderReading)return;
 folderReading=true;render();notice('Opening '+handle.name+'…');const files=[],failed=[];let success=false,added=false;
 try{
  async function walk(folder){
   for await(const entry of folder.values()){
    if(entry.kind==='directory')await walk(entry);
    else try{files.push(await entry.getFile());}catch{failed.push(entry.name);}
   }
  }
  await walk(handle);success=true;
 }catch{notice('Cannot read this folder. Reconnect it or use Choose folder.');}
 finally{
  folderReading=false;render();
  if(success&&files.length){const prior=rows.length;add(files);added=rows.length>prior;if(failed.length)notice(failed.length+' files could not be opened.');}
  else if(success)notice('The folder has no readable files. Choose another folder.');
 }
 if(scan&&added)await runBatch();
}
async function connect(){
 if(reading||binding||folderReading||!window.showDirectoryPicker)return;
 try{const handle=await window.showDirectoryPicker({mode:'read',id:'binaudit-collection'});connectedDirectory=handle;await gatherFrom(handle);}
 catch(e){if(e?.name!=='AbortError')notice('Folder access was not granted. Use Choose folder or Select photos instead.');}
}
function syncScope(s){refreshSelectors();for(const [k,id] of [['block','block'],['floor','floor']]){if(![...$(id).options].some(o=>o.value===String(s[k])))throw Error('Station location is unavailable.');$(id).value=String(s[k]);} $('bin').selectedIndex=Number(s.stream);if(![0,1].includes(Number(s.stream)))throw Error('Registered stream is not supported.');}
function snapshot(s,w){return {stationCode:s.code,wingName:w.name,block:String(s.block),floor:String(s.floor),stream:Number(s.stream),...(s.hostelName?{hostelName:s.hostelName}:{})};}
function nextReview(){return rows.find(canReview);}
function reviewMeta(){
 if(!binding)return null;
 const row=binding.row, order=rows.filter(x=>x.inReviewCount||canReview(x)||x===row);
 const left=rows.filter(canReview).length+1;
 return {id:row.id,n:order.indexOf(row)+1,total:order.length,date:roundDate,hasNext:left>1,
   saved:rows.filter(x=>x.status==='saved').length,skipped:rows.filter(manuallySkipped).length,left};
}
function routeReview(row,push){
 const url=new URL(location.href);url.searchParams.set('view','warden');url.searchParams.delete('pane');url.searchParams.delete('guide');url.hash='review';
 history[push?'pushState':'replaceState']({binAuditReview:{rowId:row.id,roundId,collectionDate:roundDate,fromDesk:true}},'',url);
}
function focusCollectionRow(row){
 if(!row){focusRoundAction();return;}
 let index=paintedRows.indexOf(row);
 if(index<0){$('wardenFilter').value='all';$('wardenSearch').value='';pageNo=0;render();index=paintedRows.indexOf(row);}
 if(index>=0&&Math.floor(index/pageSize)!==pageNo){pageNo=Math.floor(index/pageSize);render();}
 const hit=$('wardenQueue').querySelector('[data-row-id="'+row.id+'"]'), target=hit?.querySelector('button')||hit;
 if(target){if(target===hit)target.tabIndex=-1;target.focus();}
 else focusRoundAction();
}
function askReviewLeave(fn){
 if(!binding||!window.BinAuditRound?.hasUncommittedMask?.()){fn();return;}
 const dialog=$('wardenLeavePhotoDialog');
 if(dialog.open)return;
 reviewLeave={fn,owner:binding,trigger:document.activeElement};
 dialog.returnValue='stay';dialog.showModal();
}
function completeDeskReturn(row,msg){
 home(msg,{preserveAddress:wardenAddress()&&paneFromURL()==='collection'});
 focusCollectionRow(row);
}
function exitReview(row,msg){
 if(reviewAddress()&&history.state?.binAuditReview?.roundId===roundId&&history.state.binAuditReview.fromDesk){
   deskReturn={row,msg};history.back();
 }else completeDeskReturn(row,msg);
}
function recoverMissingReview(state){
 let saved=0;
 try{saved=getRecords().filter(r=>r?.warden?.reviewed===true&&r.warden.collectionDate===today()&&(!state?.roundId||r.warden.roundId===state.roundId)).length;}catch{}
 const message='That photo isn’t loaded. Reconnect today’s folder to keep reviewing.';
 const progress=state?.roundId&&saved?' '+saved+' of today’s photos are saved. Reconnect the folder to finish the rest.':'';
 home(message+progress,{focus:true});
}
async function start(r,{address='push'}={}){
 if(reading||binding||needsPreflight()||!canReview(r))return;
 const {s,w}=locationOf(r);
 if(!alive(s)||!alive(w)){r.status='blocked';r.message='Station or wing inactive. Check setup and retry.';home(r.message);return;}
 try{if(getRecords().some(x=>x?.warden?.fileSHA256===r.hash)){r.status='already-saved';r.message='This photo was already saved.';home(r.message);return;}}catch{notice('Cannot read local history.');return;}
 const current={row:r,station:s.id,wing:w.id,scope:snapshot(s,w),prior:r.status,photoRequest:-1};binding=current;r.status='reviewing';r.inReviewCount=true;selectedId=null;releasePreview();
 if(address!=='none')routeReview(r,address==='push');
 try{
  setView('review');openRoute('inspect',{focus:false,collectionReview:true});syncScope(s);
  $('wardenReviewScope').textContent=fmt(s,w);$('wardenReviewFile').textContent=r.file.name;
  const opened=showPhoto(URL.createObjectURL(r.file),false);current.photoRequest=photoRequest;await opened;
  if(binding!==current)return;
  if($('scan').dataset.photoState!=='ready'||current.photoRequest!==photoRequest)throw Error('Could not open this photo in the scanner. Try a JPEG or PNG.');
  $('bin').disabled=$('floor').disabled=$('block').disabled=true;
  await scan(selected()===1,false);
  
 }catch(e){if(binding===current){releaseBinding();r.status='error';r.message=e?.message||'The scanner did not finish.';exitReview(r,r.message);}}
}
function releaseBinding(){
 binding=null;photoRequest++;photoLoading=false;photoError='';original=null;sample=false;field=false;ctx.clearRect(0,0,640,640);clearResult();
 $('scan').dataset.photoState='empty';$('origin').textContent='No photo';$('scan').classList.remove('uploaded');$('bin').disabled=$('block').disabled=$('floor').disabled=false;
 $('save').textContent='Save scan';$('sampleFiles').hidden=false;$('sampleUnavailable').hidden=true;
}
function back(skip=false){
 if(!binding)return;
 askReviewLeave(()=>{
   const {row:r,prior}=binding;releaseBinding();r.status=skip?'skipped':prior;if(skip)r.skippedByWarden=true;r.message=skip?'Not saved.':'';
   exitReview(r,skip?'Photo skipped.':'');
 });
}
function prepareSave({rec,ticket,rows:history}){
 try{
 const b=binding;if(needsPreflight()||!b||view!=='review'||ticket!==b.photoRequest||sample||rec!==record||!$('check').checked||b.row.status!=='reviewing')throw Error('Photo changed. Return to the round before saving.');
 const {s,w}=locationOf(b.row);
 if(!alive(s)||!alive(w)||s.wingId!==w.id||JSON.stringify(snapshot(s,w))!==JSON.stringify(b.scope))throw Error('Station setup changed. Return to the round and recheck its destination.');
 if(String(s.block)!==String($('block').value)||String(s.floor)!==String($('floor').value)||Number(s.stream)!==selected())throw Error('This location no longer matches the photo.');
 if(!Array.isArray(history)||history.some(x=>x?.warden?.fileSHA256===b.row.hash))throw Error('This exact photo was already saved. Return to the round.');
 const locationLimit=allowedHostel(b.row,history);if(locationLimit)throw Error(locationLimit);
 if(b.row.tagVersion===2&&history.some(x=>x?.warden?.tagVersion===2&&x.warden.stationId===s.id&&x.warden.tagPayload!==b.row.tagPayload))throw Error('This bin label conflicts with reviewed history. Nothing was saved.');
 return {meta:{stationId:s.id,wingId:w.id,collectionDate:roundDate,roundId,fileSHA256:b.row.hash,matchSource:b.row.matchSource,reviewed:true,scope:{...b.scope},...(b.row.tagVersion===2?{tagVersion:2,tagPayload:b.row.tagPayload}:{})}};
 }catch(e){return {error:e.message||'Round could not be saved.'};}
}
function didSave(meta){
 if(!binding||binding.row.hash!==meta.fileSHA256)return;
 const r=binding.row, {floor,stream,wingName}=meta.scope;
 r.status='saved';r.message='Mask checked.';releaseBinding();
 const msg='Saved '+r.file.name+' to Floor '+floor+' · '+['Dry','Wet'][stream]+' · '+wingName+'.';
 $('wardenSavedAnnouncement').textContent=msg;
 const next=nextReview();
 document.dispatchEvent(new CustomEvent('binaudit:warden-saved',{detail:{stationId:meta.stationId,collectionDate:meta.collectionDate,continuing:Boolean(next)}}));
 if(next)start(next,{address:'replace'});else exitReview(null,msg);
}
function allowedHostel(row,history){
 if(row.tagVersion!==2)return '';
 const host=String(row.station?.hostelName||'');
 const confirmed=new Set(history.filter(x=>x?.warden?.tagVersion===2).map(x=>x.warden.scope?.hostelName).filter(Boolean));
 if(confirmed.size&&(!confirmed.has(host)||confirmed.size!==1))return 'This browser’s verified collection belongs to a different hostel. This photo stays unreviewed.';
 const submitted=new Set(rows.filter(x=>x.tagVersion===2&&x.station?.hostelName&&!['blocked','skipped','duplicate'].includes(x.status)).map(x=>x.station.hostelName));
 if(!confirmed.size&&submitted.size>1)return 'This folder contains more than one hostel. Start again with photos from just one hostel.';
 return '';
}
window.BinAuditRound={active:()=>!!binding,reviewMeta,prepareSave,didSave,readHistory:getRecords,located:()=>binding?locationOf(binding.row):null,
 reviewLimit:()=>{try{return binding?allowedHostel(binding.row,getRecords()):'';}catch{return 'Review history could not be opened.';}}
};
function leaveHome(){if(binding){const {row:r,prior}=binding;releaseBinding();r.status=prior;}setView('solo');releasePreview();}
window.BinAuditRound.restoreAddress=()=>{
 if(reviewAddress()){
   if(binding)return true;
   const state=history.state?.binAuditReview;
   const row=state?.roundId===roundId&&rows.find(r=>r.id===state.rowId&&canReview(r));
   if(row)start(row,{address:'none'});else if(rows.length&&state?.roundId===roundId)home('',{focus:true});else recoverMissingReview(state);
   return true;
 }
 if(binding&&window.BinAuditRound.hasUncommittedMask?.()){
   routeReview(binding.row,true);
   askReviewLeave(()=>history.back());
   return true;
 }
 if(deskReturn){
   const back=deskReturn;deskReturn=null;
   completeDeskReturn(back.row,back.msg);return true;
 }
 let departing=null;
 if(binding){departing=binding.row;leaveHome();}
 if(landingAddress()){landing({preserveAddress:true});return true;}
 if(wardenAddress()){
   const target=paneFromURL();
   if(view!=='home'||pane!==target||departing)home('',{target,focus:!departing,preserveAddress:true});
   if(departing&&target==='collection')focusCollectionRow(departing);
   return true;
 }
 if(view!=='solo')leaveHome();
 return false;
};
function init(){
 if(W())W().getRecords=getRecords;
 // Simultaneous reviewed imports in two tabs must not append the same file twice.
 // Keep the old solo save synchronous; all warden writes cooperate on one per-origin lock.
 const nativeSave=$('save').onclick;
 let committing=false;
 $('save').onclick=e=>{
   if(!binding||!navigator.locks?.request||!record||!$('check').checked)return nativeSave(e);
   if(committing)return;committing=true;const owner=binding,ticket=photoRequest,reviewed=record;
   navigator.locks.request('binaudit-warden-scan-save-v1',()=>{if(binding===owner&&ticket===photoRequest&&record===reviewed&&$('check').checked)nativeSave(e);})
    .catch(()=>{$('message').textContent='Could not lock the local history. Check this photo and try saving again.';}).finally(()=>{committing=false;});
 };
 const leaveDialog=$('wardenLeavePhotoDialog');
 function resolveLeavePhoto(action){
   const saved=reviewLeave;reviewLeave=null;leaveDialog.close(action);
   if(!saved||saved.owner!==binding)return;
   if(action==='leave'){
      window.BinAuditRound.clearUncommittedMask?.();saved.fn();
   }else{
      const target=saved.trigger;
      if(target instanceof HTMLElement&&target!==document.body&&target!==document.documentElement&&
         target.getClientRects().length&&!target.closest('[hidden],[inert]')&&!target.matches(':disabled')){
         target.focus({preventScroll:true});
         if(document.activeElement===target)return;
      }
      ($('wrReviewTitle')||$('wardenReturn')).focus({preventScroll:true});
   }
 }
 leaveDialog.querySelector('form').addEventListener('submit',e=>{e.preventDefault();resolveLeavePhoto(e.submitter?.value==='leave'?'leave':'stay');});
 leaveDialog.addEventListener('cancel',e=>{e.preventDefault();resolveLeavePhoto('stay');});
 document.addEventListener('binaudit:brand-leave-confirmed',()=>landing());
 document.addEventListener('click',e=>{
   const a=e.target.closest?.('a[data-r5-collection],a[data-r5-demo],a[data-r6-tools],a[data-r6-guide]');
   if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
   e.preventDefault();
   const target=a.hasAttribute('data-r5-demo')?'demo':a.hasAttribute('data-r6-tools')?'tools':a.hasAttribute('data-r6-guide')?'guide':'collection';
   const go=()=>{if(binding)leaveHome();home('',{target,push:true,focus:true});if(target==='guide')requestAnimationFrame(()=>$('photo-guide')?.querySelector('summary')?.focus({preventScroll:true}));};
   askReviewLeave(go);
 });
 $('wardenDate').value=$('wardenDate').max=today();
 $('wardenDate').addEventListener('change',paintImport);
 window.addEventListener('resize',()=>{if(view==='home'&&pane==='collection')paintImport();});
 $('wardenOpen').onclick=()=>{if(binding){back();return;}if(view==='solo'&&original&&!sample&&$('saveNotice').hidden&&!window.confirm('Leave this single scan and open the warden desk?'))return;home('',{push:true,focus:true});};
 $('toolsTab').onclick=()=>askReviewLeave(()=>{if(binding)leaveHome();home('',{target:'tools',push:true,focus:true});});
 for(const id of ['floorTab','scanTab'])$(id).addEventListener('click',e=>{
   if(binding&&window.BinAuditRound.hasUncommittedMask?.()){e.preventDefault();e.stopImmediatePropagation();askReviewLeave(()=>$(id).click());return;}
   if(view!=='solo')leaveHome();
 },true);
 $('wardenReturn').textContent='Back to list';$('wardenSkipActive').textContent='Skip photo';
 $('wardenImportOptions').querySelector('summary').textContent='More ways to add photos';
 $('wardenReturn').onclick=()=>back();$('wardenSkipActive').onclick=()=>back(true);
 $('empty').addEventListener('click',()=>{if(binding)back(true);});
 $('scan').addEventListener('drop',e=>{if(binding){e.preventDefault();e.stopImmediatePropagation();}},true);
 $('wardenContinue').onclick=()=>{const r=nextReview();if(r)start(r);};
 for(const id of ['wardenFiles','wardenFolder'])$(id).onchange=e=>{const f=Array.from(e.target.files);e.target.value='';add(f);};
 $('wardenNew').onclick=()=>{if(reading||binding)return;if(activeItems().length&&!window.confirm('Clear unreviewed photos from this tab? Saved scans will stay in history.'))return;rows.length=0;roundId=roundDate='';extraImport=false;batchStatus('');selectedId=null;pageNo=0;$('wardenDate').value=today();$('wardenSearch').value='';$('wardenFilter').value='all';render();notice('New collection ready.');focusImportAction();};
 $('wardenSearch').oninput=$('wardenFilter').onchange=()=>{pageNo=0;render();};
 function movePage(event,delta){
   pageNo+=delta;render();
   if(event.currentTarget.disabled){const status=$('wardenPage');status.tabIndex=-1;status.focus({preventScroll:true});}
 }
 $('wardenPrev').onclick=e=>movePage(e,-1);$('wardenNext').onclick=e=>movePage(e,1);
 document.querySelectorAll('[data-wr-pane]').forEach(b=>b.addEventListener('click',()=>setDeskPane(b.dataset.wrPane,true,true)));
 $('wardenBatchRun').onclick=runBatch;$('wardenStop').onclick=()=>{stopBatch=true;render();};$('wardenConnect').onclick=connect;$('wardenReread').onclick=()=>{if(connectedDirectory)gatherFrom(connectedDirectory);};
 $('wardenShowMoreImport').onclick=()=>{extraImport=!extraImport;render();if(extraImport)focusImportAction();};
 $('wardenResolve').onclick=()=>{$('wardenFilter').value='attention';$('wardenSearch').value='';pageNo=0;render();const first=$('wardenQueue').querySelector('.wr-item');if(first){first.tabIndex=-1;first.focus();}};
 window.addEventListener('beforeunload',e=>{if(reading||binding||activeItems().length){e.preventDefault();e.returnValue='';}});
 for(const [name,id] of [['BinAuditWardenSetup','wardenSetup'],['BinAuditWardenReminder','wardenReminders']]){try{if(!window[name])throw Error();window[name].mount($(id));}catch{$(id).textContent='This part of the desk did not load. Refresh to try again.';}}
 document.addEventListener('binaudit:warden-config',()=>{refreshSelectors();if(view==='home')render();});
 refreshSelectors();if(landingAddress())landing({focus:false,preserveAddress:true});else if(reviewAddress())recoverMissingReview(history.state?.binAuditReview);else if(wardenAddress())home('',{target:paneFromURL(),preserveAddress:true});else setView('solo');
}
window.BinAuditDesk={
 importCollected(items){if(!items?.length)return false;home('',{target:'collection',push:true,focus:true});add(items);setTimeout(()=>{if(rows.some(r=>r.status==='pending'))runBatch();},300);return true;},
 openCollection(){home('',{target:'collection',push:true,focus:true});},
 busy:()=>reading||binding||folderReading
};
window.addEventListener('DOMContentLoaded',init,{once:true});
})();