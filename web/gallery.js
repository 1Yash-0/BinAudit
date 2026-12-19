// One image strip per photo keeps the four comparison views in sync.
const models={original:'Original',current:'Previous',candidate:'',mirror:''}
const developerView=new URLSearchParams(location.search).get('dev')==='1'
let devCopy
const devReady=developerView?new Promise(resolve=>{
  window.addEventListener('DOMContentLoaded',async()=>{
    try{
      devCopy=await import('./dev-copy.js')
      for(const n of document.querySelectorAll('[data-dev-copy]')) n.textContent=devCopy.labels[n.dataset.devCopy]
      Object.assign(models,devCopy.models)
      el('next').querySelector('img').src='sample0.jpg'
      Array.from(el('sortList').children).forEach((n,i)=>n.textContent=el('order').options[i].text)
      updateSort()
      for(const n of document.querySelectorAll('[data-dev-only]')) n.inert=false
      document.documentElement.dataset.dev='1'
      resolve(true)
    }catch{resolve(false)}
  },{once:true})
}):Promise.resolve(false)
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
  const difference=row.state==='Empty'?'No score expected':row.state+' · '+Math.abs(row.change).toFixed(2)+devCopy.unit
  heading.textContent=row.date+' · '+(row.group==='fresh'?'Recent':'Earlier')+' · '+difference
  article.append(caseHeader(heading,row))
  if(paused.has(row.key)){
    const note=document.createElement('p')
    note.textContent='Paused · Raw estimates'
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
    img.onerror=()=>{box.classList.remove('loading');box.textContent='Image unavailable. Tap to retry.';box.onclick=()=>{box.replaceChildren(img);img.src=row.image;box.onclick=zoom}}
    box.classList.add('loading')
    img.onload=()=>box.classList.remove('loading')
    box.append(img)
    figure.append(caption,box)
    frames.append(figure)
  }
  article.append(frames)
  return article
}
function renderGallery(){
  if(!devCopy||!galleryData)return
  const [a,b]=el('pair').value.split(',')
  const cohort=el('cohort').value
  const rows=cohort==='all'?[...galleryData.fresh.rows,...galleryData.replay.rows]:galleryData[cohort].rows
  const matches=[]
  const query=el('query').value.trim().toLowerCase()
  for(const r of rows){
    if(savedOnly()&&!favorites.has(r.key))continue
    const error=m=>r[m].score===null?100:Math.abs(r[m].score-r.truth)
    const change=error(a)-error(b)
    const state=r.truth<0?'Empty':change>0?'Better':change<0?'Worse':'Tie'
    const date=new Date(r.date+'T12:00:00').toLocaleDateString('en-GB',{month:'long',day:'numeric',year:'numeric'})
    if(query&&!(r.date+' '+date+' '+state+' '+(paused.has(r.key)?'paused':'')).toLowerCase().includes(query))continue
    if(el('outcome').value==='All'||el('outcome').value===state||(el('outcome').value==='Paused'&&paused.has(r.key))) matches.push({...r,state,change})
  }
  const order=el('order').selectedIndex
  matches.sort((x,y)=>order?(order===1?1:-1)*(y.change-x.change):x.date.localeCompare(y.date))
  const start=pageIndex*perPage
  const visible=matches.slice(start,start+perPage)
  el('total').textContent=matches.length?matches.length+' matching photos':'No matches. Try another filter.'
  el('scope').textContent=devCopy.scope
  el('cases').replaceChildren(...visible.map(r=>galleryCard(r,a,b)))
  el('prev').disabled=start===0
  el('forward').disabled=start+perPage>=matches.length
  el('position').textContent=matches.length?(start+1)+'–'+(start+visible.length)+' of '+matches.length:''
}
function resetPage(){pageIndex=0;renderGallery()}
for(const id of filters) el(id).onchange=resetPage
el('resetGallery').onclick=()=>{resetExtras();for(const id of filters) el(id).selectedIndex=0;resetPage()}
el('close').onclick=()=>el('preview').close()
for(const [id,step] of [['prev',-1],['forward',1]]) el(id).onclick=()=>{
  pageIndex+=step
  renderGallery()
  el('total').scrollIntoView({block:'start'})
}
async function openMaskGallery(){
  const ready=await devReady
  if(location.hash!=='#gallery')return
  if(!ready){openRoute('inspect',{restore:true});return}
  for(const id of ['scan','settings','report']) el(id).hidden=true
  for(const id of ['scanTab','floorTab']) el(id).setAttribute('aria-current','false')
  el('gallery').hidden=false
  if(!galleryData){
    const bones=document.createElement('div')
    bones.className='frames'
    bones.setAttribute('aria-hidden','true')
    for(let i=0;i<4;i++){
      const bone=document.createElement('div')
      bone.className='loading'
      bones.append(bone)
    }
    el('cases').replaceChildren(bones)
  }
  window.scrollTo(0,0)
  try{
    if(!paused){
      const checks=await fetch('occupancy.json').then(r=>r.json())
      paused=new Set(checks.rows.filter(r=>r.logit<Math.log(9)).map(r=>r.key))
    }
    galleryData ||= await fetch('gallery.json').then(r=>r.json())
    renderGallery()
  }catch{el('cases').replaceChildren();el('total').textContent='Mask comparison unavailable. Reload to retry.'}
}

const pages={
  inspect:{panel:'scan',render:el('scanTab').onclick},
  report:{panel:'report',render:el('floorTab').onclick},
  'report-example':{panel:'report',render:el('floorTab').onclick},
  ...(developerView?{gallery:{panel:'gallery',render:openMaskGallery}}:{})
}
const nativeReportDefaults=reportLocation()
const isReportRoute=route=>route==='report'||route==='report-example'
const reportScopes={report:null,'report-example':null}
const scopeKey='binaudit-report-filters-v1'
try{
  const previous=JSON.parse(sessionStorage.getItem(scopeKey))
  for(const route of Object.keys(reportScopes)){
    if(Array.isArray(previous?.[route]))reportScopes[route]=previous[route]
  }
}catch{}
function rememberReportPlace(route,place){
  reportScopes[route]=place
  try{sessionStorage.setItem(scopeKey,JSON.stringify(reportScopes))}catch{}
}
let lastPageKey=''
function returningDesk(){
  try{return localStorage.getItem('binaudit-desk-visited-v1')==='yes'}catch{return false}
}
function landingAddress(url=new URL(location.href)){
  return !url.searchParams.has('engine')&&(url.hash==='#home'||!url.search&&!url.hash&&!returningDesk());
}
function reviewAddress(url=new URL(location.href)){
  return url.hash==='#review'&&!url.searchParams.has('engine');
}
function wardenAddress(url=new URL(location.href)){
  return !url.search&&!url.hash&&returningDesk() ||
    ['#collection','#demo','#tools'].includes(url.hash)&&!url.searchParams.has('engine') ||
    url.searchParams.get('view')==='warden'&&(['','#inspect'].includes(url.hash)||url.searchParams.get('guide')==='photo'&&url.hash==='#photo-guide');
}
function openRoute(route,{location:place,restore=false,focus=true,collectionReview=false}={}){
  if(!Object.hasOwn(pages,route)) route='inspect'
  if(isReportRoute(route)){
    const context=route==='report-example'?['B',(place||reportScopes[route]||exampleReportScope)[1]==='3'?'3':'2','Wet']:(place||reportScopes[route]||scanLocation().map((v,i)=>v||nativeReportDefaults[i]))
    setReportLocation(context)
    place=reportLocation()
    rememberReportPlace(route,place)
    historyMode=route==='report-example'
  }else place=null
  const key=(collectionReview?'collection:':'')+route+JSON.stringify(place)
  if(!collectionReview){
    const next=new URL(window.location.href)
    const wasDesk=next.searchParams.get('view')==='warden'
    if(wasDesk){next.searchParams.delete('view');next.searchParams.delete('pane');next.searchParams.delete('guide');}
    next.hash=route==='report-example'&&place?.[1]==='3'?'report-example/3':route
    const state={binAuditRoute:{route,place}}
    if(!restore&&next.href!==window.location.href) history.pushState(state,'',next)
    else history.replaceState(state,'',next)
  }
  if(route==='report-example'&&document.body.dataset.wardenView==='home')window.BinAuditRound?.restoreAddress?.()
  const activeButton=route==='inspect'?el('scanTab'):isReportRoute(route)?el('floorTab'):null
  if(restore&&key===lastPageKey&&(!activeButton||activeButton.getAttribute('aria-current')==='true'))return
  lastPageKey=key
  if(route!=='gallery'&&el('preview').open)el('preview').close()
  pages[route].render()
  window.scrollTo(0,0)
  if(focus) el(pages[route].panel).focus({preventScroll:true})
}
for(const [id,route] of Object.entries({scanTab:'inspect',floorTab:'report'})){
  el(id).onclick=()=>openRoute(route)
}
el('samples').onclick=()=>openRoute('report-example')
el('personal').onclick=()=>openRoute('report')
el('viewReport').onclick=()=>{
  if(savedReportTarget)openRoute(savedReportTarget.route,{location:savedReportTarget.location})
}
for(const id of reportFields)el(id).addEventListener('change',()=>{
  const state=history.state?.binAuditRoute
  if(!state||!isReportRoute(state.route))return
  const place=reportLocation()
  rememberReportPlace(state.route,place)
  const href=state.route==='report-example'?(place[1]==='3'?'#report-example/3':'#report-example'):location.href
  history.replaceState({binAuditRoute:{route:state.route,place}},'',href)
  lastPageKey=state.route+JSON.stringify(place)
  report()
})
function restoreRoute(focus=true){
  if(focus&&window.BinAuditRound?.restoreAddress?.())return;
  if(landingAddress()||wardenAddress()||reviewAddress())return;
  const hash=window.location.hash.slice(1),route=hash==='report-example/3'?'report-example':hash||'inspect'
  const state=history.state?.binAuditRoute
  const place=route==='report-example'?['B',hash.endsWith('/3')?'3':'2','Wet']:state?.route===route?state.place:null
  openRoute(route,{location:place,restore:true,focus})
}
window.addEventListener('popstate',()=>restoreRoute())
window.addEventListener('hashchange',e=>{if(e.newURL===location.href)restoreRoute()})
window.addEventListener('DOMContentLoaded',()=>restoreRoute(false),{once:true})

el('backView').onclick=()=>changeView(-1)
el('nextView').onclick=()=>changeView(1)
el('preview').onkeydown=e=>{
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault()
    changeView(e.key==='ArrowRight'?1:-1)
  }
}
