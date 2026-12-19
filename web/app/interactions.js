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

// Keep the active tab anchored to its actual button through layout changes.
const navBar=document.querySelector('nav')
const glide=document.createElement('i')
glide.className='glide'
glide.setAttribute('aria-hidden','true')
navBar.prepend(glide)
function placeGlide(){
  const tab=navBar.querySelector('[aria-current=true]')
  if(!tab)return
  glide.style.width=tab.offsetWidth+'px'
  glide.style.height=tab.offsetHeight+'px'
  glide.style.transform='translate('+tab.offsetLeft+'px,'+tab.offsetTop+'px)'
}
new MutationObserver(placeGlide).observe(navBar,{subtree:true,attributes:true,attributeFilter:['aria-current']})
new ResizeObserver(placeGlide).observe(navBar)
placeGlide()
requestAnimationFrame(()=>glide.classList.add('ready'))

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
