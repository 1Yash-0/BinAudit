/* Marks misplaced-share cells in report tables so CSS can colour them: >=15% high, <5% low. */
(()=>{const tag=()=>{document.querySelectorAll('#report .grid-report__table td:last-child').forEach(td=>{
  const m=(td.textContent||'').match(/(\d+(?:\.\d+)?)\s*%/);if(!m)return;const v=parseFloat(m[1]);
  const lv=v>=15?'high':v<5?'low':'mid';if(td.dataset.baLevel===lv)return;td.dataset.baLevel=lv;
  if(!td.querySelector('.ba-bar')){const b=document.createElement('span');b.className='ba-bar';b.setAttribute('aria-hidden','true');
    const i=document.createElement('i');i.style.width=Math.min(100,v*2.5)+'%';b.appendChild(i);td.prepend(b)}})};
 new MutationObserver(tag).observe(document.documentElement,{subtree:true,childList:true});document.addEventListener('DOMContentLoaded',tag)})();
