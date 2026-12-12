/* Staff page rates.html: sales and account executives look up NOVUS's rates and build a quick estimate.
   Management also sees buying rates and margins. Data: window.NovusRates (js/rates-data.js). */
(function () {
  'use strict';
  var R = window.NovusRates;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v, cur) { var n = Math.round((+v || 0) * (cur === 'USD' ? 100 : 1)) / (cur === 'USD' ? 100 : 1); return (cur === 'USD' ? 'USD ' : '₱') + n.toLocaleString('en-PH', { minimumFractionDigits: cur === 'USD' ? 2 : 0, maximumFractionDigits: cur === 'USD' ? 2 : 0 }); }
  var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dlabel(iso) { if (!iso) return '—'; var p = iso.split('-'); return MN[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function badge(st, to) { return st === 'expired' ? '<span class="pill bad">Expired ' + esc(dlabel(to)) + '</span>' : st === 'soon' ? '<span class="pill warn">Ends ' + esc(dlabel(to)) + '</span>' : st === 'future' ? '<span class="pill sim">Not yet valid</span>' : '<span class="pill ok">Valid to ' + esc(dlabel(to)) + '</span>'; }

  var ROLE_KEY = 'novus.rates.role', mode = 'Sea FCL';
  function role() { try { return sessionStorage.getItem(ROLE_KEY) || 'sales'; } catch (e) { return 'sales'; } }
  function mgmt() { return role() === 'management'; }

  /* ---------- search form ---------- */
  function opts(sel, list, keep) { var cur = keep ? sel.value : ''; sel.innerHTML = list.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join(''); if (cur && list.indexOf(cur) > -1) sel.value = cur; }
  function fillPlaces() {
    var o = $('#rOrigin'), d = $('#rDest');
    opts(o, R.places(mode, 'origin'), true);
    opts(d, R.places(mode, 'destination', o.value), true);
    var isSea = mode === 'Sea FCL' || mode === 'Sea LCL' || mode === 'Air';
    $('#fEquip').hidden = mode !== 'Sea FCL';
    $('#fQty').hidden = mode === 'Air';
    $('#fWeight').hidden = mode !== 'Air';
    $('#qtyLabel').textContent = mode === 'Sea LCL' ? 'Volume (CBM)' : mode === 'Trucking' ? 'Trips' : mode === 'Brokerage' ? 'Entries' : 'Containers';
    $('#addons').hidden = !isSea;
    if (mode === 'Trucking') { opts($('#rEquipT'), unitsFor('Trucking')); }
    $('#fEquipT').hidden = mode !== 'Trucking';
  }
  function unitsFor(m) { var set = {}; R.all().forEach(function (r) { if (r.mode === m && R.status(r) !== 'expired') set[r.unit] = 1; }); return Object.keys(set); }
  function query() {
    return { mode: mode, origin: $('#rOrigin').value, destination: $('#rDest').value, equipment: $('#rEquip').value, qty: $('#rQty').value, weight: $('#rWeight').value,
      local: $('#aLocal').checked, brokerage: $('#aBroker').checked, truckArea: $('#aTruck').value, truckType: $('#aTruckType').value, unit: $('#rEquipT').value };
  }
  function search() {
    var q = query(), list;
    if (mode === 'Trucking' || mode === 'Brokerage') {
      // trucking / brokerage: one option per matching rate line
      list = [];
      R.all().filter(function (r) { return r.mode === mode && r.origin === q.origin && r.destination === q.destination && (mode !== 'Trucking' || r.unit === q.unit) && (R.status(r) === 'ok' || R.status(r) === 'soon'); }).forEach(function (r) {
        var n = Math.max(1, Math.round(+q.qty || 1)), amt = r.sell * n, buy = r.buy * n;
        list.push({ carrier: r.carrier, transit: '', lines: [{ label: r.unit, qty: n, rate: r.sell, buyRate: r.buy, amount: amt, buy: buy, currency: r.currency, status: R.status(r), valid_to: r.valid_to, notes: r.notes }], total_php: amt, buy_php: buy, margin_php: amt - buy, margin_pct: (amt - buy) / amt * 100, usd: 0, valid_to: r.valid_to, warn: R.status(r) === 'soon', origin: r.origin, destination: r.destination });
      });
    } else list = R.quote(q);
    render(q, list);
  }
  function render(q, list) {
    var box = $('#results'), M = mgmt();
    if (!list.length) { box.innerHTML = '<div class="card empty-state"><h2 style="font-size:18px">No valid rate for this route yet</h2><p>Check the spelling, try another carrier or equipment, or ask the pricing team to upload a rate. Expired rates are never used.</p></div>'; return; }
    var what = mode === 'Sea FCL' ? (Math.max(1, +q.qty || 1) + ' × ' + q.equipment) : mode === 'Sea LCL' ? ((+q.qty || 1) + ' CBM') : mode === 'Air' ? ((+q.weight || 0) + ' kg') : '';
    box.innerHTML = '<p class="rt-sum"><b>' + list.length + ' option' + (list.length === 1 ? '' : 's') + '</b> for ' + esc(mode) + ' · ' + esc(q.origin) + ' → ' + esc(q.destination) + (what ? ' · ' + esc(what) : '') + ' · cheapest first · USD at ₱' + R.fx().toFixed(2) + '</p>' +
      list.map(function (o, i) {
        return '<article class="card rt-opt' + (i === 0 ? ' best' : '') + '">' +
          '<div class="rt-oh"><div><small>' + (i === 0 ? 'Lowest total' : 'Option ' + (i + 1)) + '</small><h3>' + esc(o.carrier) + '</h3><p>' + (o.transit ? esc(o.transit) + ' days transit · ' : '') + 'Rate valid to ' + esc(dlabel(o.valid_to)) + (o.warn ? ' <span class="pill warn">ends soon</span>' : '') + '</p></div>' +
          '<div class="rt-tot"><small>Estimated total</small><b>' + money(o.total_php, 'PHP') + '</b>' + (o.usd ? '<span>incl. ' + money(o.usd, 'USD') + '</span>' : '') + (M ? '<em>Margin ' + money(o.margin_php, 'PHP') + ' · ' + o.margin_pct.toFixed(1) + '%</em>' : '') + '</div></div>' +
          '<div class="tbl-wrap"><table class="tbl rt-tbl"><thead><tr><th>Charge</th><th>Qty</th><th>Rate</th>' + (M ? '<th>Buy</th>' : '') + '<th style="text-align:right">Amount</th></tr></thead><tbody>' +
          o.lines.map(function (l) { return '<tr><td>' + esc(l.label) + (l.notes ? '<small class="rt-n">' + esc(l.notes) + '</small>' : '') + '</td><td>' + esc(Math.round(l.qty * 100) / 100) + '</td><td class="mono">' + money(l.rate, l.currency) + '</td>' + (M ? '<td class="mono rt-buy">' + money(l.buyRate, l.currency) + '</td>' : '') + '<td class="mono" style="text-align:right">' + money(l.amount, l.currency) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' +
          '<div class="rt-act"><button class="btn sm ghost" type="button" data-copy="' + i + '">Copy for email</button><span class="form-msg" role="status"></span></div></article>';
      }).join('') +
      '<p class="rt-foot">Estimate only. Duties, taxes, storage and charges billed at cost are not included. ' + (M ? 'Buying rates and margins are visible to management only.' : 'Selling rates only.') + '</p>';
    $$('[data-copy]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var o = list[+b.dataset.copy], t = 'NOVUS rate estimate · ' + mode + ' · ' + o.origin + ' to ' + o.destination + (what ? ' · ' + what : '') + '\n' +
          o.lines.map(function (l) { return '- ' + l.label + ': ' + money(l.amount, l.currency); }).join('\n') + '\nEstimated total: ' + money(o.total_php, 'PHP') + ' (USD at PHP ' + R.fx().toFixed(2) + ')\nValid until ' + dlabel(o.valid_to) + '. Duties, taxes and charges at cost not included.';
        var m = b.nextElementSibling;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { m.textContent = 'Copied. Paste it into your email.'; m.className = 'form-msg ok'; }).catch(function () { m.textContent = 'Copy is blocked by this browser.'; m.className = 'form-msg bad'; });
      });
    });
  }

  /* ---------- all rates table ---------- */
  function table() {
    var M = mgmt(), f = $('#tFilter').value.trim().toLowerCase(), fm = $('#tMode').value, ex = $('#tExpired').checked;
    var list = R.all().filter(function (r) {
      if (fm && r.mode !== fm) return false;
      if (!ex && R.status(r) === 'expired') return false;
      return !f || [r.mode, r.origin, r.destination, r.carrier, r.unit].join(' ').toLowerCase().indexOf(f) > -1;
    });
    var soon = R.all().filter(function (r) { return R.status(r) === 'soon'; }).length, expired = R.all().filter(function (r) { return R.status(r) === 'expired'; }).length;
    $('#tSum').innerHTML = '<span class="pill sim">' + R.all().length + ' rate lines</span> <span class="pill warn">' + soon + ' end within 14 days</span> <span class="pill bad">' + expired + ' expired (hidden from search)</span>';
    $('#tBody').innerHTML = list.slice(0, 300).map(function (r) {
      var mg = r.sell ? (r.sell - r.buy) / r.sell * 100 : 0;
      return '<tr><td>' + esc(r.mode) + '</td><td>' + esc(r.origin) + ' → ' + esc(r.destination) + '</td><td>' + esc(r.carrier) + '</td><td>' + esc(r.unit) + (r.weight_from != null ? ' <small>(' + r.weight_from + (r.weight_to >= 99999 ? '+' : '–' + r.weight_to) + ' kg)</small>' : '') + '</td><td class="mono">' + money(r.sell, r.currency) + '</td>' + (M ? '<td class="mono rt-buy">' + money(r.buy, r.currency) + '</td><td class="mono">' + mg.toFixed(0) + '%</td>' : '') + '<td>' + badge(R.status(r), r.valid_to) + '</td></tr>';
    }).join('') || '<tr><td colspan="8" style="color:var(--muted)">No rates match.</td></tr>';
    $('#tHead').innerHTML = '<tr><th>Mode</th><th>Route</th><th>Carrier</th><th>Unit</th><th>Selling</th>' + (M ? '<th>Buying</th><th>Margin</th>' : '') + '<th>Validity</th></tr>';
  }

  /* ---------- upload ---------- */
  var pending = null;
  function readFile(file) {
    if (!file) return;
    var ext = (file.name.split('.').pop() || '').toLowerCase(), m = $('#uMsg');
    if (['xlsx', 'xls', 'csv'].indexOf(ext) < 0) { m.textContent = 'Please choose an .xlsx or .csv file.'; m.className = 'form-msg bad'; return; }
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var X = window.XLSX, wb = ext === 'csv' ? X.read(fr.result, { type: 'string', raw: true }) : X.read(new Uint8Array(fr.result), { type: 'array' });
        var rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
        pending = R.check(rows);
        $('#uPrev').hidden = false;
        $('#uSum').innerHTML = '<span class="pill acc">' + pending.added + ' new</span> <span class="pill acc">' + pending.updated + ' updated</span>' + (pending.errors ? ' <span class="pill bad">' + pending.errors + ' with problems (skipped)</span>' : '');
        $('#uRows').innerHTML = pending.rows.slice(0, 60).map(function (r) { return '<tr><td>' + r.n + '</td><td>' + esc(r.label) + '</td><td>' + (r.errors.length ? '<span class="pill bad">' + esc(r.errors.join('; ')) + '</span>' : '<span class="pill ok">' + esc(r.action) + '</span>') + '</td></tr>'; }).join('');
        $('#uSave').disabled = !pending.valid.length;
        m.textContent = 'Read ' + file.name + '. Check the preview, then save.'; m.className = 'form-msg ok';
      } catch (e) { m.textContent = 'That file could not be read as a spreadsheet.'; m.className = 'form-msg bad'; }
    };
    if (ext === 'csv') fr.readAsText(file); else fr.readAsArrayBuffer(file);
  }

  function setRole(r) {
    try { sessionStorage.setItem(ROLE_KEY, r); } catch (e) { }
    $$('#roleSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.role === r); });
    $('#mgmtOnly').hidden = r !== 'management';
    table(); if ($('#results').innerHTML) search();
  }

  R.ready().then(function () {
    $$('#modeSeg button').forEach(function (b) { b.addEventListener('click', function () { mode = b.dataset.mode; $$('#modeSeg button').forEach(function (x) { x.classList.toggle('on', x === b); }); fillPlaces(); search(); }); });
    $('#rOrigin').addEventListener('change', function () { opts($('#rDest'), R.places(mode, 'destination', $('#rOrigin').value), true); });
    $('#rform').addEventListener('submit', function (e) { e.preventDefault(); search(); });
    opts($('#aTruck'), [''].concat(R.places('Trucking', 'destination')));
    $('#aTruck').options[0].textContent = 'No trucking'; $('#aTruck').options[0].value = '';
    opts($('#aTruckType'), unitsFor('Trucking'));
    $$('#roleSeg button').forEach(function (b) { b.addEventListener('click', function () { setRole(b.dataset.role); }); });
    ['#tFilter', '#tMode', '#tExpired'].forEach(function (id) { $(id).addEventListener('input', table); $(id).addEventListener('change', table); });
    opts($('#tMode'), [''].concat(R.MODES)); $('#tMode').options[0].textContent = 'All modes'; $('#tMode').options[0].value = '';
    $('#uFile').addEventListener('change', function () { readFile($('#uFile').files[0]); $('#uFile').value = ''; });
    $('#uSave').addEventListener('click', function () { if (!pending) return; R.apply(pending); $('#uMsg').textContent = 'Saved: ' + pending.added + ' new, ' + pending.updated + ' updated. Search uses them right away.'; $('#uMsg').className = 'form-msg ok'; pending = null; $('#uPrev').hidden = true; });
    $('#uTpl').addEventListener('click', function () {
      var X = window.XLSX, rows = R.all().slice(0, 6).map(function (r) { var o = {}; R.FIELDS.forEach(function (f) { o[f] = r[f] == null ? '' : r[f]; }); return o; });
      var ws = X.utils.json_to_sheet(rows, { header: R.FIELDS }), wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Rates');
      X.writeFile(wb, 'novus-rate-sheet-template.xlsx');
    });
    $('#fxIn').value = R.fx().toFixed(2);
    $('#fxSave').addEventListener('click', function () { var ok = R.setFx($('#fxIn').value); $('#fxMsg').textContent = ok ? 'Saved.' : 'Use a number like 58.00'; $('#fxMsg').className = 'form-msg ' + (ok ? 'ok' : 'bad'); if (ok) search(); });
    $('#rReset').addEventListener('click', function () { if (window.confirm('Put the sample rates back? Rates uploaded in this browser will be removed.')) R.reset(); });
    R.onChange(function () { fillPlaces(); table(); });
    var p = new URLSearchParams(location.search);
    if (p.get('mode') && R.MODES.indexOf(p.get('mode')) > -1) { mode = p.get('mode'); $$('#modeSeg button').forEach(function (x) { x.classList.toggle('on', x.dataset.mode === mode); }); }
    fillPlaces();
    if (!p.get('from') && R.places(mode, 'origin').indexOf('Shanghai, China') > -1) { $('#rOrigin').value = 'Shanghai, China'; opts($('#rDest'), R.places(mode, 'destination', 'Shanghai, China'), true); }
    if (p.get('from')) $('#rOrigin').value = p.get('from');
    if (p.get('to')) $('#rDest').value = p.get('to');
    setRole(role());
    search();
  });
})();
