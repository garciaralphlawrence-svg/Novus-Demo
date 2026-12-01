/* Novus · Boardroom screen (boardroom.html)
   A read-only, full-screen live view for management.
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

  if (DB.live) { $('#lockBtn').style.display = 'none'; unlock(); }   // live: the server let only Management in
  else if (read(OK_KEY) === '1') unlock(); else $('#pass').focus();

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
  }

  function toast(s) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = '<small>New shipment update</small><b>' + esc(s.no) + ' · ' + esc(s.status) + '</b><p>' + esc(s.latest) + '</p>';
    $('#toasts').appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 600); }, 9000);
  }

  function setLive(ok) {
    var l = $('.live'); l.classList.toggle('off', !ok);
    l.lastChild.textContent = ok ? 'Live' : 'Reconnecting';
  }

  function start() {
    setInterval(tick, 1000); tick();
    DB.ready().then(function () {
      render();
      DB.onChange(render);
      /* live version: ask the API for new data on a timer; the demo gets changes instantly from other tabs */
      if (!DB.demo) setInterval(function () { DB.refresh().then(function () { setLive(true); }, function () { setLive(false); }); }, POLL_MS);
    });
    /* re-check dates at midnight-ish and keep "updated x ago" honest */
    setInterval(function () { if (!document.hidden) render(); }, 5 * 60 * 1000);
  }
})();
