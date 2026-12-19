/* The collection worker uses the exact native scan path in a separate local document. */
(()=>{
'use strict';
if(window.parent===window||new URLSearchParams(location.search).get('engine')!=='collection')return;
let working=false;
window.BinAuditCollectionEngine=Object.freeze({
 async run(file,location,showStage){
  if(working)throw Error('The scanner is already busy.');
  working=true;
  const url=URL.createObjectURL(file);
  let watch;
  try{
   for(const [key,id] of [['block','block'],['floor','floor']]){
    const s=document.getElementById(id),v=String(location[key]);
    if(!Array.from(s.options).some(o=>o.value===v))s.add(new Option(v,v));s.value=v;
   }
   const bin=document.getElementById('bin');
   if(![0,1].includes(location.stream))throw Error('The bin stream on this label is not supported.');
   bin.selectedIndex=location.stream;
   showStage('Preparing photo');
   await showPhoto(url,false);
   if(document.getElementById('scan').dataset.photoState!=='ready')throw Error('Could not open this photo. Try a JPEG or PNG.');
   const label=document.getElementById('scanStage');
   watch=new MutationObserver(()=>{if(!label.hidden&&label.textContent)showStage(label.textContent);});
   watch.observe(label,{childList:true,characterData:true,attributes:true,subtree:true});
   await scan(location.stream===1,false);
   if(record&&Number.isFinite(record.score))return {kind:'estimated',score:record.score};
   if(!document.getElementById('pauseChoice').hidden)return {kind:'paused',note:"Can't tell if there is waste. Open this photo to decide."};
   const note=document.getElementById('message').textContent.trim();
   if(/unable to scan/i.test(note))throw Error(note);
   return {kind:'paused',note:note||'There is not enough visible waste to estimate.'};
  }finally{
   watch?.disconnect();URL.revokeObjectURL(url);++photoRequest;original=null;clearResult();ctx.clearRect(0,0,640,640);working=false;
  }
 }
});
})();
