(() => {
  'use strict'
  const section = document.getElementById('metrics')
  const count = section?.querySelector('[data-gm-count]')
  if (!section || !count || !('IntersectionObserver' in window)) return
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  if (reduce.matches) return
  const final = Number(count.dataset.gmCount)
  if (!Number.isFinite(final) || final < 0) return
  const duration = 330
  let frame = 0
  function reset() {
    if (frame) cancelAnimationFrame(frame)
    count.textContent = final.toFixed(2)
    frame = 0
  }
  function activate() {
    if (reduce.matches) return
    section.classList.add('gm-drawn')
    if (document.hidden) return
    const start = performance.now()
    function draw(now) {
      if (reduce.matches || document.hidden) return reset()
      const p = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      count.textContent = (final * (.83 + .17 * eased)).toFixed(2)
      if (p < 1) frame = requestAnimationFrame(draw)
      else reset()
    }
    frame = requestAnimationFrame(draw)
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    activate()
  }, {threshold:.25})
  observer.observe(section.querySelector('.gm-lead') || section)
  if (reduce.addEventListener) reduce.addEventListener('change', () => {
    if (reduce.matches) reset()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() })
})()
