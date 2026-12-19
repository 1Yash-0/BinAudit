// Compare two registered exports of the same example, not a live prediction.
(() => {
  'use strict';
  const figure = document.querySelector('#r5HomeFigure');
  if (!figure) return;
  const frame = figure.querySelector('#r5HomeImage');
  const control = figure.querySelector('.r5-compare-controls');
  const lane = figure.querySelector('.r5-compare-hit');
  const divider = figure.querySelector('#r5HomeDivider');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const startSplit = 75, endSplit = 34, duration = 380;
  let animation = 0, observer, gesture;

  function draw(value, describe = true) {
    const original = Math.max(0, Math.min(100, Math.round(value)));
    divider.value = original;
    figure.style.setProperty('--r5-split', original + '%');
    if (describe) {
      const text = original === 0 ? 'Marked photo only' : original === 100 ? 'Original photo only'
        : original + '% original photo on the left, ' + (100 - original) + '% marked photo on the right';
      divider.setAttribute('aria-valuetext', text);
    }
  }
  function finish() {
    observer?.disconnect();
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    figure.dataset.motion = 'done';
    draw(divider.valueAsNumber);
  }
  function fromPointer(clientX) {
    const rect = lane.getBoundingClientRect();
    if (rect.width) draw((clientX - rect.left) * 100 / rect.width);
  }
  function play() {
    observer?.disconnect();
    figure.dataset.motion = 'playing';
    let started;
    const tick = now => {
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      draw(startSplit + (endSplit - startSplit) * (1 - (1 - progress) ** 3), progress === 1);
      if (progress < 1) animation = requestAnimationFrame(tick);
      else finish();
    };
    animation = requestAnimationFrame(tick);
  }

  lane.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    finish();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: 'pending' };
    if (event.pointerType === 'mouse') {
      gesture.mode = 'drag';
      lane.setPointerCapture(event.pointerId);
      divider.focus({ preventScroll: true });
      fromPointer(event.clientX);
    }
  });
  lane.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.mode === 'pending') {
      const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
      if (dy >= 8 && dy > dx * 1.1) gesture.mode = 'pan';
      else if (dx >= 8 && dx > dy * 1.15) {
        gesture.mode = 'drag';
        lane.setPointerCapture(event.pointerId);
      }
    }
    if (gesture.mode === 'drag') fromPointer(event.clientX);
  });
  lane.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const tap = gesture.mode === 'pending' && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 8;
    if (tap || gesture.mode === 'drag') fromPointer(event.clientX);
    gesture = undefined;
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    lane.addEventListener(type, event => { if (gesture?.id === event.pointerId) gesture = undefined; });
  }
  divider.addEventListener('focus', finish);
  divider.addEventListener('input', finish);
  reduce.addEventListener('change', () => {
    if (!reduce.matches || figure.dataset.motion === 'done') return;
    if (figure.dataset.motion === 'waiting') draw(endSplit);
    finish();
  });

  Promise.allSettled([...frame.querySelectorAll('img')].map(image => image.decode())).then(([original, marked]) => {
    if (original.status === 'rejected') {
      figure.dataset.compare = 'unavailable';
      frame.querySelector('.r5-photo-unavailable').hidden = false;
      return;
    }
    if (marked.status === 'rejected') {
      figure.dataset.compare = 'fallback';
      return;
    }
    const animate = !reduce.matches && 'IntersectionObserver' in window;
    draw(animate ? startSplit : endSplit);
    figure.dataset.compare = 'ready';
    figure.dataset.motion = animate ? 'waiting' : 'done';
    for (const element of [control, figure.querySelector('#r5HomeCompareLabels'), figure.querySelector('#r5HomeLegend')]) element.hidden = false;
    if (!animate) return;
    observer = new IntersectionObserver(entries => {
      if (figure.dataset.motion === 'waiting' && entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .45)) play();
    }, { threshold: .45 });
    observer.observe(frame);
  });
})();

