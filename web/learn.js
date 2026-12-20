/* Learn from the warden's checked photos (BinAudit).
   Every checked wet-bin photo is kept on this device as a training example: a small copy of the photo,
   the model's raw per-cell margin, and the final mask the warden approved or painted.
   From these examples BinAudit fits one number for this hostel: a sensitivity offset added to the
   "wrong bin" score of every cell before the mask is drawn. It picks the offset that best reproduces
   the warden's own masks, so the model leans the way this hostel's corrections point.
   Examples can be exported as a training pack for retraining the model. Nothing leaves the device. */
(() => {
  'use strict'
  const KEY = 'binaudit-learn-v1', MAX = 30, STEP = 0.25, LIMIT = 3
  let last = null           // {m: Int8Array(6400), img: dataURL, photo: ImageData ref}
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || { examples: [], offset: 0, on: true } } catch { return { examples: [], offset: 0, on: true } } }
  let state = load()
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { if (state.examples.length > 5) { state.examples.shift(); store() } } }
  const b64 = a => { let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i] & 255); return btoa(s) }
  const unb64 = s => { const t = atob(s), a = new Int8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i) << 24 >> 24; return a }
  const rle = r => { const out = []; let v = r[0], n = 0; for (let i = 0; i < r.length; i++) { if (r[i] === v) n++; else { out.push(v + ':' + n); v = r[i]; n = 1 } } out.push(v + ':' + n); return out.join(',') }
  const unrle = s => { const r = new Uint8Array(6400); let i = 0; for (const p of s.split(',')) { const [v, n] = p.split(':').map(Number); r.fill(v, i, i + n); i += n } return r }
  function thumb() {
    try {
      if (typeof original === 'undefined' || !original) return ''
      const c = document.createElement('canvas'); c.width = original.width; c.height = original.height
      c.getContext('2d').putImageData(original, 0, 0)
      const t = document.createElement('canvas'); t.width = t.height = 160
      t.getContext('2d').drawImage(c, 0, 0, 160, 160)
      return t.toDataURL('image/jpeg', 0.7)
    } catch { return '' }
  }
  function fit() {
    const ex = state.examples.filter(e => e.m && e.y)
    if (ex.length < 3 || !ex.some(e => e.edited)) { state.offset = 0; state.fitted = false; return }
    const data = ex.map(e => ({ m: unb64(e.m), y: unrle(e.y) }))
    let best = 0, bestErr = Infinity
    for (let q = -LIMIT / STEP; q <= LIMIT / STEP; q++) {
      const d = q * STEP; let err = 0
      for (const { m, y } of data) for (let i = 0; i < 6400; i++) if (y[i]) err += ((m[i] / 8 + d > 0) !== (y[i] === 2)) ? 1 : 0
      if (err < bestErr || (err === bestErr && Math.abs(d) < Math.abs(best))) { bestErr = err; best = d }
    }
    // Shrink toward zero while there are few examples, so three photos cannot swing the model far.
    const shrunk = Math.round(best * data.length / (data.length + 3) / STEP) * STEP
    const errAt = d => { let e = 0; for (const { m, y } of data) for (let i = 0; i < 6400; i++) if (y[i]) e += ((m[i] / 8 + d > 0) !== (y[i] === 2)) ? 1 : 0; return e }
    const share = (m, y, d) => { let w = 0, k = 0; for (let i = 0; i < 6400; i++) if (y[i]) { w++; if (m[i] / 8 + d > 0) k++ } return w ? 100 * k / w : 0 }
    state.offset = shrunk; state.fitted = true; state.cellsBefore = errAt(0); state.cellsAfter = errAt(shrunk)
    state.check = data.map(({ m, y }) => [share(m, y, 0), share(m, y, shrunk), (() => { let w = 0, k = 0; for (let i = 0; i < 6400; i++) if (y[i]) { w++; if (y[i] === 2) k++ } return w ? 100 * k / w : 0 })()])
  }
  const offset = () => (state.on && state.fitted) ? state.offset : 0
  window.BinAuditLearn = {
    // Called with the combined wet logits [3 x 6400]; returns the offset to add to the "wrong bin" logit.
    scan(logits) {
      const m = new Int8Array(6400)
      for (let i = 0; i < 6400; i++) {
        const a = logits[i], b = logits[i + 6400], c = logits[i + 12800]
        m[i] = Math.max(-127, Math.min(127, Math.round((c - Math.max(a, b)) * 8)))
      }
      last = { m, photo: typeof original === 'undefined' ? null : original }
      return offset()
    },
    // Called after a checked photo is saved, with the final mask.
    saved(rec, regions) {
      if (!last || !rec || (typeof original !== 'undefined' && last.photo !== original)) return
      if (!regions.some(v => v)) return
      state.examples.push({ m: b64(last.m), y: rle(regions), edited: !!rec.manual, score: rec.score, time: Date.now(), img: thumb() })
      if (state.examples.length > MAX) state.examples.shift()
      last = null; fit(); store(); render()
    },
    state: () => ({ ...state, examples: state.examples.length, edited: state.examples.filter(e => e.edited).length, active: offset() }),
    reset() { state = { examples: [], offset: 0, on: true }; store(); render() },
    toggle(on) { state.on = !!on; store(); render() },
    exportPack() {
      const pack = { format: 'binaudit-training-pack-v1', grid: 80, classes: ['background', 'correct stream', 'misplaced'],
        note: 'Warden-checked wet-bin photos. y = approved mask (run-length, value:count, row-major 80x80). m = model margin x8 before tuning.',
        offset: state.offset, examples: state.examples }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(pack)], { type: 'application/json' }))
      a.download = 'binaudit-training-pack.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    }
  }
  function render() {
    const host = document.getElementById('wardenCompletion'); if (!host) return
    let p = document.getElementById('learnPanel')
    if (!p) {
      p = document.createElement('section'); p.id = 'learnPanel'; p.className = 'learn-panel'; p.setAttribute('aria-label', 'Learning from your checks')
      p.innerHTML = '<h3>Learning from your checks</h3><p class="learn-line"></p><p class="learn-sub"></p>' +
        '<div class="learn-actions"><label><input type="checkbox" class="learn-on"> Use this setting</label>' +
        '<button type="button" class="learn-export">Export training pack</button><button type="button" class="learn-reset">Reset</button></div>'
      host.append(p)
      p.querySelector('.learn-on').onchange = e => window.BinAuditLearn.toggle(e.target.checked)
      p.querySelector('.learn-export').onclick = () => window.BinAuditLearn.exportPack()
      p.querySelector('.learn-reset').onclick = () => window.BinAuditLearn.reset()
    }
    const s = window.BinAuditLearn.state(), n = s.examples
    p.querySelector('.learn-line').textContent = n + (n === 1 ? ' checked photo' : ' checked photos') + ' saved as training examples · ' + s.edited + ' fixed by hand'
    const sub = p.querySelector('.learn-sub')
    if (s.fitted) {
      const dir = s.offset < 0 ? 'less eager to mark waste as wrong-bin' : s.offset > 0 ? 'more eager to mark waste as wrong-bin' : 'unchanged'
      sub.textContent = 'Sensitivity set from your fixes: ' + dir + (s.offset ? ' (offset ' + (s.offset > 0 ? '+' : '') + s.offset.toFixed(2) + ')' : '') +
        '. On your saved photos, cells that disagree with your masks: ' + s.cellsBefore + ' → ' + s.cellsAfter + '.'
    } else sub.textContent = 'After 3 checked photos with at least one fix, BinAudit sets its sensitivity from your fixes. Export the training pack to retrain the model.'
    p.querySelector('.learn-on').checked = !!s.on
    p.querySelector('.learn-export').disabled = !n
  }
  const boot = () => { render(); new MutationObserver(() => { if (!document.getElementById('learnPanel')) render() }).observe(document.getElementById('wardenCompletion') || document.body, { childList: true }) }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot()
})();
