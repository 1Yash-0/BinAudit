const el = id => document.getElementById(id)
const ctx = el('photo').getContext('2d', {willReadFrequently:true})
const stream = ['Dry','Wet','Sanitary','Special care']
const label = ['Bottle','Film','Wrapper','Paper','Cup','Metal','Glass','Foam','Food','Sanitary item','Battery','Other dry']
const destination = c => ({8:1,9:2,10:3})[c] || 0
const colors = ['#147dd9','#168459','#b52c6e','#ae420f']
const data = fetch('demo.json').then(r=>r.json())
let session, original, record, index=0, sample=true, historyMode=true, revision=0
const exampleScans=[]
const selected = () => el('bin').selectedIndex
const locationKey = () => el('block').value+' · Floor '+el('floor').value

function clearResult(){
  revision++
  record=null
  el('number').textContent='—'
  el('tips').replaceChildren()
  el('confirm').hidden=true
  el('check').checked=false
  el('message').textContent='Scan to highlight misplaced items in orange.'
  if(original) ctx.putImageData(original,0,0)
}
async function showPhoto(src,isSample){
  clearResult()
  const token=revision
  try{
    const image=new Image()
    image.src=src
    await image.decode()
    if(token!==revision) return
    sample=isSample
    const side=Math.min(image.width,image.height)
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,640,640)
    original=ctx.getImageData(0,0,640,640)
    el('origin').textContent=sample?'Synthetic sample':'Your photo · center crop'
  }catch{
    el('message').textContent='Unable to open photo. Try a JPEG or PNG.'
  }finally{if(!isSample) URL.revokeObjectURL(src)}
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
    if(count) items.push({category:box.category,count})
    if(keep.length===60) break
  }
  return {items,pixels}
}
async function scan(){
  if(!original) return
  clearResult()
  const token=revision
  el('run').disabled=true
  el('message').textContent='Running the model on this device…'
  try{
    ort.env.wasm.numThreads=1
    session ||= await ort.InferenceSession.create('model.onnx',{executionProviders:['wasm']})
    if(token!==revision) return
    const input=new Float32Array(3*320*320)
    for(let i=0;i<102400;i++){
      const offset=(Math.floor(i/320)*1280+(i%320)*2)*4
      for(let c=0;c<3;c++){
        const p=original.data
        input[c*102400+i]=Math.round((p[offset+c]+p[offset+c+4]+p[offset+c+2560]+p[offset+c+2564])/4)/255
      }
    }
    const output=await session.run({images:new ort.Tensor('float32',input,[1,3,320,320])})
    if(token!==revision) return
    const {items,pixels}=decode(output.output0,output.output1)
    const total=items.reduce((sum,item)=>sum+item.count,0)
    if(!total){el('message').textContent='Unable to score. No accepted masks.';return}
    const wrong=items.filter(item=>destination(item.category)!==selected())
    const score=100*wrong.reduce((sum,item)=>sum+item.count,0)/total
    pixels.forEach((s,i)=>{
      if(!s) return
      ctx.fillStyle=s-1===selected()?'#0db48c66':'#ff601899'
      ctx.fillRect(i%80*8,Math.floor(i/80)*8,8,8)
    })
    el('number').textContent=score.toFixed(1)+'%'
    el('message').textContent=wrong.length+' misplaced of '+items.length+' detected items'
    for(const c of new Set(wrong.map(i=>i.category))){
      const line=document.createElement('p')
      line.textContent=label[c]+' → '+stream[destination(c)]+' bin'
      el('tips').append(line)
    }
    record={score,wrong:wrong.map(i=>i.category),bin:selected(),floor:locationKey(),time:Date.now()}
    el('confirm').hidden=false
  }catch(error){
    console.error(error)
    el('message').textContent='Unable to load the model. Refresh and try again.'
  }finally{el('run').disabled=false}
}
const storageKey='binaudit-v1'
function saved(){
  try{return JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{return []}
}
async function report(){
  el('report').hidden=false
  el('scan').hidden=true
  el('floorTab').setAttribute('aria-current',true)
  el('scanTab').setAttribute('aria-current',false)
  const demo=await data
  const now=Date.now(), day=86400000
  const rows=historyMode?demo.rows.filter(r=>r.bin===selected()).map((r,i)=>({...r,time:now-i*day*3})).concat(exampleScans.filter(r=>r.bin===selected())):
    saved().filter(r=>r.floor===locationKey()&&r.bin===selected())
  const week=rows.filter(r=>now-r.time<7*day)
  const previous=rows.filter(r=>now-r.time>=7*day&&now-r.time<14*day)
  const mean=group=>group.reduce((sum,r)=>sum+r.score,0)/group.length
  const change=week.length&&previous.length?mean(week)-mean(previous):null
  const counts=Array(12).fill(0)
  week.forEach(r=>r.wrong.forEach(c=>counts[c]++))
  const top=counts.indexOf(Math.max(...counts))
  const tip=counts[top]?label[top]+' → '+stream[destination(top)]+' bin':'Review the next collection'
  const mode=historyMode?'Synthetic sample history':'Saved scans on this device'
  const title=historyMode?'Example floor · '+stream[selected()]:'Block '+locationKey()+' · '+stream[selected()]
  const value=week.length?mean(week).toFixed(1)+'%':'No scans'
  el('summary').textContent=mode+' · '+week.length+' saved this week'
  el('samples').setAttribute('aria-current',historyMode)
  el('personal').setAttribute('aria-current',!historyMode)
  const card=el('card').getContext('2d')
  card.fillStyle='#103e33'
  card.fillRect(0,0,1080,1350)
  function line(text,y,size,color='white'){
    card.fillStyle=color
    card.font='600 '+size+'px Arial'
    card.fillText(text,72,y,934)
  }
  const date=t=>new Date(t).toLocaleDateString('en-GB')
  line('BinAudit   /   Weekly report',110,48)
  line(mode,205,40,'#a4e9c3')
  line(title,325,60)
  line(date(now-7*day)+' – '+date(now),395,38)
  line(value,645,185,'#b0f5b9')
  line('Mean contamination by visible area',720,43)
  line(week.length+' saved scans',785,38)
  line(change===null?'No week-to-week comparison':(change>0?'+':'')+change.toFixed(1)+' pp vs previous week',862,44)
  line('THIS WEEK’S REMINDER',1035,36,'#a4e9c3')
  line(tip,1135,70)
  line('Experimental estimate · verify during collection',1265,34)
}
el('run').onclick=scan
el('next').onclick=()=>showPhoto('sample'+(++index%5)+'.jpg',true)
el('file').onchange=e=>{if(e.target.files[0]) showPhoto(URL.createObjectURL(e.target.files[0]),false)}
for(const key of ['floor','bin','block']) el(key).onchange=()=>{clearResult();if(!el('report').hidden) report()}
el('floorTab').onclick=report
el('scanTab').onclick=()=>{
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
  report()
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
showPhoto('sample0.jpg',true)
