(() => {
  'use strict';

  const mounts = new WeakMap();
  const streams = ['Dry', 'Wet'];
  let nextMount = 0;

  function lookup(core, stations, wings, record) {
    const review = record?.warden;
    if (!review || review.reviewed !== true || record.sample || record.example ||
        typeof review.stationId !== 'string' || !review.stationId ||
        typeof review.wingId !== 'string' || !review.wingId ||
        typeof review.roundId !== 'string' || !review.roundId ||
        typeof review.fileSHA256 !== 'string' || !/^[a-f0-9]{64}$/i.test(review.fileSHA256) ||
        !validDate(review.collectionDate) || !review.scope) return null;

    if (review.tagVersion === 2) {
      if (review.matchSource !== 'self-describing-tag' ||
          !Number.isFinite(record.time) || !Number.isFinite(record.score) ||
          record.score < 0 || record.score > 100) return null;
      const decoded = core.decodeSelfTag?.(review.tagPayload);
      if (!decoded || decoded.tagVersion !== 2) return null;
      const {station, wing} = decoded;
      const scope = review.scope;
      if (review.stationId !== decoded.stationId || review.wingId !== wing.id ||
          station.wingId !== wing.id || scope.hostelName !== station.hostelName ||
          scope.wingName !== wing.name || scope.stationCode !== station.code ||
          scope.block !== station.block || scope.floor !== station.floor ||
          scope.stream !== station.stream || record.bin !== station.stream ||
          record.floor !== station.block + ' \u00b7 Floor ' + station.floor) return null;
      // A printed BA2 code identifies a location, never a recipient.
      return {
        id: station.id, code: station.code, wingId: wing.id, wing: wing.name,
        email: '', shared: false, copyOnly: true, tagPayload: decoded.tagPayload,
        hostel: station.hostelName, block: station.block, floor: station.floor,
        stream: streams[station.stream], date: review.collectionDate, round: review.roundId,
        hash: review.fileSHA256, savedAt: record.time, score: record.score
      };
    }
    if ((review.tagVersion !== undefined && review.tagVersion !== 1) ||
        !['printed-tag', 'verified-by-warden'].includes(review.matchSource)) return null;

    const station = stations.get(review.stationId);
    const wing = wings.get(review.wingId);
    if (!station || station.active !== true || station.id !== review.stationId ||
        !wing || wing.active !== true || wing.id !== review.wingId ||
        station.wingId !== wing.id ||
        ![0, 1].includes(station.stream) || record.bin !== station.stream ||
        review.scope.stream !== station.stream ||
        review.scope.stationCode !== station.code ||
        review.scope.block !== station.block ||
        String(review.scope.floor) !== String(station.floor) ||
        record.floor !== station.block + ' \u00b7 Floor ' + station.floor) return null;

    const rawEmail = typeof wing.email === 'string' ? wing.email : '';
    const shared = Boolean(rawEmail) && [...wings.values()].some(other => other.id !== wing.id &&
      other.active === true && other.email?.trim().toLowerCase() === rawEmail.toLowerCase());
    const email = !shared && /^[a-z0-9._+\-]+@[a-z0-9.-]+$/i.test(rawEmail) &&
      core.validEmail?.(rawEmail) ? rawEmail : '';
    return {
      id: station.id, code: station.code, wingId: wing.id, wing: wing.name, email, shared,
      block: station.block, floor: station.floor, stream: streams[station.stream],
      date: review.collectionDate, round: review.roundId,
      hash: review.fileSHA256, savedAt: Number.isFinite(record.time) ? record.time : 0
    };
  }

  function validDate(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(date + 'T00:00:00Z');
    return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
  }

  function eligibleObservations(rows) {
    const core = window.BinAuditWarden;
    if (!core?.getConfig || !Array.isArray(rows)) return [];
    try {
      const config = core.getConfig();
      const stations = new Map(config.stations.map(station => [station.id, station]));
      const wings = new Map(config.wings.map(wing => [wing.id, wing]));
      const eligible = rows.map(record => ({record, bin:lookup(core, stations, wings, record)}))
        .filter(entry => entry.bin);
      const hostels = new Set(), locations = new Map(), photos = new Map();
      const claim = (map, key, value) => {
        if (!map.has(key)) map.set(key, value);
        else if (map.get(key) !== value) map.set(key, null);
      };
      for (const {bin} of eligible) {
        claim(photos, bin.hash.toLowerCase(), bin.id);
        if (bin.copyOnly) {
          hostels.add(bin.hostel);
          claim(locations, bin.id, bin.tagPayload);
        }
      }
      return eligible.filter(({bin}) => !bin.copyOnly || (hostels.size === 1 &&
        locations.get(bin.id) === bin.tagPayload && photos.get(bin.hash.toLowerCase()) === bin.id));
    } catch {
      return [];
    }
  }

  function readHistory() {
    try {
      const rows = window.BinAuditWarden?.getRecords?.();
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function reviewedBins() {
    const bins = new Map();
    const eligible = eligibleObservations(readHistory());
    eligible.sort((a, b) => b.bin.date.localeCompare(a.bin.date) || b.bin.savedAt - a.bin.savedAt);
    for (const {bin} of eligible) if (!bins.has(bin.id)) bins.set(bin.id, bin);
    return [...bins.values()];
  }

  function wingSummary(history, rows) {
    const accepted = eligibleObservations(history).filter(({bin}) => bin.copyOnly);
    const uses = new Map();
    for (const {bin} of accepted) {
      const key = bin.hash.toLowerCase();
      uses.set(key, (uses.get(key) || 0) + 1);
    }
    const byRecord = new Map(accepted.filter(({bin}) => uses.get(bin.hash.toLowerCase()) === 1)
      .map(({record, bin}) => [record, bin]));
    const wings = new Map(), singles = [], unresolved = [];
    for (const record of rows) {
      if (record?.sample || record?.example || !Number.isFinite(record?.score) || record.score < 0 || record.score > 100) continue;
      const bin = byRecord.get(record);
      if (!bin) {
        (record.warden ? unresolved : singles).push(record.score);
        continue;
      }
      // A round may cover more than one block, floor, or waste stream.
      const id = [bin.wingId, bin.floor, bin.stream].join('|');
      if (!wings.has(id)) wings.set(id, {id, name:displayWing(bin), scores:[], latest:bin});
      const group = wings.get(id);
      if (bin.savedAt > group.latest.savedAt) group.latest = bin;
      group.scores.push(record.score);
    }
    const measure = scores => ({count:scores.length, mean:scores.length
      ? scores.reduce((a, b) => a+b, 0)/scores.length : null});
    const groups = [...wings.values()].map(({scores, ...group}) => ({...group, ...measure(scores)}))
      .sort((a, b) => a.latest.block.localeCompare(b.latest.block) ||
        Number(a.latest.floor)-Number(b.latest.floor) || a.name.localeCompare(b.name) ||
        a.latest.stream.localeCompare(b.latest.stream));
    return {groups, unassigned:measure(singles), unverified:measure(unresolved)};
  }

  const fallbackFormat = n => n>0 && n<0.1 ? '<0.1%' : n.toFixed(1)+'%';
  let nextWingPanel = 0;
  function renderWingSummary(host, {history, rows, formatScore = fallbackFormat, allowReminder = false, showScope = false} = {}) {
    if (!host || !Array.isArray(history) || !Array.isArray(rows)) return null;
    host.querySelector(':scope > .wing-summary')?.remove();
    if (!rows.length) return null;
    const data = wingSummary(history, rows);
    // Opt-in prototype. Scope comes from the same verified BA2 record as the real draft.
    const demoSend = allowReminder && new URL(location.href).searchParams.get('message-demo') === '1';
    if (!data.groups.length && !data.unassigned.count && !data.unverified.count) return null;
    const id = 'by-wing-'+ ++nextWingPanel;
    const view = create('section', '', 'wing-summary grid-report__section');
    view.setAttribute('aria-labelledby', id);
    const title = create('h3', 'By wing');title.id = id;
    const table = create('table', '', 'grid-report__table wing-summary-table');
    const thead = table.createTHead().insertRow();
    for (const heading of allowReminder ? ['Wing','Photos','Misplaced area','Reminder']
      : ['Wing and bin type','Photos','Misplaced area']) {
      const th = create('th', heading);th.scope = 'col';thead.append(th);
    }
    const tbody = table.createTBody();
    let selected = null, selectedButton = null;
    const panel = create('div', '', 'wing-message');panel.hidden = true;panel.id = id+'-message';
    const heading = create('h4', 'Reminder message');
    const field = create('textarea');field.id = id+'-text';field.rows = 5;field.maxLength = 1600;
    const messageLabel = create('label', 'Message', 'ba-reminder-sr');messageLabel.htmlFor = field.id;
    const help = create('p', 'No address on the label. Paste the copied message into your own channel.', 'wing-message-help');
    const controls = create('div', '', 'wing-message-actions');
    const copy = action(demoSend ? 'Preview message' : 'Copy message', 'wing-copy'), close = action('Close reminder');
    const status = create('p', '', 'wing-message-status');status.setAttribute('role','status');
    const whatsapp = create('a', 'Open in WhatsApp', 'wing-whatsapp');
    whatsapp.target = '_blank';whatsapp.rel = 'noopener noreferrer';
    const lang = create('select', '', 'wing-lang');lang.setAttribute('aria-label','Message language');
    for (const [value, text] of [['en','English'],['hi','\u0939\u093f\u0928\u094d\u0926\u0940']]) {
      const option = create('option', text);option.value = value;lang.append(option);
    }
    const email = create('a', 'Send by email', 'wing-email');
    const shareNote = create('p', 'WhatsApp or your email app opens with this draft. You choose who gets it and press send.', 'wing-message-help');
    lang.value = 'en';
    controls.append(copy,whatsapp,email,close);
    let current = null;
    function syncShare() {
      const text = field.value.trim();
      if (text) {whatsapp.href = 'https://wa.me/?text=' + encodeURIComponent(text);whatsapp.removeAttribute('aria-disabled');whatsapp.tabIndex = 0;}
      else {whatsapp.removeAttribute('href');whatsapp.setAttribute('aria-disabled','true');whatsapp.tabIndex = -1;}
      if (text) {
        const subject = 'Waste sorting reminder' + (current ? ': ' + label(current.name) : '');
        email.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
        email.removeAttribute('aria-disabled');email.tabIndex = 0;
      } else {email.removeAttribute('href');email.setAttribute('aria-disabled','true');email.tabIndex = -1;}
    }
    function messageText(group, bin, language) {
      const wing = label(group.name), block = label(bin.block), floor = label(bin.floor);
      const wet = String(bin.stream).toLowerCase() !== 'dry';
      const share = Number.isFinite(group.mean) && group.mean >= 0.05 ? formatScore(group.mean) : '';
      if (language === 'hi') {
        const seen = share ? '\u0939\u093e\u0932 \u0915\u0940 \u091c\u093e\u0901\u091a\u0940 \u0917\u0908 \u092b\u093c\u094b\u091f\u094b \u092e\u0947\u0902, \u092c\u094d\u0932\u0949\u0915 '+block+', \u092b\u093c\u094d\u0932\u094b\u0930 '+floor+' \u0915\u0947 '+(wet?'\u0917\u0940\u0932\u0947':'\u0938\u0942\u0916\u0947')+' \u0915\u0942\u0921\u093c\u0947\u0926\u093e\u0928 \u092e\u0947\u0902 \u0926\u093f\u0916 \u0930\u0939\u0947 \u0915\u091a\u0930\u0947 \u0915\u093e \u0932\u0917\u092d\u0917 '+share+' \u0917\u0932\u0924 \u0921\u093f\u092c\u094d\u092c\u0947 \u0915\u093e \u0925\u093e\u0964\n\n' : '';
        return '\u0928\u092e\u0938\u094d\u0924\u0947 '+wing+',\n\n'+seen+'\u0915\u0943\u092a\u092f\u093e \u0916\u093e\u0928\u0947 \u0915\u093e \u092c\u091a\u093e \u0939\u0941\u0906 \u0917\u0940\u0932\u0947 \u0921\u093f\u092c\u094d\u092c\u0947 \u092e\u0947\u0902 \u0914\u0930 \u0916\u093e\u0932\u0940 \u0930\u0948\u092a\u0930 \u0938\u0942\u0916\u0947 \u0921\u093f\u092c\u094d\u092c\u0947 \u092e\u0947\u0902 \u0921\u093e\u0932\u0947\u0902\u0964\n\n\u0927\u0928\u094d\u092f\u0935\u093e\u0926!';
      }
      const seen = share ? 'In the latest checked photos of the Block '+block+', Floor '+floor+' '+(wet?'wet':'dry')+' bin, about '+share+' of the visible waste belonged in the '+(wet?'dry':'wet')+' bin.\n\n' : '';
      return 'Hi '+wing+',\n\n'+seen+'Quick sorting reminder: food scraps go in the wet bin, and empty wrappers go in the dry bin.\n\nThanks!';
    }
    panel.append(heading);
    if (demoSend) {
      heading.classList.add('wing-demo-heading');
      heading.append(create('span','Preview','wing-demo-pill'));
      panel.append(help,messageLabel,field,controls,shareNote);
    } else panel.append(messageLabel,field,help,controls,shareNote);
    function clear(restoreFocus = false) {
      const previous = selectedButton;selected = null;selectedButton = null;
      previous?.setAttribute('aria-expanded','false');panel.hidden = true;field.value = '';current = null;syncShare();
      if (demoSend) {field.readOnly = false;copy.textContent = 'Preview message';}
      if (restoreFocus) previous?.focus({preventScroll:true});
    }
    function stillVerified(bin) {
      const matches = eligibleObservations(readHistory()).filter(({bin:b}) =>
        b.copyOnly && b.hash.toLowerCase() === bin.hash.toLowerCase());
      return matches.length === 1 && JSON.stringify(matches[0].bin) === JSON.stringify(bin);
    }
    function choose(group, button) {
      if (selectedButton === button) {clear(true);status.textContent = '';return;}
      clear();
      if (!stillVerified(group.latest)) {status.textContent = 'This review changed. Reopen the report to refresh the wing list.';return;}
      selected = group.latest;selectedButton = button;
      button.setAttribute('aria-expanded','true');status.textContent = '';
      if (demoSend) {
        heading.replaceChildren(document.createTextNode('Message to '+group.name),create('span','Preview','wing-demo-pill'));
        help.textContent = ['Block '+selected.block,'Floor '+selected.floor,selected.stream+' bin'].join(' \u00b7 ');
      } else heading.textContent = 'Reminder for '+group.name;
      current = group;field.value = messageText(group, selected, lang.value);syncShare();
      panel.hidden = false;copy.disabled = false;field.focus({preventScroll:true});
      panel.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    function addRow(name, stats, group) {
      const tr = tbody.insertRow(), labelCell = create('th', name);
      const scopeText = group && showScope
        ? 'Block '+group.latest.block+' · Floor '+group.latest.floor+' · '+group.latest.stream : '';
      if (scopeText) labelCell.append(create('span',scopeText,'wing-row-scope'));
      labelCell.scope = 'row';tr.append(labelCell);tr.insertCell().textContent = String(stats.count);
      tr.insertCell().textContent = formatScore(stats.mean);
      if (!allowReminder) return;
      const cell = tr.insertCell();
      if (!group) return;
      const btn = action('Remind this wing');btn.className = 'wing-reminder-trigger';
      btn.setAttribute('aria-label','Remind this wing: '+group.name+(scopeText?' · '+scopeText:''));
      btn.setAttribute('aria-controls',panel.id);btn.setAttribute('aria-expanded','false');
      btn.addEventListener('click',() => choose(group,btn));cell.append(btn);
    }
    for (const group of data.groups) {
      addRow(group.name,group,group);
    }
    if (data.unassigned.count) addRow('No wing (single photo)',data.unassigned);
    if (data.unverified.count) addRow('No verified wing',data.unverified);
    field.addEventListener('input',() => {copy.disabled = !field.value.trim();syncShare();status.textContent = '';});
    lang.addEventListener('change',() => {
      if (!current || !selected) return;
      field.value = messageText(current, selected, lang.value);copy.disabled = !field.value.trim();syncShare();status.textContent = '';
    });
    email.addEventListener('click',event => {
      if (!selected || !field.value.trim() || !stillVerified(selected)) {
        event.preventDefault();status.textContent = 'This review changed. Reopen the report before sharing.';return;
      }
      status.textContent = 'Your email app opened with the draft. Nothing is sent until you press send there.';
    });
    whatsapp.addEventListener('click',event => {
      if (!selected || !field.value.trim() || !stillVerified(selected)) {
        event.preventDefault();status.textContent = 'This review changed. Reopen the report before sharing.';return;
      }
      status.textContent = 'WhatsApp opened with the draft. Nothing is sent until you press send there.';
    });
    close.addEventListener('click',() => {clear(true);status.textContent = '';});
    copy.addEventListener('click',async () => {
      if (!selected || panel.closest('[hidden]') || !field.value.trim()) return;
      if (!stillVerified(selected)) {
        clear(true);status.textContent = demoSend ? 'This review changed. Reopen the report before continuing.' : 'This review changed. Reopen the report before copying.';return;
      }
      if (demoSend) {
        // No transport, clipboard, recipient database or history mutation in this branch.
        if (copy.disabled) return;
        field.readOnly = !field.readOnly;
        copy.textContent = field.readOnly ? 'Edit message' : 'Preview message';
        const wing = displayWing(selected);
        heading.replaceChildren(document.createTextNode((field.readOnly ? 'Message preview: ' : 'Message to ') + wing),
          create('span','Preview','wing-demo-pill'));
        status.textContent = field.readOnly ? 'Message preview ready.' : '';
        if (field.readOnly) {
          heading.tabIndex = -1;
          heading.focus({preventScroll:true});
        } else field.focus({preventScroll:true});
        return;
      }
      const active = selected;
      try {
        await navigator.clipboard.writeText(field.value.trim());
        if (selected === active) status.textContent = 'Copied. It hasn’t been sent.';
      } catch {
        if (selected !== active) return;
        field.focus({preventScroll:true}); field.select();
        status.textContent = 'Copy the selected message. Nothing has been sent.';
      }
    });
    view.append(title,table);
    if (allowReminder) view.append(panel,status);
    const kpis = host.querySelector(':scope > .grid-report__kpis');
    if (kpis) kpis.after(view); else host.append(view);
    return view;
  }

  function displayWing(bin) {
    return bin.wing + (bin.copyOnly && !/(?:^|[- ])wing$/i.test(bin.wing) ? ' wing' : '');
  }

  function siteLabel(bin) {
    return (bin.copyOnly ? bin.hostel + ', ' : '') + displayWing(bin) +
      ', Block ' + bin.block + ', Floor ' + bin.floor + ', ' +
      bin.stream.toLowerCase() + ' bin';
  }

  function label(text) {
    // Registry text belongs in the body, never as a new mail header.
    return String(text).replace(/[\x00-\x1f\x7f\u2028\u2029]/g, ' ').trim();
  }

  function noteFor(bin) {
    return {
      subject: 'Waste sorting reminder for ' + label(displayWing(bin)),
      body: 'Hi everyone,\n\nAt ' + label(siteLabel(bin)) +
        ', please put food scraps in the wet bin and empty wrappers in the dry bin.\n\n' +
        'Thanks,\nHostel warden'
    };
  }

  function mailHref(email, subject, body) {
    const at = email.lastIndexOf('@');
    return 'mailto:' + encodeURIComponent(email.slice(0, at)) + '@' + email.slice(at + 1) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body.replace(/\r\n|\r|\n/g, '\r\n'));
  }

  function create(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function action(title, className) {
    const button = create('button', title, className);
    button.type = 'button';
    return button;
  }

  function mount(container) {
    if (!(container instanceof HTMLElement)) return;
    const existing = mounts.get(container);
    if (existing) {
      existing();
      return;
    }

    const id = 'binaudit-reminder-' + ++nextMount;
    const panel = create('section', '', 'ba-reminder');
    panel.setAttribute('aria-labelledby', id + '-title');
    const heading = create('h2', 'Reviewed bins', 'ba-reminder-sr');
    heading.id = id + '-title';
    const help = create('p', '', 'ba-reminder-help');

    const chooser = create('div', '', 'ba-reminder-chooser');
    const selectLabel = create('label', 'Choose a reviewed bin');
    const select = create('select');
    select.id = id + '-bin';
    selectLabel.htmlFor = select.id;
    const start = action('Draft reminder');
    start.disabled = true;
    const selector = create('div', '', 'ba-reminder-field');
    selector.append(selectLabel, select);
    chooser.append(selector, start);

    const preview = create('div', '', 'ba-reminder-preview');
    preview.hidden = true;
    const previewHeading = create('h3', 'Review the email draft');
    previewHeading.tabIndex = -1;
    const fields = create('dl', '', 'ba-reminder-details');
    const target = create('dd');
    const recipient = create('dd');
    recipient.className = 'ba-recipient';
    const toLabel = create('dt', 'To');
    fields.append(toLabel, recipient, create('dt', 'Reviewed bin'), target);
    const subject = create('input');
    subject.maxLength = 160;
    subject.id = id + '-subject';
    const subjectLabel = create('label', 'Subject');
    subjectLabel.htmlFor = subject.id;
    const body = create('textarea');
    body.rows = 5;
    body.maxLength = 1600;
    body.id = id + '-body';
    const bodyLabel = create('label', 'Message');
    bodyLabel.htmlFor = body.id;
    const controls = create('div', '', 'ba-reminder-actions');
    const open = action('Open email draft', 'ba-reminder-open');
    const copy = action('Copy draft', 'ba-reminder-copy');
    const editContact = action('Edit wing contact', 'ba-reminder-contact');
    editContact.hidden = true;
    controls.append(open, copy, editContact);
    const handoffHelp = create('p', '', 'ba-reminder-help');
    const manual = create('textarea');
    manual.hidden = true;
    manual.readOnly = true;
    manual.rows = 5;
    manual.setAttribute('aria-label', 'Draft text for manual copying');
    const subjectField = create('div', '', 'ba-reminder-field');
    const bodyField = create('div', '', 'ba-reminder-field');
    subjectField.append(subjectLabel, subject);
    bodyField.append(bodyLabel, body);
    preview.append(previewHeading, fields, subjectField, bodyField, handoffHelp, controls, manual);

    const status = create('p', '', 'ba-reminder-status');
    status.setAttribute('role', 'status');
    panel.append(heading, help, chooser, preview, status);
    container.replaceChildren(panel);

    let draft = null;

    function closePreview(message = '') {
      draft = null;
      preview.hidden = true;
      manual.hidden = true;
      subject.value = body.value = manual.value = '';
      target.textContent = recipient.textContent = handoffHelp.textContent = '';
      status.textContent = message;
      selectLabel.textContent = 'Choose a reviewed bin';
      start.hidden = false;
    }

    function currentDraft() {
      if (!draft || select.value !== draft.id) return null;
      const current = reviewedBins().find(bin => bin.id === draft.id);
      return current && JSON.stringify(current) === JSON.stringify(draft) ? current : null;
    }

    function refresh() {
      if (!container.isConnected) return;
      const previous = select.value;
      const bins = reviewedBins();
      const placeholder = create('option', 'Choose a bin');
      placeholder.value = '';
      select.replaceChildren(placeholder);
      for (const bin of bins) {
        const option = create('option', displayWing(bin) + ' · ' + bin.block + ' / ' + bin.floor + ' · ' + bin.stream + ' · ' + bin.code + ' · ' + bin.date);
        option.value = bin.id;
        select.append(option);
      }
      select.value = bins.some(bin => bin.id === previous) ? previous
        : bins.length === 1 && bins[0].copyOnly ? bins[0].id : '';
      chooser.hidden = !bins.length;
      start.disabled = !select.value;
      help.textContent = bins.length
        ? ''
        : 'No checked photos yet. Review today’s photos and save them, then draft a reminder here.';
      if (draft && !currentDraft()) {
        closePreview('This review or wing contact changed. Choose the bin again before opening a draft.');
      }
    }

    function updateActions() {
      const ready = Boolean(subject.value.trim() && body.value.trim());
      open.disabled = !draft?.email || draft.copyOnly || !ready;
      copy.disabled = !ready;
      manual.hidden = true;
    }

    select.addEventListener('change', () => {
      start.disabled = !select.value;
      closePreview();
    });
    start.addEventListener('click', () => {
      const selected = reviewedBins().find(bin => bin.id === select.value);
      if (!selected) {
        refresh();
        return;
      }
      closePreview();
      draft = selected;
      const note = noteFor(draft);
      target.textContent = siteLabel(draft) + ' ' + draft.code + ' · ' + draft.date;
      toLabel.hidden = recipient.hidden = draft.copyOnly === true;
      previewHeading.textContent = draft.copyOnly ? 'Review the reminder' : 'Review the email draft';
      preview.toggleAttribute('data-copy-only', draft.copyOnly === true);
      copy.textContent = draft.copyOnly ? 'Copy draft for this wing' : 'Copy draft';
      recipient.textContent = draft.email || (draft.shared ? 'Group email is shared by two or more wings' : 'No wing email set');
      subject.value = note.subject.slice(0, subject.maxLength);
      body.value = note.body.slice(0, body.maxLength);
      handoffHelp.textContent = draft.copyOnly
        ? 'No address on the QR. Copy the draft and paste it into your own channel.'
        : draft.email
        ? 'Check the address and message. Only your mail app can send it.'
        : draft.shared
          ? 'This address belongs to more than one wing. Use a different group address before opening an email draft.'
          : 'Add a group address for this wing, or copy the draft and address it yourself.';
      editContact.hidden = draft.copyOnly === true || Boolean(draft.email);
      selectLabel.textContent = 'Change reviewed bin';
      start.hidden = true;
      updateActions();
      preview.hidden = false;
      previewHeading.focus();
    });
    subject.addEventListener('input', updateActions);
    body.addEventListener('input', updateActions);

    function liveDraft() {
      const current = currentDraft();
      if (!current) {
        refresh();
        closePreview('This review or wing contact changed. Draft a new reminder.');
      }
      return current;
    }

    editContact.addEventListener('click', () => {
      const current = liveDraft();
      if (!current || current.copyOnly) return;
      const trigger = document.getElementById('wardenSetupToggle');
      if (trigger) trigger.click();
      document.dispatchEvent(new CustomEvent('binaudit:open-wing-contact', {detail:{id:current.wingId}}));
    });

    open.addEventListener('click', () => {
      const current = liveDraft();
      if (!current?.email || current.copyOnly || open.disabled) return;
      try {
        const link = create('a');
        link.hidden = true;
        link.href = mailHref(current.email, label(subject.value), body.value.trim());
        panel.append(link);
        try { link.click(); } finally { link.remove(); }
        status.textContent = 'Send from your mail app. If it didn’t open, copy the draft.';
      } catch {
        status.textContent = 'Couldn’t open an email draft. Copy the draft instead.';
      }
    });

    copy.addEventListener('click', async () => {
      const current = liveDraft();
      if (!current || copy.disabled) return;
      const text = 'Subject: ' + label(subject.value) + '\n\n' + body.value.trim();
      try {
        await navigator.clipboard.writeText(text);
        if (draft?.id === current.id && !preview.hidden) status.textContent = 'Draft copied.';
      } catch {
        if (!currentDraft()) return;
        manual.value = text;
        manual.hidden = false;
        manual.focus();
        manual.select();
        status.textContent = current.copyOnly
          ? 'Copy the selected text into your own channel.'
          : 'Copy the selected text to your mail app.';
      }
    });

    mounts.set(container, refresh);
    document.addEventListener('binaudit:warden-saved', refresh);
    document.addEventListener('binaudit:warden-config', refresh);
    window.addEventListener('storage', refresh);
    refresh();
  }

  window.BinAuditWardenReminder = Object.freeze({mount, wingSummary, renderWingSummary});
})();
