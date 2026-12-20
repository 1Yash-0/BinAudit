/* Collection presentation only: native scan, correction, and report data stay authoritative. */
(() => {
'use strict';
function init(){
 const $=id=>document.getElementById(id), body=document.body, head=$('wardenReviewHead'), scope=$('wardenReviewScope'), report=$('report');
 if(!head||!scope||!report||body.dataset.wrReviewUi)return;
 const make=(tag,id,copy)=>{const n=document.createElement(tag);n.id=id;if(copy)n.textContent=copy;return n;};
 const put=(n,t)=>{if(n.textContent!==t)n.textContent=t;};
 const wingLabel=name=>name?name+(/\bwing$/i.test(name)?'':' wing'):'';
 const title=make('h1','wrReviewTitle'), place=make('p','wrReviewPlace'), details=make('details','wrPhotoDetails'), toggle=make('summary','wrPhotoSummary','Photo details');
 title.tabIndex=-1;
 const code=make('span','wrPhotoCode'), file=$('wardenReviewFile');
 details.append(toggle,code,file);scope.parentElement.append(title,place);
 $('plate').append(details);scope.setAttribute('aria-hidden','true');
 const guide=make('div','wrMaskGuide'), heading=make('h2','wrMaskHeading'), explanation=make('p','wrMaskHelp');
 guide.append(heading,explanation);$('review').prepend(guide);
 const dest=make('p','wrSaveScope');$('confirm').prepend(dest);
 const note=make('p','wrFloorContext','This week’s checked photos for one floor, wing by wing. Choose the floor and bin type below.');
 report.querySelector('h1').after(note);
 const measure=$('measure').querySelector('small'), initialSubtitle=measure.textContent;
 const check=$('check'), save=$('save'), edit=$('edit'), normalDisabled=save.disabled;
 const checkCopy=check.nextSibling, normalCheckCopy=checkCopy.textContent, normalEditCopy=edit.textContent;
 const progress=$('wardenReviewProgress'), reviewDate=$('wardenReviewDate');
 const tally=make('p','wrRoundTally'), feedback=make('p','wrSavedFeedback');
 progress.after(tally);place.after(feedback);
 feedback.hidden=true;feedback.setAttribute('aria-hidden','true');
 let feedbackTimer;
 function hideFeedback(){clearTimeout(feedbackTimer);feedback.hidden=true;feedback.removeAttribute('data-expired');put(feedback,'');}
 const checkDescription=check.getAttribute('aria-describedby'), saveDescription=save.getAttribute('aria-describedby');
 const mode=()=>body.dataset.wardenView||'solo';
 let lastScope='',lastFile='',dirty=false,prevMode='',lastPhotoId=0,rowId=0;
 window.BinAuditRound.hasUncommittedMask=()=>mode()==='review'&&dirty;
 window.BinAuditRound.clearUncommittedMask=()=>{dirty=false;};
 function syncIdentity(){
  const identity=scope.textContent,fileText=file.textContent, meta=window.BinAuditRound.reviewMeta?.();
  if(!meta||meta.id===rowId&&identity===lastScope&&fileText===lastFile)return false;
  lastScope=identity;lastFile=fileText;rowId=meta.id;
  put(progress,'Photo '+meta.n+' of '+meta.total+' to review');
  put(tally,[meta.saved+' saved',meta.skipped+' skipped',meta.left+' left'].join(' · '));
  put(reviewDate,meta.date?'Collection · '+new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'}).format(new Date(meta.date+'T12:00:00')):'');
  const located=window.BinAuditRound?.located?.(), station=located?.s, wing=located?.w;
  const kind=['Dry','Wet'][station?.stream];
  put(title,kind?kind+' bin'+(station.label?' · '+station.label:''):'Review photo');
  put(place,station?[station.hostelName,'Block '+station.block,'Floor '+station.floor,wingLabel(wing?.name)].filter(Boolean).join(' · '):'');
  put(code,station?.code?'Bin ID: '+station.code:'');
  details.open=false;dirty=false;return true;
 }
 function focusHead(){
  const id=++lastPhotoId;
  requestAnimationFrame(()=>{if(id===lastPhotoId&&mode()==='review'){title.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}});
 }
 function simplifyReport(){
  const content=$('reportReading');
  if(content.dataset.source!=='local')return;
  const evidence=content.querySelector('.grid-report__evidence');
  if(evidence){
   put(evidence.querySelector('h3'),'Checked photos');
   const cols=evidence.querySelectorAll('th');
   if(cols.length===3){put(cols[0],'Reviewed on');put(cols[1],'Review');put(cols[2],'Misplaced');}
   for(const cell of evidence.querySelectorAll('td:nth-child(2)')){
    const copy={'Wet-only mask':'Mask checked','Reviewed mask':'Mask checked','Manually edited':'Mask edited'}[cell.textContent];
    if(copy)put(cell,copy);
   }
  }
  const method=content.querySelector('.grid-report__method');
  if(method)put(method,'Each checked photo counts once. Weight and hidden waste aren’t measured.');
 }

 function refresh(){
  const current=mode(), changed=current!==prevMode;
  if(current==='review'){
   const newPhoto=syncIdentity();
   if(changed){put(edit,'Edit marking');checkCopy.textContent=' I checked the marking against the photo';}
   if(changed||newPhoto)focusHead();
   const busy=$('review').getAttribute('aria-busy')==='true'||$('run').disabled;
   const state=!$('pauseChoice').hidden?'paused':!$('tools').hidden?'edit':!$('confirm').hidden?'ready':busy||!$('message').textContent.trim()?'working':'inspect';
   body.dataset.wrReviewState=state;
   const headlines={paused:'Scan paused',edit:'Adjust the mask',ready:'Review the mask',working:'Checking the photo',inspect:'No estimate yet'};
   const help={edit:'Choose what to mark, then paint the photo.',ready:'Compare the marked waste with the original photo.'};
   put(heading,headlines[state]);put(explanation,help[state]||'');
   put(measure,'Visible area, not weight.');
   put(save,window.BinAuditRound.reviewMeta?.()?.hasNext?'Save and next':'Save and finish');
   const limit=state==='ready'?(window.BinAuditRound?.reviewLimit?.()||''):'';
   const location=window.BinAuditRound?.located?.(), loc=location?.s;
   const wing=wingLabel(location?.w?.name);
   put(dest,limit||(loc?'Saves to Floor '+loc.floor+' · '+['Dry','Wet'][loc.stream]+' · '+(wing||'wing not identified')+'.':'No bin location found.'));
   dest.toggleAttribute('data-save-blocked',Boolean(limit));
   save.disabled=state!=='ready'||!check.checked||Boolean(limit);
   check.setAttribute('aria-describedby','wrMaskHelp');save.setAttribute('aria-describedby','wrSaveScope');
  }else if(changed&&prevMode==='review'){
   dirty=false;lastScope=lastFile='';rowId=0;delete body.dataset.wrReviewState;put(measure,initialSubtitle);
   put(edit,normalEditCopy);checkCopy.textContent=normalCheckCopy;hideFeedback();
   save.disabled=normalDisabled;
   check.setAttribute('aria-describedby',checkDescription||'saveTarget');save.setAttribute('aria-describedby',saveDescription||'saveTarget');
  }
  body.toggleAttribute('data-wr-floor-report',!report.hidden&&report.dataset.source==='local');
  prevMode=current;
 }
 let scheduled=false;
 function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;refresh();});}
 const watch=(n,opts)=>new MutationObserver(schedule).observe(n,opts);
 watch(body,{attributes:true,attributeFilter:['data-warden-view']});
 for(const n of [scope,file,save,$('message'),$('number')])watch(n,{childList:true,subtree:true,characterData:true});
 for(const n of [$('confirm'),$('pauseChoice'),$('tools'),$('run'),$('review'),report])watch(n,{attributes:true,attributeFilter:['hidden','disabled','aria-busy','data-source']});
 new MutationObserver(simplifyReport).observe(reportReading,{childList:true});
 check.addEventListener('change',refresh);
 window.addEventListener('storage',schedule);
 document.addEventListener('pointerdown',e=>{
  if(mode()==='review'&&e.target.closest('#photo')&&$('photo').classList.contains('edit'))dirty=true;
 },true);
 document.addEventListener('binaudit:warden-saved',event=>{
  dirty=false;lastScope=lastFile='';rowId=0;
  hideFeedback();
  if(event.detail?.continuing){
   put(feedback,$('wardenSavedAnnouncement').textContent);feedback.hidden=false;
   // Keep the controls in place when the receipt expires.
   feedbackTimer=setTimeout(()=>feedback.setAttribute('data-expired',''),3000);
  }
 });
 document.addEventListener('click',e=>{
  const n=e.target.closest?.('button,a');if(!n)return;
  if(mode()==='review'){
   if(n.id==='edit'){check.checked=false;schedule();}
   if(n.id==='reset'||n.id==='undo')dirty=true;
  }
  if(n.id==='wardenSavedReport'){
   const id=n.dataset.roundId;
   let rec;
   try{rec=id&&window.BinAuditRound.readHistory().slice().reverse().find(r=>r?.warden?.roundId===id&&r.warden.reviewed===true);}catch{}
   if(!rec){const live=$('wardenQueueNotice');if(live)live.textContent='No saved photo from this collection on this browser.';return;}
   const s=rec.warden.scope,stream=['Dry','Wet'][s?.stream];if(!s||!stream)return;
   $('floorTab').click();
   openRoute('report',{location:[String(s.block),String(s.floor),stream]});
  }
  schedule();
 },true);
 if(window.ResizeObserver)new ResizeObserver(()=>{
  if(mode()==='review')$('viewer').style.setProperty('--wrv-viewer-offset',Math.ceil(head.getBoundingClientRect().height+($('brandHome')?.closest('header')?.getBoundingClientRect().height||60)+32)+'px');
 }).observe(head);
 body.dataset.wrReviewUi='true';refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
