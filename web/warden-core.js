/* BinAudit warden registry and tag reading. No network, camera permission or ML writes. */
(function (w) {
  'use strict';
  const api = w.BinAuditWarden || (w.BinAuditWarden = {});
  const STORE = 'binaudit.warden.registry.v1';
  const tagID = /^ST-[0-9A-F]{12}$/;
  const wingID = /^WG-[0-9A-F]{12}$/;
  const shortID = /^BIN-[0-9A-F]{3}-[0-9A-F]{3}$/;
  const blank = () => ({version:1,hostelName:'',wings:[],stations:[]});
  const clean = (v) => String(v == null ? '' : v).trim();
  function label(v, what, max=60, optional=false) {
    if (typeof v !== 'string' || (!optional && !v.trim()) || v.trim().length>max || /[\x00-\x1f\x7f]/.test(v)) throw Error('Enter a valid '+what+' (up to '+max+' characters).');
    return v.trim();
  }
  function validEmail(v) {
    if (typeof v!=='string' || /[^\x20-\x7e]/.test(v)) return false;
    const email=v.trim(), parts=email.split('@');
    if (email.length>254 || parts.length!==2) return false;
    const [user,host]=parts;
    return user.length>0 && user.length<=64 && /^[A-Za-z0-9_+\-]+(?:[.\-][A-Za-z0-9_+\-]+)*$/.test(user) &&
      host.length<=253 && host.includes('.') && host.split('.').every(p=>p.length>0 && p.length<=63 && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(p)) && /^[A-Za-z]{2,63}$/.test(host.split('.').pop());
  }
  function getConfig(){
    const raw=localStorage.getItem(STORE);
    if(raw===null) return blank();
    let d; try {d=JSON.parse(raw);} catch(e){throw Error('Cannot read the saved bin registry. No changes were made.');}
    const bad=()=>{throw Error('Saved bin registry is invalid. No changes were made.');};
    if(!d || d.version!==1 || typeof d.hostelName!=='string' || !Array.isArray(d.wings) || !Array.isArray(d.stations)) bad();
    const wingIds=new Set(), stationIds=new Set(), codes=new Set();
    d.wings.forEach(x=>{if(!x || !wingID.test(x.id) || wingIds.has(x.id) || typeof x.name!=='string' || !x.name.trim() || typeof x.email!=='string' || (x.email && !validEmail(x.email)) || typeof x.active!=='boolean') bad();wingIds.add(x.id);});
    d.stations.forEach(x=>{if(!x || !tagID.test(x.id) || !shortID.test(x.code) || stationIds.has(x.id) || codes.has(x.code) || !wingIds.has(x.wingId) || typeof x.block!=='string' || !x.block.trim() || typeof x.floor!=='string' || !/^-?\d{1,3}$/.test(x.floor) || ![0,1].includes(x.stream) || typeof x.active!=='boolean' || typeof x.label!=='string') bad();stationIds.add(x.id);codes.add(x.code);});
    return d;
  }
  function save(d){localStorage.setItem(STORE,JSON.stringify(d));document.dispatchEvent(new Event('binaudit:warden-config'));}
  function randomHex(n=6){const a=new Uint8Array(n);crypto.getRandomValues(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();}
  function setHostelName(name){const d=getConfig();d.hostelName=label(name,'hostel name',80,true);save(d);return d.hostelName;}
  function upsertWing(o){
    const d=getConfig(), name=label(o.name,'wing name'),email=clean(o.email);
    if (email && !validEmail(o.email)) throw Error('Enter one email address, or leave it blank.');
    if(email && d.wings.some(x=>x.id!==o.id && x.active && x.email.toLowerCase()===email.toLowerCase()))throw Error('That email already belongs to another active wing. Check the intended recipient.');
    if(d.wings.some(x=>x.id!==o.id && x.active && x.name.toLowerCase()===name.toLowerCase()))throw Error('A wing with that name already exists.');
    let row;
    if(o.id){row=d.wings.find(x=>x.id===o.id && x.active);if(!row)throw Error('That wing is no longer active.');}
    else {let id;do{id='WG-'+randomHex();}while(d.wings.some(x=>x.id===id));row={id,active:true};d.wings.push(row);}
    Object.assign(row,{name,email});save(d);return row;
  }
  function addStation(o){
    const d=getConfig(), wing=d.wings.find(x=>x.id===o.wingId && x.active);
    if(!wing)throw Error('Choose an active wing.');
    const block=label(o.block,'block',30),floor=clean(o.floor),stream=o.stream,name=label(o.label||'','bin description',60,true);
    if(!/^-?(?:0|[1-9]\d{0,2})$/.test(floor) || Number(floor)<-10 || Number(floor)>150)throw Error('Use a floor number from −10 to 150 (ground = 0).');
    if(stream!==0 && stream!==1)throw Error('Choose dry or wet.');
    let id,code;do{id='ST-'+randomHex();const tail=id.slice(-6);code='BIN-'+tail.slice(0,3)+'-'+tail.slice(3);}while(d.stations.some(x=>x.id===id || x.code===code));
    const row={id,code,wingId:wing.id,block,floor:String(Number(floor)),stream,active:true,label:name};d.stations.push(row);save(d);return row;
  }
  function retireStation(id){const d=getConfig(),s=d.stations.find(x=>x.id===id);if(!s || !s.active)throw Error('That bin is already retired or unknown.');s.active=false;save(d);}
  function retireWing(id){const d=getConfig(),s=d.wings.find(x=>x.id===id && x.active);if(!s)throw Error('That wing is retired or unknown.');s.active=false;for(const row of d.stations){if(row.wingId===id)row.active=false;}save(d);}
  function payload(id){if(typeof id!=='string'||!tagID.test(id))throw Error('Invalid bin tag.');return 'BA1:'+id;}
  // BA2 is deliberately plain data, not an address, invitation, or authorization.
  // At most 77 alphanumeric QR symbols (version 4 at correction level M).
  const strictSlug = (value,max) => value.length<=max && /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value);
  function decodeSelfTag(value){
    if(typeof value!=='string'||value.length>77||/[^A-Z0-9:-]/.test(value))return null;
    const parts=value.split(':');if(parts.length!==7||parts[0]!=='BA2')return null;
    const [,hostelName,block,floor,wingName,kind,hex]=parts;
    if(!strictSlug(hostelName,24)||!strictSlug(block,8)||!strictSlug(wingName,20)||
      !/^(?:0|[1-9][0-9]{0,2}|-[1-9][0-9]?)$/.test(floor)||
      Number(floor)<-10||Number(floor)>150||!['D','W'].includes(kind)||!/^[0-9A-F]{12}$/.test(hex))return null;
    const stationId='ST2-'+hex,code='BIN-'+hex.slice(0,6)+'-'+hex.slice(6);
    const wingId='WG2:'+hostelName+':'+block+':'+wingName;
    const station={id:stationId,code,wingId,hostelName,block,floor,stream:kind==='W'?1:0,active:true,label:''};
    const wing={id:wingId,name:wingName,hostelName,active:true,email:''};
    return {tagVersion:2,tagPayload:value,stationId,code,station,wing};
  }
  function tagPayloadV2(spec){
    if(!spec||typeof spec!=='object'||typeof spec.hostelName!=='string'||typeof spec.block!=='string'||
      typeof spec.wingName!=='string'||typeof spec.floor!=='string'||typeof spec.stationId!=='string'||
      spec.stationId.length!==16||!/^ST2-[0-9A-F]{12}$/.test(spec.stationId)||![0,1].includes(spec.stream))
      throw Error('Enter a hostel, block, floor, wing and valid bin ID. Choose Wet or Dry.');
    const value=['BA2',spec.hostelName,spec.block,spec.floor,spec.wingName,spec.stream===1?'W':'D',spec.stationId.slice(4)].join(':');
    if(!decodeSelfTag(value))throw Error('Use uppercase letters, numbers or single hyphens for the location and a floor from -10 to 150.');
    return value;
  }
  function issueSelfTag(spec){
    return decodeSelfTag(tagPayloadV2({...spec,stationId:'ST2-'+randomHex()}));
  }
  function parseTag(v){
    if(typeof v==='string'&&v.length===19&&/^BA1:ST-[A-F0-9]{12}$/.test(v))
      return {tagVersion:1,tagPayload:v,stationId:v.slice(4)};
    return decodeSelfTag(v);
  }
  async function sha256(file){if(!w.crypto || !crypto.subtle)throw Error('File checks require localhost or HTTPS.');const out=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return Array.from(new Uint8Array(out),b=>b.toString(16).padStart(2,'0')).join('');}
  function square(wd,ht){const s=Math.min(wd,ht);return {x:(wd-s)/2,y:(ht-s)/2,size:s};}
  function corners(q){return ['topLeftCorner','topRightCorner','bottomRightCorner','bottomLeftCorner'].map(k=>q.location[k]);}
  function readPatch(img, a, limit, seen){
    const scale=Math.min(1,limit/Math.max(a.w,a.h)),cn=document.createElement('canvas');
    cn.width=Math.max(1,Math.round(a.w*scale));cn.height=Math.max(1,Math.round(a.h*scale));
    const ctx=cn.getContext('2d',{willReadFrequently:true});
    try {
      ctx.drawImage(img,a.x,a.y,a.w,a.h,0,0,cn.width,cn.height);
      let maskedTag=null;
      for(let turn=0;turn<3;turn++){
        const raw=ctx.getImageData(0,0,cn.width,cn.height),q=w.jsQR(raw.data,raw.width,raw.height,{inversionAttempts:'dontInvert'});if(!q)break;
        const loc=corners(q);if(loc.some(p=>!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)))throw Error('Cannot locate tag.');
        const pts=loc.map(p=>({x:a.x+p.x*a.w/cn.width,y:a.y+p.y*a.h/cn.height}));
        const cx=pts.reduce((n,p)=>n+p.x,0)/4,cy=pts.reduce((n,p)=>n+p.y,0)/4;
        const lengths=pts.map((p,i)=>Math.hypot(p.x-pts[(i+1)%4].x,p.y-pts[(i+1)%4].y));
        const edge=Math.max(...lengths);
        // The fill boundary can make jsQR report an empty pseudo-code on a retry.
        // Only discard a severe empty sliver crossing into the scoring crop whose
        // end meets the valid-format BinAudit tag just erased in this patch.
        if(maskedTag && q.data==='' && q.binaryData?.length===0 &&
          (Math.min(lengths[0],lengths[2])>12*Math.max(lengths[1],lengths[3]) ||
           Math.min(lengths[1],lengths[3])>12*Math.max(lengths[0],lengths[2])) &&
          edge>5*maskedTag.edge && spansCropBoundary(pts,maskedTag.pts,img) &&
          pts.some(p=>maskedTag.pts.some(k=>Math.hypot(p.x-k.x,p.y-k.y)<.45*maskedTag.edge))) break;
        const near=seen.find(p=>Math.hypot(cx-p.cx,cy-p.cy)<0.18*Math.min(edge,p.edge));
        const tag=parseTag(q.data); // Never follow or display arbitrary payloads.
        if(!near || near.tag?.tagPayload!==tag?.tagPayload){
          seen.push({id:tag?.stationId,tag,invalidSelf:!tag&&typeof q.data==='string'&&q.data.startsWith('BA2:'),pts,cx,cy,edge,n:17+4*Math.max(1,Math.min(40,q.version||1))});
        }
        if(seen.length>1)return;
        if(tag)maskedTag={pts,edge};
        ctx.fillStyle='#fff';ctx.beginPath();loc.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fill();
      }
    } finally {cn.width=cn.height=1;}
  }
  function spansCropBoundary(candidate, previous, img){
    const {x,y,size}=square(img.naturalWidth,img.naturalHeight);
    return [
      [p=>p.x,x,-1],[p=>p.x,x+size,1],
      [p=>p.y,y,-1],[p=>p.y,y+size,1]
    ].some(([coord,edge,side])=>previous.every(p=>(coord(p)-edge)*side>0) &&
      candidate.some(p=>(coord(p)-edge)*side>0) && candidate.some(p=>(coord(p)-edge)*side<0));
  }
  function sameGutterTiles(mark,roi,width,height){
    // Sample before and after the first tag within its side gutter. Without
    // its finder marks in those two tiles, a second tag has a fair decode.
    const wide=width>height;
    const along=wide?'y':'x', across=wide?'x':'y';
    const limit=wide?height:width, crossLimit=wide?width:height;
    const small=mark.pts.every(p=>p[across]<roi[across]);
    const large=mark.pts.every(p=>p[across]>roi[across]+roi.size);
    if(!small&&!large)return [];
    const start=small?0:roi[across]+roi.size, span=small?roi[across]:crossLimit-start;
    const lo=Math.min(...mark.pts.map(p=>p[along])),hi=Math.max(...mark.pts.map(p=>p[along]));
    return [[0,Math.floor(lo)],[Math.ceil(hi),limit-Math.ceil(hi)]]
      .filter(([,extent])=>extent>=24&&span>=24)
      .map(([origin,extent])=>wide?{x:start,y:origin,w:span,h:extent}:{x:origin,y:start,w:extent,h:span});
  }
  function touches(q,roi){
    // Use an intentionally conservative AABB, expanded by 4.5 QR modules and two source pixels.
    // For oblique tags this can request a retake even when the black pattern just misses the crop.
    const pad=q.edge*4.5/q.n+2;
    const [tl,tr,br,bl]=q.pts;
    // The issued sticker has its six-module human-code footer below the lower QR edge.
    // Include that text in the protected envelope as well as the four-module quiet zone.
    const points=q.pts.concat([[bl,tl],[br,tr]].map(([p,t])=>({x:p.x+(p.x-t.x)*6.5/q.n,y:p.y+(p.y-t.y)*6.5/q.n})));
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    return Math.max(...xs)+pad>=roi.x && Math.min(...xs)-pad<=roi.x+roi.size && Math.max(...ys)+pad>=roi.y && Math.min(...ys)-pad<=roi.y+roi.size;
  }
  async function inspect(file){
    const fail=(issue)=>({status:'unsupported',blocked:true,issue});
    if(typeof w.jsQR!=='function')return fail('The offline tag reader is not available.');
    if(!file || typeof file.size!=='number' || !file.size || file.size>32*1024*1024)return fail('Use a photo smaller than 32 MB.');
    const type=(file.type||'').toLowerCase();if(type ? !['image/jpeg','image/png','image/webp','image/avif'].includes(type) : !/\.(jpe?g|png|webp|avif)$/i.test(file.name||''))return fail('Use a JPEG, PNG, WebP or supported AVIF photo.');
    let url;try{
      url=URL.createObjectURL(file);const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url;});
      const width=img.naturalWidth,height=img.naturalHeight,meta={width,height};if(!width || !height || width*height>60000000)return fail('This image is too large or cannot be read.');
      const roi=square(width,height),seen=[];
      const full={x:0,y:0,w:width,h:height};readPatch(img,full,1500,seen);
      // A crop may reveal a second/smaller tag that was hard to read in the full image.
      // The original File and the model input are never altered by these searches.
      const sw=width*.62,sh=height*.62,patches=[{x:roi.x,y:roi.y,w:roi.size,h:roi.size}];
      for(const y of [0,height-sh])for(const x of [0,width-sw])patches.push({x,y,w:sw,h:sh});
      for(const p of patches){if(seen.length>1)break;readPatch(img,p,1000,seen);}
      if(seen.length===1 && seen[0].id && !touches(seen[0],roi)){
        for(const p of sameGutterTiles(seen[0],roi,width,height)){
          readPatch(img,p,900,seen);
          if(seen.length>1)break;
        }
      }
      if(seen.length>1)return {...meta,status:'multiple',blocked:true,issue:'More than one QR code is visible. Retake with only this bin and its label.'};
      if(seen.length===0)return {...meta,status:'untagged',blocked:false,issue:'No readable code. Verify the bin and that the centre square shows only its contents, or retake.'};
      const q=seen[0];if(touches(q,roi))return {...meta,status:'overlap',blocked:true,issue:'A code or its white border enters the scoring square. Retake with the whole label outside it.'};
      if(q.tag?.tagVersion===2)return {...meta,...q.tag,status:'matched',blocked:false};
      if(q.invalidSelf)return {...meta,status:'unknown',blocked:true,issue:'Invalid bin label. Retake with one complete, correctly issued bin label.'};
      if(q.tag?.tagVersion===1){
        const d=getConfig(),station=d.stations.find(x=>x.id===q.id&&x.active),wing=station&&d.wings.find(x=>x.id===station.wingId&&x.active);
        if(!station||!wing)return {...meta,status:'unknown',blocked:true,tagVersion:1,issue:'Legacy label. It only works with its original approved bin registry. Use a new label and retake.'};
        return {...meta,...q.tag,station,wing,code:station.code,status:'matched',blocked:false};
      }
      return {...meta,status:'unknown',blocked:true,issue:'This QR code is not a BinAudit bin label. Retake with only the correct bin label.'};
    } catch(e){return fail('Could not safely read this photo or the local bin registry. Leave it out until checked.');}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  Object.assign(api,{getConfig,getWing:id=>getConfig().wings.find(x=>x.id===id)||null,getStation:id=>getConfig().stations.find(x=>x.id===id)||null,validEmail,sha256,inspect,setHostelName,upsertWing,addStation,retireWing,retireStation,tagPayload:payload,tagPayloadV2,decodeSelfTag,issueSelfTag,centerSquare:square});
  w.addEventListener('storage',e=>{if(e.key===STORE || e.key===null)document.dispatchEvent(new Event('binaudit:warden-config'));});
})(window);
