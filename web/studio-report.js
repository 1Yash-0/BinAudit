// The report card stays at its final width even when it is not yet visible.
window.BinAuditReportCanDock = function(plate) {
  const stage = plate.querySelector('.desktop-plate')
  const dock = stage?.querySelector('.record-dock')
  const report = dock?.querySelector('.mini-report')
  const height = report ? Math.max(report.offsetHeight,report.scrollHeight) : 0
  const fits = !!(height && getComputedStyle(dock).overflowY==='visible'
    && height + 8 <= stage.clientHeight && report.clientWidth >= 202
    && report.scrollWidth <= report.clientWidth + 1)
  if(stage) stage.style.setProperty('--studio-report-height',fits?height+'px':'0px')
  plate.dataset.reportFit = fits ? 'fits' : 'flow'
  return fits
}

