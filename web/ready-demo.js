/* Read-only example. The precomputed fixtures only enter the separate demo report. */
(() => {
'use strict';
const host=document.getElementById('readyDemo');
if(!host)return;
const node=(tag,value,cls)=>{const el=document.createElement(tag);if(value)el.textContent=value;if(cls)el.className=cls;return el;};
const button=(value,cb,cls)=>{const b=node('button',value,cls);b.type='button';b.addEventListener('click',cb);return b;};
const link=(label,href)=>{const a=node('a',label);a.href=href;return a;};
const title=node('h2','Browse by floor');title.id='readyDemoTitle';host.setAttribute('aria-labelledby',title.id);
const top=node('div','','rd-top');top.append(title,node('span','Demo','rd-tag'));
const subtitle=node('p','Eight research photos, grouped by sample floor and wing.','rd-intro');
const floorChoices=node('div','','rd-floors');floorChoices.setAttribute('role','group');floorChoices.setAttribute('aria-label','Demo floor');
const board=node('div','','rd-board'), region=node('div','','rd-rooms');
const viewer=node('figure','','rd-proof');viewer.id='rdPreview';
const frame=node('div','','rd-frame'), image=node('img');image.width=448;image.height=448;image.decoding='async';frame.append(image);
const info=node('figcaption','','rd-info'), place=node('strong','','rd-place'), reading=node('span','','rd-reading'), caption=node('p','','rd-caption');
const tools=node('div','','rd-tools');tools.setAttribute('role','group');tools.setAttribute('aria-label','Demo photo display');
const original=button('Original',()=>setOverlay(false)), mask=button('Marked waste',()=>setOverlay(true));
tools.append(original,mask);info.append(place,reading,caption,tools);viewer.append(frame,info);board.append(region,viewer);
const status=node('p','Loading examples…','rd-status');status.setAttribute('role','status');
const retry=button('Retry examples',()=>start(),'rd-retry');retry.hidden=true;
const foot=node('div','','rd-foot'), credits=node('p','Photos: ');
credits.append(link('Wolling & Pal','https://doi.org/10.48436/27k90-dvw73'),document.createTextNode(' · '),link('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'),document.createTextNode(' · cropped and marked by BinAudit'));
foot.append(credits);floorChoices.hidden=board.hidden=foot.hidden=true;
const startToday=link('Start today’s collection','./index.html?view=warden');startToday.setAttribute('data-r5-collection','');startToday.className='rd-start-today';
const reportLink=link('View floor report','./index.html#report-example');reportLink.className='rd-report rd-start-today';reportLink.hidden=true;
reportLink.addEventListener('click',event=>{
 if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();openRoute('report-example',{location:['B',floor,'Wet']});
});
const links=node('div','','rd-links');links.append(reportLink,startToday);
host.replaceChildren(top,subtitle,links,status,retry,floorChoices,board,foot);
let selected, overlay=true, rows=[], floor, returnFloor, stations=[], loadState='idle';
const floorButtons=new Map();
function setOverlay(on){
 if(!selected)return;
 overlay=on&&selected.score!==null;
 original.setAttribute('aria-pressed',String(!overlay));mask.setAttribute('aria-pressed',String(overlay));
 mask.disabled=selected.score===null;
 image.src='./ready-demo/'+selected.id+(overlay?'-mask.webp':'-photo.webp');
 image.alt=overlay?'Sample wet bin. Orange marks misplaced waste; green marks correctly sorted waste.':'Original sample wet-bin photo.';
 caption.textContent=selected.score===null?'Photo check needed.':overlay?'Orange: misplaced waste. Visible area, not weight.':'Misplaced visible area, not weight.';
}
function choose(row){
 selected=row;
 for(const [item,btn] of stations)btn.setAttribute('aria-pressed',String(item.id===row.id));
 place.textContent='Floor '+row.floor+' · '+row.wing+' wing · Wet bin';
 reading.textContent=row.score===null?'No score':row.display;
 setOverlay(overlay);
 status.textContent='Floor '+row.floor+', '+row.wing+' wing, sample '+row.id+': '+(row.score===null?'no score':row.display+' misplaced visible area')+'.';
}
function setFloor(value){
 floor=value;reportLink.hidden=false;reportLink.href='./index.html#report-example'+(floor==='3'?'/3':'');reportLink.textContent='View Floor '+floor+' report';
 for(const [key,b] of floorButtons)b.setAttribute('aria-pressed',String(key===floor));
 const scope=rows.filter(row=>row.floor===floor);
 stations=[];const parts=[node('p',scope.length+' sample photos','rd-count'),node('p','Misplaced area','rd-score-label')];
 for(const wing of [...new Set(scope.map(row=>row.wing))]){
  const group=node('section','','rd-wing');group.append(node('h3',wing+' wing'));
  for(const row of scope.filter(item=>item.wing===wing)){
   const b=button('',()=>choose(row),'rd-photo');b.setAttribute('aria-controls',viewer.id);
   b.append(node('span','Sample '+String(row.id).padStart(2,'0')),node('strong',row.score===null?'No score':row.display));
   stations.push([row,b]);group.append(b);
  }
  parts.push(group);
 }
 region.replaceChildren(...parts);
 overlay=true;choose(scope[0]);
}
function start(){
 if(loadState==='loading'||loadState==='ready'||host.closest('[hidden]'))return;
 loadState='loading';retry.hidden=true;status.textContent='Loading examples…';
 loadExampleReport().then(data=>{
   if(!Array.isArray(data)||!data.length||data.some(row=>!Number.isInteger(row.id)||!Number.isFinite(+row.floor)||!['East','West'].includes(row.wing)||typeof row.display!=='string'))throw Error();
   rows=data;loadState='ready';
   for(const key of [...new Set(rows.map(row=>row.floor))]){
     const b=button('Floor '+key,()=>setFloor(key));b.setAttribute('aria-controls',viewer.id);floorButtons.set(key,b);floorChoices.append(b);
   }
   status.classList.add('rd-sr');floorChoices.hidden=board.hidden=foot.hidden=false;setFloor(floorButtons.has(returnFloor)?returnFloor:rows[0].floor);
 }).catch(()=>{loadState='failed';status.textContent='Couldn’t load the examples.';retry.hidden=false;});
}
const previewLocation=new MutationObserver(()=>{if(loadState==='idle')start();});
for(let p=host;p;p=p.parentElement)previewLocation.observe(p,{attributes:true,attributeFilter:['hidden','data-warden-view']});
document.addEventListener('click',event=>{if(event.target.closest?.('#demoBackToFolder')){returnFloor=document.getElementById('reportFloor').value;if(rows.length)setFloor(returnFloor);}});
start();
})();
