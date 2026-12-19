/* One-time local setup and printable labels. All names are text, never markup. */
(function(w){
 'use strict';
 const ns='http://www.w3.org/2000/svg',C=()=>w.BinAuditWarden;
 function n(tag,txt,cl){const x=document.createElement(tag);if(txt!=null)x.textContent=txt;if(cl)x.className=cl;return x;}
 function svg(tag,attrs){const x=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>x.setAttribute(k,v));return x;}
 function tagArt(st,tagPayload=C().tagPayload(st.id)){
   const qr=w.qrcode(0,'M');qr.addData(tagPayload,'Alphanumeric');qr.make();
   const count=qr.getModuleCount(),full=count+8,high=count+14;
   const x=svg('svg',{viewBox:'0 0 '+full+' '+high,role:'img','aria-label':'Bin tag '+st.code,'class':'wds-tag','shape-rendering':'crispEdges'});
   x.append(svg('rect',{width:full,height:high,fill:'#fff'}));let d='';
   for(let r=0;r<count;r++)for(let col=0;col<count;col++)if(qr.isDark(r,col))d+='M'+(col+4)+' '+(r+4)+'h1v1h-1z';
   x.append(svg('path',{d,fill:'#000'}));
   const code=svg('text',{x:full/2,y:count+11.4,'text-anchor':'middle','font-family':'Arial, sans-serif','font-size':'2.7','font-weight':'700',fill:'#000','shape-rendering':'geometricPrecision'});code.textContent=st.code;x.append(code);return x;
 }
 // All cutout ink must stay in the original guard's protected SVG footprint.
 // A long identity enlarges the whole sticker on paper, never the footer relative to the QR.
 function printable(st,wing,tagPayload){
   const mark=tagArt(st,tagPayload),vb=mark.viewBox.baseVal,full=vb.width,count=full-8;
   mark.querySelector('text')?.remove();
   const family='Arial, sans-serif',ctx=document.createElement('canvas').getContext('2d'),avail=full-2.1;
   const entries=[{s:wing.name,b:700},{s:['Block '+st.block,st.floor==='0'?'Ground floor':'Floor '+st.floor,st.stream===1?'Wet bin':'Dry bin'].join(' · '),b:600}];
   if(st.hostelName)entries.unshift({s:st.hostelName,b:650});
   if(st.label)entries.push({s:st.label,b:400});entries.push({s:st.code,b:700});
   function lines(font){
     const set=[];
     for(const {s,b} of entries){
       ctx.font=b+' '+(font*100)+'px '+family;
       const fits=x=>ctx.measureText(x).width<=avail*100;
       let current='';
       for(const word of s.split(/\s+/)){
         if(current&&fits(current+' '+word)){current+=' '+word;continue;}
         if(current){set.push({line:current,b});current='';}
         for(const char of Array.from(word)){if(current&&!fits(current+char)){set.push({line:current,b});current='';}current+=char;}
       }
       if(current)set.push({line:current,b});
     }
     return set;
   }
   let font=1.72,rows=lines(font);while(font>.62&&rows.length*font*1.12>5.70){font-=.025;rows=lines(font);}
   const cut=n('div',null,'wds-cutout');cut.style.setProperty('--tag-mm',Math.ceil(Math.max(54,2.95*full/font))+'mm');
   const group=svg('g',{class:'wds-print-id','font-family':family,'font-size':font.toFixed(3),fill:'#000','text-anchor':'middle','shape-rendering':'geometricPrecision'});mark.append(group);
   rows.forEach(({line,b},i)=>{const text=svg('text',{x:full/2,y:count+8.10+font*(.9+i*1.12),'font-weight':b});text.textContent=line;group.append(text);});
   cut.append(mark);return cut;
 }
 const fieldSteps=[
   ['Mount','Fix the label on a rigid tab just beside the rim, flat or tilted up. Keep it off the lid and outside the bin.'],
   ['Frame','Use normal Photo mode (4:3), not Square. Imagine the dashed square around the waste. Keep the whole label outside it, with a gap.'],
   ['Shoot','Step back if both don’t fit. Retake if the label is clipped, blurred, shiny, or touching the square. Keep faces and other labels out. No separate QR scan.']
 ];
 function fieldGuide(open=false){
   const d=n('details',null,'wg-photo');d.open=open;d.append(n('summary','How to take one photo per bin'));
   const g=n('div',null,'wg-inner');
   const intro=n('p','Before emptying the bin, take one photo with the waste and the whole label.','wg-intro');
   const figs=n('div',null,'wg-figs');
   for(const [portrait,desc] of [[false,'Landscape first: label at either side'],[true,'Portrait: label above or below']]){
     const f=n('figure',null,portrait?'wg-portrait':'wg-landscape');
     f.append(frame(portrait),n('figcaption',desc));figs.append(f);
   }
   const key=n('div',null,'wg-key');
   for(const [kind,txt] of [['square','Dashed square: waste'],['tag','QR and printed name stay outside']]){
     const item=n('span',txt),mark=n('i',null,'wg-key-'+kind);mark.setAttribute('aria-hidden','true');item.prepend(mark);key.append(item);
   }
   const steps=n('ol',null,'wg-steps');
   for(const [name,copy] of fieldSteps){
     const li=n('li');li.append(n('strong',name),n('p',copy));steps.append(li);
   }
   g.append(intro,figs,key,steps);d.append(g);return d;
 }
 function frame(portrait){
   // True 4:3 photo bounds and an exact centre square, as used by the existing importer.
   const W=portrait?96:128,H=portrait?128:96,sz=96,x=6+(W-sz)/2,y=6+(H-sz)/2,cx=6+W/2,cy=6+H/2;
   const pic=svg('svg',{viewBox:'0 0 '+(W+12)+' '+(H+12),role:'img','aria-label':portrait?'Portrait photo showing bin contents in the centre square, QR label separated above.':'Landscape photo showing bin contents in the centre square, QR label separated to the right.',class:'wg-frame'});
   pic.append(svg('rect',{x:6,y:6,width:W,height:H,rx:2,class:'wg-range'}),svg('rect',{x,y,width:sz,height:sz,class:'wg-square'}));
   pic.append(svg('circle',{cx,cy,r:37,class:'wg-rim'}),svg('circle',{cx,cy,r:32,class:'wg-waste'}));
   const scraps=svg('g',{transform:'translate('+cx+' '+cy+')'});
   const shapes=[
     'M-19-10l7-5 9 2-2 9-10 3z',
     'M7-23l9 1 5 6-4 5-9-2-5-6z',
     'M9-4l8 1 3 7-7 7-7-4z',
     'M-25 13l7-4 7 4-1 9-7 1z',
     'M-3 12l7-4 8 9-7 8-10-2z',
     'M-9-7l6-2 6 10-2 5-9-2z'
   ];
   shapes.forEach((d,i)=>scraps.append(svg('path',{d,class:'wg-scrap wg-scrap-'+i})));pic.append(scraps);
   const tx=portrait?cx-5:W-7,ty=portrait?8:cy-7;
   const tab=svg('g',{transform:'translate('+tx+' '+ty+')'});
   tab.append(svg('rect',{x:-1.2,y:-.5,width:12.6,height:13.6,rx:.5,class:'wg-mount'}),svg('rect',{x:0,y:.4,width:10,height:11.3,rx:.3,class:'wg-paper'}),svg('path',{d:'M2 2h2v2H2zM6 2h2v2H6zM2 6h2v2H2zM5 5h2v2H5zM7 7h1v1H7zM2 9h6v.6H2z',class:'wg-mark'}));
   pic.append(tab);return pic;
 }
 function mountPhotoGuide(){
   const host=document.getElementById('wardenPhotoGuide');if(!host||host.firstElementChild)return;
   const wantsGuide=()=>{const params=new URLSearchParams(location.search);return params.get('view')==='warden'&&params.get('guide')==='photo';};
   const d=fieldGuide(wantsGuide());d.id='photo-guide';host.replaceChildren(d);
   let waiting=null;
   function reveal(){
     waiting?.disconnect();waiting=null;
     if(!wantsGuide())return;
     d.open=true;
     const heading=d.querySelector('summary');
     function focusGuide(){
       if(!wantsGuide()||!heading?.getClientRects().length)return false;
       waiting?.disconnect();waiting=null;
       heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',behavior:'instant'});return true;
     }
     requestAnimationFrame(()=>{if(!focusGuide()&&wantsGuide()){
       waiting=new MutationObserver(focusGuide);
       waiting.observe(document.body,{attributes:true,subtree:true,attributeFilter:['hidden','data-warden-view']});
     }});
   }
   reveal();w.addEventListener('popstate',reveal);
 }
 function buildSelfTagLabel(value){
   const data=C().decodeSelfTag(value);
   if(!data)throw Error('Invalid bin label. No label was printed.');
   return printable(data.station,data.wing,data.tagPayload);
 }
 function showSheet(sheet){
   document.querySelector('.wds-print-sheet')?.remove();
   document.body.append(sheet);document.body.classList.add('wds-printing');
   const end=()=>{document.body.classList.remove('wds-printing');sheet.remove();w.removeEventListener('afterprint',end);};w.addEventListener('afterprint',end);
   try{w.print();}catch(e){end();throw e;}
 }
 function printSelfTag(value){
   const d=C().decodeSelfTag(value);if(!d)throw Error('Invalid bin label. No label was printed.');
   const sheet=n('div',null,'wds-print-sheet'),row=n('div',null,'wds-print-row'),note=n('div');
   note.append(n('h3',d.station.hostelName+' · '+d.wing.name),
     n('p','Block '+d.station.block+' · Floor '+d.station.floor+' · '+(d.station.stream===1?'Wet':'Dry')+' bin'),
     n('p','Cut along the dashed line, keeping the QR and name together. Put the label on a rigid tab just beside the rim, flat or tilted up. Not on the lid or in the bin.'),
     n('p','Before emptying, take one normal 4:3 photo. Waste in the centre; whole QR and label at either side, with a gap from the centre square. In portrait, put it above or below. Keep this note out of the photo.'));
   row.append(buildSelfTagLabel(value),note);sheet.append(row);showSheet(sheet);
 }
 function printTags(stations){
   const cfg=C().getConfig(),active=stations.map(s=>cfg.stations.find(r=>r.id===s.id && r.active && cfg.wings.some(a=>a.id===r.wingId && a.active))).filter(Boolean);if(active.length!==stations.length || !active.length)throw Error('These bin labels are no longer all active.');
   const sheet=n('div',null,'wds-print-sheet');
   for(const st of active){const row=n('div',null,'wds-print-row'),note=n('div');const wing=cfg.wings.find(a=>a.id===st.wingId);
     note.append(n('h3',wing.name+' · '+(st.stream===1?'Wet':'Dry')),n('p',[cfg.hostelName,'Block '+st.block,'Floor '+st.floor,st.label].filter(Boolean).join(' · ')));
     const install=n('p',null,'wds-print-instruction'),photo=n('p',null,'wds-print-instruction');
     install.append(n('strong','Fit beside the rim: '),document.createTextNode('Cut along the dashed line. Keep the code and printed name together. Fix the label on a rigid tab beside the rim, flat or tilted up toward the phone. Not on the lid or inside the bin.'));
     photo.append(n('strong','Take one photo before emptying: '),document.createTextNode('Use normal 4:3 Photo mode, not Square. Centre the waste. In landscape keep the whole label to one side, with a gap from the centre square. In portrait keep it above or below. Step back if both do not fit. Retake if the label is clipped, blurred, shiny, or touching the square. Leave this note out of the photo.'));
     note.append(install,photo);
     row.append(printable(st,wing),note);sheet.append(row);
   }showSheet(sheet);
 }
 function mount(host){
   if(!host||!host.replaceChildren)return;
   const box=n('div',null,'wds'),status=n('div',null,'wds-status'),body=n('div',null,'wds-body');
   status.setAttribute('role','status');status.setAttribute('aria-live','polite');box.append(status,body);host.replaceChildren(box);
   let view='auto',chosenWing='',selectedStation='',editWing='',writing=false;
   const say=t=>{status.textContent=t||'';};
   function button(txt,fn,cls='wds-secondary'){
     const b=n('button',txt,cls);b.type='button';b.addEventListener('click',()=>{try{fn();}catch(e){say(e.message||'Could not complete that action.');}});return b;
   }
   function input(title,options={}){
     const l=n('label',null,'wds-field'),x=n(options.select?'select':'input');x.setAttribute('aria-label',title);
     if(!options.select){x.type=options.type||'text';if(options.max)x.maxLength=options.max;if(options.place)x.placeholder=options.place;}
     if(options.required)x.required=true;if(options.span)l.classList.add('wds-wide');l.append(n('span',title),x);return{l,x};
   }
   function opt(s,v,t){const o=n('option',t);o.value=v;s.append(o);}
   function form(label,fields,run,cancel){
     const f=n('form',null,'wds-form'),acts=n('div',null,'wds-actions wds-wide'),b=n('button',label,'wds-primary');b.type='submit';
     fields.forEach(fld=>f.append(fld.l));acts.append(b);if(cancel)acts.append(button('Cancel',cancel,'wds-link'));f.append(acts);
     f.addEventListener('submit',e=>{e.preventDefault();try{run();}catch(err){say(err.message||'Could not save.');}});return f;
   }
   function head(title,sub){
     const wrap=n('div',null,'wds-heading'),h=n('h3',title);h.tabIndex=-1;wrap.append(h);if(sub)wrap.append(n('p',sub));return wrap;
   }
   function move(to,message=''){view=to;say(message);draw(true);}
   function save(call,next){writing=true;let out;try{out=call();}finally{writing=false;}next(out);}
   const active=(cfg)=>cfg.stations.filter(s=>s.active&&cfg.wings.some(a=>a.id===s.wingId&&a.active));
   const stream=s=>s.stream===1?'Wet':'Dry';
   const floor=s=>s.floor==='0'?'Ground floor':'Floor '+s.floor;
   const place=s=>['Block '+s.block,floor(s),s.label].filter(Boolean).join(' · ');
   function progress(i){
     const ol=n('ol',null,'wds-progress');ol.setAttribute('aria-label','Label setup progress');
     ['Wing','Bin','Label'].forEach((t,j)=>{const li=n('li');if(j===i)li.setAttribute('aria-current','step');if(j<i)li.className='wds-complete';const num=n('span',String(j+1).padStart(2,'0'),'wds-index');num.setAttribute('aria-hidden','true');li.append(num,document.createTextNode(t));ol.append(li);});return ol;
   }
   function draw(focus=false){
     let cfg;try{cfg=C().getConfig();}catch(e){body.replaceChildren(n('p',e.message||'The saved bin list is unavailable.'));return;}
     const wings=cfg.wings.filter(a=>a.active),rows=active(cfg),parts=[];
     const def=!wings.length?'wing':!rows.length?'station':'directory';
     let mode=view==='auto'?def:view;
     const item=rows.find(s=>s.id===selectedStation),wing=wings.find(a=>a.id===editWing);
     if((mode==='label'&&!item)||(mode==='edit'&&!wing)||(mode==='station'&&!wings.length))mode=def;
     if(mode==='wing'||mode==='edit'){
       const edit=mode==='edit';if(!edit)parts.push(progress(0));
       parts.push(head(edit?'Edit wing contact':wings.length?'Add a wing':'Name the first wing',edit?'Use one group address for this wing only.':'Use the name residents know, such as East wing.'));
       const name=input('Wing name',{max:60,required:true,span:true,place:'East wing'}),mail=input('Wing email (optional)',{max:254,type:'email',span:true,place:'wing@example.org'});
       if(edit){name.x.value=wing.name;mail.x.value=wing.email;}
       parts.push(form(edit?'Save wing changes':'Add wing',[name,mail],()=>save(()=>C().upsertWing({id:edit?wing.id:undefined,name:name.x.value,email:mail.x.value}),a=>{chosenWing=a.id;move(edit?'manage':'station',edit?'Contact saved for '+a.name+'.':'Wing added: '+a.name+'.');}),wings.length?()=>move(edit?'manage':'auto'):null));
     }else if(mode==='station'){
       parts.push(progress(1),head(rows.length?'Add a bin':'Register the first bin','Link each bin to its wing so you can address reminders to the right group.'));
       const wingIn=input('Assigned wing',{select:true,required:true,span:true}),block=input('Block',{max:30,required:true,place:'B'}),fl=input('Floor',{max:4,required:true,place:'0 = ground'}),s=input('Waste stream',{select:true,required:true,span:true}),lab=input('Bin description (optional)',{max:60,span:true,place:'Beside the stairs'});
       opt(wingIn.x,'','Choose a wing');wings.forEach(a=>opt(wingIn.x,a.id,a.name));wingIn.x.value=wings.length===1?wings[0].id:wings.some(a=>a.id===chosenWing)?chosenWing:'';
       opt(s.x,'','Choose wet or dry');opt(s.x,'1','Wet');opt(s.x,'0','Dry');
       parts.push(form('Register bin',[wingIn,block,fl,s,lab],()=>save(()=>C().addStation({wingId:wingIn.x.value,block:block.x.value,floor:fl.x.value,stream:Number(s.x.value),label:lab.x.value}),a=>{chosenWing='';selectedStation=a.id;move('label');}),rows.length?()=>move('auto'):null));
       if(!rows.length)parts.push(button('Manage wings',()=>move('manage'),'wds-link'));
     }else if(mode==='label'){
       const a=wings.find(x=>x.id===item.wingId);
       parts.push(progress(2),head('Print the bin label','Print at actual size. Keep the QR and printed name together. One normal photo should show the waste and the whole label.'));
       const panel=n('div',null,'wds-ticket'),meta=n('div',null,'wds-ticket-meta');meta.append(n('h4',a.name+' · '+stream(item)+' bin'),n('p',place(item)),n('code',item.code));
       try{panel.append(printable(item,a));}catch(e){panel.append(n('p','Label preview unavailable.'));}panel.append(meta);
       const actions=n('div',null,'wds-actions');actions.append(button('Print '+item.code,()=>printTags([item]),'wds-primary'),button('Back to bins',()=>move('directory'),'wds-secondary'));
       parts.push(panel,actions,fieldGuide(),button('Add another bin in '+a.name,()=>{chosenWing=a.id;move('station');},'wds-link'));
     }else if(mode==='manage'){
       parts.push(head('Manage wings and contacts','Each group address belongs to one wing. Leave it blank if you do not have one.'));
       const list=n('ul',null,'wds-list');for(const a of wings){const li=n('li'),tx=n('div');tx.append(n('strong',a.name),n('small',a.email||'No group email set'));li.append(tx,button('Edit '+a.name,()=>{editWing=a.id;move('edit');}));list.append(li);}parts.push(list);
       const acts=n('div',null,'wds-actions');acts.append(button('Add wing',()=>move('wing'),'wds-primary'),button('Back to bins',()=>{chosenWing='';move('auto');}));parts.push(acts);
       const names=n('details',null,'wds-guidebox');names.append(n('summary','Hostel name (optional)'));const h=input('Hostel name',{max:80,span:true,place:'Maple Hostel'});h.x.value=cfg.hostelName;
       names.append(form('Save hostel name',[h],()=>save(()=>C().setHostelName(h.x.value),()=>move('manage','Hostel name saved.'))));parts.push(names);
     }else{
       parts.push(head('Registered bins',rows.length+' active '+(rows.length===1?'label':'labels')+' across '+wings.length+' '+(wings.length===1?'wing':'wings')+'.'));
       const a=n('div',null,'wds-actions');a.append(button('Add a bin',()=>{chosenWing='';move('station');},'wds-primary'),button('Manage wings',()=>move('manage')));if(rows.length>1)a.append(button('Print all active labels',()=>printTags(rows)));parts.push(a);
       const ul=n('ul',null,'wds-list');
       for(const st of rows){
         const wing=wings.find(x=>x.id===st.wingId),li=n('li'),tx=n('div'),ctl=n('div',null,'wds-row-actions');
         tx.append(n('strong',wing.name+' · '+stream(st)+' bin'),n('small',place(st)),n('code',st.code));ctl.append(button('View label',()=>{selectedStation=st.id;move('label');}));ctl.lastChild.setAttribute('aria-label','View label for '+st.code);
         const d=n('details',null,'wds-row-menu'),summary=n('summary','Options');summary.setAttribute('aria-label','Options for '+st.code);
         d.append(summary,button('Retire '+st.code,()=>{if(w.confirm('Retire '+st.code+'? New photos will no longer route to this bin. Saved reviews stay in history.'))save(()=>C().retireStation(st.id),()=>move('auto',st.code+' retired.'));}));
         ctl.append(d);li.append(tx,ctl);ul.append(li);
       }parts.push(ul,fieldGuide());
     }
     body.replaceChildren(...parts);if(focus)body.querySelector('h3')?.focus();
   }
   if(host.__binSetupListener)document.removeEventListener('binaudit:warden-config',host.__binSetupListener);
   const refresh=()=>{if(!host.isConnected){document.removeEventListener('binaudit:warden-config',refresh);return;}if(!writing)draw();};
   if(host.__binWingContact)document.removeEventListener('binaudit:open-wing-contact',host.__binWingContact);
   host.__binWingContact=e=>{if(!host.isConnected)return;try{const id=e.detail?.id;if(!C().getConfig().wings.some(x=>x.active&&x.id===id))return;editWing=id;move('edit');}catch(err){say(err.message||'Could not open wing contact.');}};
   document.addEventListener('binaudit:open-wing-contact',host.__binWingContact);
   host.__binSetupListener=refresh;document.addEventListener('binaudit:warden-config',refresh);draw();
 }
 w.BinAuditWardenSetup={mount,buildSelfTagLabel,printSelfTag};
 if(document.readyState==='complete')mountPhotoGuide();else document.addEventListener('DOMContentLoaded',mountPhotoGuide,{once:true});

})(window);
