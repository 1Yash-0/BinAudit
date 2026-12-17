const percent = n => n>0 && n<0.1 ? '<0.1%' : n.toFixed(1)+'%'
const el = id => document.getElementById(id)
const ctx = el('photo').getContext('2d', {willReadFrequently:true})
const stream = ['Dry','Wet','Sanitary','Special care']
const label = ['Bottle','Film','Wrapper','Paper','Cup','Metal','Glass','Foam','Food','Sanitary item','Battery','Other dry']
const destination = c => ({8:1,9:2,10:3})[c] || 0
const colors = ['#147dd9','#168459','#b52c6e','#ae420f']
const data = fetch('demo.json').then(r=>r.json())
let session, original, record, index=-1, field=true, sample=true, historyMode=true, revision=0
const exampleScans=[]
const selected = () => el('bin').selectedIndex
const locationKey = () => el('block').value+' · Floor '+el('floor').value

// Start only the shared runtime on the inspection route. Model weights are
// requested when a source is chosen. Keep one promise per model, including retries.
let engine
const sessions=new Map()
const pins={
  "runtime": "71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4",
  "occupancy": "3be4c36bb51d787f5565ca36c7f263bc6f36da73925c15a66e5bbd2acf885cfc",
  "material": "492c7424a88df68224dcf4aa2babdb0f6dd106d81ef4f6770951ff1dcfd175cf"
}
const transfers=new Map(),pendingDownloads=new Set()
function transferStatus(){
  const count=[...transfers.values()].reduce((a,b)=>a+b,0)
  el('traffic').hidden=!transfers.size
  el('traffic').textContent=count?'Downloading · '+(count/1e6).toFixed(1)+' MB':'Preparing scanner…'
}
async function bytes(url){
  const response=await fetch(url)
  if(!response.ok)throw Error('Download failed: '+url)
  if(!response.body)return new Uint8Array(await response.arrayBuffer())
  const reader=response.body.getReader(),chunks=[]
  let size=0
  pendingDownloads.add(url)
  transfers.set(url,0)
  transferStatus()
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      chunks.push(value)
      size+=value.length
      if(size-transfers.get(url)>128000){transfers.set(url,size);transferStatus()}
    }
    const data=new Uint8Array(size)
    let offset=0
    for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length}
    return data
  }finally{
    transfers.set(url,size)
    pendingDownloads.delete(url)
    if(!pendingDownloads.size)transfers.clear()
    transferStatus()
  }
}
async function verified(data,sha){
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===sha
}
async function cached(name,sha,loader){
  if(!crypto.subtle)return loader()
  const key=new URL('./_models/'+name,location.href).href
  let storage
  try{
    storage=await caches.open('binaudit-models-v1')
    const hit=await storage.match(key)
    if(hit?.headers.get('X-Model-Hash')===sha){
      const local=new Uint8Array(await hit.arrayBuffer())
      if(await verified(local,sha))return local
    }
    if(hit)await storage.delete(key)
  }catch{ /* Private browsing and quota restrictions must not block inference. */ }
  const raw=await loader()
  if(!await verified(raw,sha))throw Error('Model checksum mismatch')
  if(storage){
    try{await storage.put(key,new Response(raw,{headers:{'X-Model-Hash':sha}}))}catch{}
  }
  return raw
}
async function unpack(asset){
  const packed=await bytes(asset)
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
function runtime(){
  return engine??=(async()=>{
    ort.env.wasm.numThreads=1
    try{
      ort.env.wasm.wasmBinary=await cached('runtime',pins.runtime,async()=>{
        if(window.DecompressionStream){
          try{return await unpack('runtime-gzip.bin')}catch{}
        }
        return bytes('ort-wasm-simd-threaded.wasm')
      })
    }catch{ /* Use ORT's standard loader when the optional runtime path fails. */ }
  })()
}
let packedIndex
async function weightsFor(name){
  if(name==='occupancy')return cached(name,pins.occupancy,async()=>{
    if(window.DecompressionStream){
      try{
        const grouped=await unpack('occupancy-half.bin')
        const raw=new Uint8Array(grouped.length)
        for(let lane=0,k=0;lane<2;lane++)
          for(let i=lane;i<raw.length;i+=2)raw[i]=grouped[k++]
        return raw
      }catch{}
    }
    return bytes('occupancy-half.onnx')
  })
  if(name==='material')return cached(name,pins.material,async()=>{
    // Same backbone, only the final classifier differs. Never mutate the gate's weights.
    await model('occupancy')
    const copy=await weightsFor('occupancy')
    copy.set(await bytes('item-head.bin'),3078261)
    return copy
  })
  packedIndex??=fetch('packed-gate.json').then(r=>r.json())
  const {asset,sha,raw:rawAsset}=await packedIndex
    .then(index=>index[name]).catch(()=>{packedIndex=null;return {}})
  if(!sha)return bytes(name+'.onnx')
  return cached(name,sha,async()=>{
    if(window.DecompressionStream){
      try{
        const grouped=await unpack(asset)
        const raw=new Uint8Array(grouped.length)
        let k=0
        for(let lane=0;lane<4;lane++)
          for(let i=lane;i<raw.length;i+=4)raw[i]=grouped[k++]
        return raw
      }catch{}
    }
    return bytes(rawAsset||name+'.onnx')
  })
}
function model(name){
  if(!sessions.has(name)){
    const pending=Promise.all([weightsFor(name),runtime()])
      .then(([weights])=>ort.InferenceSession.create(weights,{executionProviders:['wasm']}))
    sessions.set(name,pending)
    pending.catch(()=>sessions.delete(name))
  }
  return sessions.get(name)
}
if(!location.hash||location.hash==='#inspect')runtime()
function preparePhoto(){
  if(navigator.connection?.saveData)return
  if(selected()!==1)model('occupancy')
  model(selected()===1?'pyramid':'model')
}
function framePhoto(){
  if(matchMedia('(max-width:760px)').matches&&!el('scan').hidden){
    el('viewer').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
}

function clearResult(){
  el('pauseChoice').hidden=true
  endPreview()
  revision++
  if(photoLoading){photoLoading=false;el("run").disabled=false}
  el("wetRun").hidden=selected()!==1||sample
  regions.fill(0)
  strokes.length=0
  corrections=[]
  el('photo').classList.remove('edit')
  el('tools').hidden=el('wipe').hidden=true
  el('compare').value=100
  el('reading').textContent=''
  record=null
  el('number').textContent='—'
  el('language').hidden=true
  el('tips').replaceChildren()
  el('confirm').hidden=true
  el('check').checked=false
  el('message').textContent=''
  if(original) ctx.putImageData(original,0,0)
}
let photoLoading=false
async function showPhoto(src,isSample){
  clearResult()
  photoLoading=true
  const token=revision
  el('run').disabled=true
  if(!isSample)preparePhoto()
  else if(src.startsWith('sample')&&!navigator.connection?.saveData)model('model')
  try{
    const image=new Image()
    if(isSample) image.crossOrigin='anonymous'
    image.src=src
    await image.decode()
    if(token!==revision) return
    field=src==='field.png'
    el('realSample').setAttribute('aria-pressed',field)
    el('next').setAttribute('aria-pressed',isSample&&!field)
    if(isSample&&!field) el('next').querySelector('img').src=src
    sample=isSample
    el('originCaption').hidden=!field
    el('scan').classList.toggle('uploaded',!sample)
    el('moreScans').hidden=el('material').hidden=sample
    el('moreScans').open=false
    el('runLabel').textContent=field||(!sample&&selected()===1)?'Check wet bin':'Scan photo'
    el('bin').disabled=field
    if(field) el('bin').selectedIndex=1
    const side=Math.min(image.width,image.height)
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,640,640)
    original=ctx.getImageData(0,0,640,640)
    el('origin').textContent=field?'Sample · 19 Apr 2024':sample?'Synthetic sample':'Your photo'
    el('wetRun').hidden=selected()!==1||sample
    el('message').textContent=''
    if(!sample)window.scrollTo(0,0)
  }catch{
    el('message').textContent='Unable to open photo. Try a JPEG or PNG.'
  }finally{if(token===revision){photoLoading=false;el('run').disabled=false}if(!isSample) URL.revokeObjectURL(src)}
}
function overlap(a,b){
  const width=Math.max(0,Math.min(a.right,b.right)-Math.max(a.x,b.x))
  const height=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y))
  const area=width*height
  return area/(a.area+b.area-area)
}
function decode(raw,proto){
  const n=raw.dims[2], boxes=[]
  for(let i=0;i<n;i++){
    const at=k=>raw.data[k*n+i]
    let category=0
    for(let c=1;c<12;c++) if(at(4+c)>at(4+category)) category=c
    const confidence=at(4+category)
    if(confidence<.25) continue
    const x=at(0)-at(2)/2, y=at(1)-at(3)/2
    boxes.push({x,y,right:x+at(2),bottom:y+at(3),area:at(2)*at(3),confidence,category,at})
  }
  const keep=[], pixels=new Uint8Array(6400), items=[]
  for(const box of boxes.sort((a,b)=>b.confidence-a.confidence)){
    if(keep.some(other=>overlap(box,other)>.45)) continue
    keep.push(box)
    let count=0
    for(let y=Math.max(0,Math.ceil(box.y/4));y<Math.min(80,box.bottom/4);y++){
      for(let x=Math.max(0,Math.ceil(box.x/4));x<Math.min(80,box.right/4);x++){
        const pos=y*80+x
        if(pixels[pos]) continue
        let value=0
        for(let k=0;k<32;k++) value+=box.at(k+16)*proto.data[k*6400+pos]
        if(value>0){pixels[pos]=destination(box.category)+1; count++}
      }
    }
    if(count) items.push({category:box.category,count,box})
    if(keep.length===60) break
  }
  return {items,pixels}
}
let wetSession
// A missing head (legacy fallback graph) always uses the original check.
function fastOccupied(output){
  return output.presence?.data[0]>=Math.log(999)
}
async function scan(wet=false,confirmed=false){
  if(!original||photoLoading)return
  clearResult()
  const token=revision
  el('wetRun').disabled=el('run').disabled=true
  el('message').textContent=''
  el('review').setAttribute('aria-busy','true')
  const stage=label=>{el('scanStage').hidden=false;el('scanStage').textContent=label}
  async function checkBin(){
    stage('Checking bin…')
    const present=await occupied()
    if(token!==revision)return false
    if(!present){
      el('message').textContent='Is there waste in this bin?'
      el('pauseChoice').hidden=false
      el('resumeScan').onclick=()=>scan(wet,true)
      el('skipEmpty').onclick=()=>el('empty').click()
      el('resumeScan').focus()
    }
    return present
  }
  stage(sample?'Preparing scan…':'Checking bin…')
  try{
    ort.env.wasm.numThreads=1
    const ready=model(wet?'pyramid':'model')
    if(!wet&&!sample&&!confirmed&&!await checkBin())return
    if(wet) wetSession ||= await ready
    else session ||= await ready
    if(token!==revision) return
    stage(wet?'Scanning · 1 of 2':'Scanning…')
    const input=new Float32Array(3*320*320)
    for(let i=0;i<102400;i++){
      const offset=(Math.floor(i/320)*1280+(i%320)*2)*4
      for(let c=0;c<3;c++){
        const p=original.data
        input[c*102400+i]=Math.round((p[offset+c]+p[offset+c+4]+p[offset+c+2560]+p[offset+c+2564])/4)/255
      }
    }
    const output=await (wet?wetSession:session).run({images:new ort.Tensor('float32',input,[1,3,320,320])})
    if(token!==revision) return
    if(wet&&!sample&&!confirmed&&!fastOccupied(output)&&!await checkBin())return
    if(wet){
      const logits=output['703'].data
      // Undo the reflection before combining logits. Both passes use the same frozen weights.
      stage('Scanning · 2 of 2')
      const reflected=new Float32Array(input.length)
      for(let i=0;i<input.length;i++) reflected[i]=input[i+319-2*(i%320)]
      const second=await wetSession.run({images:new ort.Tensor('float32',reflected,[1,3,320,320])})
      if(token!==revision)return
      const other=second['703'].data
      for(let i=0;i<logits.length;i++) logits[i]+=other[i+79-2*(i%80)]
      for(let i=0;i<6400;i++){
        const a=logits[i], b=logits[i+6400], c=logits[i+12800]
        regions[i]=c>Math.max(a,b)?2:Number(b>a)
      }
      manual()
      if(record){
        record.manual=false
        record.specialist=true
        el('message').textContent=record.score?'':'Wet-only estimate. Check for missed contaminants.'
      }else el('message').textContent='No waste mask. Skip or paint the visible regions.'
      return
    }
    const {items,pixels}=decode(output.output0,output.output1)
    const total=items.reduce((sum,item)=>sum+item.count,0)
    if(!total){el('message').textContent='Unable to score. No accepted masks.';return}
    const wrong=items.filter(item=>destination(item.category)!==selected())
    const score=100*wrong.reduce((sum,item)=>sum+item.count,0)/total
    pixels.forEach((s,i)=>{regions[i]=s===0?0:s-1===selected()?1:2})
    paint()
    el('number').textContent=percent(score)
    el('message').textContent=wrong.length+' misplaced of '+items.length+' detected items'
    corrections=wrong
    tips()
    record={score,wrong:wrong.map(i=>i.category),bin:selected(),floor:locationKey(),time:Date.now()}
    el('confirm').hidden=false
  }catch(error){
    console.error(error)
    el('message').textContent='Unable to load the model. Refresh and try again.'
  }finally{if(token===revision&&record)framePhoto();el('scanStage').hidden=true;el('review').removeAttribute('aria-busy');el('wetRun').disabled=el('run').disabled=false}
}
const storageKey='binaudit-v1'
function saved(){
  try{return JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{return []}
}
async function report(){
  el('reportSlot').append(el('settings'))
  closeProof()
  el('bin').disabled=false
  el('report').hidden=false
  el('scan').hidden=true
  el('floorTab').setAttribute('aria-current',true)
  el('scanTab').setAttribute('aria-current',false)
  const demo=await data
  const now=Date.now(), day=86400000
  const rows=historyMode?demo.rows.filter(r=>r.bin===selected()).map((r,i)=>({...r,time:now-i*day*3})).concat(exampleScans.filter(r=>r.bin===selected())):
    saved().filter(r=>r.floor===locationKey()&&r.bin===selected())
  const week=rows.filter(r=>now-r.time<7*day)
  el('trend').replaceChildren()
  for(const row of [...week].sort((a,b)=>b.time-a.time)){
    const bar=document.createElement('div')
    bar.textContent=new Date(row.time).toLocaleDateString('en-GB')+' · '+percent(row.score)+(row.manual?' · corrected':row.specialist?' · wet-only':'')
    bar.style.borderBottom='1px solid #d6d9d9'
    el('trend').append(bar)
  }
  const previous=rows.filter(r=>now-r.time>=7*day&&now-r.time<14*day)
  const mean=group=>group.reduce((sum,r)=>sum+r.score,0)/group.length
  const change=week.length&&previous.length?mean(week)-mean(previous):null
  const counts=Array(12).fill(0)
  week.forEach(r=>r.wrong.forEach(c=>counts[c]++))
  const top=counts.indexOf(Math.max(...counts))
  const tip=counts[top]?label[top]+' → '+stream[destination(top)]+' bin':'Review the next collection'
  const mode=historyMode?'Synthetic sample history':'Saved scans on this device'
  const title=historyMode?'Example floor · '+stream[selected()]:'Block '+locationKey()+' · '+stream[selected()]
  const value=week.length?percent(mean(week)):'No scans'
  el('summary').textContent=mode+' · '+week.length+' saved this week'
  el('samples').setAttribute('aria-current',historyMode)
  el('personal').setAttribute('aria-current',!historyMode)
  const card=el('card').getContext('2d')
  card.fillStyle='#172623'
  card.fillRect(0,0,1080,1350)
  card.fillStyle='#ff885d'
  card.fillRect(72,148,936,5)
  card.fillRect(72,944,936,3)
  function line(text,y,size,color='#f6f6f3'){
    card.fillStyle=color
    card.font=size>=60?size+'px Georgia':'500 '+size+'px "Instrument Sans",Arial'
    card.fillText(text,72,y,934)
  }
  const date=t=>new Date(t).toLocaleDateString('en-GB')
  line('BinAudit   /   Weekly report',110,48)
  line(mode,205,40,'#ffd3bc')
  line(title,325,60)
  line(date(now-7*day)+' – '+date(now),395,38)
  line(value,645,185,'#ff936c')
  line('Mean contamination by visible area',720,43)
  line(week.length+' saved scans',785,38)
  line(change===null?'No week-to-week comparison':(change>0?'+':'')+change.toFixed(1)+' pp vs previous week',862,44)
  line('THIS WEEK’S REMINDER',1035,36,'#ffd3bc')
  line(tip,1135,70)
  line('Experimental estimate · verify during collection',1265,34)
}
el('run').onclick=()=>scan(field||(!sample&&selected()===1))
el('wetRun').onclick=()=>scan(false)
el('next').onclick=()=>{
  if(field) el('bin').selectedIndex=0
  showPhoto('sample'+(++index%5)+'.jpg',true)
}
el('realSample').onclick=()=>showPhoto('field.png',true)
for(const picker of [el('camera'),el('file')]){
  picker.addEventListener('click',()=>{runtime();if(!navigator.connection?.saveData&&selected()!==1)model('occupancy')})
  picker.onchange=e=>{
  const file=e.target.files[0]
  if(file) showPhoto(URL.createObjectURL(file),false)
  e.target.value=''
  }
}
for(const key of ['floor','bin','block']) el(key).onchange=()=>{clearResult();el('runLabel').textContent=field||(!sample&&selected()===1)?'Check wet bin':'Scan photo';if(!el('report').hidden) report()}
el('floorTab').onclick=report
el('scanTab').onclick=()=>{
  el('locationSlot').append(el('settings'))
  closeProof()
  if(field){el('bin').selectedIndex=1;el('bin').disabled=true}
  el('scan').hidden=false
  el('report').hidden=true
  el('floorTab').setAttribute('aria-current',false)
  el('scanTab').setAttribute('aria-current',true)
}
el('save').onclick=()=>{
  if(!record||!el('check').checked){el('message').textContent='Check the masks and confirm before saving.';return}
  historyMode=sample
  if(sample){
    exampleScans.push(record)
  }else{
    try{localStorage.setItem(storageKey,JSON.stringify([...saved(),record]))}
    catch{el('message').textContent='Storage unavailable. Allow site data to save.';return}
  }
  el('confirm').hidden=true
  el('floorTab').click()
}
el('samples').onclick=()=>{historyMode=true;report()}
el('personal').onclick=()=>{historyMode=false;report()}
el('download').onclick=()=>{
  const link=document.createElement('a')
  link.download='BinAudit-week.png'
  link.href=el('card').toDataURL()
  link.click()
}
data.then(d=>{el('evidence').textContent=d.evidence})

const regions=new Uint8Array(6400)
const strokes=[]
let corrections=[], hindi=false
const namesHi=['बोतल','पन्नी','रैपर','कागज़','कप','धातु','काँच','फोम','खाना','सैनिटरी वस्तु','बैटरी','सूखा कचरा']
const streamsHi=['सूखे','गीले','सैनिटरी','विशेष देखभाल वाले']
function tips(){
  el('language').hidden=!corrections.length
  el('tips').replaceChildren()
  const source=document.createElement('canvas')
  source.width=source.height=640
  source.getContext('2d').putImageData(original,0,0)
  for(const {category:c,box} of corrections){
    const line=document.createElement('p')
    const crop=document.createElement('canvas')
    crop.width=crop.height=96
    const size=Math.max(box.right-box.x,box.bottom-box.y)*2
    crop.getContext('2d').drawImage(source,box.x+box.right-size/2,box.y+box.bottom-size/2,size,size,0,0,96,96)
    const bin=destination(c)
    line.append(crop,hindi?namesHi[c]+' को '+streamsHi[bin]+' डिब्बे में डालें।':'Move '+label[c].toLowerCase()+' to '+stream[bin]+'.')
    el('tips').append(line)
  }
}
el('language').onclick=()=>{
  hindi=!hindi
  el('language').textContent=hindi?'English':'हिन्दी'
  if(field){
    el('guide').querySelector('b').textContent=hindi?'गीले कचरे से पैकेजिंग निकालें।':'Remove the packaging from the wet bin.'
  }
  if(original) tips()
}
function paint(){
  ctx.putImageData(original,0,0)
  el('wipe').hidden=false
  el('maskSwitch').setAttribute('aria-checked',Number(el('compare').value)>0)
  const limit=Number(el('compare').value)*6.4
  regions.forEach((value,i)=>{
    const x=i%80*8
    if(!value||x>=limit) return
    ctx.fillStyle=preview?.has(i)?'#151516cc':value===1?'#0db48c77':'#ff601899'
    ctx.fillRect(x,Math.floor(i/80)*8,Math.min(8,limit-x),8)
  })
}
el('compare').oninput=paint
el('empty').onclick=()=>{
  clearResult()
  el('message').textContent='Skipped as empty. No score saved.'
}
let preview=null
function endPreview(){
  preview=null
  el('previewBox').hidden=true
  el('projection').textContent=''
  el('previewArea').setAttribute('aria-pressed','false')
  el('previewArea').textContent='Preview removing largest orange area'
}
function largestPatch(mask){
  const seen=new Set()
  let best=[]
  mask.forEach((v,i)=>{
    if(v!==2||seen.has(i))return
    const patch=[i]
    seen.add(i)
    for(const j of patch){
      for(const k of [j-80,j+80,j%80?j-1:-1,j%80<79?j+1:-1]){
        if(mask[k]===2&&!seen.has(k)){seen.add(k);patch.push(k)}
      }
    }
    if(patch.length>best.length)best=patch
  })
  return best
}
el('previewArea').onclick=()=>{
  if(preview){
    endPreview()
    el('previewBox').hidden=false
  }else{
    preview=new Set(largestPatch(regions))
    const remaining=regions.filter(Boolean).length-preview.size
    const wrong=regions.filter(v=>v===2).length-preview.size
    el('projection').textContent=remaining?
      'Visible contamination if removed: '+percent(100*wrong/remaining)+' · Estimate only':
      'No visible waste would remain.'
    el('previewArea').textContent='Back to full mask'
    el('previewArea').setAttribute('aria-pressed','true')
    el('compare').value=100
  }
  paint()
}
function manual(){
  endPreview()
  el('previewBox').hidden=!regions.includes(2)||!el('tools').hidden
  corrections=[]
  el('language').hidden=true
  el('tips').replaceChildren()
  el('check').checked=false
  const area=regions.filter(Boolean).length
  const score=area?100*regions.filter(x=>x===2).length/area:null
  record=area?{manual:true,score,wrong:[],bin:selected(),floor:locationKey(),time:Date.now()}:null
  el('confirm').hidden=field||!record
  el('number').textContent=area?percent(score):'—'
  el('message').textContent='Edited by hand.'
  el('compare').value=100
  paint()
}
el('edit').onclick=()=>{
  if(!original||photoLoading||el('run').disabled) return
  revision++
  endPreview()
  el('pauseChoice').hidden=true
  el('tools').hidden=false
  el('photo').classList.add('edit')
  el('compare').value=100
  paint()
  framePhoto()
}
el('done').onclick=()=>{
  el('photo').classList.remove('edit')
  el('tools').hidden=true
  el('previewBox').hidden=!regions.includes(2)
  if(!record)el('wipe').hidden=true
}
el('reset').onclick=()=>{strokes.push(regions.slice());regions.fill(0);manual()}
el('undo').onclick=()=>{if(strokes.length){regions.set(strokes.pop());manual()}}
function stroke(e){
  const bounds=el('photo').getBoundingClientRect()
  const x=Math.floor((e.clientX-bounds.left)*80/bounds.width)
  const y=Math.floor((e.clientY-bounds.top)*80/bounds.height)
  for(let j=Math.max(0,y-2);j<=Math.min(79,y+2);j++){
    for(let i=Math.max(0,x-2);i<=Math.min(79,x+2);i++){
      if((i-x)**2+(j-y)**2<=5) regions[j*80+i]=[1,2,0][el('brush').selectedIndex]
    }
  }
  manual()
}
el('photo').onpointerdown=e=>{
  if(el('tools').hidden) return
  strokes.push(regions.slice())
  if(strokes.length>50) strokes.shift()
  e.currentTarget.setPointerCapture(e.pointerId)
  stroke(e)
}
el('photo').onpointermove=e=>{
  if(!el('tools').hidden&&e.buttons&&e.currentTarget.hasPointerCapture(e.pointerId)) stroke(e)
}
function closeProof(){
  el('gallery').hidden=true
  el('galleryTab').setAttribute('aria-current',false)
  el('proof').hidden=true
  el('settings').hidden=false
  el('proofTab').setAttribute('aria-current',false)
}
el('proofTab').onclick=()=>{
  closeProof()
  el('scan').hidden=el('report').hidden=el('settings').hidden=true
  el('proof').hidden=false
  for(const id of ['proofTab','scanTab','floorTab']) el(id).setAttribute('aria-current',id==='proofTab')
}
fetch('wet.json').then(r=>r.json()).then(({summary,rows})=>{
  for(const name of ['mixed','real']){
    const m=summary[name]
    const title=document.createElement('h2')
    title.textContent=name==='mixed'?'General model · mixed training':'Baseline · real photos only'
    el(name).append(title,m.mae.toFixed(1)+' pp mean absolute error · 95% bootstrap interval '+m.interval.map(n=>n.toFixed(1)).join('–')+' pp. Scored '+m.scored+'/'+m.n+' nonempty bins. False scores on '+m.false_scores+'/'+m.empty+' empty bins. Flagged '+m.flagged+'/'+m.contaminated+' contaminated photos and raised '+m.false_alerts+' false alerts on '+(m.n-m.contaminated)+' clean photos.')
  }
  rows.forEach((r,i)=>el('case').add(new Option(r.key,i)))
  el('case').selectedIndex=rows.findIndex(r=>r.truth>0)
  el('zero').textContent='A constant 0% estimate on every nonempty photo had '+summary.zero.mae.toFixed(1)+' pp mean error. Low average error can hide missed contaminants.'
  el('case').onchange=()=>{
    const r=rows[el('case').selectedIndex]
    el('referenceTitle').textContent='Human · '+(r.truth===null?'Empty':percent(r.truth))
    el('predictionTitle').textContent='App · '+(r.mixed===null?'No score':percent(r.mixed))
    el('reference').src=r.key+'-reference.jpg'
    el('prediction').src=r.key+'-mixed.jpg'
  }
  el('case').onchange()
}).catch(()=>{el('mixed').textContent='Measurements unavailable. Refresh to retry.'})
data.then(d=>{el('sim').textContent=d.evidence})
el('locationSlot').append(el('settings'))
showPhoto('field.png',true)
fetch('specialist.json').then(r=>r.json()).then(({rows,summary,contaminant_iou})=>{
  const m=summary.specialist
  el('wetStats').textContent='Trained on 22 dates and selected on six. On eight later photos, the wet-only model flagged '+m.flagged+'/'+m.contaminated+' contaminated bins and '+m.false_alerts+'/'+(m.n-m.contaminated)+' clean bins. Mean error was '+m.mae.toFixed(1)+' percentage points, versus '+summary.mixed.mae.toFixed(1)+' for the general scanner and '+summary.zero.mae.toFixed(1)+' for always predicting zero. Contaminant mask intersection over union was '+(100*contaminant_iou).toFixed(1)+'%. No empty bins in this test.'
  rows.forEach((r,i)=>el('april').add(new Option(r.key,i)))
  el('april').onchange=()=>{
    const r=rows[el('april').selectedIndex]
    el('truthView').src=r.key+'-reference.jpg'
    el('wetView').src=r.key+'-specialist.jpg'
    el('truthLabel').textContent='Human · '+r.truth.toFixed(2)+'%'
    el('wetLabel').textContent='Previous model · '+(r.specialist==null?'No score':r.specialist.toFixed(2)+'%')
  }
  el('april').selectedIndex=rows.length-1
  el('april').onchange()
}).catch(()=>{el('wetStats').textContent='April measurements unavailable. Refresh to retry.'})
function photoTensor(){
    const source=document.createElement('canvas')
    source.width=source.height=640
    source.getContext('2d').putImageData(original,0,0)
    const patch=document.createElement('canvas')
    patch.width=patch.height=224
    const g=patch.getContext('2d')
    g.imageSmoothingQuality='high'
    g.drawImage(source,0,0,224,224)
    const rgb=g.getImageData(0,0,224,224).data
    const x=new Float32Array(3*224*224)
    for(let i=0;i<50176;i++){
      for(let c=0;c<3;c++) x[c*50176+i]=rgb[4*i+c]/255
    }

    return x
}
let occupancySession
async function occupied(){
  ort.env.wasm.numThreads=1
  occupancySession ||= await model('occupancy')
  const answer=await occupancySession.run({images:new ort.Tensor('float32',photoTensor(),[1,3,224,224])})
  return Object.values(answer)[0].data[0]>=Math.log(9)
}
let materialSession
el('material').onclick=async()=>{
  if(!original||sample) return
  const token=revision
  el('material').disabled=true
  el('reading').textContent='Checking the main item…'
  try{
    ort.env.wasm.numThreads=1
    materialSession ||= await model('material')
    if(token!==revision) return
    const x=photoTensor()
    if(!await occupied()){
      if(token===revision) el('reading').textContent='Possibly empty or unclear. Try a closer photo.'
      return
    }
    const outputs=await materialSession.run({images:new ort.Tensor('float32',x,[1,3,224,224])})
    if(token!==revision) return
    const food=Object.values(outputs)[0].data[0]>=0
    el('reading').textContent=(food?'Likely food · Wet':'Likely dry material · Dry')+'. Only for single items. Tested on food, glass and cardboard. No area score.'
  }catch{
    if(token===revision) el('reading').textContent='Could not load item classifier. Try again.'
  }finally{el('material').disabled=false}
}
fetch('results/material-half.json').then(r=>r.json()).then(d=>{
  const entries=Object.entries(d).map(([name,r])=>[name,{correct:r.half,n:r.n}])
  const totals=entries.reduce((a,[,r])=>({n:a.n+r.n,correct:a.correct+r.correct}),{n:0,correct:0})
  for(const [name,r] of [...entries,['Overall',totals]]){
    const row=el('materials').insertRow()
    for(const value of [name,r.correct,r.n,percent(100*r.correct/r.n)]) row.insertCell().textContent=value
  }
}).catch(()=>{el('materials').insertRow().insertCell().textContent='Data unavailable'})
fetch('challenge.json').then(r=>r.json()).then(d=>{
  const m=d.summary.original
  el('challenge').textContent='All '+m.n+' new photos contained contaminants. The model flagged '+m.flagged+' but missed much of the area. Average error was '+m.mae.toFixed(1)+' percentage points. Contaminant mask overlap was '+percent(m.iou*100)+'. This set has no clean or empty controls.'
}).catch(()=>{el('challenge').textContent='Measurements unavailable.'})

new MutationObserver(()=>{
  const value=el('number').textContent
  el('guide').hidden=!field||value==='—'||!!record?.manual
  el('benchmark').hidden=!field||value==='—'
  el('distribution').hidden=value==='—'
  el('distribution').firstElementChild.style.width=value.startsWith('<')?'0.1%':value
}).observe(el('number'),{childList:true})

const pickerLayout=matchMedia('(min-width:761px)')
const samplesRow=document.querySelector('.sources')
function arrangeSamples(){
  if(pickerLayout.matches)el('pick').append(samplesRow)
  else el('originCaption').before(samplesRow)
}
pickerLayout.addEventListener('change',arrangeSamples)
arrangeSamples()
el('dropPhoto').onclick=()=>el('file').click()
for(const event of ['dragenter','dragover','dragleave','drop']){
  el('scan').addEventListener(event,e=>{
    e.preventDefault()
    el('scan').classList.toggle('dragging',event==='dragenter'||event==='dragover')
    if(event!=='drop')return
    const file=e.dataTransfer.files[0]
    if(file?.type.startsWith('image/'))showPhoto(URL.createObjectURL(file),false)
    else el('message').textContent='Choose an image file.'
  })
}
