const percent = n => n>0 && n<0.1 ? '<0.1%' : n.toFixed(1)+'%'
const el = id => document.getElementById(id)
const ctx = el('photo').getContext('2d', {willReadFrequently:true})
const stream = ['Dry','Wet','Sanitary','Special care']
const label = ['Bottle','Film','Wrapper','Paper','Cup','Metal','Glass','Foam','Food','Sanitary item','Battery','Other dry']
const destination = c => ({8:1,9:2,10:3})[c] || 0
const colors = ['#147dd9','#168459','#b52c6e','#ae420f']
let demoData
function loadDemo(){
  return demoData??=fetch('demo.json').then(r=>r.json()).catch(error=>{
    demoData=undefined
    throw error
  })
}
let session, original, record, index=-1, field=false, sample=false, historyMode=false, revision=0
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
  // The same decoded model can survive a change to the on-wire compression.
  const legacyKey=new URL('./_models/'+name,location.href).href
  const key=legacyKey+'?sha256='+sha
  let storage
  try{
    storage=await caches.open('binaudit-models-v1')
    const current=await storage.match(key)
    const hit=current || await storage.match(legacyKey)
    if(hit?.headers.get('X-Model-Hash')===sha){
      const local=new Uint8Array(await hit.arrayBuffer())
      if(await verified(local,sha))return local
    }
    if(hit)await storage.delete(current ? key : legacyKey)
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
const packedIndex={"pyramid":{"asset":"wet-9fee0f6f8be8.bin","sha":"deb9051464d0ff85f916547de1b40f7b38b9f3df8625aa7fe9b64ee99b1ba1f7","raw":"wet-deb9051464d0.onnx","wireSha256":"9fee0f6f8be80b0136771f797c6f548ff09656615bd294d6e5554a4d2cdbf8cc","bytes":12322501},"occupancy":{"asset":"occupancy-e8a72316ed97.bin","sha":"3be4c36bb51d787f5565ca36c7f263bc6f36da73925c15a66e5bbd2acf885cfc","raw":"occupancy-half.onnx","wireSha256":"e8a72316ed97491f588ee6fd30fcdfc27997196cb8401bd0fc6575e0e3b1fed0","bytes":5154515},"model":{"asset":"model-f8b265dccee9.bin","sha":"80093b9aea606d0329c36df51faa0944c0fb536d7122a0d3bb9fa0a57a06c816","raw":"model.onnx","wireSha256":"f8b265dccee915ee722a16899a983277b39645572b88559db33348456e4b1b40","bytes":9783117}}
async function weightsFor(name){
  if(name==='occupancy-wet-r2'){
    const [base,patch]=await Promise.all([weightsFor('occupancy'),cached('occupancy-wet-r2-patch','f81148b0d376aae4da10e37dfb7dda669606b1a41919dba4f5ee33fc83ba52b0',()=>bytes('round2-occupancy-delta.json'))])
    const delta=JSON.parse(new TextDecoder().decode(patch))
    if(!await verified(base,pins.occupancy)||delta.baselineSHA256!==pins.occupancy||
       delta.candidateSHA256!=='816590aa3fc98e0e884f7929bf889e1ebd46d885cd8960489f4f8746ebc3560d'||!Array.isArray(delta.edits))throw Error('Wet gate patch mismatch')
    const changes=delta.edits.map(e=>({offset:e.offset,remove:e.removeBytes,append:Uint8Array.from(atob(e.insertBase64),c=>c.charCodeAt(0))}))
    let pos=0,len=base.length
    for(const e of changes){
      if(!Number.isSafeInteger(e.offset)||!Number.isSafeInteger(e.remove)||e.offset<pos||e.remove<0||e.offset+e.remove>base.length)throw Error('Wet gate patch is invalid')
      pos=e.offset+e.remove;len+=e.append.length-e.remove
    }
    if(len!==6008146)throw Error('Wet gate length mismatch')
    const next=new Uint8Array(len)
    let old=0,n=0
    for(const e of changes){
      let retained=base.subarray(old,e.offset)
      next.set(retained,n);n+=retained.length
      next.set(e.append,n);n+=e.append.length
      old=e.offset+e.remove
    }
    next.set(base.subarray(old),n)
    if(!await verified(next,'816590aa3fc98e0e884f7929bf889e1ebd46d885cd8960489f4f8746ebc3560d'))throw Error('Wet gate checksum mismatch')
    return next
  }
  if(name==='occupancy')return cached(name,pins.occupancy,async()=>{
    if(window.DecompressionStream){
      try{
        const grouped=await unpack('occupancy-e8a72316ed97.bin')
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
  const {asset,sha,raw:rawAsset}=packedIndex[name]||{}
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
// Start the model runtime only on a chosen photo or a scan; passive routes stay read-only.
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

function settleScanControls(){
  const noPhoto=photoLoading||!original
  el('scanStage').hidden=true
  el('review').removeAttribute('aria-busy')
  for(const id of ['run','wetRun','edit','empty']) el(id).disabled=noPhoto
}
let savedReportTarget
function clearResult(){
  savedReportTarget=undefined
  el('saveNotice').hidden=true
  el('saveStatus').textContent=''
  el('pauseChoice').hidden=true
  endPreview()
  revision++
  settleScanControls()
  el("wetRun").hidden=selected()!==1||sample
  regions.fill(0)
  unsureCells.fill(0);unsureShare=0
  {const n=document.getElementById('unsureNote');if(n)n.hidden=true}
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
  el('message').textContent=photoError
  if(original) ctx.putImageData(original,0,0)
}
// Decode ownership follows the chosen photo, not a floor or stream selection.
let photoLoading=false, photoRequest=0, photoError=''
async function showPhoto(src,isSample){
  const request=++photoRequest
  photoLoading=true
  photoError=''
  original=null
  ctx.clearRect(0,0,640,640)
  clearResult()
  el('scan').dataset.photoState='loading'
  el('origin').textContent='Loading photo…'
  el('originCaption').hidden=true
  el('realSample').setAttribute('aria-pressed',false)
  el('next').setAttribute('aria-pressed',false)
  try{
    if(!isSample)preparePhoto()
    else if(src.startsWith('sample')&&!navigator.connection?.saveData)model('model')
    const image=src==='field.png'?el('realSample').querySelector('img'):new Image()
    if(src==='field.png')image.loading='eager'
    if(src!=='field.png'){
      if(isSample) image.crossOrigin='anonymous'
      image.src=src
    }
    await image.decode()
    if(request!==photoRequest) return
    const width=image.naturalWidth, height=image.naturalHeight
    const side=Math.min(width,height)
    ctx.drawImage(image,(width-side)/2,(height-side)/2,side,side,0,0,640,640)
    const frame=ctx.getImageData(0,0,640,640)
    // Darkness is valid. Reject only an invisible, fully transparent crop.
    let visible=false
    for(let i=3;i<frame.data.length;i+=4){
      if(frame.data[i]!==0){visible=true;break}
    }
    if(!visible){
      photoError='This photo is transparent. Choose another photo.'
      return
    }
    original=frame
    field=src==='field.png'
    el('realSample').setAttribute('aria-pressed',field)
    el('next').setAttribute('aria-pressed',isSample&&!field)
    if(isSample&&!field) el('next').querySelector('img').src=src
    sample=isSample
    el('scan').dataset.photoState='ready'
    el('sampleFiles').hidden=!sample
    el('sampleUnavailable').hidden=sample
    if(!sample)el('sampleFiles').open=false
    el('save').textContent=sample?'Finish example':'Save scan'
    el('originCaption').hidden=!field
    el('scan').classList.toggle('uploaded',!sample)
    el('moreScans').hidden=el('material').hidden=sample
    el('moreScans').open=false
    el('runLabel').textContent=field||(!sample&&selected()===1)?'Check wet bin':'Scan photo'
    el('bin').disabled=field
    if(field) el('bin').selectedIndex=1
    el('origin').textContent=field?'Sample · 19 Apr 2024':sample?'Synthetic sample':'Your photo'
    el('wetRun').hidden=selected()!==1||sample
    el('message').textContent=''
    if(!sample)window.scrollTo(0,0)
  }catch{
    if(request===photoRequest){
      original=null
      photoError='Unable to open photo. Try a JPEG or PNG.'
    }
  }finally{
    if(!isSample) URL.revokeObjectURL(src)
    if(request===photoRequest){
      photoLoading=false
      if(!original){
        ctx.clearRect(0,0,640,640)
        el('scan').dataset.photoState='empty'
        el('sampleFiles').hidden=false
        el('sampleUnavailable').hidden=true
        el('origin').textContent='No photo'
        el('message').textContent=photoError
      }
      settleScanControls()
    }
  }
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
    const present=await occupied(wet)
    if(token!==revision)return false
    if(!present){
      el('message').textContent='Can’t tell if there’s waste.'
      el('pauseChoice').hidden=false
      el('resumeScan').onclick=()=>scan(wet,true)
      el('skipEmpty').onclick=()=>el('empty').click()
      el('review').removeAttribute('aria-busy')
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
      const tune=window.BinAuditLearn?window.BinAuditLearn.scan(logits):0
      let waste=0, unsure=0
      for(let i=0;i<6400;i++){
        const a=logits[i], b=logits[i+6400], c=logits[i+12800]+tune
        regions[i]=c>Math.max(a,b)?2:Number(b>a)
        // Margin between the top two classes. Small margin = the model is unsure about this cell.
        const top=Math.max(a,b,c), second=a+b+c-top-Math.min(a,b,c)
        unsureCells[i]=regions[i]&&top-second<UNSURE_MARGIN?1:0
        if(regions[i]){waste++;unsure+=unsureCells[i]}
      }
      unsureShare=waste?unsure/waste:0
      manual()
      unsureNote()
      if(record){
        record.manual=false
        record.specialist=true
        el('message').textContent=record.score?'':'Wet-only estimate. Check for missed contaminants.'
      }else el('message').textContent='No waste marked. Skip the scan or mark the waste yourself.'
      return
    }
    const {items,pixels}=decode(output.output0,output.output1)
    const total=items.reduce((sum,item)=>sum+item.count,0)
    if(!total){el('message').textContent='No waste areas to score.';return}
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
    if(token===revision){
      console.error(error)
      el('message').textContent='Unable to scan. Check your connection and try Scan again.'
    }
  }finally{
    if(token===revision){
      if(record) framePhoto()
      settleScanControls()
    }
  }
}
const storageKey='binaudit-v1'
const scanFields=['block','floor','bin']
const reportFields=['reportBlock','reportFloor','reportBin']
const availableSettings=el('settings').cloneNode(true)
availableSettings.id='reportSettings'
for(const [i,menu] of [...availableSettings.querySelectorAll('select')].entries()) menu.id=reportFields[i]
el('reportSlot').append(availableSettings)
const scanLocation=()=>scanFields.map(id=>el(id).value)
const reportLocation=()=>reportFields.map(id=>el(id).value)
function setReportLocation(location){
  if(!Array.isArray(location)||location.length!==reportFields.length)return
  reportFields.forEach((id,i)=>{
    if([...el(id).options].some(option=>option.value===location[i]))el(id).value=location[i]
  })
}
const reportReading=document.createElement('div')
reportReading.id='reportReading'
el('reportReading').replaceWith(reportReading)
const reportAudits=document.createElement('details')
reportAudits.hidden=true
el('trend').before(reportAudits)
reportAudits.append(el('trend'))
const reportTools=document.createElement('div')
reportTools.className='grid-report__tools'
const printReport=document.createElement('button')
printReport.id='printReport'
printReport.type='button'
printReport.textContent='Print report'
printReport.disabled=true
printReport.onclick=()=>window.print()
el('download').before(reportTools)
reportTools.append(el('download'),printReport)
const reportPiece=(tag,text,cls)=>{
  const node=document.createElement(tag)
  if(text!==null&&text!==undefined)node.textContent=text
  if(cls)node.className=cls
  return node
}
const reportMethod='Each reviewed scan counts equally in the weekly average. The estimate uses visible area only. It can’t measure weight or hidden waste.'
const exampleReportScope=Object.freeze(['B','2','Wet'])
const exampleReportNote='Sample photos. Floor and wing assignments are illustrative.'
let exampleReportData
function loadExampleReport(){
  return exampleReportData??=fetch('./ready-demo/scans.json').then(response=>{
    if(!response.ok)throw Error()
    return response.json()
  }).then(rows=>{
    const seen=new Set()
    if(!Array.isArray(rows)||!rows.length||rows.some(r=>{
      if(!r||!Number.isInteger(r.id)||r.id<1||seen.has(r.id)||!['2','3'].includes(r.floor)||
         !['East','West'].includes(r.wing)||r.bin!=='Wet'||typeof r.source!=='string'||
         !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date+'T12:00:00Z'))||
         (r.score!==null&&(!Number.isFinite(r.score)||r.score<0||r.score>100||r.display!==percent(r.score))))return true
      seen.add(r.id);return false
    }))throw Error('Demo collection unavailable')
    return rows
  }).catch(error=>{exampleReportData=undefined;throw error})
}
function reportTable(headers,rows,caption){
  const table=reportPiece('table',null,'grid-report__table')
  table.append(reportPiece('caption',caption,'grid-report__sr'))
  const head=table.createTHead().insertRow()
  headers.forEach(s=>{
    const item=reportPiece('th',s)
    item.scope='col'
    head.append(item)
  })
  fillReportRows(table.createTBody(),rows)
  return table
}
function fillReportRows(body,rows){
  for(const row of rows){
    const tr=body.insertRow()
    for(const value of row)tr.insertCell().textContent=value
  }
}
function drawFloorReport(canvas,data){
  canvas.width=1080
  canvas.height=1528
  const card=canvas.getContext('2d'), x=72, right=1008
  const paper='#ffffff', ink='#1b1e20', muted='#4c5559', lineColor='#c9cdd0', accent='#983a22'
  card.fillStyle=paper
  card.fillRect(0,0,canvas.width,canvas.height)
  function type(text,px,y,size,opts={}){
    card.fillStyle=opts.color||ink
    card.font=(opts.weight||510)+' '+size+'px "Instrument Sans",Arial,sans-serif'
    card.textAlign=opts.right?'right':'left'
    card.fillText(text,px,y)
  }
  const rule=y=>{
    card.fillStyle=lineColor
    card.fillRect(x,y,right-x,2)
  }
  const sub=(t,px,y)=>type(t,px,y,32,{color:muted})
  function wrapped(text,px,y,size,max,opts){
    card.font=(opts.weight||510)+' '+size+'px "Instrument Sans",Arial,sans-serif'
    let row=''
    for(const word of text.split(' ')){
      const next=row?row+' '+word:word
      if(row&&card.measureText(next).width>max){
        type(row,px,y,size,opts)
        y+=Math.ceil(size*1.28)
        row=word
      }else row=next
    }
    if(row)type(row,px,y,size,opts)
    return y
  }
  type('BinAudit',x,94,40,{weight:725})
  type(data.isExample?'EXAMPLE · NOT YOUR SCANS':'MY SCANS · THIS DEVICE',right,94,28,{color:muted,weight:680,right:true})
  type(data.isExample?'Demo floor report':'Weekly floor report',x,172,57,{weight:675})
  const scopeY=wrapped(data.scope,x,253,49,right-x,{weight:670})
  sub(data.period,x,scopeY+52)
  const divider=scopeY+86
  rule(divider)
  const k=divider+62
  const mutedText={color:muted}, cap={color:muted,weight:610}
  const blockWidth=[342,206,304], blockX=[x,446,704]
  const metricLabel=data.isExample?'Example entries':'Checked photos'
  const notes=[data.hasEstimate?'Area, not weight':'No confirmed result',data.isExample?'Sample photos':'This device',data.comparisonNote]
  const labels=['Misplaced visible area',metricLabel,data.isExample?'Wings':'Comparison']
  const headerY=Math.max(...labels.map((label,i)=>wrapped(label,blockX[i],k,25,blockWidth[i],cap)))
  type(data.value,blockX[0],headerY+78,data.hasEstimate?78:48,{color:accent,weight:685})
  type(String(data.countValue),blockX[1],headerY+78,68,{weight:650})
  type(data.isExample?String(data.wings.length):data.compare?data.deltaValue:'—',blockX[2],headerY+78,45,{weight:650})
  const captionsY=Math.max(...notes.map((note,i)=>wrapped(note,blockX[i],headerY+117,26,blockWidth[i],mutedText)))
  let y=captionsY+80
  if(data.isExample){
    rule(y-32)
    type('By wing',x,y,39,{weight:675})
    sub('Wing',x,y+48);sub('Photos',485,y+48);type('Misplaced area',right,y+48,31,{right:true,color:muted})
    y+=94
    for(const wing of data.wings){type(wing[0],x,y,31);type(wing[1],485,y,31);type(wing[2],right,y,32,{right:true,weight:650});y+=46}
    y+=40
  }
  if(data.compare){
    rule(y-32)
    type('Current and previous 7 days',x,y,39,{weight:675})
    const dateX=254, n=819
    sub('Window',x,y+51);sub('Dates',dateX,y+51);type('Scans',n,y+51,30,{right:true,color:muted})
    type('Mean',right,y+51,30,{right:true,color:muted})
    let cy=y+97
    for(const row of data.compare){
      type(row[0],x,cy,31,{weight:600})
      const dateY=wrapped(row[1],dateX,cy,27,n-dateX-105,mutedText)
      type(row[2],n,cy,32,{right:true})
      type(row[3],right,cy,32,{right:true,weight:620})
      cy=Math.max(dateY,cy)+48
    }
    type(data.comparisonText,x,cy,26,mutedText)
    y=cy+62
  }
  rule(y-27)
  type(data.isExample?'Sample photos':'Reviewed evidence',x,y+22,39,{weight:680})
  let rowY=y+91
  if(data.entries.length){
    const limit=data.isExample?4:data.compare?3:5
    sub(data.isExample?'Example date':'Audit date',x,rowY)
    sub(data.isExample?'Sample / wing':'Review source',412,rowY)
    type('Misplaced',right,rowY,32,{right:true,color:muted})
    rowY+=51
    for(const row of data.entries.slice(0,limit)){
      rule(rowY-34)
      type(row[0],x,rowY,31)
      type(row[1],412,rowY,31)
      type(row[2],right,rowY,33,{right:true,weight:630})
      rowY+=44
    }
    if(data.entries.length>limit){
      type('Latest '+limit+' of '+data.entries.length+' shown. Print includes all.',x,rowY+2,27,mutedText)
      rowY+=37
    }
  }else{
    sub('No checked photos this week.',x,rowY)
    rowY+=25
  }
  // Keep the decision and the stable methodology as separate document sections.
  const actionY=rowY+25
  rule(actionY-19)
  type(data.isExample?'Try it with your own bin':'Next collection',x,actionY+22,39,{weight:680})
  const nextY=wrapped(data.action,x,actionY+67,31,right-x,{weight:600})
  const hintY=data.hints.length?wrapped(data.hints[0],x,nextY+41,28,right-x,mutedText):nextY
  const note=data.isExample?exampleReportNote:'Average of reviewed scans, using visible area only.'
  type(note,x,Math.max(1475,hintY+44),26,mutedText)
  const comparisonReading=data.compare?data.compare.map(row=>row.join(', ')+(data.isExample?' example scans':' confirmed scans')).join('; ')+
    '; '+data.comparisonText:data.comparisonNote
  canvas.setAttribute('aria-label',[data.source,data.scope,data.period,data.value,data.count,
                                    comparisonReading,data.action,note].join('; '))
}
function presentFloorReport(data){
  const head=reportPiece('header',null,'grid-report__head')
  const scope=reportPiece('div',null,'grid-report__scope')
  scope.append(reportPiece('h2',data.scope),reportPiece('p',data.period,'grid-report__period'))
  head.append(scope,reportPiece('p',data.source,'grid-report__source'))
  const kpis=reportPiece('section',null,'grid-report__kpis')
  kpis.setAttribute('aria-label','Report summary')
  for(const [label,value,note,cls] of [
    ['Misplaced visible area',data.value,data.hasEstimate?'Area, not weight':'Review a photo to start','grid-report__metric'+(data.hasEstimate?'':' is-empty')],
    [data.isExample?'Example entries':'Checked photos',String(data.countValue),data.isExample?'Sample photos':'This device',''],
    [data.isExample?'Wings':'Comparison',data.isExample?String(data.wings.length):data.compare?data.deltaValue:'—',data.comparisonNote,'']
  ]){
    const block=reportPiece('div',null,'grid-report__kpi '+cls)
    block.append(reportPiece('p',label,'grid-report__label'),reportPiece('strong',value),
                 reportPiece('p',note,'grid-report__note'))
    kpis.append(block)
  }
  const main=[head,kpis]
  if(data.isExample){
    const byWing=reportPiece('section',null,'grid-report__section')
    byWing.id='demoReportWings'
    byWing.append(reportPiece('h3','By wing'),reportTable(['Wing','Photos','Misplaced area'],data.wings,'Demo floor scores by wing'))
    main.push(byWing)
  }
  if(data.compare){
    const periods=reportPiece('section',null,'grid-report__section grid-report__compare')
    periods.append(reportPiece('h3','Current and previous 7 days'),
      reportTable(['Window','Dates','Scans','Mean'],data.compare,'Scoped seven-day comparison'),
      reportPiece('p',data.comparisonText,'grid-report__note'))
    main.push(periods)
  }
  const evidence=reportPiece('section',null,'grid-report__section grid-report__evidence')
  evidence.append(reportPiece('h3',data.isExample?'Sample photos':'Reviewed evidence'))
  const cols=[data.isExample?'Photo date':'Audit date',data.isExample?'Sample / wing':'Review source','Misplaced']
  if(data.entries.length){
    const ledger=reportTable(cols,data.entries.slice(0,6),data.isExample?'Read-only sample photos':'Confirmed scan history')
    evidence.append(ledger)
    if(data.entries.length>6){
      const older=ledger.createTBody()
      older.id='olderReviewedScans'
      older.className='grid-report__more-rows'
      older.hidden=true
      fillReportRows(older,data.entries.slice(6))
      const more=reportPiece('button','Show '+(data.entries.length-6)+' older scans','grid-report__all')
      more.type='button'
      more.setAttribute('aria-controls',older.id)
      more.setAttribute('aria-expanded','false')
      more.onclick=()=>{
        older.hidden=!older.hidden
        more.setAttribute('aria-expanded',String(!older.hidden))
        more.textContent=(older.hidden?'Show ':'Hide ')+(data.entries.length-6)+' older scans'
      }
      evidence.append(more)
    }
  }else evidence.append(reportPiece('p','No checked photos this week.','grid-report__note'))
  main.push(evidence)
  const action=reportPiece('section',null,'grid-report__section grid-report__action')
  action.append(reportPiece('h3',data.isExample?'Try it with your own bin':'Next collection'),
                reportPiece('p',data.action))
  if(data.hints.length){
    const list=reportPiece('ol',null,'grid-report__hints')
    for(const hint of data.hints)list.append(reportPiece('li',hint))
    action.append(list)
  }
  const methodology=reportPiece('p',data.isExample?exampleReportNote:reportMethod,'grid-report__method')
  if(data.isExample){
    const back=reportPiece('a','View sample photos','rd-start-today')
    back.id='demoBackToFolder';back.href='./index.html?view=warden#demo';back.setAttribute('data-r5-demo','')
    main.push(methodology,back)
  }else main.push(action,methodology)
  reportReading.replaceChildren(...main)
  reportReading.setAttribute('data-source',data.isExample?'example':'local')
  drawFloorReport(el('card'),data)
}
let reportSerial=0
function saved(){
  try{return JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{return []}
}
async function report(){
  const ticket=++reportSerial
  closeProof()
  el('report').hidden=false
  el('scan').hidden=true
  el('floorTab').setAttribute('aria-current',true)
  el('scanTab').setAttribute('aria-current',false)
  const showExamples=historyMode
  for(const field of reportFields)el(field).disabled=showExamples&&field!=='reportFloor'
  for(const opt of el('reportFloor').options)opt.disabled=showExamples&&!['2','3'].includes(opt.value)
  el('report').querySelector('h1').textContent=showExamples?'Demo floor report':'Weekly floor report'
  el('report').setAttribute('aria-label',showExamples?'Demo floor report':'Weekly floor report')
  el('report').dataset.source=showExamples?'example':'local'
  el('samples').setAttribute('aria-current',String(showExamples))
  el('personal').setAttribute('aria-current',String(!showExamples))
  const [block,floor]=reportLocation()
  const reportBin=el('reportBin').selectedIndex
  const key=block+' · Floor '+floor
  if(showExamples){
    el('report').classList.remove('report-ready')
    el('summary').textContent='Loading demo report.'
    reportReading.replaceChildren()
    el('trend').replaceChildren()
    el('download').disabled=true
    printReport.disabled=true
    try {
      const all=await loadExampleReport()
      if(historyMode!==showExamples||ticket!==reportSerial||el('report').hidden)return
      const scoped=all.filter(r=>r.floor===floor&&Number.isFinite(r.score)).sort((a,b)=>b.date.localeCompare(a.date)||a.id-b.id)
      if(!scoped.length)throw Error()
      const avg=rows=>percent(rows.reduce((sum,r)=>sum+r.score,0)/rows.length)
      const date=iso=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'))
      const wingNames=[...new Set(scoped.map(r=>r.wing))].sort()
      const wings=wingNames.map(name=>{const a=scoped.filter(r=>r.wing===name);return [name+' wing',String(a.length),avg(a)]})
      const period=date(scoped.at(-1).date)+' – '+date(scoped[0].date)
      const entries=scoped.map(r=>[date(r.date),'Sample '+String(r.id).padStart(2,'0')+' / '+r.wing,percent(r.score)])
      const count=scoped.length+' sample photos'
      el('summary').textContent=count+' on this floor · '+all.length+' in the example collection'
      presentFloorReport({hasEstimate:true,isExample:true,source:'Demo · not your scans',scope:'Block '+key+' · Wet',
        value:avg(scoped),count,countValue:scoped.length,comparisonNote:'This floor',compare:null,deltaValue:'-',
        comparisonText:'',action:'Open Collection to start your own report.',hints:[],period,entries,wings})
      el('download').disabled=printReport.disabled=false
      el('report').classList.add('report-ready')
      return
    }
    catch {
      if(ticket===reportSerial&&!el('report').hidden)el('summary').textContent='Demo report unavailable. Reopen it to retry.'
      return
    }
  }
  if(historyMode!==showExamples||ticket!==reportSerial||el('report').hidden)return
  const now=Date.now(), day=86400000
  const previousStart=now-14*day, start=now-7*day
  const local=saved()
  const all=(Array.isArray(local)?local:[]).filter(r=>r&&r.floor===key&&r.bin===reportBin)
  const rows=all.filter(r=>Number.isFinite(r.time)&&Number.isFinite(r.score)&&r.score>=0&&r.score<=100)
  const week=rows.filter(r=>r.time>start&&r.time<=now).sort((a,b)=>b.time-a.time)
  const previous=rows.filter(r=>r.time>previousStart&&r.time<=start)
  const mean=group=>group.reduce((sum,r)=>sum+r.score,0)/group.length
  const canCompare=week.length>=2&&previous.length>=2
  const delta=canCompare?mean(week)-mean(previous):null
  const date=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
  const type=stream[reportBin]
  const title='Block '+key+' · '+type
  const mode=showExamples?'Example history':'Checked photos on this device'
  const noun=showExamples?' example scan':' confirmed scan'
  const count=week.length+noun+(week.length===1?'':'s')
  const deltaValue=delta===null?'—':Math.abs(delta).toFixed(1)
  const roundedDelta=Number(deltaValue)
  const direction=roundedDelta===0?'No change':delta<0?'points lower':'points higher'
  const comparisonNote=canCompare?direction:previous.length?'Need 2 scans per window':'No previous scans'
  const comparisonText=!canCompare?'':roundedDelta===0?'No change from the previous week.':
    deltaValue+' '+direction+' than the previous week.'
  const countBy=Array(label.length).fill(0)
  if(!showExamples)for(const row of week)for(const c of new Set(Array.isArray(row.wrong)?row.wrong:[])){
    if(Number.isInteger(c)&&c>=0&&c<label.length&&destination(c)!==reportBin)countBy[c]++
  }
  const flags=countBy.map((n,c)=>({n,c})).filter(d=>d.n).sort((a,b)=>b.n-a.n||a.c-b.c).slice(0,3)
  const hints=flags.map(d=>label[d.c]+' → '+stream[destination(d.c)]+' bin · '+d.n+' of '+week.length+(week.length===1?' scan':' scans'))
  const displayed=showExamples?[...week,...previous].sort((a,b)=>b.time-a.time):week
  const entries=displayed.map(r=>[
    date(r.time),
    showExamples?'Example':r.manual?'Manually edited':r.specialist?'Wet-only mask':'Reviewed mask',percent(r.score)])
  el('trend').replaceChildren()
  for(const row of entries)el('trend').append(reportPiece('div',row.join(' · ')))
  const period=(showExamples?'Example dates: ':'')+date(start)+' – '+date(now)
  const compare=canCompare?[
    ['Current',date(start)+' – '+date(now),String(week.length),percent(mean(week))],
    ['Previous',date(previousStart)+' – '+date(start),String(previous.length),percent(mean(previous))]
  ]:null
  el('summary').textContent=mode+' · '+count
  el('samples').setAttribute('aria-current',showExamples)
  el('personal').setAttribute('aria-current',!showExamples)
  el('report').dataset.source=showExamples?'example':'local'
  presentFloorReport({
    hasEstimate:week.length>0,isExample:showExamples,
    source:showExamples?'Example only · not your scans':'My scans · this device',
    value:week.length?percent(mean(week)):'No scans yet',scope:title,
    count,countValue:week.length,comparisonNote,
    compare,deltaValue,comparisonText,
    action:showExamples?'Scan your own bin to see what to sort before collection.':
      week.length?'Recheck Floor '+floor+' · '+type:'No checked photos for this floor yet. Review today’s photos, or open the demo report.',
    hints,period,entries
  })
  // The optional local view sees the same checked photos as the native totals.
  if(!showExamples&&Array.isArray(local)&&week.length){
    try{window.BinAuditWardenReminder?.renderWingSummary(reportReading,{history:local,rows:week,formatScore:percent,allowReminder:true})}
    catch(error){console.error('Unable to display the wing breakdown.',error)}
  }
  el('download').disabled=false
  printReport.disabled=false
  el('report').classList.add('report-ready')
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
for(const key of ['floor','bin','block']) el(key).onchange=()=>{clearResult();el('runLabel').textContent=field||(!sample&&selected()===1)?'Check wet bin':'Scan photo'}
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
  if(record.floor!==locationKey()||record.bin!==selected()){clearResult();return}
  const savedLocation=scanLocation()
  if(!sample){
    try{
      const desk=window.BinAuditRound;
      const round=desk?.active();
      const history=round?desk.readHistory():saved();
      let item=record;
      if(round){
        const bound=desk.prepareSave({rec:record,ticket:photoRequest,rows:history});
        if(bound.error){el('message').textContent=bound.error;return;}
        item={...record,warden:bound.meta};
      }
      localStorage.setItem(storageKey,JSON.stringify([...history,item]));
      if(round)queueMicrotask(()=>desk.didSave(item.warden));
      try{window.BinAuditLearn?.saved(record,regions)}catch{}
    }catch{el('message').textContent='Storage unavailable. Allow site data to save.';return}
  }
  el('confirm').hidden=true
  el('check').checked=false
  savedReportTarget={route:sample?'report-example':'report',location:sample?exampleReportScope:savedLocation}
  el('saveNotice').hidden=false
  el('saveStatus').textContent=sample?'Example finished. No scan saved.':'Saved to Block '+record.floor+' · '+stream[record.bin]+'.'
  el('viewReport').textContent=sample?'View example report':'View floor report'
  el('viewReport').focus()
}
el('download').onclick=()=>{
  const link=document.createElement('a')
  link.download=historyMode?'BinAudit-demo-floor-'+el('reportFloor').value+'.png':'BinAudit-week.png'
  link.href=el('card').toDataURL()
  link.click()
}


const regions=new Uint8Array(6400)
/* Uncertainty-guided review. On 71 hand-labelled photos the quarter of photos with the largest share of
   low-margin cells held 58% of all score error (10.8 vs 2.5 points mean error). The cut-off was chosen on
   those same photos. Cells are dotted in review so the warden checks them first. */
const UNSURE_MARGIN=1.0, UNSURE_FLAG=0.04
const unsureCells=new Uint8Array(6400)
let unsureShare=0
function unsureNote(){
  let n=document.getElementById('unsureNote')
  if(!n){n=document.createElement('p');n.id='unsureNote';n.className='unsure-note';const lg=document.querySelector('#measure ~ .legend')||el('measure');lg.after(n)}
  const flag=unsureShare>=UNSURE_FLAG&&regions.some(Boolean)
  n.hidden=!flag
  n.textContent=flag?'Check closely: the model is unsure about '+Math.round(unsureShare*100)+'% of the marked area (dotted).':''
  if(record)record.unsure=unsureShare
}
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
  if(unsureShare>=UNSURE_FLAG){
    ctx.fillStyle='#ffffffd9'
    unsureCells.forEach((u,i)=>{const x=i%80*8;if(u&&regions[i]&&x<limit)ctx.fillRect(x+3,Math.floor(i/80)*8+3,2,2)})
  }
}
el('compare').oninput=paint
el('empty').onclick=()=>{
  if(!original||photoLoading)return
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
function rememberEdit(){
  // Undo restores scan provenance and tips as well as the visible mask.
  strokes.push({
    mask:regions.slice(), record, corrections,
    message:el('message').textContent, confirmHidden:el('confirm').hidden
  })
  if(strokes.length>50) strokes.shift()
}
el('reset').onclick=()=>{rememberEdit();regions.fill(0);manual()}
el('undo').onclick=()=>{
  const previous=strokes.pop()
  if(!previous)return
  regions.set(previous.mask)
  record=previous.record
  corrections=previous.corrections
  tips()
  endPreview()
  el('previewBox').hidden=!regions.includes(2)||!el('tools').hidden
  el('confirm').hidden=previous.confirmHidden
  el('check').checked=false
  el('number').textContent=record?percent(record.score):'—'
  el('message').textContent=previous.message
  el('compare').value=100
  paint()
}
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
  rememberEdit()
  e.currentTarget.setPointerCapture(e.pointerId)
  stroke(e)
}
el('photo').onpointermove=e=>{
  if(!el('tools').hidden&&e.buttons&&e.currentTarget.hasPointerCapture(e.pointerId)) stroke(e)
}
function closeProof(){
  el('gallery').hidden=true
  el('settings').hidden=false
}

el('locationSlot').append(el('settings'))
settleScanControls()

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
async function occupied(wetAux=false){
  if(wetAux){
    try{
      ort.env.wasm.numThreads=1
      const checked=await model('occupancy-wet-r2')
      const answer=await checked.run({images:new ort.Tensor('float32',photoTensor(),[1,3,224,224])})
      if(Number.isFinite(answer['498']?.data[0])&&Number.isFinite(answer.learned_presence?.data[0]))
        return answer['498'].data[0]>=Math.log(9)||answer.learned_presence.data[0]>=2.880709660145321
    }catch{ /* Any patch/model failure uses the original conservative gate. */ }
  }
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



new MutationObserver(()=>{
  const value=el('number').textContent
  el('guide').hidden=!field||value==='—'||!!record?.manual
  el('benchmark').hidden=!field||value==='—'
  el('distribution').hidden=value==='—'
  el('distribution').firstElementChild.style.width=value.startsWith('<')?'0.1%':value
}).observe(el('number'),{childList:true})

const pickerLayout=matchMedia('(min-width:761px)')
const samplesRow=el('sampleFiles')
function arrangeSamples(){
  if(pickerLayout.matches)el('pick').append(samplesRow,el('sampleUnavailable'))
  else el('originCaption').before(samplesRow,el('sampleUnavailable'))
}
pickerLayout.addEventListener('change',arrangeSamples)
arrangeSamples()
el('dropPhoto').onclick=el('replacePhoto').onclick=()=>el('file').click()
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
