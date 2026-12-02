/* =====================================================================
   NOVUS · TRUCK LOCATIONS  (window.NovusTrucks)
   ---------------------------------------------------------------------
   Where every Novus truck is right now.

   Two sources, merged:
     1. Driver phones (driver.html): while a trip is running, the phone sends
        its GPS position every ~15 seconds. That always wins.
     2. DEMO ONLY: sample trucks that drive along fixed sample routes, worked
        out from the clock, so every screen shows the same position without
        any server. They carry "sample: true".

   DEMO backend: driver pings are kept in this browser (localStorage), so a
   driver page and the truck screen in the SAME browser see each other live.
   LIVE version (not built yet, waiting on go-live): the phone POSTs to
   /api/trucks/ping and the screen reads /api/trucks every 10 seconds, so
   any phone reaches any screen.

   Interface:
     NovusTrucks.list()            -> all trucks with their current position
     NovusTrucks.fleet             -> the truck list (id, plate, name)
     NovusTrucks.drivers           -> sample driver list (demo sign-in)
     NovusTrucks.ping(p)           -> driver phone: save one GPS position
     NovusTrucks.endTrip(id, how)  -> driver phone: trip finished / stopped
     NovusTrucks.onChange(fn)      -> called when a driver phone sends a position
     NovusTrucks.route(id)         -> the sample route line (demo), for the map
   ===================================================================== */
(function (root) {
  'use strict';
  var KEY = 'novus.trucks.v1';
  var FRESH_MS = 2 * 60 * 1000;          // a phone position older than this = "signal lost"

  /* Sample yard and places (approximate points in Metro Manila and nearby) */
  var PLACES = {
    yard: [14.5972, 120.9788],           // Escolta, Binondo (Novus office)
    micp: [14.6075, 120.9580],
    south: [14.5880, 120.9690],
    naia: [14.5150, 121.0150]
  };

  /* Sample routes: points along the main truck roads (approximate) */
  var ROUTES = {
    laguna: { name: 'South Harbor → Laguna ecozone', pts: [[14.5880, 120.9690], [14.5800, 120.9800], [14.5700, 120.9900], [14.5600, 121.0000], [14.5450, 121.0130], [14.5250, 121.0280], [14.5000, 121.0380], [14.4700, 121.0430], [14.4400, 121.0450], [14.4150, 121.0470], [14.3900, 121.0530], [14.3650, 121.0620], [14.3400, 121.0720], [14.3200, 121.0800]] },
    valenzuela: { name: 'MICP → Valenzuela warehouse', pts: [[14.6075, 120.9580], [14.6160, 120.9610], [14.6250, 120.9645], [14.6400, 120.9700], [14.6560, 120.9760], [14.6610, 120.9850], [14.6750, 120.9860], [14.6900, 120.9820], [14.7050, 120.9830]] },
    pasig: { name: 'NAIA cargo → Pasig', pts: [[14.5150, 121.0150], [14.5230, 121.0190], [14.5300, 121.0300], [14.5370, 121.0450], [14.5480, 121.0540], [14.5600, 121.0650], [14.5700, 121.0730], [14.5800, 121.0800]] },
    cavite: { name: 'Rosario, Cavite → Binondo yard (empty)', pts: [[14.4100, 120.8600], [14.4300, 120.8900], [14.4450, 120.9100], [14.4600, 120.9300], [14.4800, 120.9700], [14.5050, 120.9920], [14.5350, 120.9880], [14.5650, 120.9810], [14.5880, 120.9690], [14.5972, 120.9788]] }
  };

  /* The fleet. Plates and drivers are SAMPLE data. */
  var FLEET = [
    { id: 'T01', plate: 'SMP 1101', name: 'Truck 1 · 10-wheeler', driver: 'Jun R.', shipment: 'NVF-24102', route: 'laguna', mins: 70, offset: 0.30, job: 'Delivery' },
    { id: 'T02', plate: 'SMP 1102', name: 'Truck 2 · Prime mover 40ft', driver: 'Ben T.', shipment: 'NVF-24117', park: PLACES.micp, parkNote: 'Waiting at the MICP gate for pull-out', job: 'Pull-out' },
    { id: 'T03', plate: 'SMP 1103', name: 'Truck 3 · 6-wheeler', driver: 'Rey M.', shipment: 'NVF-24133', route: 'pasig', mins: 40, offset: 0.55, job: 'Delivery' },
    { id: 'T04', plate: 'SMP 1104', name: 'Truck 4 · Prime mover 20ft', driver: 'Carlo S.', shipment: '', route: 'cavite', mins: 60, offset: 0.10, job: 'Returning empty' },
    { id: 'T05', plate: 'SMP 1105', name: 'Truck 5 · 6-wheeler', driver: '', shipment: 'NVF-24141', park: PLACES.yard, parkNote: 'Parked at the Binondo yard · loads tomorrow', job: 'Parked' }
  ];
  var DRIVERS = ['Jun R.', 'Ben T.', 'Rey M.', 'Carlo S.', 'Mark D.'];

  /* ---------------- geometry ---------------- */
  function rad(d) { return d * Math.PI / 180; }
  function km(a, b) {
    var R = 6371, dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function heading(a, b) {
    var y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    var x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  function routeLen(pts) { var t = 0; for (var i = 1; i < pts.length; i++) t += km(pts[i - 1], pts[i]); return t; }
  function along(pts, f) {               // point at fraction f (0..1) of the route
    var total = routeLen(pts), want = total * f, done = 0;
    for (var i = 1; i < pts.length; i++) {
      var seg = km(pts[i - 1], pts[i]);
      if (done + seg >= want) {
        var t = seg ? (want - done) / seg : 0, a = pts[i - 1], b = pts[i];
        return { pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: heading(a, b) };
      }
      done += seg;
    }
    var n = pts.length;
    return { pos: pts[n - 1], dir: heading(pts[n - 2], pts[n - 1]) };
  }

  /* ---------------- demo: sample trucks driven by the clock ---------------- */
  function simulate(t, now) {
    var o = { id: t.id, plate: t.plate, name: t.name, driver: t.driver, shipment: t.shipment, job: t.job, sample: true, at: now, source: 'sample' };
    if (t.park) { o.pos = t.park; o.speed = 0; o.state = 'stopped'; o.note = t.parkNote; o.dir = 0; return o; }
    var r = ROUTES[t.route], len = routeLen(r.pts), cycle = t.mins * 60 * 1000 * 1.25;   // drive, then 25% of the time unloading at the end
    var p = ((now / cycle) + t.offset) % 1, driveShare = 0.8;
    o.routeName = r.name; o.routeKm = len;
    if (p < driveShare) {
      var f = p / driveShare, a = along(r.pts, f);
      o.pos = a.pos; o.dir = a.dir; o.state = 'moving';
      var wobble = 0.85 + 0.3 * Math.abs(Math.sin(now / 47000 + t.offset * 9));   // traffic: speed goes up and down
      o.speed = Math.round(len / (t.mins / 60) * wobble);
      o.leftKm = len * (1 - f);
      o.etaMin = Math.max(1, Math.round((1 - f) * t.mins));
      o.note = 'On the way · ' + r.name;
    } else {
      o.pos = r.pts[r.pts.length - 1]; o.dir = 0; o.speed = 0; o.state = 'arrived';
      o.note = t.job === 'Returning empty' ? 'Back at the yard' : 'Arrived · unloading at the consignee';
    }
    return o;
  }

  /* ---------------- driver phones ---------------- */
  function loadPings() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function savePings(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { } }

  function ping(p) {
    // p = { truck, driver, shipment, lat, lng, speed (km/h), dir, acc (m) }
    var all = loadPings();
    all[p.truck] = { truck: p.truck, driver: p.driver, shipment: p.shipment || '', lat: +p.lat, lng: +p.lng, speed: Math.max(0, Math.round(p.speed || 0)), dir: p.dir || 0, acc: Math.round(p.acc || 0), at: Date.now(), state: 'trip', sim: !!p.sim };
    savePings(all); emit();
    return Promise.resolve(all[p.truck]);
  }
  function endTrip(truck, how) {
    var all = loadPings();
    if (all[truck]) { all[truck].state = how || 'ended'; all[truck].endedAt = Date.now(); savePings(all); emit(); }
    return Promise.resolve();
  }

  function list() {
    var now = Date.now(), pings = loadPings();
    return FLEET.map(function (t) {
      var o = simulate(t, now), p = pings[t.id];
      if (p && (p.state === 'trip' || now - (p.endedAt || 0) < 30 * 60 * 1000)) {
        var age = now - p.at;
        o = { id: t.id, plate: t.plate, name: t.name, driver: p.driver || t.driver, shipment: p.shipment, job: p.shipment ? 'Delivery' : 'Trip', sample: false, source: p.sim ? 'phone-sim' : 'phone',
          pos: [p.lat, p.lng], dir: p.dir, speed: p.speed, acc: p.acc, at: p.at, age: age };
        if (p.state === 'delivered') { o.state = 'arrived'; o.speed = 0; o.note = 'Delivered · confirmed by the driver'; }
        else if (p.state === 'ended') { o.state = 'stopped'; o.speed = 0; o.note = 'Trip stopped by the driver'; }
        else if (age > FRESH_MS) { o.state = 'lost'; o.note = 'No signal from the driver\'s phone for ' + Math.round(age / 60000) + ' min'; }
        else { o.state = o.speed >= 3 ? 'moving' : 'stopped'; o.note = o.speed >= 3 ? 'On the way · live from the driver\'s phone' : 'Stopped · live from the driver\'s phone'; }
      }
      return o;
    });
  }

  var listeners = [];
  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) { } }); }
  try { root.addEventListener('storage', function (e) { if (e.key === KEY) emit(); }); } catch (e) { }

  root.NovusTrucks = {
    fleet: FLEET.map(function (t) { return { id: t.id, plate: t.plate, name: t.name }; }),
    drivers: DRIVERS,
    places: PLACES,
    list: list,
    ping: ping,
    endTrip: endTrip,
    onChange: function (fn) { listeners.push(fn); },
    route: function (id) { var t = FLEET.filter(function (x) { return x.id === id; })[0]; return t && t.route ? ROUTES[t.route].pts : null; },
    demoRoute: function () { return ROUTES.laguna.pts; },       // driver page "simulate driving" in the demo
    along: along,
    km: km,
    heading: heading
  };
})(window);
