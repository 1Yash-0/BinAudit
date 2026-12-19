(() => {
  'use strict'
  const root = document.documentElement
  const key = 'binaudit-theme-v1'
  const system = matchMedia('(prefers-color-scheme: dark)')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const valid = value => value === 'dark' || value === 'light' ? value : null
  const saved = () => { try { return valid(localStorage.getItem(key)) } catch { return null } }
  let preference = saved(), transition, generation = 0
  function desired() { return preference || (system.matches ? 'dark' : 'light') }
  function paint(value) {
    root.dataset.theme = value
    for (const toggle of document.querySelectorAll('[data-theme-toggle]')) {
      const action = value === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      toggle.setAttribute('aria-label', action)
      toggle.removeAttribute('aria-pressed')
      toggle.title = action
    }
  }
  // This asset loads before CSS, so the real theme is ready on the first paint.
  paint(desired())

  const tau = 2 * Math.PI
  const num = x => x.toFixed(1)
  const xy = (x,y) => num(x) + ' ' + num(y)
  const directional = (angle, heading, sharpness) => Math.exp(sharpness * (Math.cos(angle - heading) - 1))
  function inkPath(x,y,reach,t,insideOut) {
    const pulse = Math.pow(Math.sin(Math.PI*t), .8)
    const radius = 7 + reach*t
    const count = 40
    const nodes = Array.from({length:count}, (_, i) => {
      const a = i*tau/count
      const ripples = .11*Math.sin(5*a-5*t) + .055*Math.sin(9*a+4*t)
      const fingers = .73*directional(a,2.52-.34*t,27) +
        .52*directional(a,1.42+.23*t,31) + .44*directional(a,3.26+.22*t,22)
      const r = radius*(1 + pulse*(ripples+fingers))
      const d = a + .14*pulse*Math.sin(3*a+4*t)
      return [x+r*Math.cos(d), y+r*Math.sin(d)]
    })
    let d = 'M ' + xy(...nodes[0])
    for (let i=0; i<count; i++) {
      const [a,b,c,e] = [-1,0,1,2].map(offset => nodes[(i+count+offset)%count])
      d += ' C ' + xy(b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6) + ' ' +
        xy(c[0]-(e[0]-b[0])/6,c[1]-(e[1]-b[1])/6) + ' ' + xy(...c)
    }
    d += ' Z'
    return insideOut ? 'path(evenodd, "' + insideOut + d + '")' : 'path("' + d + '")'
  }

  function clearInk() {
    delete root.dataset.themeInk
    root.style.removeProperty('--theme-ink-start')
    root.style.removeProperty('--theme-ink-hold')
    root.style.removeProperty('--theme-ink-old-paper')
    root.style.removeProperty('--theme-ink-new-paper')
  }
  function stop() {
    generation++
    if (transition) transition.skipTransition()
    transition = null
    clearInk()
  }
  function toggleTheme(event) {
    const button = event.currentTarget
    const next = desired() === 'dark' ? 'light' : 'dark'
    preference = next
    try { localStorage.setItem(key,next) } catch {}
    if (transition) {
      stop()
      paint(next)
      return
    }
    const darker = next === 'dark'
    const shapeProbe = darker ? 'path(evenodd, "M 0 0 H 4 V 4 H 0 Z M 1 1 H 2 V 2 Z")' :
      'path("M 0 0 L 3 0 L 1 2 Z")'
    if (reduce.matches || document.visibilityState !== 'visible' ||
        typeof document.startViewTransition !== 'function' ||
        !window.KeyframeEffect || !('pseudoElement' in KeyframeEffect.prototype) ||
        !CSS.supports('clip-path',shapeProbe)) {
      paint(next)
      return
    }
    const rect = button.getBoundingClientRect()
    const x = rect.left + rect.width/2, y = rect.top + rect.height/2
    const reach = Math.hypot(Math.max(x,innerWidth-x), Math.max(y,innerHeight-y))*1.33
    const ticket = ++generation, span = darker ? 590 : 535
    const times = [0,.08,.17,.28,.43,.58,.74,.88,1]
    const front = darker ? [0,.045,.095,.16,.27,.38,.54,.73,1] : [1,.68,.45,.36,.26,.18,.105,.052,0]
    // Preserve both real scenes. A spill is a growing hole in the *old* light
    // frame, not a growing fragment of the live dark frame.
    const boundary = darker ? 'M -16 -16 H ' + (innerWidth+16) + ' V ' + (innerHeight+16) + ' H -16 Z ' : ''
    const frames = times.map((offset,i) => ({offset, clipPath:inkPath(x,y,reach,front[i],boundary)}))
    const paperBefore = getComputedStyle(root).backgroundColor
    root.style.setProperty('--theme-ink-start',frames[0].clipPath)
    root.style.setProperty('--theme-ink-hold',(span+55)+'ms')
    root.style.setProperty('--theme-ink-old-paper',paperBefore)
    root.style.setProperty('--theme-ink-new-paper',paperBefore)
    root.dataset.themeInk = darker ? 'spill' : 'withdraw'
    let motion
    try {
      motion = document.startViewTransition(() => {
        if (generation !== ticket) return
        paint(next)
        root.style.setProperty('--theme-ink-new-paper',getComputedStyle(root).backgroundColor)
      })
    } catch {
      stop()
      paint(next)
      return
    }
    transition = motion
    motion.ready.then(() => {
      if (motion !== transition) return
      try {
        root.animate(frames, {
          duration:span,
          easing:'linear',
          fill:'both',
          pseudoElement:'::view-transition-old(root)'
        })
      } catch { motion.skipTransition() }
    }).catch(() => {
      if (motion === transition && root.dataset.theme !== next) paint(next)
    })
    motion.finished.then(clean,clean)
    function clean() {
      if (motion === transition) {
        transition = null
        clearInk()
      }
    }
  }
  function install() {
    for (const toggle of document.querySelectorAll('[data-theme-toggle]')) {
      toggle.innerHTML = '<svg class="theme-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 15.3A8.8 8.8 0 0 1 8.7 3.3 9 9 0 1 0 20.7 15.3Z"/></svg>' +
        '<svg class="theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>'
      toggle.addEventListener('click',toggleTheme)
      toggle.hidden = false
    }
    paint(desired())
  }
  function mediaChange(target, change) {
    if (target.addEventListener) target.addEventListener('change',change)
    else if (target.addListener) target.addListener(change)
  }
  mediaChange(system, () => { if (!preference) paint(desired()) })
  mediaChange(reduce, () => { if (reduce.matches && transition) { stop(); paint(desired()) } })
  window.addEventListener('resize', () => { if (transition) { stop(); paint(desired()) } })
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return
    preference = saved()
    stop()
    paint(desired())
  })
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return
    preference = saved()
    stop()
    paint(desired())
  })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',install,{once:true})
  else install()
})()
