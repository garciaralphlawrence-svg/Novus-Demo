/* =====================================================================
   NOVUS · RATE DATABASE  (window.NovusRates)
   ---------------------------------------------------------------------
   One place where sales and account executives look up NOVUS's rates.
   STAFF ONLY: rates are never shown on the public website.

   Each rate is one line of a rate sheet:
     mode (Sea FCL, Sea LCL, Air, Trucking, Brokerage, Local charges),
     direction, origin, destination, carrier, unit, buy, sell, currency,
     valid_from, valid_to, transit_days, notes, [weight_from, weight_to]

   DEMO: sample sheet in data/rates.json + uploads kept in this browser.
   LIVE: rates live in the server database; BUYING rates and margins are
   sent only to management accounts (sales never receive them at all).
   ===================================================================== */
(function (root) {
  'use strict';
  var SEED_URL = 'data/rates.json?v=1', KEY = 'novus.rates.v1';
  var FIELDS = ['mode', 'direction', 'origin', 'destination', 'carrier', 'unit', 'buy', 'sell', 'currency', 'valid_from', 'valid_to', 'transit_days', 'weight_from', 'weight_to', 'notes'];
  var MODES = ['Sea FCL', 'Sea LCL', 'Air', 'Trucking', 'Brokerage', 'Local charges'];
  var seed = { rates: [], fx_usd_php: 58 }, local = null, rates = [], fx = 58, readyP = null, listeners = [];

  function s(v) { return v == null ? '' : String(v).trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function days(a, b) { var A = a.split('-'), B = b.split('-'); return Math.round((new Date(+B[0], B[1] - 1, +B[2]) - new Date(+A[0], A[1] - 1, +A[2])) / 864e5); }
  function rkey(r) { return [r.mode, r.direction, r.origin, r.destination, r.carrier, r.unit, r.weight_from == null ? '' : r.weight_from].map(function (x) { return s(x).toLowerCase(); }).join('|'); }
  function load() { try { local = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { local = null; } }
  function rebuild() { rates = local && local.rates ? local.rates : seed.rates; fx = local && local.fx ? local.fx : seed.fx_usd_php || 58; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(local)); } catch (e) { } rebuild(); listeners.forEach(function (f) { try { f(); } catch (e) { } }); }

  /* validity: ok | soon (14 days or less) | expired | future */
  function status(r) {
    var t = today();
    if (r.valid_to && r.valid_to < t) return 'expired';
    if (r.valid_from && r.valid_from > t) return 'future';
    if (r.valid_to && days(t, r.valid_to) <= 14) return 'soon';
    return 'ok';
  }
  function usable(r) { var st = status(r); return st === 'ok' || st === 'soon'; }
  function php(amount, cur) { return cur === 'USD' ? amount * fx : amount; }

  function find(q) { return rates.filter(function (r) { return usable(r) && Object.keys(q).every(function (k) { return q[k] == null || s(r[k]) === s(q[k]); }); }); }
  function pick(list, pred) { return list.filter(pred)[0] || null; }
  function line(r, qty, label, minAmt) {
    var amt = r.sell * qty, buyAmt = r.buy * qty;
    if (minAmt && amt < minAmt) { buyAmt = buyAmt * (minAmt / amt); amt = minAmt; }
    return { label: label || r.unit, unit: r.unit, qty: qty, rate: r.sell, buyRate: r.buy, amount: amt, buy: buyAmt, currency: r.currency, rate_id: r.id, status: status(r), valid_to: r.valid_to, notes: r.notes || '' };
  }

  /* Build quote options, one per carrier, cheapest first.
     q = { mode, origin, destination, equipment, qty, weight, local, brokerage, truckArea, truckType } */
  function quote(q) {
    var mode = q.mode, out = [];
    var freight = find({ mode: mode, origin: q.origin, destination: q.destination });
    if (mode === 'Sea FCL') freight = freight.filter(function (r) { return r.unit === q.equipment; });
    if (mode === 'Air') { var w = +q.weight || 0; freight = freight.filter(function (r) { return w >= +r.weight_from && w < +r.weight_to; }); }
    var byCarrier = {};
    freight.forEach(function (r) { (byCarrier[r.carrier] = byCarrier[r.carrier] || []).push(r); });
    Object.keys(byCarrier).forEach(function (c) {
      var r = byCarrier[c][0], lines = [], n = Math.max(1, Math.round(+q.qty || 1));
      if (mode === 'Sea FCL') lines.push(line(r, n, 'Ocean freight · ' + r.unit));
      else if (mode === 'Sea LCL') lines.push(line(r, Math.max(1, +q.qty || 1), 'Ocean freight · per CBM (min 1)'));
      else if (mode === 'Air') lines.push(line(r, +q.weight || 0, 'Air freight · ' + r.weight_from + (r.weight_to >= 99999 ? '+ kg' : '–' + r.weight_to + ' kg'), 75));
      else lines.push(line(r, n, r.unit));
      var dirImport = r.direction === 'Import';
      if (q.local && dirImport && (mode === 'Sea FCL' || mode === 'Sea LCL' || mode === 'Air')) {
        var lc = find({ mode: 'Local charges', destination: r.destination });
        var eq = q.equipment;
        if (mode === 'Sea FCL') {
          [['THC per ' + eq, n], ['Arrastre per ' + eq + ' (estimate)', n], ['Container cleaning per container', n], ['Documentation fee per B/L', 1]].forEach(function (x) {
            var hit = pick(lc, function (y) { return y.unit === x[0]; }); if (hit) lines.push(line(hit, x[1]));
          });
        } else if (mode === 'Sea LCL') {
          [['LCL handling per CBM', Math.max(1, +q.qty || 1)], ['Documentation fee per B/L', 1]].forEach(function (x) {
            var hit = pick(lc, function (y) { return y.unit === x[0]; }); if (hit) lines.push(line(hit, x[1]));
          });
        } else {
          var ah = pick(lc, function (y) { return /^Air handling/.test(y.unit); }); if (ah) lines.push(line(ah, +q.weight || 0, ah.unit, 1500));
        }
      }
      if (q.brokerage && (mode === 'Sea FCL' || mode === 'Sea LCL' || mode === 'Air')) {
        var br = pick(find({ mode: 'Brokerage', direction: r.direction }), function (y) { return /formal entry|export declaration/.test(y.unit) && !/informal/.test(y.unit); });
        if (br) lines.push(line(br, 1));
      }
      if (q.truckArea && q.truckType && (mode === 'Sea FCL' || mode === 'Sea LCL' || mode === 'Air')) {
        var tr = pick(find({ mode: 'Trucking', destination: q.truckArea }), function (y) { return y.unit === q.truckType; });
        if (tr) lines.push(line(tr, mode === 'Sea FCL' ? n : 1, 'Trucking to ' + q.truckArea + ' · ' + tr.unit));
      }
      var tot = 0, buy = 0, usd = 0;
      lines.forEach(function (l) { tot += php(l.amount, l.currency); buy += php(l.buy, l.currency); if (l.currency === 'USD') usd += l.amount; });
      var soonest = lines.reduce(function (m, l) { return !m || (l.valid_to && l.valid_to < m) ? l.valid_to : m; }, '');
      out.push({ carrier: c, transit: r.transit_days, direction: r.direction, origin: r.origin, destination: r.destination, lines: lines, total_php: tot, buy_php: buy, margin_php: tot - buy, margin_pct: tot ? (tot - buy) / tot * 100 : 0, usd: usd, valid_to: soonest, warn: lines.some(function (l) { return l.status === 'soon'; }) });
    });
    return out.sort(function (a, b) { return a.total_php - b.total_php; });
  }

  /* places offered in the search boxes (from valid rates only) */
  function places(mode, which, origin) {
    var set = {};
    rates.forEach(function (r) { if (r.mode === mode && usable(r) && (!origin || which === 'origin' || r.origin === origin)) set[r[which]] = 1; });
    return Object.keys(set).sort();
  }

  /* ---------- Excel / CSV upload: check, then save (adds new lines, updates matching ones) ---------- */
  var MODE_ALIAS = { 'fcl': 'Sea FCL', 'sea fcl': 'Sea FCL', 'lcl': 'Sea LCL', 'sea lcl': 'Sea LCL', 'air': 'Air', 'air freight': 'Air', 'trucking': 'Trucking', 'truck': 'Trucking', 'brokerage': 'Brokerage', 'customs': 'Brokerage', 'local': 'Local charges', 'local charges': 'Local charges' };
  function normDate(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' && root.XLSX && root.XLSX.SSF) { var p = root.XLSX.SSF.parse_date_code(v); return p ? p.y + '-' + pad(p.m) + '-' + pad(p.d) : null; }
    var t = s(v), m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return m[3] + '-' + pad(+m[1]) + '-' + pad(+m[2]);
    return null;
  }
  function check(rowsIn) {
    var res = { rows: [], valid: [], errors: 0, added: 0, updated: 0 }, have = {};
    rates.forEach(function (r) { have[rkey(r)] = r; });
    (rowsIn || []).forEach(function (raw, i) {
      var row = {}; Object.keys(raw).forEach(function (k) { row[s(k).toLowerCase().replace(/\s+/g, '_')] = raw[k]; });
      if (FIELDS.every(function (f) { return s(row[f]) === ''; })) return;
      var errs = [], r = {};
      r.mode = MODE_ALIAS[s(row.mode).toLowerCase()] || (MODES.indexOf(s(row.mode)) > -1 ? s(row.mode) : '');
      if (!r.mode) errs.push('Unknown mode “' + s(row.mode) + '”');
      ['direction', 'origin', 'destination', 'carrier', 'unit', 'notes'].forEach(function (f) { r[f] = s(row[f]); });
      if (!r.origin || !r.destination) errs.push('Origin and destination are needed');
      if (!r.unit) errs.push('Unit is needed (e.g. 20GP, 40HC, per CBM, per kg)');
      r.currency = (s(row.currency) || 'PHP').toUpperCase(); if (['PHP', 'USD'].indexOf(r.currency) < 0) errs.push('Currency must be PHP or USD');
      r.sell = +s(row.sell).replace(/,/g, ''); r.buy = +s(row.buy).replace(/,/g, '') || 0;
      if (!(r.sell > 0)) errs.push('Selling rate must be a number above 0');
      if (r.buy > r.sell) errs.push('Buying rate is higher than the selling rate');
      r.valid_from = normDate(row.valid_from); r.valid_to = normDate(row.valid_to);
      if (r.valid_from === null || r.valid_to === null) errs.push('Dates must be YYYY-MM-DD');
      else if (!r.valid_to) errs.push('valid_to is needed so old rates hide on their own');
      r.transit_days = s(row.transit_days);
      if (s(row.weight_from) !== '') { r.weight_from = +row.weight_from; r.weight_to = s(row.weight_to) === '' ? 99999 : +row.weight_to; }
      var out = { n: i + 2, label: [r.mode, r.origin + ' → ' + r.destination, r.carrier, r.unit].join(' · '), errors: errs };
      if (!errs.length) { var old = have[rkey(r)]; out.action = old ? 'Update' : 'New'; if (old) { r.id = old.id; res.updated++; } else res.added++; res.valid.push(r); }
      else res.errors++;
      res.rows.push(out);
    });
    return res;
  }
  function apply(res) {
    var list = rates.slice(), idx = {}, n = list.length;
    list.forEach(function (r, i) { idx[rkey(r)] = i; });
    res.valid.forEach(function (r) { var k = rkey(r); if (idx[k] != null) list[idx[k]] = Object.assign({}, list[idx[k]], r); else { r.id = 'U' + (++n); list.push(r); idx[k] = list.length - 1; } });
    var hist = (local && local.history) || [];
    hist.unshift({ at: new Date().toISOString(), added: res.added, updated: res.updated });
    local = { rates: list, fx: fx, history: hist.slice(0, 10) }; save();
  }

  root.NovusRates = {
    FIELDS: FIELDS, MODES: MODES,
    ready: function () {
      if (readyP) return readyP;
      load();
      readyP = fetch(SEED_URL, { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) { seed = j; rebuild(); }).catch(function () { rebuild(); });
      return readyP;
    },
    all: function () { return rates.slice(); },
    status: status, quote: quote, places: places, check: check, apply: apply,
    fx: function () { return fx; },
    setFx: function (v) { v = +v; if (!(v > 20 && v < 200)) return false; local = local || { rates: null, history: [] }; local.fx = v; save(); return true; },
    history: function () { return (local && local.history) || []; },
    reset: function () { local = null; try { localStorage.removeItem(KEY); } catch (e) { } rebuild(); listeners.forEach(function (f) { f(); }); },
    onChange: function (fn) { listeners.push(fn); }
  };
  try { root.addEventListener('storage', function (e) { if (e.key === KEY) { load(); rebuild(); listeners.forEach(function (f) { f(); }); } }); } catch (e) { }
})(window);
