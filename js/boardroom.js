/* Novus · Boardroom screens (boardroom.html)
   Read-only, full-screen live views for the office monitors. One link per monitor:
     boardroom.html?screen=1  Management   (verdict, key numbers, pipeline, alerts)
     boardroom.html?screen=2  Operations   (every active shipment, paged, + what is due this week)
     boardroom.html?screen=3  Trucks       (live map from the driver phones, js/trucks.js)
   - Shipment numbers come from the shipment database (js/db.js) and update on their own:
       demo  -> ShipmentDB.onChange fires when staff save an update in another tab (Shipment updates page)
       live  -> the screen also asks the API for new data every 20 seconds (ShipmentDB.refresh)
   - Revenue and on-time % are sample figures, marked "Sample".
   - Access: demo passcode below. In the live version this page sits behind the sign-in and only the
     Executive role can open it; the passcode screen is then replaced by the server check. */
(function () {
  'use strict';
  var DEMO_PASSCODE = '2026';
  var OK_KEY = 'novus.boardroom.ok';
  var POLL_MS = 20000;

  var DB = window.ShipmentDB, U = DB.util;
  var $ = function (s) { return document.querySelector(s); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function short(p) { return String(p).replace(/\s*\(.*?\)/, '').split(',')[0]; }
  function store(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { } }
  function read(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }

  /* ---------------- lock ---------------- */
  var started = false;
  function unlock() {
    document.body.classList.remove('locked');
    $('#screen').hidden = false;
    if (!started) { started = true; start(); }
    keepAwake();
  }
  function lock() {
    store(OK_KEY, null);
    if (document.fullscreenElement) document.exitFullscreen().catch(function () { });
    document.body.classList.add('locked');
    $('#screen').hidden = true;
    $('#pass').value = ''; $('#lockErr').textContent = '';
    setTimeout(function () { $('#pass').focus(); }, 50);
  }
  $('#lockForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if ($('#pass').value.trim() === DEMO_PASSCODE) { store(OK_KEY, '1'); unlock(); return; }
    $('#lockErr').textContent = 'That passcode is not right. Please try again.';
    var c = $('.lock-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
    $('#pass').select();
  });
  $('#lockBtn').addEventListener('click', lock);
  $('#fsBtn').addEventListener('click', fullscreen);
  document.addEventListener('keydown', function (e) {
    if (document.body.classList.contains('locked') || e.target.tagName === 'INPUT') return;
    if (e.key === 'f' || e.key === 'F') fullscreen();
    if (e.key === '1' || e.key === '2' || e.key === '3') show(+e.key);
    if ((e.key === 'l' || e.key === 'L') && !DB.live) lock();
  });
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(function () { });
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () { });
  }
  /* keep a TV screen from sleeping while this is open */
  var wake = null;
  function keepAwake() {
    if (!('wakeLock' in navigator) || wake) return;
    navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !document.body.classList.contains('locked')) keepAwake(); });
  /* hide the mouse pointer when nobody moves it */
  var idleT; function awake() { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(function () { document.body.classList.add('idle'); }, 4000); }
  ['mousemove', 'mousedown', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, awake, { passive: true }); });


  /* ---------------- clock ---------------- */
  function tick() {
    var d = new Date();
    $('#clock').textContent = d.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
    $('#date').textContent = d.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    if (lastSync) $('#upd').textContent = 'Updated ' + ago(lastSync) + (newestLabel ? ' · last shipment update ' + newestLabel : '');
  }
  function ago(t) { var s = Math.round((Date.now() - t) / 1000); return s < 10 ? 'just now' : s < 60 ? s + ' seconds ago' : s < 3600 ? plural(Math.round(s / 60), 'minute') + ' ago' : 'over an hour ago'; }

  /* ---------------- numbers ---------------- */
  var lastSync = 0, newestLabel = '', prevKpi = null, prevSeen = null;
  var SAMPLE = { revenue: 8420000, revenueNote: '+12% vs last month', ontime: 94.2, ontimeNote: '+1.6 pts' };

  function stats() {
    var L = DB.list(), today = U.today(), KEYS = ['booked', 'transit', 'arrived', 'customs', 'released', 'delivered'];
    var o = { all: L, active: [], customs: [], hold: [], red: [], yellow: [], ft: [], delivered: [], byStage: [0, 0, 0, 0, 0, 0], mode: { Sea: 0, Air: 0, Domestic: 0 }, arriving: [] };
    L.forEach(function (s) {
      var k = KEYS.indexOf(s.stage);
      if (s.stage === 'delivered') {
        var d = s.events.filter(function (e) { return e[4] === 'Delivered' && e[5]; }).pop(), when = d ? d[5] : s.updated;
        if (when && U.daysBetween(when, today) <= 30) { o.delivered.push(s); o.byStage[5]++; }
        return;
      }
      o.active.push(s); o.byStage[k]++;
      var m = /^domestic/i.test(s.mode) ? 'Domestic' : /^air/i.test(s.mode) ? 'Air' : 'Sea'; o.mode[m]++;
      if (s.stage === 'customs') { o.customs.push(s); if (s.hold) o.hold.push(s); else if (s.lane === 'red') o.red.push(s); else if (s.lane === 'yellow') o.yellow.push(s); }
      if (s.freeTimeEnds && ['arrived', 'customs'].indexOf(s.stage) > -1) { var left = U.daysBetween(today, s.freeTimeEnds); if (left <= 3) o.ft.push({ s: s, left: left }); }
      if (['booked', 'transit'].indexOf(s.stage) > -1 && /^\d{4}-\d{2}-\d{2}/.test(s.etaDate)) { var dd = U.daysBetween(today, s.etaDate); if (dd >= 0 && dd <= 7) o.arriving.push({ s: s, d: dd }); }
    });
    o.ft.sort(function (a, b) { return a.left - b.left; });
    o.arriving.sort(function (a, b) { return a.d - b.d; });
    return o;
  }

  function render() {
    var o = stats();
    lastSync = Date.now();
    var newest = o.all.slice().sort(function (a, b) { return a.updated < b.updated ? 1 : -1; })[0];
    newestLabel = newest ? newest.updatedLabel : '';
    tick();

    /* one-line verdict */
    var need = o.red.length + o.yellow.length + o.hold.length;
    var v = esc(plural(o.active.length, 'shipment')) + ' moving, ' + o.customs.length + ' in customs. ';
    if (need || o.ft.length) {
      var parts = [];
      if (need) parts.push(plural(need, 'customs entry', 'customs entries') + ' need a person');
      if (o.ft.length) parts.push(plural(o.ft.length, 'shipment') + ' close to the end of free time');
      v += 'Today: <b>' + esc(parts.join(' and ')) + '</b>.';
    } else v += '<em>Nothing needs a person right now.</em>';
    $('#verdict').innerHTML = v;

    /* tiles */
    var kpi = [
      { k: 'active', t: 'Active shipments', v: o.active.length, n: 'From the shipment database' },
      { k: 'customs', t: 'In customs', v: o.customs.length, n: o.hold.length + ' on hold · ' + o.red.length + ' red lane', c: o.hold.length + o.red.length ? 'warn' : '' },
      { k: 'ft', t: 'Free-time alerts', v: o.ft.length, n: 'Free time ends within 3 days', c: o.ft.length ? 'bad' : '' },
      { k: 'del', t: 'Delivered · 30 days', v: o.delivered.length, n: 'From the shipment database' },
      { k: 'rev', t: 'Revenue this month', v: '₱' + (SAMPLE.revenue / 1e6).toFixed(2) + 'M', n: SAMPLE.revenueNote, sample: 1 },
      { k: 'ot', t: 'On time', v: SAMPLE.ontime + '%', n: SAMPLE.ontimeNote, sample: 1 }
    ];
    $('#tiles').innerHTML = kpi.map(function (x) {
      var bump = prevKpi && prevKpi[x.k] !== x.v;
      return '<div class="tile ' + (x.c || '') + (bump ? ' bump' : '') + '">' + (x.sample ? '<span class="tag">Sample</span>' : '') + '<small>' + esc(x.t) + '</small><b>' + esc(x.v) + '</b><em>' + esc(x.n) + '</em></div>';
    }).join('');
    prevKpi = {}; kpi.forEach(function (x) { prevKpi[x.k] = x.v; });
    setTimeout(function () { Array.prototype.forEach.call(document.querySelectorAll('.tile.bump'), function (t) { t.classList.remove('bump'); }); }, 4000);

    /* pipeline */
    var names = DB.STAGES, max = Math.max.apply(null, o.byStage.slice(0, 5).concat([1]));
    $('#pipe').innerHTML = names.map(function (n, i) {
      var w = i === 5 ? 1 : o.byStage[i] / max;
      return '<div class="stg' + (i === 3 ? ' cus' : i === 5 ? ' del' : '') + '"><b>' + o.byStage[i] + '</b><small>' + esc(n) + (i === 5 ? ' (30 days)' : '') + '</small><div class="tr"><i style="transform:scaleX(' + w.toFixed(2) + ')"></i></div></div>';
    }).join('');

    /* alerts */
    var A = [];
    o.hold.forEach(function (s) { A.push(['bad', 'On hold', s.no + ' · ' + short(s.destination), s.latest]); });
    o.red.forEach(function (s) { A.push(['bad', 'Red lane', s.no + ' · ' + short(s.destination), s.latest]); });
    o.ft.forEach(function (f) { A.push([f.left <= 0 ? 'bad' : 'warn', 'Free time', f.s.no + ' · ' + short(f.s.destination), f.left < 0 ? 'Free time ended ' + plural(-f.left, 'day') + ' ago. Demurrage may be running.' : f.left === 0 ? 'Free time ends today. Pull-out truck should go out today.' : plural(f.left, 'day') + ' of free time left at the port.']); });
    o.yellow.forEach(function (s) { A.push(['warn', 'Yellow lane', s.no + ' · ' + short(s.destination), s.latest]); });
    var shown = A.slice(0, 5);
    $('#alerts').innerHTML = shown.length ? shown.map(function (a) { return '<li class="' + a[0] + '"><span class="k">' + a[1] + '</span><strong>' + esc(a[2]) + '</strong><p>' + esc(a[3]) + '</p></li>'; }).join('') + (A.length > 5 ? '<li class="more">+ ' + (A.length - 5) + ' more on the Operations dashboard</li>' : '')
      : '<li class="ok"><span class="k">All clear</span><strong>Nothing needs a person</strong><p>No holds, red lanes or free-time deadlines right now.</p></li>';

    /* mode mix */
    var mm = Math.max(o.mode.Sea, o.mode.Air, o.mode.Domestic, 1);
    $('#mix').innerHTML = [['Sea freight', o.mode.Sea], ['Air freight', o.mode.Air], ['Domestic', o.mode.Domestic]].map(function (r) {
      return '<div class="mx"><span>' + r[0] + '</span><div class="tr"><i style="transform:scaleX(' + (r[1] / mm).toFixed(2) + ')"></i></div><b>' + r[1] + '</b></div>';
    }).join('');

    /* arrivals */
    $('#arr').innerHTML = o.arriving.length ? o.arriving.slice(0, 6).map(function (a) {
      return '<li><span class="no">' + esc(a.s.no) + '</span><span class="rt">' + esc(short(a.s.origin) + ' → ' + short(a.s.destination)) + '</span><span class="d">' + (a.d === 0 ? 'Today' : a.d === 1 ? 'Tomorrow' : esc(U.label(a.s.etaDate))) + '</span></li>';
    }).join('') : '<li class="empty">No arrivals expected in the next 7 days.</li>';

    /* ticker + toasts for brand-new updates */
    var latest = o.all.slice().sort(function (a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0; }).slice(0, 10);
    var seen = {}; o.all.forEach(function (s) { seen[s.no] = s.updated + '|' + s.status + '|' + s.latest; });
    var fresh = prevSeen ? o.all.filter(function (s) { return prevSeen[s.no] !== seen[s.no]; }) : [];
    prevSeen = seen;
    var freshNo = {}; fresh.forEach(function (s) { freshNo[s.no] = 1; });
    var items = latest.map(function (s) { return '<span' + (freshNo[s.no] ? ' class="new"' : '') + '><b>' + esc(s.no) + '</b>' + esc(s.status) + ' · ' + esc(s.latest) + '<em>' + esc(s.updatedLabel) + '</em></span>'; }).join('');
    $('#feed').innerHTML = latest.slice(0, 4).map(function (s) {
      return '<li' + (freshNo[s.no] ? ' class="new"' : '') + '><span class="no">' + esc(s.no) + '</span><span class="st">' + esc(s.status) + '</span><p>' + esc(s.latest) + '</p><em>' + esc(s.updatedLabel) + ' · ' + esc(short(s.origin) + ' → ' + short(s.destination)) + '</em></li>';
    }).join('');
    var run = $('#ticker');
    run.innerHTML = items + (reduce ? '' : items);
    run.style.setProperty('--dur', Math.max(30, latest.length * 9) + 's');
    fresh.slice(0, 3).forEach(toast);
    if (VIEW === 2) render2(o);
  }

  function toast(s) { note('New shipment update', s.no + ' · ' + s.status, s.latest); }
  function note(kick, title, text) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = '<small>' + esc(kick) + '</small><b>' + esc(title) + '</b><p>' + esc(text) + '</p>';
    $('#toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 600); }, 9000);
  }

  function setLive(ok) {
    var l = $('.live'); l.classList.toggle('off', !ok);
    l.lastChild.textContent = ok ? 'Live' : 'Reconnecting';
  }

  /* =================== SCREEN SWITCH (one link per monitor) =================== */
  var VIEW = (function () { var n = +(new URLSearchParams(location.search).get('screen') || 1); return n >= 1 && n <= 3 ? n : 1; })();
  var NAMES = { 1: 'Management', 2: 'Operations', 3: 'Trucks' };
  function show(v) {
    VIEW = v;
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (el) { el.hidden = +el.getAttribute('data-v') !== v; });
    Array.prototype.forEach.call(document.querySelectorAll('#scr a'), function (a) {
      var on = +a.getAttribute('data-s') === v; a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.setAttribute('data-view', v);
    document.title = 'Screen ' + v + ' · ' + NAMES[v] + ' · Novus Freight Inc.';
    try { history.replaceState(null, '', '?screen=' + v); } catch (e) { }
    if (!started) return;
    if (v === 2) render();
    if (v === 3) { initMap(); renderTrucks(); setTimeout(function () { if (map) map.invalidateSize(); }, 60); }
  }
  Array.prototype.forEach.call(document.querySelectorAll('#scr a'), function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); show(+a.getAttribute('data-s')); });
  });

  /* =================== SCREEN 2 · OPERATIONS =================== */
  var page2 = 0, pageT = null;
  function priority(s, today) {
    if (s.hold) return [0, 'On hold', 'bad'];
    if (s.stage === 'customs' && s.lane === 'red') return [1, 'Red lane', 'bad'];
    if (s.freeTimeEnds && (s.stage === 'arrived' || s.stage === 'customs')) {
      var left = U.daysBetween(today, s.freeTimeEnds);
      if (left <= 3) return [2, left < 0 ? 'Free time ended' : left === 0 ? 'Free time ends today' : 'Free time · ' + plural(left, 'day'), left <= 0 ? 'bad' : 'warn'];
    }
    if (s.stage === 'customs' && s.lane === 'yellow') return [3, 'Yellow lane', 'warn'];
    return [{ customs: 4, arrived: 5, released: 6, transit: 7, booked: 8 }[s.stage] || 9, '', ''];
  }
  function render2(o) {
    var today = U.today(), by = o.byStage, hot = o.hold.length + o.red.length;
    $('#v2verdict').innerHTML = esc(plural(o.active.length, 'active shipment')) + ' on the board, ' + esc(plural(o.arriving.length, 'arrival')) + ' this week. ' +
      (hot || o.ft.length ? 'Look first at the <b>' + esc(plural(hot + o.ft.length, 'flagged row')) + '</b> on top.' : '<em>No red flags right now.</em>');
    var TT = [['Booked', by[0]], ['In transit', by[1]], ['Arrived', by[2]], ['In customs', by[3], hot ? 'warn' : ''], ['Released', by[4]], ['Delivered · 30 days', by[5]]];
    $('#v2tiles').innerHTML = TT.map(function (x) { return '<div class="tile ' + (x[2] || '') + '"><small>' + esc(x[0]) + '</small><b>' + x[1] + '</b><em>From the shipment database</em></div>'; }).join('');

    var rows = o.active.map(function (s) { return { s: s, p: priority(s, today) }; })
      .sort(function (a, b) { return a.p[0] - b.p[0] || (a.s.etaDate < b.s.etaDate ? -1 : 1); });
    var board = $('#v2board');
    var per = window.innerWidth > 1100 ? Math.max(4, Math.floor((board.clientHeight || 520) / (board.querySelector('.b-row:not(.b-head)') ? board.querySelector('.b-row:not(.b-head)').offsetHeight + 6 : 62)) - 1) : 999;
    var pages = Math.max(1, Math.ceil(rows.length / per));
    if (page2 >= pages) page2 = 0;
    var cut = rows.slice(page2 * per, page2 * per + per);
    $('#v2page').textContent = pages > 1 ? 'Page ' + (page2 + 1) + ' of ' + pages + ' · turns on its own' : rows.length + ' shown';
    board.innerHTML = '<div class="b-row b-head" role="row"><span role="columnheader">Shipment</span><span role="columnheader">Route</span><span role="columnheader">Status</span><span role="columnheader">Next</span><span role="columnheader">Flag</span></div>' +
      (cut.length ? cut.map(function (r) {
        var s = r.s;
        return '<div class="b-row ' + r.p[2] + '" role="row"><span role="cell"><b class="no">' + esc(s.no) + '</b><small>' + esc(s.mode) + '</small></span>' +
          '<span role="cell" class="rt">' + esc(short(s.origin) + ' → ' + short(s.destination)) + '</span>' +
          '<span role="cell"><i class="st st-' + esc(s.stage) + (s.hold ? ' st-hold' : '') + '">' + esc(s.status) + '</i></span>' +
          '<span role="cell" class="nx">' + esc(s.eta) + '</span>' +
          '<span role="cell" class="fl">' + (r.p[1] ? '<i class="' + r.p[2] + '">' + esc(r.p[1]) + '</i>' : '<em>—</em>') + '</span></div>';
      }).join('') : '<p class="empty">No active shipments.</p>');
    clearTimeout(pageT);
    if (pages > 1) pageT = setTimeout(function () { page2++; if (VIEW === 2) render(); }, 12000);

    /* due this week: arrivals + free-time deadlines, by day */
    var D = {};
    function add(day, kind, cls, s) { var d = U.daysBetween(today, day); if (d < 0 || d > 7) return; (D[d] = D[d] || []).push({ kind: kind, cls: cls, s: s, day: day }); }
    o.active.forEach(function (s) {
      if (/^\d{4}-\d{2}-\d{2}/.test(s.etaDate) && (s.stage === 'booked' || s.stage === 'transit')) add(s.etaDate.slice(0, 10), 'Arrives', '', s);
      if (s.freeTimeEnds && (s.stage === 'arrived' || s.stage === 'customs')) add(s.freeTimeEnds, 'Free time ends', 'warn', s);
    });
    var days = Object.keys(D).map(Number).sort(function (a, b) { return a - b; });
    $('#v2week').innerHTML = days.length ? days.map(function (d) {
      var when = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : U.label(D[d][0].day);
      return '<li><h3>' + esc(when) + '</h3>' + D[d].map(function (x) { return '<p class="' + x.cls + '"><b>' + esc(x.s.no) + '</b><span>' + esc(x.kind) + ' · ' + esc(short(x.s.destination)) + '</span></p>'; }).join('') + '</li>';
    }).join('') : '<li class="empty">Nothing due in the next 7 days.</li>';
  }
  var rsT; window.addEventListener('resize', function () { clearTimeout(rsT); rsT = setTimeout(function () { if (started && VIEW === 2) render(); }, 200); });

  /* =================== SCREEN 3 · TRUCKS =================== */
  var T = window.NovusTrucks, LF = window.L, map = null, marks = {}, prevTruck = {}, fitted = false;
  var STATE = { moving: ['On the road', 'ok'], stopped: ['Stopped', 'warn'], arrived: ['Arrived', 'done'], lost: ['No signal', 'bad'] };
  function initMap() {
    if (map || !LF || !T) return;
    map = LF.map('map', { zoomControl: false, attributionControl: true });
    LF.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map);
    LF.control.zoom({ position: 'bottomright' }).addTo(map);
    map.setView([14.53, 121.0], 11);
    T.fleet.forEach(function (f) { var r = T.route(f.id); if (r) LF.polyline(r, { color: '#60a5fa', weight: 3, opacity: 0.3, dashArray: '6 8' }).addTo(map); });
    var q = $('#drvQr');
    if (q && window.qrcode) {
      try {
        var url = new URL('driver.html', location.href).href, qr = window.qrcode(0, 'M'); qr.addData(url); qr.make();
        q.innerHTML = '<a href="driver.html" target="_blank" rel="noopener" title="Open the driver page"><img alt="" src="' + qr.createDataURL(4, 1) + '"></a>';
      } catch (e) { }
    }
  }
  function icon(t) {
    return LF.divIcon({ className: 'trk-wrap', iconSize: [44, 44], iconAnchor: [22, 22],
      html: '<div class="trk s-' + t.state + (t.sample ? '' : ' phone') + '"><i style="transform:rotate(' + Math.round(t.dir || 0) + 'deg)"></i><span>' + esc(t.id.replace('T0', '')) + '</span></div>' });
  }
  function renderTrucks() {
    if (!T || VIEW !== 3 || !started) return;
    var list = T.list(), c = { moving: 0, stopped: 0, arrived: 0, lost: 0 }, phones = 0;
    list.forEach(function (t) { c[t.state] = (c[t.state] || 0) + 1; if (!t.sample) phones++; });
    $('#v3verdict').innerHTML = esc(plural(c.moving, 'truck')) + ' on the road, ' + esc(c.stopped + ' stopped or waiting') + '. ' +
      (c.lost ? '<b>' + esc(plural(c.lost, 'truck')) + ' lost signal. Call the driver.</b>' : '<em>All trucks are reporting.</em>');
    var tiles = [['On the road', c.moving, ''], ['Stopped / waiting', c.stopped, c.stopped ? 'warn' : ''], ['Arrived', c.arrived, ''], ['No signal', c.lost, c.lost ? 'bad' : ''], ['Live from driver phones', phones, '']];
    var html = tiles.map(function (x, i) { return '<div class="tile ' + x[2] + '"><small>' + esc(x[0]) + '</small><b>' + x[1] + '</b><em>' + (i === 4 ? 'The rest are sample trucks' : 'Updates every few seconds') + '</em></div>'; }).join('');
    if ($('#v3tiles').innerHTML !== html) $('#v3tiles').innerHTML = html;

    $('#v3list').innerHTML = list.map(function (t) {
      var st = STATE[t.state] || STATE.stopped, bits = [];
      if (t.state === 'moving') bits.push(t.speed + ' km/h');
      if (t.state === 'moving' && t.etaMin) bits.push('about ' + plural(t.etaMin, 'min') + ' left');
      if (!t.sample) bits.push('updated ' + (t.age < 15000 ? 'just now' : Math.round(t.age / 1000) + 's ago'));
      return '<li class="' + st[1] + '"><div class="tr-top"><b>' + esc(t.name) + '</b><i class="chip ' + st[1] + '">' + esc(st[0]) + '</i></div>' +
        '<p>' + esc(t.note || '') + '</p>' +
        '<em>' + esc(t.plate) + (t.driver ? ' · ' + esc(t.driver) : '') + (t.shipment ? ' · <span class="no">' + esc(t.shipment) + '</span>' : '') + (bits.length ? ' · ' + esc(bits.join(' · ')) : '') +
        (t.sample ? ' <span class="tag">Sample</span>' : ' <span class="tag live">Driver phone</span>') + '</em></li>';
    }).join('');

    if (!map) return;
    var pts = [];
    list.forEach(function (t) {
      pts.push(t.pos);
      var m = marks[t.id];
      if (!m) { m = marks[t.id] = LF.marker(t.pos, { icon: icon(t), keyboard: false, title: t.name }).addTo(map); m._k = ''; m.bindTooltip('', { direction: 'top', offset: [0, -18] }); }
      else m.setLatLng(t.pos);
      var k = t.state + '|' + Math.round((t.dir || 0) / 10) + '|' + t.sample;
      if (m._k !== k) { m.setIcon(icon(t)); m._k = k; }
      m.setTooltipContent(esc(t.name) + '<br>' + esc(t.note || ''));
      /* tell the room when a driver phone reports something new */
      var p = prevTruck[t.id];
      if (p && !t.sample) {
        if (p.source === 'sample') note('Driver started a trip', t.name + (t.shipment ? ' · ' + t.shipment : ''), (t.driver || 'The driver') + ' is now sending the truck position from the phone.');
        else if (t.state !== p.state && t.state === 'arrived') note('Delivered', t.name + (t.shipment ? ' · ' + t.shipment : ''), 'The driver confirmed the delivery.');
        else if (t.state !== p.state && t.state === 'lost') note('Signal lost', t.name, 'No position from the driver\'s phone for over 2 minutes.');
      }
      prevTruck[t.id] = { state: t.state, source: t.sample ? 'sample' : 'phone' };
    });
    if (!fitted && pts.length) { map.fitBounds(LF.latLngBounds(pts).pad(0.15)); fitted = true; }
    else { var b = map.getBounds(); if (pts.some(function (p) { return !b.contains(p); })) map.fitBounds(LF.latLngBounds(pts).pad(0.15)); }
  }

  function start() {
    setInterval(tick, 1000); tick();
    if (T) { T.onChange(renderTrucks); setInterval(renderTrucks, 2000); }
    show(VIEW);

    DB.ready().then(function () {
      render();
      DB.onChange(render);
      /* live version: ask the API for new data on a timer; the demo gets changes instantly from other tabs */
      if (!DB.demo) setInterval(function () { DB.refresh().then(function () { setLive(true); }, function () { setLive(false); }); }, POLL_MS);
    });
    /* re-check dates at midnight-ish and keep "updated x ago" honest */
    setInterval(function () { if (!document.hidden) render(); }, 5 * 60 * 1000);
  }

  /* open straight away when allowed (runs last, after everything above is set up) */
  if (DB.live) { $('#lockBtn').style.display = 'none'; unlock(); }   // live: the server let only Management in
  else if (read(OK_KEY) === '1') unlock(); else { show(VIEW); $('#pass').focus(); }
})();
