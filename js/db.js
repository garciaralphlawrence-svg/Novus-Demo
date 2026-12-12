/* =====================================================================
   NOVUS · SHIPMENT DATABASE  (window.ShipmentDB)
   ---------------------------------------------------------------------
   The ONE door to shipment data. The Track page, Novus AI and the
   dashboard only read shipments through this file, and the Shipment
   updates page (updates.html) only writes through it.

   Interface (same in the demo and in production):
     ShipmentDB.ready()            -> Promise, resolves when data is loaded
     ShipmentDB.get(no)            -> one shipment (view shape) or null
     ShipmentDB.find(text)         -> look up by tracking no., HBL/HAWB or container/AWB
     ShipmentDB.list()             -> all shipments (view shape)
     ShipmentDB.upsert(rows)       -> apply rows from Excel/CSV/API; returns a summary
     ShipmentDB.check(rows)        -> same as upsert but only validates (preview)
     ShipmentDB.addEvent(no, ev)   -> add one timeline step
     ShipmentDB.importJSON(body)   -> the upload-API body {shipments:[...]} -> upsert
     ShipmentDB.reset()            -> demo only: back to the sample seed
     ShipmentDB.onChange(fn)       -> called after any change (also from other tabs)
     ShipmentDB.refresh()          -> live only: fetch the newest data from the API
     ShipmentDB.matchClient(n, r)  -> ONE shipment only if client name AND reference no. both match
     ShipmentDB.forClient(names)   -> every shipment of one client company (Key Client app)
     ShipmentDB.fromExport(rows)   -> rows of NOVUS's own shipment-register export -> upload rows

   DEMO backend: sample seed from data/shipments.json, plus staff changes
   kept in this browser (localStorage), layered over the seed.
   ===================================================================== */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------
     PRODUCTION SWITCH
     js/config.js sets window.NOVUS_LIVE. On GitHub Pages it is false (demo:
     data/shipments.json + this browser's localStorage). On the live site the
     Cloudflare Worker serves config.js with NOVUS_LIVE = true, and every call
     goes to the Worker's API on the SAME address (so the sign-in cookie works
     and no extra CSP entry is needed).
       - Staff pages load all shipments (the server checks the person's role).
       - Public pages never get the full list: tracking asks the server for ONE
         shipment at a time (/api/track), with the customer name partly hidden.
     ------------------------------------------------------------------ */
  var LIVE = !!root.NOVUS_LIVE;
  var API_BASE = '';
  var IS_SERVER = typeof window === 'undefined';
  var TZ_SHIFT = IS_SERVER ? 8 * 3600e3 : 0;   // the server runs on UTC; shipment times are Philippine time
  var STAFF_DATA_PAGES = ['dashboard', 'updates', 'boardroom'];
  function onStaffPage() {
    try { var f = (location.pathname.split('/').pop() || '').replace(/\.html$/, ''); return STAFF_DATA_PAGES.indexOf(f) > -1; } catch (e) { return false; }
  }

  var SEED_URL = 'data/shipments.json?v=6';
  var KEY = 'novus.shipdb.v1';
  var STATUSES = ['Booked', 'In transit', 'Arrived', 'Customs', 'On hold', 'Released', 'Delivered'];
  var STAGES = ['Booked', 'In transit', 'Arrived', 'Customs', 'Released', 'Delivered'];
  var ORDER = { 'Booked': 0, 'In transit': 1, 'Arrived': 2, 'Customs': 3, 'On hold': 3, 'Released': 4, 'Delivered': 5 };
  var STAGE_KEY = ['booked', 'transit', 'arrived', 'customs', 'released', 'delivered'];
  var DEFAULT_TITLE = { 'Booked': 'Booking confirmed', 'In transit': 'Departed origin', 'Arrived': 'Arrived at the port of discharge', 'Customs': 'Customs entry in progress', 'On hold': 'Entry on hold', 'Released': 'Released for delivery', 'Delivered': 'Delivered to consignee' };
  var STATUS_ALIAS = {
    'booked': 'Booked', 'booking': 'Booked', 'booking confirmed': 'Booked', 'confirmed': 'Booked',
    'in transit': 'In transit', 'intransit': 'In transit', 'transit': 'In transit', 'departed': 'In transit', 'sailed': 'In transit', 'loaded': 'In transit', 'on board': 'In transit', 'shipped': 'In transit',
    'arrived': 'Arrived', 'arrival': 'Arrived', 'discharged': 'Arrived', 'landed': 'Arrived',
    'customs': 'Customs', 'in customs': 'Customs', 'lodged': 'Customs', 'assessment': 'Customs', 'for assessment': 'Customs', 'under customs': 'Customs', 'clearance': 'Customs',
    'on hold': 'On hold', 'onhold': 'On hold', 'hold': 'On hold', 'held': 'On hold',
    'released': 'Released', 'release': 'Released', 'cleared': 'Released', 'gate pass': 'Released', 'out for delivery': 'Released', 'dispatched': 'Released',
    'delivered': 'Delivered', 'pod': 'Delivered', 'completed': 'Delivered', 'done': 'Delivered'
  };
  var SERVICES = { nvocc: 'nvocc', international: 'international', domestic: 'domestic', customs: 'customs', trucking: 'trucking' };
  var FIELDS = ['tracking_no', 'hbl_no', 'container_no', 'mode', 'service', 'direction', 'origin', 'destination', 'consignee', 'client', 'customer', 'shipper', 'carrier', 'vessel_flight', 'etd', 'eta', 'status', 'event_date', 'event_title', 'event_note', 'boc_lane', 'free_time_ends', 'delay_by', 'delay_reason'];
  var HEADER_ALIAS = {
    'tracking': 'tracking_no', 'tracking_number': 'tracking_no', 'tracking_no.': 'tracking_no', 'trackingno': 'tracking_no', 'job_no': 'tracking_no', 'shipment_no': 'tracking_no',
    'client_name': 'client', 'company': 'client', 'shipping_line': 'carrier', 'airline': 'carrier', 'vessel/voyage': 'vessel_flight', 'loading_port': 'origin', 'place_of_discharge': 'destination',
    'hbl': 'hbl_no', 'hbl_number': 'hbl_no', 'hawb': 'hbl_no', 'house_bl': 'hbl_no',
    'container': 'container_no', 'container_number': 'container_no', 'awb': 'container_no', 'awb_no': 'container_no',
    'vessel': 'vessel_flight', 'flight': 'vessel_flight', 'vessel/flight': 'vessel_flight', 'vessel_or_flight': 'vessel_flight',
    'lane': 'boc_lane', 'boc': 'boc_lane', 'free_time': 'free_time_ends', 'free_time_end': 'free_time_ends',
    'delay': 'delay_by', 'delay_cause': 'delay_by', 'delayed_by': 'delay_by', 'delay_owner': 'delay_by', 'waiting_on': 'delay_by',
    'delay_note': 'delay_reason', 'delay_details': 'delay_reason', 'reason': 'delay_reason',
    'date': 'event_date', 'event': 'event_title', 'title': 'event_title', 'note': 'event_note', 'notes': 'event_note', 'remarks': 'event_note'
  };

  /* Delays: who the shipment is waiting on. 'customer' means the customer must act (a document, a payment,
     a decision); the Track page then tells them plainly what is needed. 'none' clears the delay. */
  var DELAYS = {
    customer: 'Waiting on the customer', novus: 'Novus', boc: 'Bureau of Customs', port: 'Port or terminal',
    carrier: 'Shipping line or airline', weather: 'Weather', other: 'Other'
  };
  var DELAY_ALIAS = {
    customer: 'customer', client: 'customer', consignee: 'customer', shipper: 'customer', importer: 'customer', exporter: 'customer', 'waiting on customer': 'customer',
    novus: 'novus', internal: 'novus', us: 'novus', office: 'novus',
    boc: 'boc', customs: 'boc', 'bureau of customs': 'boc',
    port: 'port', terminal: 'port', arrastre: 'port', 'port congestion': 'port', 'port or terminal': 'port',
    carrier: 'carrier', 'shipping line': 'carrier', airline: 'carrier', vessel: 'carrier', 'shipping line or airline': 'carrier',
    weather: 'weather', typhoon: 'weather', storm: 'weather', other: 'other',
    none: '-', clear: '-', cleared: '-', resolved: '-', 'no delay': '-', no: '-'
  };
  function normDelay(v) {
    var t = s(v).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (!t) return '';
    return DELAY_ALIAS[t] || null;
  }

  var seed = [], local = { changed: {} }, cache = null, readyP = null, listeners = [];

  /* ---------------- small helpers ---------------- */
  function s(v) { return v == null ? '' : String(v).trim(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDay(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function nowStamp() { var d = new Date(Date.now() + TZ_SHIFT); return isoDay(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function today() { return isoDay(new Date(Date.now() + TZ_SHIFT)); }
  function normNo(v) {
    var t = s(v).toUpperCase().replace(/\s+/g, ' ');
    var m = t.match(/^NVF[\s-]?(\d{4,6})$/);
    return m ? 'NVF-' + m[1] : t;
  }
  function key(v) { return s(v).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function normStatus(v) {
    var t = s(v).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (!t) return '';
    return STATUS_ALIAS[t] || null;
  }
  function normLane(v) {
    var t = s(v).toLowerCase().replace(/\s*lane$/, '');
    if (!t) return '';
    return ['green', 'yellow', 'red'].indexOf(t) > -1 ? t : null;
  }
  function normService(v) {
    var t = s(v).toLowerCase();
    if (!t) return '';
    if (SERVICES[t]) return t;
    if (/nvocc|fcl|lcl|ocean/.test(t)) return 'nvocc';
    if (/custom|broker/.test(t)) return 'customs';
    if (/truck/.test(t)) return 'trucking';
    if (/domestic|local/.test(t)) return 'domestic';
    if (/international|forward|import|export/.test(t)) return 'international';
    return t;
  }
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function validDate(y, m, d) { var dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && y > 2000 && y < 2100; }
  /* Returns 'YYYY-MM-DD', 'YYYY-MM-DDTHH:MM', '' (empty) or null (invalid). */
  function normDate(v, withTime) {
    if (v == null || v === '') return '';
    var y, m, d, hh = null, mm = null, t;
    if (v instanceof Date) { if (isNaN(v)) return null; y = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate(); hh = v.getHours(); mm = v.getMinutes(); if (!hh && !mm) hh = null; }
    else if (typeof v === 'number') {
      if (!root.XLSX || !root.XLSX.SSF) return null;           // Excel serial date
      var p = root.XLSX.SSF.parse_date_code(v); if (!p) return null;
      y = p.y; m = p.m; d = p.d; if (p.H || p.M) { hh = p.H; mm = p.M; }
    } else {
      t = s(v);
      var r;
      if ((r = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/))) { y = +r[1]; m = +r[2]; d = +r[3]; if (r[4] != null) { hh = +r[4]; mm = +r[5]; } }
      else if ((r = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/))) { m = +r[1]; d = +r[2]; y = +r[3]; if (r[4] != null) { hh = +r[4]; mm = +r[5]; } }   // Excel PH/US style M/D/YYYY
      else if ((r = t.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/))) { d = +r[1]; m = MON[r[2].slice(0, 4).toLowerCase()] || MON[r[2].slice(0, 3).toLowerCase()]; y = +r[3]; }
      else if ((r = t.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/))) { m = MON[r[1].slice(0, 4).toLowerCase()] || MON[r[1].slice(0, 3).toLowerCase()]; d = +r[2]; y = +r[3]; }
      else return null;
    }
    if (!m || !validDate(y, m, d)) return null;
    if (hh != null && (hh > 23 || mm > 59)) return null;
    var out = y + '-' + pad(m) + '-' + pad(d);
    return withTime && hh != null ? out + 'T' + pad(hh) + ':' + pad(mm) : out;
  }
  function day(iso) { return s(iso).slice(0, 10); }
  function parseDay(iso) { var p = day(iso).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 864e5); }
  var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function label(iso) {
    if (!iso) return '';
    var d = parseDay(iso), out = d.getDate() + ' ' + MN[d.getMonth()];
    if (d.getFullYear() !== new Date().getFullYear()) out += ' ' + d.getFullYear();
    return out;
  }
  function stamp(iso) {
    if (!iso) return '';
    var t = s(iso).slice(11, 16), out = label(iso);
    if (t) { var h = +t.slice(0, 2), mi = t.slice(3); out += ', ' + ((h % 12) || 12) + ':' + mi + ' ' + (h < 12 ? 'AM' : 'PM'); }
    return out;
  }

  /* ---------------- storage (demo) ---------------- */
  function loadLocal() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && v.changed) local = v; } catch (e) { local = { changed: {} }; }
  }
  function saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(local)); return true; } catch (e) { return false; }
  }
  function rebuild() {
    var out = [], seen = {};
    seed.forEach(function (r) { var c = local.changed[r.tracking_no]; out.push(c || r); seen[r.tracking_no] = 1; });
    Object.keys(local.changed).forEach(function (no) { if (!seen[no]) out.push(local.changed[no]); });
    cache = out;
  }
  function raw(no) {
    no = normNo(no);
    for (var i = 0; i < cache.length; i++) if (cache[i].tracking_no === no) return cache[i];
    return null;
  }
  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) { /* listener error: ignore */ } }); }

  /* ---------------- view shape (what the pages render) ----------------
     events: [stage, dateLabel, text, state, statusLabel, isoDate]
       stage = one of the six pipeline stages; state = done | now | next   */
  function view(r) {
    if (!r) return null;
    var evs = r.events || [], lastDated = -1;
    evs.forEach(function (e, i) { if (e.date) lastDated = i; });
    var delivered = r.status === 'Delivered';
    var events = evs.map(function (e, i) {
      var st = e.date ? (i === lastDated && !delivered ? 'now' : 'done') : 'next';
      var text = [s(e.title), s(e.note)].filter(Boolean).join(' · ') || DEFAULT_TITLE[e.status] || e.status;
      return [STAGES[ORDER[e.status]] || e.status, label(e.date), text, st, e.status, e.date || ''];
    });
    var stageIdx = ORDER[r.status] != null ? ORDER[r.status] : 0, stage = STAGE_KEY[stageIdx];
    var delEv = evs.filter(function (e) { return e.status === 'Delivered' && e.date; }).pop();
    var eta;
    if (delivered) eta = 'Delivered ' + label(delEv ? delEv.date : r.updated_at);
    else if (r.eta && /^\d{4}-\d{2}-\d{2}/.test(r.eta)) eta = ({ booked: 'Departure planned, ETA ', transit: 'Arrives ', arrived: r.direction === 'Domestic' ? 'Delivery expected ' : 'Release expected ', customs: 'Release expected ', released: 'Delivery expected ' }[stage] || 'ETA ') + label(r.eta);
    else eta = r.eta || 'To be confirmed by Novus';
    var cur = events.filter(function (e) { return e[3] === 'now'; })[0] || events.filter(function (e) { return e[5]; }).pop() || null;
    var stageSince = '';
    for (var i = evs.length - 1; i >= 0; i--) { if (!evs[i].date) continue; if (ORDER[evs[i].status] === stageIdx) stageSince = evs[i].date; else if (stageSince) break; }
    return {
      no: r.tracking_no, hbl: r.hbl_no || '', container: r.container_no || '', mode: r.mode || '', service: r.service || '', direction: r.direction || '',
      origin: r.origin || '', destination: r.destination || '', consignee: r.consignee || '', client: r.client || '', customer: r.customer || '', shipper: r.shipper || '', carrier: r.carrier || '', etdDate: r.etd || '', vessel: r.vessel_flight || '',
      status: r.status, stage: stage, lane: r.boc_lane || '', hold: r.status === 'On hold', freeTimeEnds: r.free_time_ends || '',
      etaDate: r.eta || '', eta: eta, updated: r.updated_at || '', updatedLabel: stamp(r.updated_at), stageSince: stageSince,
      delay: r.delay_by && DELAYS[r.delay_by] ? { by: r.delay_by, label: DELAYS[r.delay_by], reason: r.delay_reason || '', since: r.delay_since || '', sinceLabel: label(r.delay_since), customer: r.delay_by === 'customer' } : null,
      latest: cur ? cur[2] : '', latestDate: cur ? cur[5] : '', events: events, isNew: !seedHas(r.tracking_no), edited: !!local.changed[r.tracking_no]
    };
  }
  function seedHas(no) { for (var i = 0; i < seed.length; i++) if (seed[i].tracking_no === no) return true; return false; }

  /* ---------------- core write logic (shared by Excel/CSV, quick add and the API) ---------------- */
  function applyEvent(r, ev) {
    var evs = r.events || (r.events = []);
    var dup = evs.some(function (e) { return e.date === ev.date && e.status === ev.status && s(e.title) === s(ev.title) && s(e.note) === s(ev.note); });
    if (dup) return false;                                  // idempotent: same step twice = no change
    var fill = -1;
    evs.forEach(function (e, i) { if (fill < 0 && e.status === ev.status && (!e.date || e.auto)) fill = i; });   // fill the planned step, or replace an automatic one
    var item = { date: ev.date, status: ev.status, title: s(ev.title), note: s(ev.note) };
    if (ev.auto) item.auto = 1;
    var replacedAuto = fill > -1 && !!evs[fill].auto;
    if (fill > -1) { if (!item.title && !item.note && !evs[fill].auto) item.title = evs[fill].title; evs.splice(fill, 1, item); }
    else evs.push(item);
    var dated = evs.filter(function (e) { return e.date; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var latest = dated[dated.length - 1], lo = ORDER[latest.status];
    var planned = evs.filter(function (e) { return !e.date && ORDER[e.status] > lo; });
    r.events = dated.concat(planned);
    r.status = latest.status;
    return replacedAuto ? 'replaced' : true;   // replacing an automatic step is not a new event
  }

  function mapRow(rowIn) {
    var row = {};
    Object.keys(rowIn || {}).forEach(function (k) {
      var nk = s(k).toLowerCase().replace(/\s+/g, '_');
      nk = HEADER_ALIAS[nk] || nk;
      if (FIELDS.indexOf(nk) > -1) row[nk] = rowIn[k];
    });
    return row;
  }

  /* Validate and (unless dry) apply rows. Each row is either
       - an EVENT row  (event_date filled): adds one timeline step and moves the shipment to that status, or
       - a STATE row   (event_date empty):  updates the shipment's details; a changed status also adds a step dated today.
     Empty cells never erase existing data. */
  function run(rows, dry) {
    var work = {}, res = { rows: [], errors: 0, valid: 0, updated: 0, created: 0, events: 0, unchanged: 0, touched: [] };
    function get(no) {
      if (work[no]) return work[no];
      var base = raw(no); work[no] = base ? clone(base) : null; return work[no];
    }
    var changedNos = {}, createdNos = {};
    (rows || []).forEach(function (rin, idx) {
      var row = mapRow(rin), errs = [], out = { n: idx + 2, no: '', action: '', errors: errs };
      var blank = FIELDS.every(function (f) { return s(row[f] instanceof Date ? 'x' : row[f]) === ''; });
      if (blank) return;                                    // skip empty spreadsheet lines
      var no = normNo(row.tracking_no instanceof Date ? '' : row.tracking_no);
      out.no = no;
      if (!no) errs.push('Missing tracking_no');
      else if (!/^[A-Z0-9][A-Z0-9 .\/-]{2,29}$/.test(no)) errs.push('Tracking number “' + no + '” has unusual characters');
      var status = normStatus(row.status);
      if (status === null) errs.push('Unknown status “' + s(row.status) + '” (use ' + STATUSES.join(', ') + ')');
      var lane = normLane(row.boc_lane);
      if (lane === null) errs.push('BOC lane must be green, yellow or red');
      var evDate = normDate(row.event_date, true), eta = normDate(row.eta), etd = normDate(row.etd), ft = normDate(row.free_time_ends);
      if (evDate === null) errs.push('Bad event_date “' + s(row.event_date) + '” (use YYYY-MM-DD)');
      if (eta === null) errs.push('Bad eta “' + s(row.eta) + '” (use YYYY-MM-DD)');
      if (etd === null) errs.push('Bad etd “' + s(row.etd) + '” (use YYYY-MM-DD)');
      if (ft === null) errs.push('Bad free_time_ends “' + s(row.free_time_ends) + '” (use YYYY-MM-DD)');
      var delayBy = normDelay(row.delay_by), delayReason = s(row.delay_reason);
      if (delayBy === null) errs.push('Unknown delay_by “' + s(row.delay_by) + '” (use customer, novus, boc, port, carrier, weather, other or none)');
      if (delayReason.length > 200) errs.push('delay_reason is too long (200 characters max)');
      var isEvent = !!evDate || ((s(row.event_title) || s(row.event_note)) && evDate === '');
      if (isEvent && !evDate && evDate !== null) errs.push('event_title given but event_date is empty');
      if (isEvent && evDate && !status) errs.push('An event row needs a status');
      var r = no && !errs.length ? get(no) : null, isNew = false;
      if (!errs.length && !r) {
        if (!status) errs.push('New shipment ' + no + ' needs a status');
        else if (!s(row.origin) || !s(row.destination)) errs.push('New shipment ' + no + ' needs origin and destination');
        else { isNew = true; r = work[no] = { tracking_no: no, hbl_no: '', container_no: '', mode: '', service: '', direction: '', origin: '', destination: '', consignee: '', client: '', customer: '', shipper: '', carrier: '', vessel_flight: '', etd: '', eta: '', status: status, boc_lane: '', free_time_ends: '', delay_by: '', delay_reason: '', delay_since: '', updated_at: '', events: [] }; }
      }
      if (!errs.length && delayReason && !delayBy && !r.delay_by) errs.push('delay_reason needs delay_by (who the delay is waiting on)');
      if (errs.length) { res.errors++; res.rows.push(out); return; }
      res.valid++;
      var before = JSON.stringify(r), acts = [];
      ['hbl_no', 'container_no', 'mode', 'direction', 'origin', 'destination', 'consignee', 'client', 'customer', 'shipper', 'carrier', 'vessel_flight'].forEach(function (f) { var v = s(row[f]); if (v) r[f] = v; });
      var svc = normService(row.service); if (svc) r.service = svc;
      if (eta) r.eta = eta;
      if (etd) r.etd = etd;
      if (ft) r.free_time_ends = ft;
      if (lane) r.boc_lane = lane;
      if (delayBy === '-') { if (r.delay_by) acts.push('Delay cleared'); r.delay_by = ''; r.delay_reason = ''; r.delay_since = ''; }
      else if (delayBy) {
        if (r.delay_by !== delayBy) { r.delay_since = nowStamp(); acts.push('Delay: ' + DELAYS[delayBy]); }
        r.delay_by = delayBy; if (delayReason) r.delay_reason = delayReason;
      } else if (delayReason && r.delay_by) r.delay_reason = delayReason;
      var addedEv = false;
      if (evDate) {
        addedEv = applyEvent(r, { date: evDate, status: status, title: s(row.event_title), note: s(row.event_note) });
        acts.push(addedEv ? 'New step: ' + status + ' · ' + label(evDate) : 'Step already recorded');
      } else if (status && (isNew || status !== r.status)) {
        addedEv = applyEvent(r, { date: nowStamp(), status: status, title: '', note: '', auto: true });
        acts.push((isNew ? 'Status ' : 'Status changed to ') + status);
      }
      if (addedEv === true) res.events++;
      if (r.status === 'Delivered' && r.delay_by) { r.delay_by = ''; r.delay_reason = ''; r.delay_since = ''; }   // delivered: the delay is over
      var changed = JSON.stringify(r) !== before || isNew;
      if (changed) { r.updated_at = nowStamp(); changedNos[no] = 1; if (isNew) createdNos[no] = 1; }
      out.action = (isNew ? 'New shipment' : changed ? 'Update' : 'No change') + (acts.length ? ' · ' + acts.join(' · ') : '');
      out.changed = changed; out.isNew = isNew;
      res.rows.push(out);
    });
    Object.keys(changedNos).forEach(function (no) { if (createdNos[no]) res.created++; else res.updated++; res.touched.push(no); });
    res.unchanged = res.valid - res.rows.filter(function (x) { return x.changed; }).length;
    if (!dry && res.touched.length) {
      res.touched.forEach(function (no) { local.changed[no] = work[no]; });
      saveLocal(); rebuild(); emit();
    }
    return res;
  }

  function addEvent(no, ev) {
    ev = ev || {};
    var row = { tracking_no: no, status: ev.status, event_date: ev.date || nowStamp(), event_title: ev.title || '', event_note: ev.note || '', boc_lane: ev.boc_lane || ev.lane || '', delay_by: ev.delay_by || '', delay_reason: ev.delay_reason || '' };
    return api('POST', '/api/shipments', { rows: [row] }, function () { return run([row], false); });
  }

  /* upload-API body -> rows. Accepts {shipments:[{...fields, event:{date,status,title,note}} | events:[...]]} */
  function bodyToRows(body) {
    var list = Array.isArray(body) ? body : (body && body.shipments) || [], rows = [];
    list.forEach(function (sh) {
      var base = {}; FIELDS.forEach(function (f) { if (sh[f] != null && f.indexOf('event_') !== 0) base[f] = sh[f]; });
      var evs = sh.events || (sh.event ? [sh.event] : []);
      if (!evs.length) { rows.push(base); return; }
      evs.forEach(function (e, i) {
        var row = i === 0 ? Object.assign({}, base) : { tracking_no: base.tracking_no };   // details ride on the first step
        row.status = e.status || base.status; row.event_date = e.date; row.event_title = e.title || ''; row.event_note = e.note || '';
        if (e.boc_lane) row.boc_lane = e.boc_lane;
        rows.push(row);
      });
    });
    return rows;
  }

  /* ---------------- production calls (used only when API_BASE is set) ---------------- */
  function signInAgain() {
    try { location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || '') + '&expired=1'; } catch (e) { }
  }
  function readReply(r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (r.status === 401 && j.signin) signInAgain();
      if (!r.ok) throw new Error(j.error || 'The server did not accept this (' + r.status + ').');
      return j;
    });
  }
  function api(method, path, body, demoFn) {
    if (!LIVE) { try { return Promise.resolve(demoFn()); } catch (e) { return Promise.reject(e); } }
    // Live version: staff are signed in, so the browser sends their session cookie (same address).
    // Novus's own system uses a bearer API key instead (see updates.html, "For your system").
    return fetch(API_BASE + path, { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(readReply)
      .then(function (j) { return refresh().then(function () { return j; }); });
  }
  function refresh() {
    if (!onStaffPage()) return Promise.resolve();
    return fetch(API_BASE + '/api/shipments', { credentials: 'same-origin' }).then(readReply).then(function (j) { seed = j.shipments || []; local = { changed: {} }; rebuild(); emit(); });
  }

  function findText(text) {
    if (!cache) return null;
    var t = s(text), m = t.toUpperCase().match(/\bNVF[\s-]?(\d{4,6})\b/), k = key(t);
    if (m) { var hit = raw('NVF-' + m[1]); if (hit) return view(hit); }
    if (k.length < 5) return null;
    for (var i = 0; i < cache.length; i++) {
      var r = cache[i], ks = [key(r.tracking_no), key(r.hbl_no), key(r.container_no)].filter(function (x) { return x.length >= 5; });
      if (ks.some(function (x) { return x === k || k.indexOf(x) > -1; })) return view(r);
    }
    return null;
  }

  /* public look-up of ONE shipment (live), so public pages never hold the full list */
  var looked = {};
  function lookup(text) {
    var t = s(text);
    if (!t) return Promise.resolve(null);
    var hit = cache ? findText(t) : null;
    if (hit || !LIVE || onStaffPage() || !/\d{3,}/.test(t)) return Promise.resolve(hit);
    var k = key(t);
    if (looked[k]) return Promise.resolve(null);
    return fetch(API_BASE + '/api/track?q=' + encodeURIComponent(t.slice(0, 80)), { credentials: 'same-origin' })
      .then(readReply)
      .then(function (j) {
        looked[k] = 1;
        if (j.shipment) { seed = seed.filter(function (r) { return r.tracking_no !== j.shipment.tracking_no; }).concat([j.shipment]); rebuild(); }
        return findText(t);
      })
      .catch(function () { return null; });
  }

  /* ---------------- QR tracking keys ----------------
     Customers no longer type a number. Each shipment gets a long secret key; the QR code in the
     customer's email holds a link with that key (track.html?k=...). Nobody can guess another
     customer's key the way they could guess the next tracking number.
       demo -> the key is worked out from the tracking number with a fixed salt, so it is the same on
               every device (good enough for a demo, NOT secret: the salt is in this public file).
       live -> the server gives each shipment a random key, stored in the database (to build at go-live). */
  var QR_SALT = 'novus-demo-qr-1';
  function h53(str, seed) {
    var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (var i = 0, c; i < str.length; i++) { c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  function token(no) {
    var n = normNo(no) || s(no).toUpperCase(); if (!n) return '';
    var a = h53(QR_SALT + '|' + n, 7).toString(36), b = h53(n + '|' + QR_SALT, 31).toString(36);
    return ('00000000000' + a).slice(-11) + ('00000000000' + b).slice(-11);
  }
  function cleanToken(k) { var m = s(k).toLowerCase().match(/[0-9a-z]{22}/); return m ? m[0] : ''; }
  function byToken(k) {
    k = cleanToken(k); if (!k || !cache) return null;
    for (var i = 0; i < cache.length; i++) if (token(cache[i].tracking_no) === k) return view(cache[i]);
    return null;
  }
  function lookupToken(k) {
    k = cleanToken(k);
    if (!k) return Promise.resolve(null);
    var hit = byToken(k);
    if (hit || !LIVE || onStaffPage()) return Promise.resolve(hit);
    return fetch(API_BASE + '/api/track?k=' + encodeURIComponent(k), { credentials: 'same-origin' })   // live: server endpoint to build at go-live
      .then(readReply)
      .then(function (j) { if (!j.shipment) return null; seed = seed.filter(function (r) { return r.tracking_no !== j.shipment.tracking_no; }).concat([j.shipment]); rebuild(); return findText(j.shipment.tracking_no); })
      .catch(function () { return null; });
  }
  function trackUrl(no, absolute) {
    var rel = 'track.html?k=' + token(no);
    try { return absolute ? new URL(rel, root.location.href).href : rel; } catch (e) { return rel; }
  }

  /* ---------------- client name + reference no. (website tracking) ----------------
     A shipment opens ONLY when the reference no. (tracking no. or HBL/HAWB) matches exactly AND the
     client name matches that same shipment's client, consignee or customer. Anything else = nothing.
     Names ignore capitals, punctuation and company endings (Inc., Corp., Ltd., Co., ...).
     The live version does this check on the server, one shipment per request, with a strict rate limit. */
  var NAME_ENDINGS = /\b(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PTE|LLC|OPC|PHILS|THE)\b/g;
  function nameKey(v) { return s(v).toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9 ]+/g, ' ').replace(NAME_ENDINGS, ' ').replace(/\s+/g, ' ').trim(); }
  function namesOf(r) { return [r.client, r.consignee, r.customer].map(nameKey).filter(function (x) { return x.length >= 3; }); }
  function nameOk(typed, r) {
    var t = nameKey(typed); if (t.length < 3) return false;
    return namesOf(r).some(function (n) { return n === t || (t.split(' ').length >= 2 && n.indexOf(t + ' ') === 0); });   // full name, or its first 2+ words
  }
  function refOk(typed, r) {
    var k = key(typed); if (k.length < 4) return false;
    return [r.tracking_no, r.hbl_no].some(function (x) { return x && key(x) === k; });
  }
  function matchClient(name, ref) {
    if (!cache) return null;
    for (var i = 0; i < cache.length; i++) if (refOk(ref, cache[i]) && nameOk(name, cache[i])) return view(cache[i]);
    return null;
  }
  function forClient(names) {
    if (!cache) return [];
    var want = (names || []).map(nameKey).filter(Boolean);
    return cache.filter(function (r) { return namesOf(r).some(function (n) { return want.indexOf(n) > -1; }); }).map(view);
  }

  /* ---------------- NOVUS's own export (shipment register) ----------------
     The provider system exports columns such as: Shipment No, HBL No, Consol No, Customer, Consignee,
     Shipper, Shipping Line, Vessel/Voyage, Loading Port, Place Of Discharge, ETD, ETA, Active.
     It has NO status column, so the status is estimated from the dates until NOVUS adds a milestone
     report: not yet departed = Booked, departed = In transit, ETA passed = Arrived. */
  function isExport(rows) {
    var h = Object.keys((rows && rows[0]) || {}).map(function (k) { return s(k).toLowerCase(); });
    return h.indexOf('shipment no') > -1 && (h.indexOf('place of discharge') > -1 || h.indexOf('loading port') > -1);
  }
  function portName(v) { var t = s(v), m = t.match(/^\(([A-Z0-9]{3,6})\)\s*(.+)$/); return m ? m[2] + ' (' + m[1] + ')' : t; }
  function fromExport(rows) {
    var out = [], t = today();
    (rows || []).forEach(function (x) {
      var g = function (k) { var v = x[k]; return v == null ? '' : v; };
      var no = s(g('Shipment No')); if (!no) return;
      if (/^no$/i.test(s(g('Active')))) return;                       // closed jobs are left out
      var mm = no.toUpperCase().match(/(SEA|AIR)\s*(IMP|EXP)/), mode = mm ? (mm[1] === 'SEA' ? 'Sea' : 'Air') : '', dir = mm ? (mm[2] === 'IMP' ? 'Import' : 'Export') : '';
      var etd = normDate(g('ETD'), true) || '', eta = normDate(g('ETA'), true) || '';
      var base = { tracking_no: no, hbl_no: s(g('HBL No')), mode: mode, direction: dir, service: 'international', origin: portName(g('Loading Port')), destination: portName(g('Place Of Discharge')),
        consignee: s(g('Consignee')), client: s(g('Consignee')) || s(g('Customer')), customer: s(g('Customer')), shipper: s(g('Shipper')), carrier: s(g('Shipping Line')), vessel_flight: s(g('Vessel/Voyage')).replace(/\s+/g, ' '), etd: etd, eta: eta };
      var steps = [];
      if (etd && day(etd) <= t) steps.push({ status: 'In transit', event_date: etd, event_title: 'Departed ' + (base.origin || 'origin') });
      if (eta && day(eta) <= t) steps.push({ status: 'Arrived', event_date: eta, event_title: 'Arrived at ' + (base.destination || 'the port of discharge') });
      if (!steps.length) { base.status = 'Booked'; out.push(base); return; }
      steps.forEach(function (st, i) { out.push(Object.assign(i === 0 ? Object.assign({}, base) : { tracking_no: no }, st)); });
    });
    return out;
  }

  /* ---------------- load ---------------- */
  function ready() {
    if (readyP) return readyP;
    if (LIVE) { seed = []; rebuild(); readyP = refresh().catch(function () { seed = []; rebuild(); }); return readyP; }
    loadLocal();
    readyP = fetch(SEED_URL, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('seed ' + r.status); return r.json(); })
      .then(function (j) { seed = j.shipments || []; rebuild(); })
      .catch(function () { seed = []; rebuild(); });
    return readyP;
  }
  try {
    root.addEventListener('storage', function (e) { if (e.key === KEY && cache) { loadLocal(); if (!e.newValue) local = { changed: {} }; rebuild(); emit(); } });
  } catch (e) { /* no window */ }

  root.ShipmentDB = {
    API_BASE: API_BASE,
    STATUSES: STATUSES, STAGES: STAGES, FIELDS: FIELDS, ORDER: ORDER, DELAYS: DELAYS,
    ready: ready,
    get: function (no) { return cache ? view(raw(no)) : null; },
    find: findText,
    lookup: lookup,                 // Promise: find, asking the server for ONE shipment when needed (live public pages)
    token: token,                   // secret QR key for a tracking number
    byToken: byToken,               // shipment for a QR key (or null)
    lookupToken: lookupToken,       // Promise: same, asking the server in the live version
    trackUrl: trackUrl,             // track.html?k=... link that goes inside the QR code
    matchClient: matchClient,       // client name + reference no. -> ONE shipment, or null
    forClient: forClient,           // all shipments of a client company (Key Client app)
    nameKey: nameKey,
    isExport: isExport,             // is this NOVUS's own shipment-register export?
    fromExport: fromExport,         // that export -> upload rows
    live: LIVE,
    demo: !LIVE,
    list: function () { return cache ? cache.map(view) : []; },
    upsert: function (rows) { return api('POST', '/api/shipments', { rows: rows }, function () { return run(rows, false); }); },
    check: function (rows) { return run(rows, true); },
    addEvent: addEvent,
    importJSON: function (body, dry) { var rows = bodyToRows(body); return dry ? run(rows, true) : api('POST', '/api/shipments', { rows: rows }, function () { return run(rows, false); }); },
    reset: function () { local = { changed: {} }; try { localStorage.removeItem(KEY); } catch (e) { } rebuild(); emit(); },
    changedCount: function () { return Object.keys(local.changed).length; },
    onChange: function (fn) { listeners.push(fn); },
    refresh: function () { return LIVE ? refresh() : Promise.resolve(); },   // live: pull the newest data (the boardroom screen polls this)
    /* used only by the Cloudflare Worker (server/worker.js), which reuses these exact rules */
    _server: {
      load: function (recs) { seed = recs || []; local = { changed: {} }; rebuild(); },
      run: function (rows, dry) { return run(rows, dry); },
      raw: function (no) { return raw(no); },
      bodyToRows: function (b) { return bodyToRows(b); },
      mapRow: function (r) { return mapRow(r); },
      normNo: normNo,
      key: key
    },
    util: { normDate: normDate, normStatus: normStatus, normNo: normNo, label: label, stamp: stamp, today: today, daysBetween: daysBetween, nowStamp: nowStamp }
  };
})(typeof window !== 'undefined' ? window : globalThis);
