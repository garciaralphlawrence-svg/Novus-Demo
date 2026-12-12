/* Shipment updates page (staff): Excel/CSV upload with preview, quick add, shipments table, upload-API panel.
   Every read and write goes through window.ShipmentDB (js/db.js). */
(function () {
  'use strict';
  var DB = window.ShipmentDB, U = DB.util, esc = window.NovusT.esc, pillOf = window.NovusUtil.statusPill;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- template columns ---------- */
  var COLS = [
    ['tracking_no', 'Required', 'Novus tracking number, e.g. NVF-24117. One shipment = one number.'],
    ['hbl_no', '', 'House bill of lading or house AWB. Customers can also track with it.'],
    ['container_no', '', 'Container or AWB number. Customers can also track with it.'],
    ['mode', '', 'How it moves, e.g. Sea · FCL 1x40HC or Air · 312 kg.'],
    ['service', '', 'nvocc, international, domestic, customs or trucking.'],
    ['direction', '', 'Import, Export or Domestic.'],
    ['origin', 'New shipments', 'Where it starts, e.g. Shanghai, China.'],
    ['destination', 'New shipments', 'Where it ends, e.g. Manila (MICP).'],
    ['consignee', '', 'Who receives it (company name).'],
    ['vessel_flight', '', 'Vessel and voyage, or flight.'],
    ['eta', '', 'Expected date, YYYY-MM-DD.'],
    ['status', 'Event rows', DB.STATUSES.join(', ') + '.'],
    ['event_date', '', 'Filled = this row is a timeline step. YYYY-MM-DD or YYYY-MM-DD HH:MM.'],
    ['event_title', '', 'What happened, in plain words. Customers see it, e.g. Vessel arrived at MICP.'],
    ['event_note', '', 'Extra detail for the step (optional).'],
    ['boc_lane', '', 'green, yellow or red, once BOC assigns it.'],
    ['free_time_ends', '', 'Last free day at the port before demurrage, YYYY-MM-DD.'],
    ['delay_by', '', 'Who the delay is waiting on: customer, novus, boc, port, carrier, weather or other. Put none to clear it.'],
    ['delay_reason', '', 'The delay in plain words. Customers see it on Track. If delay_by is customer, say exactly what they need to send or do.']
  ];
  var EXAMPLE = [
    { tracking_no: 'NVF-25001', hbl_no: 'NVFHBL-25001', container_no: 'SMPL 250001-1', mode: 'Sea · FCL 1x20', service: 'nvocc', direction: 'Import', origin: 'Xiamen, China', destination: 'Manila (MICP)', consignee: 'Sample importer · Pasig', vessel_flight: 'Sample vessel · V.001N', eta: '2026-12-05', status: 'Booked', event_date: '', event_title: '', event_note: '', boc_lane: '', free_time_ends: '' },
    { tracking_no: 'NVF-25001', status: 'Booked', event_date: '2026-11-28', event_title: 'Booking confirmed with the shipping line' },
    { tracking_no: 'NVF-24117', status: 'Released', event_date: '2026-11-28 14:30', event_title: 'Released by BOC, gate pass issued', event_note: 'Trailer truck booked for delivery', delay_by: 'none' },
    { tracking_no: 'NVF-24121', delay_by: 'customer', delay_reason: 'Please send the signed packing list so the BOC exam can be scheduled.' }
  ];
  function fullRow(r) { var o = {}; DB.FIELDS.forEach(function (f) { o[f] = r[f] == null ? '' : r[f]; }); return o; }

  $('#colsTbl').innerHTML = '<thead><tr><th>Column</th><th>Needed for</th><th>What to put</th></tr></thead><tbody>' +
    COLS.map(function (c) { return '<tr><td class="mono">' + c[0] + '</td><td>' + (c[1] || 'Optional') + '</td><td>' + esc(c[2]) + '</td></tr>'; }).join('') + '</tbody>';

  /* ---------- downloads ---------- */
  function download(blob, name) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  $$('[data-tpl]').forEach(function (b) {
    b.addEventListener('click', function () {
      var rows = EXAMPLE.map(fullRow);
      if (b.dataset.tpl === 'csv') {
        var csv = [DB.FIELDS.join(',')].concat(rows.map(function (r) { return DB.FIELDS.map(function (f) { return csvCell(r[f]); }).join(','); })).join('\r\n');
        download(new Blob(['﻿' + csv + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'novus-shipment-updates-template.csv');
      } else {
        var X = window.XLSX, wb = X.utils.book_new();
        var ws = X.utils.json_to_sheet(rows, { header: DB.FIELDS });
        ws['!cols'] = DB.FIELDS.map(function (f) { return { wch: Math.max(12, f.length + 2, f === 'event_title' ? 40 : 0, f === 'consignee' || f === 'mode' ? 24 : 0) }; });
        X.utils.book_append_sheet(wb, ws, 'Shipment updates');
        var help = X.utils.aoa_to_sheet([['Column', 'Needed for', 'What to put']].concat(COLS.map(function (c) { return [c[0], c[1] || 'Optional', c[2]]; })).concat([[], ['Event row', '', 'event_date is filled: adds one timeline step and moves the shipment to that status.'], ['Current-state row', '', 'event_date is empty: updates the shipment details. Empty cells never erase saved data.'], ['Sample', '', 'This is a demo template with sample data, not real Novus shipments.']]));
        help['!cols'] = [{ wch: 18 }, { wch: 14 }, { wch: 90 }];
        X.utils.book_append_sheet(wb, help, 'How to fill');
        X.writeFile(wb, 'novus-shipment-updates-template.xlsx');
      }
    });
  });

  /* ---------- upload + preview ---------- */
  var pending = null, drop = $('#drop'), fileIn = $('#upFile');
  function msg(el, text, kind) { el.textContent = text || ''; el.className = 'form-msg' + (kind ? ' ' + kind : ''); }
  function readFile(file) {
    if (!file) return;
    var name = file.name || 'file', ext = name.split('.').pop().toLowerCase();
    $('#done').hidden = true;
    if (['csv', 'txt', 'xlsx', 'xls'].indexOf(ext) < 0) return msg($('#upMsg'), 'Please choose an .xlsx or .csv file.', 'bad');
    if (file.size > 5 * 1024 * 1024) return msg($('#upMsg'), 'That file is over 5 MB. Split it into smaller files.', 'bad');
    var fr = new FileReader(), csv = ext === 'csv' || ext === 'txt';
    fr.onerror = function () { msg($('#upMsg'), 'Could not read that file.', 'bad'); };
    fr.onload = function () {
      try {
        var X = window.XLSX;
        var wb = csv ? X.read(fr.result, { type: 'string', raw: true }) : X.read(new Uint8Array(fr.result), { type: 'array' });
        var ws = wb.Sheets[wb.SheetNames[0]];
        // the header row may sit below blank title rows (NOVUS's own export starts on row 3)
        var grid = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }), hr = 0;
        for (var i = 0; i < Math.min(grid.length, 15); i++) { if (grid[i].some(function (c) { return /^(tracking|shipment no)/i.test(String(c).trim()); })) { hr = i; break; } }
        var rows = X.utils.sheet_to_json(ws, { defval: '', raw: true, range: hr });
        if (!rows.length) return msg($('#upMsg'), 'No rows found under the header row.', 'bad');
        var fromNovus = DB.isExport(rows);
        if (fromNovus) rows = DB.fromExport(rows);
        var hdr = Object.keys(rows[0] || {}).map(function (h) { return String(h).trim().toLowerCase().replace(/\s+/g, '_'); });
        if (!rows.length) return msg($('#upMsg'), 'No active shipments found in this export.', 'bad');
        if (!hdr.some(function (h) { return /^tracking/.test(h); })) return msg($('#upMsg'), 'No tracking_no or Shipment No column found. Please use the template headers or your shipment register export.', 'bad');
        msg($('#upMsg'), fromNovus
          ? 'Recognised your shipment register export (' + name + '). Your export has no status column yet, so the status is estimated from ETD and ETA: before ETD = Booked, after ETD = In transit, after ETA = Arrived.'
          : 'Read ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' from ' + name + '.', 'ok');
        preview(name, rows);
      } catch (e) { msg($('#upMsg'), 'That file could not be read as a spreadsheet.', 'bad'); }
    };
    if (csv) fr.readAsText(file); else fr.readAsArrayBuffer(file);
  }
  fileIn.addEventListener('change', function () { readFile(fileIn.files[0]); });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) readFile(f); });

  function sumPills(r) {
    return '<span class="pill sim">' + r.rows.length + ' rows</span>' +
      '<span class="pill acc">' + r.updated + ' shipment' + (r.updated === 1 ? '' : 's') + ' updated</span>' +
      (r.created ? '<span class="pill acc">' + r.created + ' new shipment' + (r.created === 1 ? '' : 's') + '</span>' : '') +
      '<span class="pill ok">' + r.events + ' new event' + (r.events === 1 ? '' : 's') + '</span>' +
      (r.errors ? '<span class="pill bad">' + r.errors + ' row' + (r.errors === 1 ? '' : 's') + ' with problems (skipped)</span>' : '');
  }
  function preview(name, rows) {
    var r = DB.check(rows);
    pending = { name: name, rows: rows };
    $('#pvTitle').textContent = 'Preview: ' + name;
    $('#pvSum').innerHTML = sumPills(r);
    $('#pvTbl').innerHTML = '<thead><tr><th>Row</th><th>Tracking no.</th><th>What will happen</th><th>Problems</th></tr></thead><tbody>' +
      r.rows.map(function (x) { return '<tr class="' + (x.errors.length ? 'err' : '') + '"><td>' + x.n + '</td><td class="mono">' + esc(x.no || '·') + '</td><td>' + esc(x.errors.length ? 'Skipped' : x.action) + '</td><td>' + (x.errors.length ? esc(x.errors.join('; ')) : '<span class="pill ok">OK</span>') + '</td></tr>'; }).join('') + '</tbody>';
    var ok = r.valid - r.unchanged;
    $('#pvSave').disabled = ok <= 0;
    $('#pvSave').textContent = ok > 0 ? 'Save ' + ok + ' row' + (ok === 1 ? '' : 's') : 'Nothing new to save';
    $('#preview').hidden = false;
    $('#preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#pvCancel').addEventListener('click', function () { pending = null; $('#preview').hidden = true; fileIn.value = ''; msg($('#upMsg'), ''); });
  $('#pvSave').addEventListener('click', function () {
    if (!pending) return;
    var name = pending.name;
    DB.upsert(pending.rows).then(function (r) {
      pending = null; $('#preview').hidden = true; fileIn.value = '';
      showDone('Saved from ' + name, r);
    }).catch(function (e) { msg($('#topMsg'), 'Not saved: ' + e.message, 'bad'); });
  });
  function showDone(title, r) {
    var line = r.updated + ' shipment' + (r.updated === 1 ? '' : 's') + ' updated, ' + r.events + ' new event' + (r.events === 1 ? '' : 's') + (r.created ? ', ' + r.created + ' new shipment' + (r.created === 1 ? '' : 's') : '') + (r.errors ? '. ' + r.errors + ' row' + (r.errors === 1 ? '' : 's') + ' skipped' : '') + '.';
    var d = $('#done');
    d.innerHTML = '<div class="c-head"><div><h2>' + esc(title) + '</h2><p id="doneLine">' + esc(line) + '</p></div><span class="pill ok"><span class="dot"></span>Saved</span></div>' +
      '<div class="done-links">' + r.touched.map(function (no) { return '<a class="chip" href="' + esc(DB.trackUrl(no)) + '">Track ' + esc(no) + '</a>'; }).join('') + '<a class="chip" href="dashboard.html">See the dashboard</a><button class="chip" type="button" id="doneQr">Make QR codes for these</button></div>' +
      '<p class="tpl-note">Tracking, Novus AI and the dashboard already show these changes (in this browser).</p>';
    d.hidden = false;
    var qb = $('#doneQr'); if (qb) qb.addEventListener('click', function () { if (window.NovusQR) window.NovusQR.make(r.touched, 'this upload'); });
    msg($('#upMsg'), line, 'ok');
  }

  /* ---------- quick add ---------- */
  var qNo = $('#qNo'), qStatus = $('#qStatus');
  qStatus.innerHTML = DB.STATUSES.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
  $('#qDelay').innerHTML = '<option value="">No change</option>' + Object.keys(DB.DELAYS).map(function (k) { return '<option value="' + k + '">' + esc(DB.DELAYS[k]) + '</option>'; }).join('') + '<option value="none">No delay (clear it)</option>';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fillQuick() {
    var cur = qNo.value;
    qNo.innerHTML = DB.list().map(function (s) { return '<option value="' + esc(s.no) + '">' + esc(s.no + ' · ' + s.status + ' · ' + shortPlace(s.origin) + ' → ' + shortPlace(s.destination)) + '</option>'; }).join('');
    if (cur) qNo.value = cur;
    if (!qNo.value && qNo.options.length) qNo.selectedIndex = 0;
  }
  function suggestStatus() {
    var s = DB.get(qNo.value); if (!s) return;
    var NEXT = { 'Booked': 'In transit', 'In transit': 'Arrived', 'Arrived': 'Customs', 'Customs': 'Released', 'On hold': 'Customs', 'Released': 'Delivered', 'Delivered': 'Delivered' };
    qStatus.value = NEXT[s.status] || 'Customs';
  }
  function shortPlace(p) { return String(p).replace(/\s*\(.*?\)/, '').split(',')[0]; }
  qNo.addEventListener('change', suggestStatus);
  function resetQuickDate() { var d = new Date(); $('#qDate').value = U.today(); $('#qTime').value = pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  $('#quick').addEventListener('submit', function (e) {
    e.preventDefault();
    var no = qNo.value, date = U.normDate($('#qDate').value), time = $('#qTime').value;
    $('#qDate').classList.toggle('err', !date);
    if (!no) return msg($('#qMsg'), 'Choose a shipment.', 'bad');
    if (!date) return msg($('#qMsg'), 'Enter a valid date.', 'bad');
    var when = date + (/^\d{2}:\d{2}$/.test(time) ? 'T' + time : '');
    var dBy = $('#qDelay').value, dWhy = $('#qDelayWhy').value.trim();
    if (dBy && dBy !== 'none' && !dWhy && !(DB.get(no).delay && DB.get(no).delay.by === dBy)) return msg($('#qMsg'), 'Say what the delay is about (customers see it).', 'bad');
    DB.addEvent(no, { status: qStatus.value, date: when, note: $('#qNote').value.trim(), boc_lane: $('#qLane').value, delay_by: dBy, delay_reason: dWhy }).then(function (r) {
      if (r.errors) return msg($('#qMsg'), r.rows[0].errors.join('; '), 'bad');
      if (!r.events && !r.updated) return msg($('#qMsg'), 'That step is already recorded.', 'bad');
      var s = DB.get(no);
      msg($('#qMsg'), 'Saved. ' + no + ' is now “' + s.status + '”.', 'ok');
      $('#qNote').value = ''; $('#qLane').value = ''; $('#qDelay').value = ''; $('#qDelayWhy').value = '';
      showDone('Quick update saved', r);
    }).catch(function (e) { msg($('#qMsg'), 'Not saved: ' + e.message, 'bad'); });
  });

  /* ---------- shipments table ---------- */
  var search = $('#slSearch');
  function table() {
    var q = search.value.trim().toLowerCase();
    var L = DB.list().sort(function (a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0; });
    var all = L.length;
    if (q) L = L.filter(function (s) { return [s.no, s.hbl, s.container, s.consignee, s.origin, s.destination, s.status, s.mode, s.latest].join(' ').toLowerCase().indexOf(q) > -1; });
    $('#slSub').textContent = all + ' shipments · latest status and last update for each' + (q ? ' · ' + L.length + ' match' + (L.length === 1 ? '' : 'es') : '');
    $('#slTbl').innerHTML = '<thead><tr><th>Tracking no.</th><th>Consignee</th><th>Route</th><th>Latest status</th><th>Last update</th></tr></thead><tbody>' +
      (L.length ? L.map(function (s) {
        return '<tr><td class="mono"><a href="' + esc(DB.trackUrl(s.no)) + '" style="color:inherit;font-weight:700">' + esc(s.no) + '</a>' + (s.isNew ? ' <span class="pill acc">New</span>' : s.edited ? ' <span class="pill acc">Edited</span>' : '') + '</td><td>' + esc(s.consignee) + '</td><td>' + esc(shortPlace(s.origin) + ' → ' + shortPlace(s.destination)) + '<br><small style="color:var(--muted)">' + esc(s.mode) + '</small></td>' +
          '<td><span class="pill ' + pillOf(s) + '">' + esc(s.status) + (s.lane && s.stage === 'customs' && !s.hold ? ' · ' + esc(s.lane) : '') + '</span>' + (s.delay ? ' <span class="pill ' + (s.delay.customer ? 'warn' : 'sim') + '" title="' + esc(s.delay.reason) + '">Delay · ' + esc(s.delay.customer ? 'customer' : s.delay.label) + '</span>' : '') + '<br><small style="color:var(--muted)">' + esc(s.latest) + '</small></td><td style="white-space:nowrap">' + esc(s.updatedLabel) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" style="color:var(--muted)">No shipments match “' + esc(q) + '”.</td></tr>') + '</tbody>';
  }
  search.addEventListener('input', table);

  /* ---------- state line + reset ---------- */
  function state() {
    var n = DB.list().length, c = DB.changedCount();
    $('#dbState').textContent = DB.live ? n + ' shipments in the Novus shipment database' : n + ' shipments in this demo database · ' + (c ? c + ' changed in this browser' : 'original sample data');
  }
  var armed = null, rb = $('#resetDb');
  if (DB.live) rb.style.display = 'none';   // live data can't be reset from a page
  rb.addEventListener('click', function () {
    if (!armed) {
      rb.textContent = 'Click again to reset'; rb.classList.add('armed');
      armed = setTimeout(function () { armed = null; rb.textContent = 'Reset demo data'; rb.classList.remove('armed'); }, 4000);
      return;
    }
    clearTimeout(armed); armed = null; rb.textContent = 'Reset demo data'; rb.classList.remove('armed');
    DB.reset(); $('#done').hidden = true; $('#preview').hidden = true; pending = null;
    msg($('#topMsg'), 'Demo data reset to the original sample shipments.', 'ok');
  });

  /* ---------- upload API panel ---------- */
  var API_BODY = {
    shipments: [{
      tracking_no: 'NVF-24130',
      status: 'Arrived',
      event: { date: '2026-11-28T14:30', title: 'Arrived at Port of Cebu', note: 'Discharged, closed van delivery being booked' }
    }]
  };
  $('#apiReq').textContent = 'POST https://<live-domain>/api/shipments\nAuthorization: Bearer <NOVUS_API_KEY>\nContent-Type: application/json\n\n' + JSON.stringify(API_BODY, null, 2);
  $('#apiRes').textContent = JSON.stringify({ ok: true, shipments_updated: 1, new_shipments: 0, new_events: 1, errors: [] }, null, 2);
  $('#apiTest').addEventListener('click', function () {
    if (DB.live) {   // live: only check the sample request, never write it into real data
      var chk = DB.importJSON(API_BODY, true);
      $('#apiRes').textContent = 'Checked only (nothing saved)\n\n' + JSON.stringify({ ok: chk.errors === 0, would_update: chk.updated, would_create: chk.created, errors: chk.rows.filter(function (x) { return x.errors.length; }).map(function (x) { return { tracking_no: x.no, problems: x.errors }; }) }, null, 2);
      msg($('#apiMsg'), 'This only checks the format. Novus’s system sends real updates with an API key from an admin (Staff accounts page).', 'ok');
      return;
    }
    DB.importJSON(API_BODY).then(function (r) {
      $('#apiRes').textContent = '200 OK  (simulated in this browser)\n\n' + JSON.stringify({ ok: r.errors === 0, shipments_updated: r.updated, new_shipments: r.created, new_events: r.events, errors: r.rows.filter(function (x) { return x.errors.length; }).map(function (x) { return { tracking_no: x.no, problems: x.errors }; }) }, null, 2);
      msg($('#apiMsg'), r.events ? 'Test sent: NVF-24130 now shows “Arrived” on Track, Novus AI and the dashboard.' : 'Sent again: nothing changed, because the API is idempotent.', 'ok');
    });
  });

  /* ---------- go ---------- */
  function renderAll() { fillQuick(); table(); state(); }
  DB.ready().then(function () { renderAll(); suggestStatus(); resetQuickDate(); DB.onChange(renderAll); });
})();
