/* Novus · Boardroom screens (boardroom.html)
   Read-only, full-screen live views for the office monitors. One link per monitor:
     boardroom.html?screen=1  Management   (verdict, key numbers, pipeline, alerts)
     boardroom.html?screen=2  Operations   (every active shipment, paged, + what is due this week)
     boardroom.html?screen=3  KPIs         (one department's KPIs vs target, js/departments.js; &dept=ops etc.)
   - Shipment numbers come from the shipment database (js/db.js) and update on their own:
       demo  -> ShipmentDB.onChange fires when staff save an update in another tab (Shipment updates page)
       live  -> the screen also asks the API for new data every 20 seconds (ShipmentDB.refresh)
   - Revenue and on-time % are sample figures, marked "Sample".
   - Access: every department has its own code (js/departments.js). A department code opens ONLY that
     department's KPIs on screen 3. The Management code opens all three screens and every department.
     In the live version this page sits behind the sign-in and the account's role/department decides
     what opens; the code screen is then replaced by the server check. */
(function () {
  'use strict';
  var DEPTS = window.NovusDepartments;
  var OK_KEY = 'novus.boardroom.ok';      // 'all' (Management) or a department id
  var ACCESS = null;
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
  function allowed(a) { return a === 'all' || !!DEPTS.get(a); }
  function unlock(a) {
    ACCESS = a;
    applyAccess();
    document.body.classList.remove('locked');
    $('#screen').hidden = false;
    if (!started) { started = true; start(); }
    keepAwake();
  }
  function lock() {
    store(OK_KEY, null); ACCESS = null; clearTimeout(rotT);
    if (document.fullscreenElement) document.exitFullscreen().catch(function () { });
    document.body.classList.add('locked');
    $('#screen').hidden = true;
    $('#pass').value = ''; $('#lockErr').textContent = '';
    setTimeout(function () { $('#pass').focus(); }, 50);
  }
  $('#lockForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var code = $('#pass').value.trim(), d = DEPTS.byCode(code);
    var a = code === DEPTS.MANAGEMENT_CODE ? 'all' : d ? d.id : null;
    if (a) { store(OK_KEY, a); if (a !== 'all') { VIEW = 3; DEPT = a; } unlock(a); return; }
    $('#lockErr').textContent = 'That code is not right. Please try again.';
    var c = $('.lock-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
    $('#pass').select();
  });
  $('#lockBtn').addEventListener('click', lock);
  $('#fsBtn').addEventListener('click', fullscreen);
  document.addEventListener('keydown', function (e) {
    if (document.body.classList.contains('locked') || e.target.tagName === 'INPUT') return;
    if (e.key === 'f' || e.key === 'F') fullscreen();
    if ((e.key === '1' || e.key === '2' || e.key === '3') && ACCESS === 'all') show(+e.key);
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
    o.delays = o.active.filter(function (s) { return s.delay; });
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
    o.delays.filter(function (s) { return s.delay.customer; }).forEach(function (s) { A.push(['warn', 'Waiting on customer', s.no + ' · ' + short(s.destination), s.delay.reason]); });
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
    if (VIEW === 3) render3(o);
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
  var NAMES = { 1: 'Management', 2: 'Operations', 3: 'KPIs' };
  /* what this code may open: Management sees everything, a department only its own KPI screen */
  function applyAccess() {
    var all = ACCESS === 'all';
    if (!all) { VIEW = 3; DEPT = ACCESS; }
    Array.prototype.forEach.call(document.querySelectorAll('#scr a'), function (a) {
      var s = +a.getAttribute('data-s');
      a.hidden = !all && s !== 3;
      if (s === 3) a.textContent = all ? '3 · KPIs' : 'KPIs · ' + DEPTS.get(DEPT).name;
    });
    document.body.classList.toggle('dept-only', !all);
  }
  function show(v) {
    if (ACCESS && ACCESS !== 'all') v = 3;
    VIEW = v;
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (el) { el.hidden = +el.getAttribute('data-v') !== v; });
    Array.prototype.forEach.call(document.querySelectorAll('#scr a'), function (a) {
      var on = +a.getAttribute('data-s') === v; a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.setAttribute('data-view', v);
    document.title = (v === 3 && DEPTS.get(DEPT) ? 'KPIs · ' + DEPTS.get(DEPT).name : 'Screen ' + v + ' · ' + NAMES[v]) + ' · Novus Freight Inc.';
    try { history.replaceState(null, '', '?screen=' + v + (v === 3 ? '&dept=' + DEPT : '')); } catch (e) { }
    if (!started) return;
    if (v === 2 || v === 3) render();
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
    if (s.delay && s.delay.customer) return [2.5, 'Waiting on customer', 'warn'];
    if (s.stage === 'customs' && s.lane === 'yellow') return [3, 'Yellow lane', 'warn'];
    if (s.delay) return [3.5, 'Delayed · ' + s.delay.label, 'warn'];
    return [{ customs: 4, arrived: 5, released: 6, transit: 7, booked: 8 }[s.stage] || 9, '', ''];
  }
  function render2(o) {
    var today = U.today(), by = o.byStage, hot = o.hold.length + o.red.length;
    $('#v2verdict').innerHTML = esc(plural(o.active.length, 'active shipment')) + ' on the board, ' + esc(plural(o.arriving.length, 'arrival')) + ' this week. ' +
      (hot || o.ft.length ? 'Look first at the <b>' + esc(plural(hot + o.ft.length, 'flagged row')) + '</b> on top.' : '<em>No red flags right now.</em>');
    var TT = [['Booked', by[0]], ['In transit', by[1]], ['Arrived', by[2]], ['In customs', by[3], hot ? 'warn' : ''], ['Released', by[4]], ['Delivered · 30 days', by[5]]];
    $('#v2tiles').innerHTML = TT.map(function (x) { return '<div class="tile ' + (x[2] || '') + '"><small>' + esc(x[0]) + '</small><b>' + x[1] + '</b><em>From the shipment database</em></div>'; }).join('');

    var rows = o.active.map(function (s) {
      var p = priority(s, today).slice();
      if (s.delay && s.delay.customer && p[1] !== 'Waiting on customer') p[1] = (p[1] ? p[1] + ' · ' : '') + 'waiting on customer';   // never hide who the delay is on
      return { s: s, p: p };
    })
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

  /* =================== SCREEN 3 · KPIs PER DEPARTMENT =================== */
  var DEPT = (function () { var d = new URLSearchParams(location.search).get('dept'); return DEPTS.get(d) ? d : DEPTS.list[0].id; })();
  var rotT = null, ROTATE_MS = 20000;
  function kpiValues(d, o) {
    return d.kpis.map(function (k) {
      var live = typeof k.db === 'function', v = live ? k.db(o) : k.v;
      return { k: k, v: v, live: live, g: DEPTS.grade(k, v) };
    });
  }
  function score(vals) {
    var graded = vals.filter(function (x) { return x.g[0] !== 'info'; });
    return { on: graded.filter(function (x) { return x.g[0] === 'ok'; }).length, n: graded.length, behind: graded.filter(function (x) { return x.g[0] === 'behind'; }) };
  }
  function spark(trend, v, cls) {
    var pts = trend.concat([v]), lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), span = hi - lo || 1;
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + (i * 100 / (pts.length - 1)).toFixed(1) + ' ' + (26 - (p - lo) / span * 22).toFixed(1); }).join(' ');
    return '<svg class="spk ' + cls + '" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="' + path + '"/></svg>';
  }
  function setDept(id) {
    if (ACCESS !== 'all' || !DEPTS.get(id)) return;
    DEPT = id; show(3);
  }
  function render3(o) {
    var d = DEPTS.get(DEPT), all = ACCESS === 'all';
    if (!d) return;
    var vals = kpiValues(d, o), sc = score(vals);

    $('#v3verdict').innerHTML = '<b class="dn">' + esc(d.name) + '</b> · ' + sc.on + ' of ' + sc.n + ' KPIs on target. ' +
      (sc.behind.length ? 'Behind: <b>' + esc(sc.behind.map(function (x) { return x.k.t; }).join(', ')) + '</b>.' : '<em>Nothing is behind target.</em>');

    /* the department row stays in place (it keeps the screen layout); a department code sees only its own name */
    if (!all) $('#v3tabs').innerHTML = '<button type="button" class="on" aria-current="true" disabled>' + esc(d.name) + ' · your department</button>';
    else {
      $('#v3tabs').innerHTML = DEPTS.list.map(function (x) { return '<button type="button" data-d="' + esc(x.id) + '"' + (x.id === DEPT ? ' class="on" aria-current="true"' : '') + '>' + esc(x.name) + '</button>'; }).join('');
      Array.prototype.forEach.call(document.querySelectorAll('#v3tabs [data-d]'), function (b) { b.addEventListener('click', function () { setDept(b.getAttribute('data-d')); }); });
    }

    $('#v3name').textContent = d.name + ' KPIs';
    $('#v3note').textContent = all ? 'Changes department every 20 s' : 'Your department only';
    $('#v3kpis').innerHTML = vals.map(function (x) {
      var k = x.k, tgt = k.better === 'info' ? 'No target' : 'Target ' + (k.better === 'low' ? '≤ ' : '≥ ') + DEPTS.fmt(k.unit, k.target);
      return '<div class="kpi k-' + x.g[0] + '">' + (x.live ? '<span class="tag live">Live</span>' : '<span class="tag">Sample</span>') +
        '<small>' + esc(k.t) + '</small><b>' + esc(DEPTS.fmt(k.unit, x.v)) + '</b>' +
        '<div class="kpi-f"><i class="chip ' + x.g[0] + '">' + esc(x.g[1]) + '</i><em>' + esc(tgt) + '</em></div>' + spark(k.trend || [x.v], x.v, x.g[0]) + '</div>';
    }).join('');

    var att = vals.filter(function (x) { return x.g[0] === 'behind' || x.g[0] === 'close'; }).sort(function (a, b) { return a.g[0] === b.g[0] ? 0 : a.g[0] === 'behind' ? -1 : 1; });
    $('#v3att').innerHTML = att.length ? att.map(function (x) {
      return '<li class="' + x.g[0] + '"><span class="k">' + esc(x.g[1]) + '</span><strong>' + esc(x.k.t) + '</strong><p>Now ' + esc(DEPTS.fmt(x.k.unit, x.v)) + ', target ' + (x.k.better === 'low' ? '≤ ' : '≥ ') + esc(DEPTS.fmt(x.k.unit, x.k.target)) + '.</p></li>';
    }).join('') : '<li class="ok"><span class="k">All clear</span><strong>Every KPI is on target</strong><p>Nothing in ' + esc(d.name) + ' needs a push right now.</p></li>';

    /* Management sees how every department is doing; a department sees only its own */
    $('#v3allH').hidden = $('#v3all').hidden = !all;
    if (all) {
      $('#v3all').innerHTML = DEPTS.list.map(function (x) {
        var s = score(kpiValues(x, o)), r = s.n ? s.on / s.n : 1, c = r >= 0.8 ? 'ok' : r >= 0.5 ? 'close' : 'behind';
        return '<li class="' + (x.id === DEPT ? 'on' : '') + '"><button type="button" data-d2="' + esc(x.id) + '"><span>' + esc(x.name) + '</span><div class="tr"><i class="' + c + '" style="transform:scaleX(' + r.toFixed(2) + ')"></i></div><b>' + s.on + '/' + s.n + '</b></button></li>';
      }).join('');
      Array.prototype.forEach.call(document.querySelectorAll('[data-d2]'), function (b) { b.addEventListener('click', function () { setDept(b.getAttribute('data-d2')); }); });
    }

    /* on the TV, Management's KPI screen goes through the departments on its own */
    clearTimeout(rotT);
    if (all && VIEW === 3) rotT = setTimeout(function () {
      var i = DEPTS.list.map(function (x) { return x.id; }).indexOf(DEPT);
      DEPT = DEPTS.list[(i + 1) % DEPTS.list.length].id;
      if (VIEW === 3 && ACCESS === 'all') show(3);
    }, ROTATE_MS);
  }

  function start() {
    setInterval(tick, 1000); tick();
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
  $('#demoCodes').innerHTML = '<li><span>Management (all screens)</span><b class="mono">' + esc(DEPTS.MANAGEMENT_CODE) + '</b></li>' +
    DEPTS.list.map(function (d) { return '<li><span>' + esc(d.name) + '</span><b class="mono">' + esc(d.code) + '</b></li>'; }).join('');
  var saved = read(OK_KEY); if (saved === '1') saved = 'all';   // older demo sessions
  if (DB.live) { $('#lockBtn').style.display = 'none'; unlock('all'); }   // live: the server decides what opens
  else if (saved && allowed(saved)) unlock(saved); else { show(VIEW); $('#pass').focus(); }
})();
