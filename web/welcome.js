// Progressive enhancement: these are two registered exports, not a live scan.
(() => {
  'use strict';
  const proof = document.querySelector('.photo-proof');
  if (!proof) return;
  const slider = proof.querySelector('#hero-divider'), ui = proof.querySelector('.compare-ui');
  const images = [...proof.querySelectorAll('.hero-evidence > img')];
  const help = proof.querySelector('#hero-comparison-help'), lane = proof.querySelector('.comparison-hit');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let gesture, animation = 0, touched = false;
  function draw(updateA11y = true) {
    const left = slider.valueAsNumber;
    proof.style.setProperty('--split', left + '%');
    if (updateA11y) slider.setAttribute('aria-valuetext',
      left === 100 ? 'Original only' : left === 0 ? 'Marked waste only' : left + '% original on the left, ' + (100-left) + '% marked on the right');
  }
  function settle() { if (animation) cancelAnimationFrame(animation); animation=0; draw(); }
  function engage() { touched=true; settle(); }
  function update(x) {
    const rect=lane.getBoundingClientRect();
    slider.value=Math.max(0,Math.min(100,Math.round((x-rect.left)/rect.width*100)));
    draw();
  }
  lane.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button!==0) return;
    engage();
    const mouse=e.pointerType==='mouse';
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,mode:mouse?'drag':'pending'};
    if (mouse){lane.setPointerCapture(e.pointerId);slider.focus({preventScroll:true});update(e.clientX);}
  });
  lane.addEventListener('pointermove', e => {
    if (gesture?.id!==e.pointerId) return;
    if (gesture.mode==='pending'){
      const dx=Math.abs(e.clientX-gesture.x),dy=Math.abs(e.clientY-gesture.y);
      if(dy>=8&&dy>dx*1.10)gesture.mode='scroll';
      else if(dx>=8&&dx>dy*1.15){gesture.mode='drag';lane.setPointerCapture(e.pointerId);}
    }
    if(gesture.mode==='drag')update(e.clientX);
  });
  lane.addEventListener('pointerup',e=>{
    if(gesture?.id!==e.pointerId)return;
    const tap=gesture.mode==='pending'&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<8;
    if(tap||gesture.mode==='drag')update(e.clientX);
    gesture=undefined;
  });
  for(const event of ['pointercancel','lostpointercapture'])lane.addEventListener(event,e=>{if(gesture?.id===e.pointerId)gesture=undefined;});
  slider.addEventListener('focus',engage);
  slider.addEventListener('input',engage);
  reduce.addEventListener?.('change',()=>{if(reduce.matches)settle();});
  Promise.all(images.map(img=>img.decode())).then(()=>{
    const shouldAnimate=!reduce.matches && matchMedia('(min-width: 761px) and (pointer: fine)').matches && 'IntersectionObserver' in window;
    const from=76,to=56;
    slider.value=shouldAnimate?from:to;
    draw();
    ui.hidden=false;
    proof.dataset.compare='ready';
    help.textContent='Drag to compare: original on the left, marked waste on the right. Orange marks possible sorting mistakes.';
    if(!shouldAnimate)return;
    const watch=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      watch.disconnect();
      if(touched||reduce.matches)return;
      let start;
      function markFrame(now){
        start ??= now;
        const t=Math.min(1,Math.max(0,(now-start)/395));
        slider.value=Math.round(from+(to-from)*(1-Math.pow(1-t,3)));
        draw(t===1);
        animation=t<1?requestAnimationFrame(markFrame):0;
      }
      animation=requestAnimationFrame(markFrame);
    },{threshold:.5});
    watch.observe(proof.querySelector('.hero-evidence'));
  }).catch(()=>{ /* Original photo, attribution and all links remain available. */ });
})();
