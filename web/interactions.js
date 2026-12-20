const motionOff=matchMedia('(prefers-reduced-motion: reduce)')
const savedKey='binaudit-favorites-v1'
let favorites=new Set()
try{favorites=new Set(JSON.parse(localStorage.getItem(savedKey)||'[]'))}catch{}
const savedOnly=()=>el('onlySaved').getAttribute('aria-pressed')==='true'
function savedCount(){
  el('onlySaved').querySelector('span').textContent=favorites.size
}
savedCount()
function caseHeader(heading,row){
  const bar=document.createElement('div')
  bar.className='caseHeader'
  const heart=document.createElement('button')
  heart.className='heart'
  heart.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 4 13C-3 6 6-1 12 6 18-1 27 6 20 13Z"/></svg>'
  const liquid=heart.querySelector('path').cloneNode()
  liquid.classList.add('liquid')
  heart.querySelector('svg').append(liquid)
  heart.setAttribute('aria-label','Save photo from '+row.date)
  heart.setAttribute('aria-pressed',favorites.has(row.key))
  heart.onclick=()=>{
    if(favorites.has(row.key))favorites.delete(row.key)
    else favorites.add(row.key)
    try{localStorage.setItem(savedKey,JSON.stringify([...favorites]))}
    catch{el('onlySaved').title='Saved for this session only'}
    heart.setAttribute('aria-pressed',favorites.has(row.key))
    savedCount()
    if(savedOnly()){
      resetPage()
      el('onlySaved').focus()
    }
  }
  bar.append(heading,heart)
  return bar
}
el('onlySaved').onclick=()=>{
  el('onlySaved').setAttribute('aria-pressed',!savedOnly())
  if(savedOnly())el('cohort').value='all'
  resetPage()
}
function searchOpen(open){
  el('openSearch').setAttribute('aria-expanded',open)
  el('query').hidden=!open
  if(open)el('query').focus()
  else el('query').value=''
}
el('openSearch').onclick=()=>{searchOpen(el('query').hidden);resetPage()}
el('query').oninput=resetPage
el('query').onkeydown=e=>{
  if(e.key==='Escape'){searchOpen(false);el('openSearch').focus();resetPage()}
}

const trigger=el('sortButton'), list=el('sortList')
function closeSort(returnFocus=false){
  list.hidden=true
  trigger.setAttribute('aria-expanded','false')
  if(returnFocus)trigger.focus({preventScroll:true})
}
function updateSort(){
  trigger.textContent=el('order').value
  Array.from(list.children).forEach((b,i)=>b.setAttribute('aria-pressed',i===el('order').selectedIndex))
}
for(const option of el('order').options){
  const item=document.createElement('button')
  item.textContent=option.text
  item.onclick=()=>{
    el('order').value=option.value
    updateSort()
    closeSort(true)
    resetPage()
  }
  list.append(item)
}
updateSort()
trigger.onclick=e=>{
  if(!list.hidden){closeSort();return}
  const rect=trigger.getBoundingClientRect()
  const above=innerHeight-rect.bottom<230&&rect.top>180
  list.classList.toggle('above',above)
  list.hidden=false
  const x=e.detail?e.clientX-list.getBoundingClientRect().left:list.offsetWidth/2
  list.style.transformOrigin=x+'px '+(above?'bottom':'top')
  trigger.setAttribute('aria-expanded','true')
  list.children[el('order').selectedIndex].focus({preventScroll:true})
}
list.onkeydown=e=>{
  if(e.key==='Escape')closeSort(true)
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const i=Array.from(list.children).indexOf(document.activeElement)
    list.children[(i+(e.key==='ArrowDown'?1:-1)+list.children.length)%list.children.length].focus()
  }
}
for(const type of ['pointerdown','focusin'])document.addEventListener(type,e=>{
  if(!list.hidden&&!e.target.closest('.sort'))closeSort()
})
function resetExtras(){
  searchOpen(false)
  el('onlySaved').setAttribute('aria-pressed','false')
  el('order').selectedIndex=0
  updateSort()
}

el('maskSwitch').onclick=()=>{
  el('compare').value=Number(el('compare').value)?0:100
  paint()
}

// One real indicator, shared across Collection, Scan and Floor reports.
const navBar=document.querySelector('.app-nav')
const navItems=[...navBar.querySelectorAll('button')]
function placeGlide(){
  const mode=document.body.dataset.wardenView;
  const index=mode==='landing'?-1:mode==='review'?0:mode==='home'?(document.body.dataset.wardenPane==='collection'?0:2):
    el('floorTab').getAttribute('aria-current')==='true'&&!el('report').hidden?1:(!el('scan').hidden&&location.hash==='#inspect'?2:-1);
  if(document.body.dataset.collect==='open')return
  navBar.dataset.active=index>=0?String(index):'none'
  const order=['wardenOpen','floorTab','toolsTab']   // Collect sits first in the bar but is not part of this indicator
  navItems.forEach(tab=>{
    const current=String(index>=0&&tab.id===order[index]);
    if(tab.getAttribute('aria-current')!==current)tab.setAttribute('aria-current',current);
  })
}
new MutationObserver(placeGlide).observe(navBar,{subtree:true,attributes:true,attributeFilter:['aria-current']})
new MutationObserver(placeGlide).observe(document.body,{attributes:true,attributeFilter:['data-warden-view','data-warden-pane','data-collect']})
navBar.addEventListener('keydown',e=>{
  const index=navItems.indexOf(e.target)
  if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?navItems.length-1:(index+(e.key==='ArrowLeft'?-1:1)+navItems.length)%navItems.length;
  navItems[next].focus()
})
document.querySelector('.app-skip').addEventListener('click',e=>{
  e.preventDefault();
  const view=document.body.dataset.wardenView;
  const first=view==='landing'?el('r5HomeTitle'):view==='review'?el('wrReviewTitle'):view==='home'?(location.hash==='#demo'?el('readyDemoTitle'):el('wardenTitle')):el(location.hash.startsWith('#report')?'report':location.hash==='#gallery'?'gallery':'scan');
  const target=first&&first.getClientRects().length?first:el('appMain');
  if(!target.hasAttribute('tabindex'))target.tabIndex=-1;
  target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
})
placeGlide()
window.addEventListener('DOMContentLoaded',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{navBar.dataset.ready='true'})),{once:true})

// The click target stays fixed. The label and icon follow the pointer together.
const primary=el('run')
primary.addEventListener('pointermove',e=>{
  if(motionOff.matches||e.pointerType!=='mouse'||primary.disabled)return
  const r=primary.getBoundingClientRect()
  primary.style.setProperty('--mx',((e.clientX-r.left)/r.width-.5)*12+'px')
  primary.style.setProperty('--my',((e.clientY-r.top)/r.height-.5)*8+'px')
})
primary.onpointerleave=()=>{primary.style.removeProperty('--mx');primary.style.removeProperty('--my')}

// Tilt only the sample thumbnails, never the analytical views.
for(const b of document.querySelectorAll('.sources button')){
  const img=b.querySelector('img')
  let last=0
  b.onpointermove=e=>{
    if(motionOff.matches||e.pointerType!=='mouse')return
    const speed=e.movementX/Math.max(8,e.timeStamp-last)
    last=e.timeStamp
    img.style.transform='perspective(150px) rotateY('+Math.max(-18,Math.min(18,speed*12))+'deg) scale(1.09)'
    clearTimeout(b.rest)
    b.rest=setTimeout(()=>img.style.transform='',115)
  }
  b.onpointerleave=()=>img.style.transform=''
}

// The QR desk temporarily uses the same controls. A spot check may only
// use a floor deliberately chosen in the single-photo view.
const singleFloorControl = el('floor')
const collectionEngineFrame = window.parent !== window &&
  new URLSearchParams(location.search).get('engine') === 'collection'
let singleFloorChoice = ''
function singleFloorMissing() {
  return !collectionEngineFrame && !sample && !window.BinAuditRound?.active() &&
    (!singleFloorChoice || singleFloorControl.value !== singleFloorChoice)
}
if (!collectionEngineFrame) {
  // audit.js has already cloned the ordinary report filters.
  const placeholder = new Option('Choose floor', '', true, true)
  placeholder.disabled = true
  singleFloorControl.prepend(placeholder)
  singleFloorControl.value = ''
  singleFloorControl.required = true
  const floorHint = document.createElement('p')
  floorHint.id = 'singleFloorHint'
  floorHint.textContent = 'Choose a floor before scanning.'
  el('settings').after(floorHint)
  singleFloorControl.setAttribute('aria-describedby', floorHint.id)
  const onSinglePhoto = () =>
    (document.body.dataset.wardenView || 'solo') === 'solo' && !window.BinAuditRound?.active()
  const updateFloorHint = () => { floorHint.hidden = !onSinglePhoto() || !singleFloorMissing() }
  singleFloorControl.addEventListener('change', () => {
    if (!onSinglePhoto()) return
    singleFloorChoice = singleFloorControl.value
    singleFloorControl.removeAttribute('aria-invalid')
    updateFloorHint()
  })
  new MutationObserver(() => {
    if (onSinglePhoto()) singleFloorControl.value = singleFloorChoice
    updateFloorHint()
  }).observe(document.body, {attributes:true, attributeFilter:['data-warden-view']})
  new MutationObserver(updateFloorHint)
    .observe(el('scan'), {attributes:true, attributeFilter:['data-photo-state']})
  for (const id of ['run','wetRun','resumeScan','save']) {
    el(id).addEventListener('click', event => {
      if (!onSinglePhoto() || !singleFloorMissing()) return
      event.preventDefault()
      event.stopImmediatePropagation()
      el('message').textContent = id === 'save'
        ? 'Choose a floor before saving this scan.'
        : 'Choose a floor before scanning this photo.'
      singleFloorControl.setAttribute('aria-invalid', 'true')
      singleFloorControl.focus()
    }, true)
  }
  updateFloorHint()
}

// Mirror the record, never a newly selected floor. The model and report remain authoritative.
const reviewResult = el('reviewResult')
reviewResult.addEventListener('click', () => {
  if (el('confirm').hidden || !record || sample) return
  el('confirm').scrollIntoView({block:'center', behavior:'instant'})
  el('check').focus({preventScroll:true})
})

function describeSaveTarget() {
  const target = el('saveTarget')
  const ready = !el('confirm').hidden && Boolean(record)
  reviewResult.hidden = !ready || sample
  if (!ready) {
    target.textContent = ''
    return
  }
  const name = sample ? 'Sample history only.' : singleFloorMissing() ? 'Choose a floor before saving this scan.' :
    'Save to Block ' + record.floor + ' · ' + stream[record.bin] + '. The reviewed result is saved in this browser.'
  const note = el('previewArea').getAttribute('aria-pressed') === 'true'
    ? ' Saves ' + percent(record.score) + ', not the preview.' : ''
  target.textContent = name + note
}
const targetUpdate = new MutationObserver(describeSaveTarget)
targetUpdate.observe(el('confirm'), {attributes:true, attributeFilter:['hidden']})
targetUpdate.observe(el('number'), {childList:true})
targetUpdate.observe(el('previewArea'), {attributes:true, attributeFilter:['aria-pressed']})

// The first scan can start loading before the operator presses Scan.
// Retire its hint after real results; keep actual transfer counts untouched.
new MutationObserver(() => {
  if (!el('distribution').hidden) el('actions').dataset.ready = 'true'
}).observe(el('distribution'), {attributes:true, attributeFilter:['hidden']})

// Keep the failed-check explanation visible even after the picture scrolls into view.
el('save').addEventListener('click', () => {
  if (!el('confirm').hidden && !el('check').checked) {
    el('check').focus({preventScroll:true})
    el('message').scrollIntoView({block:'nearest',behavior:'instant'})
  }
})


// Home is a regular document link. Only a normal same-tab departure from
// a current, unsaved own-photo audit needs confirmation.
const brandHome=el('brandHome')
const leaveScanDialog=el('leaveScanDialog')
let ownPhotoIntent=-1, settledHomePhoto=-1, settledHomeRecord
for(const id of ['camera','file']){
  el(id).addEventListener('change',event=>{
    if(event.currentTarget.files?.length)ownPhotoIntent=photoRequest+1
  },true)
}
el('scan').addEventListener('drop',event=>{
  if(event.dataTransfer?.files[0]?.type.startsWith('image/'))ownPhotoIntent=photoRequest+1
},true)

// Capture before Save, then compare after audit.js's existing click handler.
// A microtask could run before that handler on a trusted browser click.
let homeSaveAttempt
el('save').addEventListener('click',()=>{
  homeSaveAttempt={target:savedReportTarget, record, photo:photoRequest}
},true)
el('save').addEventListener('click',()=>{
  const attempted=homeSaveAttempt
  homeSaveAttempt=undefined
  if(attempted&&savedReportTarget&&savedReportTarget!==attempted.target&&
     record===attempted.record&&photoRequest===attempted.photo){
    settledHomePhoto=attempted.photo
    settledHomeRecord=attempted.record
  }
})
// Registered after the explicit existing Skip handler clears the record.
el('empty').addEventListener('click',()=>{
  settledHomePhoto=photoRequest
  settledHomeRecord=record
})
function hasUnsavedHomeAudit(){
  if(photoLoading)return ownPhotoIntent===photoRequest
  if(sample||!original)return false
  if(el('review').getAttribute('aria-busy')==='true'||!el('pauseChoice').hidden)return true
  if(settledHomePhoto!==photoRequest)return true
  return record!==settledHomeRecord&&(Boolean(record)||strokes.length>0)
}
brandHome.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if((document.body.dataset.wardenView||'solo')!=='solo'||!hasUnsavedHomeAudit()){
    document.dispatchEvent(new Event('binaudit:brand-leave-confirmed'));return;
  }
  if(typeof leaveScanDialog.showModal!=='function'){
    if(window.confirm('Leave this audit without saving the latest changes?'))document.dispatchEvent(new Event('binaudit:brand-leave-confirmed'));
    return;
  }
  leaveScanDialog.returnValue='stay'
  if(!leaveScanDialog.open)leaveScanDialog.showModal()
})
leaveScanDialog.addEventListener('close',()=>{
  if(leaveScanDialog.returnValue==='leave'){document.dispatchEvent(new Event('binaudit:brand-leave-confirmed'))}
  else brandHome.focus({preventScroll:true})
})
