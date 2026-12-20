/* Colour refresh: tags misplaced-share numbers with a level so CSS can colour them,
   and adds a small share bar in the report's wing table. Display only; no data changes. */
(()=>{
  const level=v=>v<5?'low':v<15?'mid':'high'
  const pct=s=>{const m=/^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(s||'');return m?parseFloat(m[1]):null}
  function tag(root){
    for(const e of root.querySelectorAll('.wr-estimate')){
      const m=/^\s*(\d+(?:\.\d+)?)\s*%/.exec(e.textContent||''); if(!m) continue
      const lv=level(parseFloat(m[1])); if(e.dataset.crLevel!==lv) e.dataset.crLevel=lv
    }
    for(const td of root.querySelectorAll('#report table td, #wardenCompletion table td, #wardenQueue strong, #number')){
      const v=pct(td.textContent); if(v===null) continue
      const lv=level(v); if(td.dataset.crLevel===lv) continue
      td.dataset.crLevel=lv
      if(td.tagName==='TD'&&td.closest('#report')&&!td.querySelector('.cr-bar')){
        const b=document.createElement('span'); b.className='cr-bar'; b.setAttribute('aria-hidden','true')
        b.style.setProperty('--w',Math.min(100,v*2.5)+'%'); td.append(b)
      }
    }
  }
  const run=()=>tag(document)
  let q=0; new MutationObserver(()=>{if(!q){q=requestAnimationFrame(()=>{q=0;run()})}}).observe(document.documentElement,{subtree:true,childList:true,characterData:true})
  if(document.readyState==='loading')addEventListener('DOMContentLoaded',run);else run()
})();
