/* Novus Client app (app.html): key clients sign in and see ALL of their company's shipments
   with the latest status. Reads the same shipment database as the website (window.ShipmentDB)
   and the client accounts (window.NovusClients). Customers see five milestones only. */
(function () {
  'use strict';
  var DB = window.ShipmentDB, C = window.NovusClients;
  var root = document.getElementById('app');
  var SKEY = 'novus.app.session';
  var filter = 'all', query = '';

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function session() { try { return JSON.parse(sessionStorage.getItem(SKEY) || 'null'); } catch (e) { return null; } }
  function setSession(v) { try { if (v) sessionStorage.setItem(SKEY, JSON.stringify(v)); else sessionStorage.removeItem(SKEY); } catch (e) { } }

  var ICON = {
    ship: '<path d="M3 15l2 4h14l2-4H3zM6 15V9h12v6M9 9V5h6v4"/>',
    port: '<path d="M12 3v15M8 7h8M5 13c0 4 3 6 7 6s7-2 7-6M3 13h4M17 13h4"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    truck: '<path d="M2 6h11v10H2zM13 10h4l3 3v3h-7z"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M9 20v-6h6v6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    out: '<path d="M15 4h4v16h-4M10 16l-4-4 4-4M6 12h10"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>'
  };
  function ic(n, cls) { return '<svg class="' + (cls || 'ic') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + '</svg>'; }

  /* the five milestones customers see (internal steps stay hidden). Final names to be agreed with NOVUS. */
  var MS = [
    { label: 'Departed', order: 1, icon: 'ship', statuses: ['In transit'] },
    { label: 'Arrived', order: 2, icon: 'port', statuses: ['Arrived'] },
    { label: 'Customs', order: 3, icon: 'shield', statuses: ['Customs', 'On hold'] },
    { label: 'On the way', order: 4, icon: 'truck', statuses: ['Released'] },
    { label: 'Delivered', order: 5, icon: 'home', statuses: ['Delivered'] }
  ];
  var ORDER = DB.ORDER;
  var STATUS_TEXT = { 'Booked': 'Booked', 'In transit': 'On the way to PH', 'Arrived': 'Arrived at port', 'Customs': 'At customs', 'On hold': 'Customs on hold', 'Released': 'Out for delivery', 'Delivered': 'Delivered' };
  function statusText(sh) { return sh.direction === 'Export' && sh.status === 'In transit' ? 'Departed' : (sh.direction === 'Domestic' && sh.status === 'In transit' ? 'In transit' : STATUS_TEXT[sh.status] || sh.status); }
  function tone(sh) { if (sh.delay && sh.delay.customer) return 'act'; if (sh.status === 'Delivered') return 'done'; if (sh.status === 'On hold' || sh.delay) return 'warn'; return 'go'; }
  function msState(sh) {
    var o = ORDER[sh.status] || 0, del = sh.status === 'Delivered';
    return MS.map(function (m) { return del || o > m.order ? 'done' : o === m.order ? 'now' : 'todo'; });
  }
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function d(iso) { if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null; var p = iso.slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function longDate(iso) { var x = d(iso); return x ? WD[x.getDay()] + ', ' + MN[x.getMonth()] + ' ' + x.getDate() + ', ' + x.getFullYear() : ''; }
  function shortDate(iso) { var x = d(iso); return x ? MN[x.getMonth()] + ' ' + x.getDate() : ''; }
  function dateTime(iso) {
    var x = d(iso); if (!x) return '';
    var out = MN[x.getMonth()] + ' ' + x.getDate() + ', ' + x.getFullYear(), t = String(iso).slice(11, 16);
    if (t) { var h = +t.slice(0, 2); out += ' · ' + ((h % 12) || 12) + ':' + t.slice(3) + ' ' + (h < 12 ? 'AM' : 'PM'); }
    return out;
  }
  function deliveredOn(sh) { var e = sh.events.filter(function (x) { return x[4] === 'Delivered' && x[5]; }).pop(); return e ? e[5] : sh.updated; }

  /* ---------------- fingerprint / Face ID (js/biometric.js) ---------------- */
  var B = window.NovusBio, FP = '<svg class="fp" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v3M8.5 8.6A5 5 0 0 1 17 12v1.5M7 12c0 2.5.6 4.6 1.6 6.4M12 7a5 5 0 0 0-5 5M10 12a2 2 0 0 1 4 0v1c0 2.4.5 4.4 1.4 6M3.5 9A9 9 0 0 1 20.5 9M5 18.2c-.7-1.9-1-3.9-1-6.2M20 12c0 1.8-.2 3.4-.6 4.9"/></svg>';
  var NOKEY = 'novus.app.bio.no';
  function declined(u) { try { return (localStorage.getItem(NOKEY) || '').split('|').indexOf(u) > -1; } catch (e) { return false; } }
  function decline(u) { try { localStorage.setItem(NOKEY, ((localStorage.getItem(NOKEY) || '') + '|' + u)); } catch (e) { } }
  function startSession(company, user, name) { setSession({ company: company, user: user, name: name }); location.hash = '#/'; route(); }
  function offerView(acct) {
    root.innerHTML = '<section class="login bio-offer">' + FP.replace('class="fp"', 'class="fp big"') +
      '<h2>Sign in faster next time</h2><p class="muted">Use your fingerprint or Face ID instead of typing your password. Your fingerprint and face stay on this phone; Novus never receives them.</p>' +
      '<button class="abtn" type="button" id="bOn">Turn on fingerprint / Face ID</button>' +
      '<button class="abtn ghost" type="button" id="bNo">Not now</button><p class="lmsg" id="bmsg" role="alert"></p></section>';
    document.getElementById('bOn').addEventListener('click', function () {
      var b = this; b.disabled = true;
      B.enroll(acct).then(function (r) { b.disabled = false; if (r.error) { document.getElementById('bmsg').textContent = r.error; return; } startSession(acct.company, acct.user, acct.name); });
    });
    document.getElementById('bNo').addEventListener('click', function () { decline(acct.user); startSession(acct.company, acct.user, acct.name); });
  }

  /* ---------------- sign in ---------------- */
  function loginView(msg) {
    root.innerHTML =
      '<section class="login">' +
      '<img class="login-logo" src="assets/app-icon-192.png" alt="" width="72" height="72">' +
      '<h2>Novus Client</h2><p class="muted">Sign in to see all of your company’s shipments with Novus.</p>' +
      '<form id="lf" novalidate autocomplete="on">' +
      '<label><span>Username</span><input id="lu" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>' +
      '<label><span>Password</span><input id="lp" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>' +
      '<button class="abtn" type="submit" id="lgo">Sign in</button>' +
      '<p class="lmsg" id="lmsg" role="alert">' + esc(msg || '') + '</p>' +
      '</form>' +
      '<p class="muted small">Forgot your password? Your Novus representative can reset it for you.</p>' +
      (DB.demo ? '<div class="demo-acc"><b>Demo accounts: tap one, then Sign in</b> (password <span class="mono">' + esc(C.DEMO_PASSWORD) + '</span>)' +
        ['bayside.ops', 'luntian', 'isla'].map(function (u) { return '<button type="button" data-u="' + u + '">' + u + '</button>'; }).join('') + '</div>' : '') +
      '</section>';
    var f = document.getElementById('lf');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var u = document.getElementById('lu').value, p = document.getElementById('lp').value, m = document.getElementById('lmsg');
      if (!u.trim() || !p) { m.textContent = 'Please type your username and password.'; return; }
      document.getElementById('lgo').disabled = true; m.textContent = '';
      C.signIn(u, p).then(function (r) {
        document.getElementById('lgo').disabled = false;
        if (r.error) { m.textContent = r.error; return; }
        var acct = { company: r.company.id, user: r.user.user, name: r.user.name }, have = B && B.account();
        if (!B || (have && have.user === acct.user) || declined(acct.user)) return startSession(acct.company, acct.user, acct.name);
        B.supported().then(function (ok) { if (ok) offerView(acct); else startSession(acct.company, acct.user, acct.name); });
      });
    });
    var bacct = B && B.account();
    if (bacct) B.supported().then(function (ok) {
      if (!ok || !document.getElementById('lf')) return;
      var w = document.createElement('div'); w.className = 'bio-in';
      w.innerHTML = '<button class="abtn bio" type="button" id="bIn">' + FP + '<span>Sign in with fingerprint or Face ID<small>as ' + esc(bacct.name || bacct.user) + '</small></span></button><p class="or"><span>or use your password</span></p>';
      document.getElementById('lf').parentNode.insertBefore(w, document.getElementById('lf'));
      document.getElementById('bIn').addEventListener('click', function () {
        var b = this, m = document.getElementById('lmsg'); b.disabled = true; m.textContent = '';
        B.signIn().then(function (r) {
          b.disabled = false;
          if (r.error) { m.textContent = r.error; return; }
          var c = C.get(r.company), u = c && c.users.filter(function (x) { return x.user === r.user; })[0];
          if (!c || !c.active || !u || !u.active) { B.remove(); m.textContent = 'This account was turned off. Please contact your Novus representative.'; w.remove(); return; }
          startSession(r.company, r.user, u.name || r.name);
        });
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-u]'), function (b) {
      b.addEventListener('click', function () { document.getElementById('lu').value = b.dataset.u; document.getElementById('lp').value = C.DEMO_PASSWORD; document.getElementById('lp').focus(); });
    });
  }

  function current() {
    var s = session(); if (!s) return null;
    var c = C.get(s.company);
    var u = c && c.users.filter(function (x) { return x.user === s.user; })[0];
    if (!c || !c.active || !u || !u.active) { setSession(null); return { off: true }; }
    return { s: s, c: c };
  }
  function shipments(c) {
    return DB.forClient(c.names).sort(function (a, b) {
      var A = a.delay && a.delay.customer ? 0 : a.status === 'Delivered' ? 2 : 1, B = b.delay && b.delay.customer ? 0 : b.status === 'Delivered' ? 2 : 1;
      return A - B || (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0);
    });
  }

  /* ---------------- list of the company's shipments ---------------- */
  var FILTERS = [['all', 'All'], ['way', 'On the way'], ['customs', 'Customs'], ['act', 'Action needed'], ['done', 'Delivered']];
  function pass(sh) {
    if (filter === 'way' && !(sh.status === 'Booked' || sh.status === 'In transit' || sh.status === 'Arrived' || sh.status === 'Released')) return false;
    if (filter === 'customs' && !(sh.status === 'Customs' || sh.status === 'On hold')) return false;
    if (filter === 'act' && !(sh.delay && sh.delay.customer)) return false;
    if (filter === 'done' && sh.status !== 'Delivered') return false;
    if (query) { var q = query.toUpperCase().replace(/[^A-Z0-9]/g, ''); var hay = [sh.no, sh.hbl, sh.container, sh.origin, sh.destination, sh.vessel].join(' ').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (hay.indexOf(q) < 0) return false; }
    return true;
  }
  function listView(cur) {
    var all = shipments(cur.c), shown = all.filter(pass);
    var n = { way: 0, customs: 0, act: 0, done: 0 };
    all.forEach(function (sh) { if (sh.delay && sh.delay.customer) n.act++; if (sh.status === 'Delivered') n.done++; else if (sh.status === 'Customs' || sh.status === 'On hold') n.customs++; else n.way++; });
    root.innerHTML =
      '<header class="ahead"><div><small>Signed in as ' + esc(cur.s.name) + '</small><h2>' + esc(cur.c.name) + '</h2></div><button class="iconbtn" type="button" id="out" aria-label="Sign out" title="Sign out">' + ic('out') + '</button></header>' +
      '<div class="tiles">' +
      '<button type="button" class="tile" data-f="way"><b>' + n.way + '</b><span>On the way</span></button>' +
      '<button type="button" class="tile" data-f="customs"><b>' + n.customs + '</b><span>At customs</span></button>' +
      '<button type="button" class="tile' + (n.act ? ' hot' : '') + '" data-f="act"><b>' + n.act + '</b><span>Need your action</span></button>' +
      '<button type="button" class="tile" data-f="done"><b>' + n.done + '</b><span>Delivered</span></button>' +
      '</div>' +
      '<label class="search">' + ic('search') + '<input id="q" type="search" placeholder="Search reference, HBL, container, port" value="' + esc(query) + '" aria-label="Search your shipments"></label>' +
      '<div class="chips" role="tablist">' + FILTERS.map(function (f) { return '<button type="button" role="tab" aria-selected="' + (filter === f[0]) + '" data-f="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      '<p class="count">' + shown.length + ' of ' + all.length + ' shipment' + (all.length === 1 ? '' : 's') + '</p>' +
      '<div class="slist">' + (shown.length ? shown.map(card).join('') : '<div class="empty">No shipments match.' + (all.length ? '' : ' Your shipments appear here once Novus uploads them.') + '</div>') + '</div>' +
      '<p class="foot-note">Updated by Novus at 9 AM, 1 PM and 5 PM' + (DB.demo ? ' · sample data' : '') + '</p><p class="foot-note" id="bioLine"></p>';
    if (B) B.supported().then(function (ok) {
      var el = document.getElementById('bioLine'); if (!ok || !el) return;
      var on = B.account() && B.account().user === cur.s.user;
      el.innerHTML = FP + (on ? ' Fingerprint / Face ID sign-in is on · <button type="button" class="linkbtn" id="bioT">Turn off</button>' : ' <button type="button" class="linkbtn" id="bioT">Turn on fingerprint / Face ID sign-in</button>');
      document.getElementById('bioT').addEventListener('click', function () {
        if (on) { B.remove(); listView(cur); return; }
        B.enroll({ company: cur.c.id, user: cur.s.user, name: cur.s.name }).then(function (r) { if (r.error) el.lastChild.textContent = ' ' + r.error; else listView(cur); });
      });
    });
    document.getElementById('out').addEventListener('click', function () { setSession(null); filter = 'all'; query = ''; route(); });
    Array.prototype.forEach.call(root.querySelectorAll('[data-f]'), function (b) { b.addEventListener('click', function () { filter = filter === b.dataset.f && b.classList.contains('tile') ? 'all' : b.dataset.f; listView(cur); }); });
    var q = document.getElementById('q');
    q.addEventListener('input', function () { query = q.value; var pos = q.selectionStart; listView(cur); var q2 = document.getElementById('q'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } });
    Array.prototype.forEach.call(root.querySelectorAll('[data-no]'), function (a) { a.addEventListener('click', function (e) { e.preventDefault(); location.hash = '#/s/' + encodeURIComponent(a.dataset.no); }); });
  }
  function card(sh) {
    var st = msState(sh), t = tone(sh);
    var when = sh.status === 'Delivered' ? 'Delivered ' + shortDate(deliveredOn(sh)) : sh.etaDate ? 'ETA ' + shortDate(sh.etaDate) : 'ETA to be confirmed';
    return '<a class="scard" href="#/s/' + encodeURIComponent(sh.no) + '" data-no="' + esc(sh.no) + '">' +
      '<div class="sc-top"><span class="mono">' + esc(sh.no) + '</span><span class="badge ' + t + '">' + esc(t === 'act' ? 'Action needed' : statusText(sh)) + '</span></div>' +
      '<div class="sc-route">' + esc(sh.origin) + ' <i>→</i> ' + esc(sh.destination) + '</div>' +
      '<div class="mini">' + st.map(function (x) { return '<i class="' + x + '"></i>'; }).join('') + '</div>' +
      '<div class="sc-bot"><span>' + esc(sh.mode || sh.direction) + '</span><b>' + esc(when) + '</b></div></a>';
  }

  /* ---------------- one shipment ---------------- */
  function detailView(cur, no) {
    var sh = shipments(cur.c).filter(function (x) { return x.no === no; })[0];
    if (!sh) { root.innerHTML = '<header class="ahead slim"><button class="iconbtn" type="button" id="bk" aria-label="Back">' + ic('back') + '</button><h2>Shipment</h2></header><div class="empty">This shipment is not in your company’s list.</div>'; document.getElementById('bk').addEventListener('click', function () { location.hash = '#/'; }); return; }
    var st = msState(sh), t = tone(sh), del = sh.status === 'Delivered';
    // timeline: the latest dated step of each milestone, newest first, plus the next one
    var items = [];
    MS.forEach(function (m, i) {
      var ev = sh.events.filter(function (e) { return e[5] && m.statuses.indexOf(e[4]) > -1; }).pop();
      if (ev) items.push({ m: m, i: i, date: ev[5], text: ev[2], state: st[i] });
    });
    var nextI = st.indexOf('todo'), nextEv = nextI > -1 && st[nextI - 1] !== 'todo' ? MS[nextI] : null;
    items.reverse();
    root.innerHTML =
      '<header class="ahead slim"><button class="iconbtn" type="button" id="bk" aria-label="Back to all shipments">' + ic('back') + '</button><h2 class="mono">' + esc(sh.no) + '</h2></header>' +
      '<section class="hero-card">' +
      '<p class="route">' + esc(sh.origin) + ' → ' + esc(sh.destination) + '</p>' +
      '<div class="eta-row"><div><small>' + (del ? 'Delivered on' : 'Estimated arrival') + '</small><b>' + esc(del ? longDate(deliveredOn(sh)) : (longDate(sh.etaDate) || 'To be confirmed')) + '</b></div>' +
      '<span class="badge ' + t + '"><i></i>' + esc(statusText(sh)) + '</span></div>' +
      '<ol class="stepper">' + MS.map(function (m, i) { return '<li class="' + st[i] + '"><span>' + (st[i] === 'done' ? ic('check') : ic(m.icon)) + '</span><em>' + m.label + '</em></li>'; }).join('') + '</ol>' +
      '</section>' +
      delayBox(sh) +
      '<h3 class="sec">Shipment timeline</h3>' +
      '<ol class="tline">' +
      (nextEv && !del ? '<li class="next"><span class="dot">' + ic(nextEv.icon) + '</span><div class="tcard"><div class="tc-h"><small>Next</small><span class="badge ghost">Coming up</span></div><b>' + nextEv.label + '</b><p>Novus updates this as soon as it happens.</p></div></li>' : '') +
      items.map(function (x) {
        var now = x.state === 'now';
        return '<li class="' + (now ? 'now' : 'done') + '"><span class="dot">' + (now ? ic(x.m.icon) : ic('check')) + '</span><div class="tcard' + (now ? ' hl' : '') + '"><div class="tc-h"><small>' + esc(dateTime(x.date)) + '</small><span class="badge ' + (now ? 'go' : 'dark') + '">' + (now ? 'In progress' : '✓ Completed') + '</span></div><b>' + esc(x.m.label === 'Customs' && x.state === 'done' ? 'Customs clearance completed' : x.text) + '</b>' +
          (x.m.label === 'Customs' ? '<p class="lcb">' + ic('shield') + 'Handled by Novus’s Licensed Customs Brokers</p>' : '') + '</div></li>';
      }).join('') +
      (items.length ? '' : '<li class="next"><span class="dot">' + ic('ship') + '</span><div class="tcard"><b>Booking confirmed</b><p>The first milestone shows here once your cargo departs.</p></div></li>') +
      '</ol>' +
      '<section class="kvcard"><dl>' +
      (sh.hbl ? '<dt>HBL / HAWB</dt><dd class="mono">' + esc(sh.hbl) + '</dd>' : '') +
      (sh.container ? '<dt>Container / AWB</dt><dd class="mono">' + esc(sh.container) + '</dd>' : '') +
      (sh.vessel ? '<dt>Vessel / flight</dt><dd>' + esc(sh.vessel) + '</dd>' : '') +
      (sh.carrier ? '<dt>Carrier</dt><dd>' + esc(sh.carrier) + '</dd>' : '') +
      '<dt>Mode</dt><dd>' + esc([sh.mode, sh.direction].filter(Boolean).join(' · ')) + '</dd>' +
      '<dt>Delivering to</dt><dd>' + esc(sh.consignee || cur.c.name) + '</dd>' +
      '</dl></section>' +
      '<p class="foot-note">Last update ' + esc(sh.updatedLabel || '—') + (DB.demo ? ' · sample data' : '') + '</p>';
    document.getElementById('bk').addEventListener('click', function () { location.hash = '#/'; });
    root.scrollTop = 0; window.scrollTo(0, 0);
  }
  function delayBox(sh) {
    var dl = sh.delay; if (!dl) return '';
    if (dl.customer) return '<section class="dbox act">' + ic('alert') + '<div><b>Action needed from you</b><p>' + esc(dl.reason || 'Novus needs something from you to continue. Please contact your Novus representative.') + '</p><small>Waiting since ' + esc(dl.sinceLabel || 'recently') + '</small></div></section>';
    return '<section class="dbox">' + ic('alert') + '<div><b>Delayed · ' + esc(dl.label) + '</b><p>' + esc(dl.reason || 'Novus is following it up.') + ' Nothing is needed from you.</p></div></section>';
  }

  /* ---------------- routing ---------------- */
  function route() {
    var cur = current();
    if (!cur || cur.off) return loginView(cur && cur.off ? 'Your account was turned off. Please contact your Novus representative.' : '');
    var m = location.hash.match(/^#\/s\/(.+)$/);
    if (m) detailView(cur, decodeURIComponent(m[1])); else listView(cur);
  }
  window.addEventListener('hashchange', route);
  DB.ready().then(function () {
    route();
    DB.onChange(function () { if (!document.activeElement || document.activeElement.id !== 'q') route(); });
    C.onChange(route);
  });
})();
