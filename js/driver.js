/* Novus · Driver page (driver.html)
   The driver signs in, picks the truck and the shipment, presses Start trip,
   and the phone sends its GPS position (js/trucks.js -> NovusTrucks.ping).
   Screen 3 · Trucks on the boardroom screens shows it on the map.
   - Sends a position every ~15 s while moving, and a "still here" every 30 s when parked.
   - Delivered: marks the shipment Delivered in the shipment database (customer tracking updates too).
   - Demo: sign-in is a sample list + PIN 1234; positions stay in this browser.
     "Demo: simulate driving" moves the truck along a sample route when you are not in a truck. */
(function () {
  'use strict';
  var DEMO_PIN = '1234', SKEY = 'novus.driver';
  var SEND_MS = 15000, BEAT_MS = 30000;
  var T = window.NovusTrucks, DB = window.ShipmentDB;
  var $ = function (s) { return document.querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function save(o) { try { if (o) sessionStorage.setItem(SKEY, JSON.stringify(o)); else sessionStorage.removeItem(SKEY); } catch (e) { } }
  function load() { try { return JSON.parse(sessionStorage.getItem(SKEY) || 'null'); } catch (e) { return null; } }
  function step(id) { ['sIn', 'sPick', 'sTrip', 'sDone'].forEach(function (s) { $('#' + s).hidden = s !== id; }); window.scrollTo(0, 0); }

  var me = load() || {};

  /* ---------- lists ---------- */
  $('#who').innerHTML = '<option value="">Choose your name</option>' + T.drivers.map(function (d) { return '<option>' + esc(d) + '</option>'; }).join('');
  $('#truck').innerHTML = '<option value="">Choose the truck</option>' + T.fleet.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name + ' · ' + t.plate) + '</option>'; }).join('');
  DB.ready().then(function () {
    var order = { released: 0, arrived: 1, customs: 2, booked: 3, transit: 4 };
    var L = DB.list().filter(function (s) { return s.stage !== 'delivered'; }).sort(function (a, b) { return (order[a.stage] || 9) - (order[b.stage] || 9); });
    $('#ship').innerHTML = '<option value="">No shipment · empty truck</option>' + L.map(function (s) {
      return '<option value="' + esc(s.no) + '">' + esc(s.no + ' · ' + s.status + ' · ' + String(s.destination).split(',')[0]) + '</option>';
    }).join('');
    if (me.ship) $('#ship').value = me.ship;
  });

  /* ---------- 1. sign in ---------- */
  $('#inForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!$('#who').value) { $('#inErr').textContent = 'Please choose your name.'; return; }
    if ($('#pin').value.trim() !== DEMO_PIN) { $('#inErr').textContent = 'Wrong PIN. Please try again.'; $('#pin').select(); return; }
    me = { driver: $('#who').value }; save(me); toPick();
  });
  function toPick() {
    $('#hello').textContent = 'Hi ' + me.driver + '. Choose your truck and what you are carrying today.';
    if (me.truck) $('#truck').value = me.truck;
    step('sPick');
  }
  $('#outBtn').addEventListener('click', function () { save(null); me = {}; $('#pin').value = ''; step('sIn'); });

  /* ---------- 2. start trip ---------- */
  $('#pickForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!$('#truck').value) { $('#pickErr').textContent = 'Please choose the truck.'; return; }
    me.truck = $('#truck').value; me.ship = $('#ship').value; me.on = true; save(me);
    startTrip();
  });

  var watch = null, last = null, lastSent = 0, beat = null, simT = null, wake = null, fixT = null;
  function plate() { var t = T.fleet.filter(function (x) { return x.id === me.truck; })[0]; return t ? t.name + ' · ' + t.plate : me.truck; }

  function startTrip() {
    $('#tripTitle').textContent = 'Trip running';
    $('#tripSub').textContent = plate() + (me.ship ? ' · carrying ' + me.ship : ' · empty truck');
    $('#simBtn').hidden = !DB.demo;
    setLive(true, 'Waiting for GPS…');
    step('sTrip');
    keepAwake();
    if (!('geolocation' in navigator)) { gpsProblem('This phone cannot share its location.'); return; }
    watch = navigator.geolocation.watchPosition(onPos, function (err) {
      gpsProblem(err.code === 1 ? 'Location is blocked. Allow location for this page in your phone settings, then press Start trip again.' : 'Cannot get a GPS signal right now. Move to an open area.');
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    fixT = setTimeout(function () { if (!last) gpsProblem('Still waiting for GPS. Make sure Location is on.'); }, 20000);
    beat = setInterval(function () { if (last && Date.now() - lastSent >= BEAT_MS) send(last, true); }, 5000);
  }
  function gpsProblem(t) { $('#gpsMsg').textContent = t + (DB.demo ? ' (Demo: you can press "simulate driving".)' : ''); $('#gpsMsg').className = 'msg bad'; setLive(false, 'Not sending'); }

  function onPos(p) {
    if (simT) return;
    clearTimeout(fixT);
    var c = p.coords, pos = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: p.timestamp || Date.now(), speed: c.speed != null && !isNaN(c.speed) ? c.speed * 3.6 : null, dir: c.heading };
    if (last && pos.speed == null) {   // phone gave no speed: work it out from the last point
      var h = (pos.t - last.t) / 3600000; pos.speed = h > 0 ? T.km([last.lat, last.lng], [pos.lat, pos.lng]) / h : 0;
    }
    if (last && (pos.dir == null || isNaN(pos.dir))) pos.dir = T.heading([last.lat, last.lng], [pos.lat, pos.lng]);
    var moved = last ? T.km([last.lat, last.lng], [pos.lat, pos.lng]) * 1000 : 999;
    last = pos;
    $('#gpsMsg').textContent = ''; $('#gpsMsg').className = 'msg';
    if (Date.now() - lastSent >= SEND_MS || (moved > 60 && Date.now() - lastSent > 5000)) send(pos);
    show(pos);
  }
  function send(pos, quiet) {
    lastSent = Date.now();
    T.ping({ truck: me.truck, driver: me.driver, shipment: me.ship, lat: pos.lat, lng: pos.lng, speed: pos.speed || 0, dir: pos.dir || 0, acc: pos.acc, sim: !!pos.sim })
      .then(function () { setLive(true, 'Sending your location'); if (!quiet) show(pos); }, function () { setLive(false, 'No internet · will retry'); });
  }
  function show(pos) {
    $('#spd').textContent = Math.round(pos.speed || 0);
    $('#acc').textContent = pos.acc ? Math.round(pos.acc) : '–';
    $('#sent').textContent = lastSent ? Math.round((Date.now() - lastSent) / 1000) : '–'; $('#sentU').textContent = 'seconds ago';
  }
  setInterval(function () { if (lastSent && !$('#sTrip').hidden) { $('#sent').textContent = Math.round((Date.now() - lastSent) / 1000); } }, 1000);
  function setLive(ok, t) { $('.live').classList.toggle('off', !ok); $('#liveTxt').textContent = t; }

  /* demo: drive along a sample route, sped up so the office sees the truck move */
  $('#simBtn').addEventListener('click', function () {
    if (simT) return;
    clearTimeout(fixT);
    $('#gpsMsg').textContent = 'Demo drive: South Harbor → Laguna. Open Screen 3 · Trucks in another tab to watch.'; $('#gpsMsg').className = 'msg';
    $('#simBtn').textContent = 'Simulating…'; $('#simBtn').disabled = true;
    var route = T.demoRoute(), f = 0;
    simT = setInterval(function () {
      f = Math.min(1, f + 0.006);
      var a = T.along(route, f), sp = 38 + Math.round(Math.random() * 24);
      var pos = { lat: a.pos[0], lng: a.pos[1], acc: 8, speed: f >= 1 ? 0 : sp, dir: a.dir, sim: true, t: Date.now() };
      last = pos; send(pos);
      if (f >= 1) { clearInterval(simT); simT = null; $('#gpsMsg').textContent = 'Demo drive reached Laguna. Press Delivered.'; }
    }, 2000);
  });

  /* ---------- 3. finish ---------- */
  function stopAll() {
    if (watch != null) navigator.geolocation.clearWatch(watch);
    watch = null; clearInterval(beat); clearInterval(simT); simT = null; clearTimeout(fixT); last = null; lastSent = 0;
    $('#simBtn').textContent = 'Demo: simulate driving'; $('#simBtn').disabled = false;
    if (wake) { wake.release().catch(function () { }); wake = null; }
    me.on = false; save(me);
  }
  $('#delBtn').addEventListener('click', function () {
    var ship = me.ship;
    T.endTrip(me.truck, 'delivered');
    stopAll();
    var done = function () {
      $('#doneTitle').textContent = ship ? ship + ' delivered' : 'Trip finished';
      $('#doneSub').textContent = ship ? 'Thank you. The office and the customer\'s tracking page now show it as Delivered. Your location is no longer being sent.' : 'Your location is no longer being sent.';
      step('sDone');
    };
    if (ship) DB.addEvent(ship, { status: 'Delivered', title: 'Delivered to consignee', note: 'Confirmed by the driver · ' + plate() }).then(done, done); else done();
  });
  $('#stopBtn').addEventListener('click', function () {
    if (!confirm('Stop the trip? The office will stop seeing your location.')) return;
    T.endTrip(me.truck, 'ended'); stopAll();
    $('#doneTitle').textContent = 'Trip stopped'; $('#doneSub').textContent = 'Your location is no longer being sent.';
    step('sDone');
  });
  $('#againBtn').addEventListener('click', toPick);

  function keepAwake() {
    if (!('wakeLock' in navigator) || wake) return;
    navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && me.on) keepAwake(); });

  /* come back to where the driver was (page reload) */
  if (me.driver && me.on && me.truck) startTrip();
  else if (me.driver) toPick();
  else step('sIn');
})();
