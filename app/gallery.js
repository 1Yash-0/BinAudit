// One image strip per photo keeps the four comparison views in sync.
const models={original:'Original',current:'Previous',candidate:'Single pass',mirror:'Two passes'}
let changeView, paused, galleryData, pageIndex=0
const perPage=6
const filters=['cohort','pair','outcome','order']

function showFrame(img,src,index,label){
  img.alt=label
  img.style.transform='translateX(-'+index*100/6+'%)'
  img.src=src
}
function galleryCard(row,a,b){
  const article=document.createElement('article')
  const heading=document.createElement('h2')
  const difference=row.state==='Empty'?'No score expected':row.state+' · '+Math.abs(row.change).toFixed(2)+' pp'
  heading.textContent=row.date+' · '+(row.group==='fresh'?'Recent':'Earlier')+' · '+difference
  article.append(heading)
  if(paused.has(row.key)){
    const note=document.createElement('p')
    note.textContent='Scan paused · Review manually. Estimates below show the model before the empty-bin check.'
    note.style.color='#9a4214'
    article.append(note)
  }
  const frames=document.createElement('div')
  frames.className='frames'
  const entries=[['Photo',0,null],[models[a],1+Object.keys(models).indexOf(a),row[a].score],
    [models[b],1+Object.keys(models).indexOf(b),row[b].score],['Human',5,row.truth]]
  for(const [name,index,value] of entries){
    const figure=document.createElement('figure')
    const caption=document.createElement('figcaption')
    const score=document.createElement('span')
    score.textContent=value===null?'':value<0?'Empty':value.toFixed(2)+'%'
    caption.append(name,score)
    const box=document.createElement('div')
    const img=new Image()
    const label=row.date+' · '+name+' '+score.textContent
    showFrame(img,row.image,index,label)
    const zoom=()=>{
      let position=entries.findIndex(entry=>entry[1]===index)
      changeView=step=>{
        position=(position+step+entries.length)%entries.length
        const [title,frame,n]=entries[position]
        const text=row.date+' · '+title+(n===null?'':n<0?' · Empty':' · '+n.toFixed(2)+'%')
        el('caption').textContent=text
        showFrame(el('large'),row.image,frame,text)
      }
      changeView(0)
      el('preview').showModal()
    }
    box.tabIndex=0
    box.role='button'
    box.style.cursor='zoom-in'
    box.setAttribute('aria-label','Enlarge '+label)
    box.onclick=zoom
    box.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom()}}
    img.onerror=()=>{box.textContent='Image unavailable. Tap to retry.';box.onclick=()=>{box.replaceChildren(img);img.src=row.image;box.onclick=zoom}}
    box.append(img)
    figure.append(caption,box)
    frames.append(figure)
  }
  article.append(frames)
  return article
}
function renderGallery(){
  if(!galleryData)return
  const [a,b]=el('pair').value.split(',')
  const cohort=el('cohort').value
  const rows=cohort==='all'?[...galleryData.fresh.rows,...galleryData.replay.rows]:galleryData[cohort].rows
  const matches=[]
  for(const r of rows){
    const error=m=>r[m].score===null?100:Math.abs(r[m].score-r.truth)
    const change=error(a)-error(b)
    const state=r.truth<0?'Empty':change>0?'Better':change<0?'Worse':'Tie'
    if(el('outcome').value==='All'||el('outcome').value===state||(el('outcome').value==='Paused'&&paused.has(r.key))) matches.push({...r,state,change})
  }
  const order=el('order').selectedIndex
  matches.sort((x,y)=>order?(order===1?1:-1)*(y.change-x.change):x.date.localeCompare(y.date))
  const start=pageIndex*perPage
  const visible=matches.slice(start,start+perPage)
  el('total').textContent=matches.length?matches.length+' matching photos':'No matches. Try another filter.'
  el('scope').textContent='One household, one camera. New captures share dates with earlier tests. Choose a photo to enlarge it. Empty photos are excluded from error comparisons.'
  el('cases').replaceChildren(...visible.map(r=>galleryCard(r,a,b)))
  el('prev').disabled=start===0
  el('forward').disabled=start+perPage>=matches.length
  el('position').textContent=matches.length?(start+1)+'–'+(start+visible.length)+' of '+matches.length:''
}
function resetPage(){pageIndex=0;renderGallery()}
for(const id of filters) el(id).onchange=resetPage
el('resetGallery').onclick=()=>{for(const id of filters) el(id).selectedIndex=0;resetPage()}
el('close').onclick=()=>el('preview').close()
for(const [id,step] of [['prev',-1],['forward',1]]) el(id).onclick=()=>{
  pageIndex+=step
  renderGallery()
  el('total').scrollIntoView({block:'start'})
}
el('galleryTab').onclick=el('seeGallery').onclick=async()=>{
  for(const id of ['scan','settings','report','proof']) el(id).hidden=true
  for(const id of ['scanTab','floorTab','proofTab','galleryTab']) el(id).setAttribute('aria-current',id==='galleryTab')
  el('gallery').hidden=false
  window.scrollTo(0,0)
  try{
    if(!paused){
      const checks=await fetch('occupancy.json').then(r=>r.json())
      paused=new Set(checks.rows.filter(r=>r.logit<Math.log(9)).map(r=>r.key))
    }
    galleryData ||= await fetch('gallery.json').then(r=>r.json())
    renderGallery()
  }catch{el('total').textContent='Gallery unavailable. Press Gallery to retry.'}
}

const routes={inspect:'scanTab',report:'floorTab',evidence:'proofTab',gallery:'galleryTab'}
function restoreRoute(){
  const id=routes[location.hash.slice(1)]||'scanTab'
  el(id).click()
}
for(const [route,id] of Object.entries(routes)){
  el(id).addEventListener('click',()=>{
    if(location.hash!=='#'+route) history.pushState(null,'','#'+route)
    window.scrollTo(0,0)
  })
}
el('seeGallery').onclick=()=>el('galleryTab').click()
window.addEventListener('popstate',restoreRoute)
if(!Object.hasOwn(routes,location.hash.slice(1))) history.replaceState(null,'','#inspect')
else restoreRoute()

el('backView').onclick=()=>changeView(-1)
el('nextView').onclick=()=>changeView(1)
el('preview').onkeydown=e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault()
    changeView(e.key==='ArrowRight'?1:-1)
  }
}
