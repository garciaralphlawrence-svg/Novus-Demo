/* =====================================================================
   NOVUS · KEY CLIENT ACCOUNTS  (window.NovusClients)
   ---------------------------------------------------------------------
   Each key client COMPANY has its own sign-in for the Novus Client app
   (app.html). A company can have several users. After sign-in the app
   lists every shipment whose client / consignee / customer name is one
   of the company's "names in your export", so nobody types reference
   numbers and nobody sees another company's cargo.

   DEMO: sample companies below, staff changes kept in this browser
   (localStorage). Passwords are stored only as salted SHA-256 hashes.
   LIVE: accounts live in the server database, passwords use the same
   PBKDF2 + pepper as staff accounts, and the server returns ONLY the
   signed-in company's shipments.
   ===================================================================== */
(function (root) {
  'use strict';
  var KEY = 'novus.clients.v1', SALT = 'novus-demo-client';
  var SEED = [
    { id: 'bayside', name: 'Bayside Industrial Supply Inc.', names: ['Bayside Industrial Supply Inc.'], active: true,
      users: [
        { user: 'bayside.ops', name: 'Logistics team', hash: '039d645b989f301723d04c3b75c599a667c6650c12688ee36ec57db44f9e8757', active: true },
        { user: 'bayside.buyer', name: 'Purchasing team', hash: 'a76ca875823beaec3c175311b9c1a8624ce89763fce5d116aad3360f8ff8f1ae', active: true }
      ] },
    { id: 'luntian', name: 'Luntian Foods Corp.', names: ['Luntian Foods Corp.'], active: true,
      users: [{ user: 'luntian', name: 'Import desk', hash: '233aa844a0aae503c2507941698a2993d0cc93e75047f928bd12ccd5a3b38b10', active: true }] },
    { id: 'isla', name: 'Isla Retail Stores Inc.', names: ['Isla Retail Stores Inc.'], active: true,
      users: [{ user: 'isla', name: 'Store operations', hash: 'c20511515fc110bf7a689e7acbda6db8004831c1de88f00c61f87ca8b22b3217', active: true }] }
  ];
  var DEMO_PASSWORD = 'demo1234';
  var listeners = [];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function load() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && Array.isArray(v.companies)) return v.companies; } catch (e) { }
    return clone(SEED);
  }
  var companies = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ companies: companies })); } catch (e) { } listeners.forEach(function (f) { try { f(); } catch (e) { } }); }
  function normUser(u) { return String(u || '').trim().toLowerCase(); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function hash(user, pass) {
    var data = new TextEncoder().encode(SALT + '|' + normUser(user) + '|' + String(pass || ''));
    return root.crypto.subtle.digest('SHA-256', data).then(hex);
  }
  function findUser(user) {
    user = normUser(user);
    for (var i = 0; i < companies.length; i++) for (var j = 0; j < companies[i].users.length; j++) if (companies[i].users[j].user === user) return { c: companies[i], u: companies[i].users[j] };
    return null;
  }
  function byId(id) { for (var i = 0; i < companies.length; i++) if (companies[i].id === id) return companies[i]; return null; }
  function slug(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'client'; }
  function tempPassword() {
    var a = 'abcdefghjkmnpqrstuvwxyz23456789', r = new Uint32Array(10), out = '';
    root.crypto.getRandomValues(r); for (var i = 0; i < 10; i++) out += a[r[i] % a.length];
    return out;
  }

  /* sign-in: one answer for every failure (never says whether the username exists) */
  var FAIL_KEY = 'novus.client.fails';
  function signIn(user, pass) {
    pass = String(pass || '').trim();   // phone keyboards sometimes add a space at the end
    // demo only: the sample accounts always work with the demo password, even if a password was reset or an
    // account turned off on clients.html in this browser, so a visitor is never stuck
    var seedHit = SEED.filter(function (c) { return c.users.some(function (u) { return u.user === normUser(user); }); })[0];
    if (seedHit && pass.toLowerCase() === DEMO_PASSWORD) {
      var cur = byId(seedHit.id);
      if (!cur || !findUser(user) || !findUser(user).u.active || !cur.active) { companies = clone(SEED); save(); }
      else { var fu = findUser(user); return hash(user, DEMO_PASSWORD).then(function (h) { fu.u.hash = h; save(); try { sessionStorage.removeItem(FAIL_KEY); } catch (e) { } return { company: clone(fu.c), user: { user: fu.u.user, name: fu.u.name } }; }); }
      var again = findUser(user);
      try { sessionStorage.removeItem(FAIL_KEY); } catch (e) { }
      return Promise.resolve({ company: clone(again.c), user: { user: again.u.user, name: again.u.name } });
    }
    var f; try { f = JSON.parse(sessionStorage.getItem(FAIL_KEY) || '{"n":0,"until":0}'); } catch (e) { f = { n: 0, until: 0 }; }
    if (f.until > Date.now()) return Promise.resolve({ error: 'Too many tries. Please wait ' + Math.ceil((f.until - Date.now()) / 1000) + ' seconds.' });
    var hit = findUser(user);
    return hash(user, pass).then(function (h) {
      if (hit && hit.u.hash === h && hit.u.active && hit.c.active) {
        try { sessionStorage.removeItem(FAIL_KEY); } catch (e) { }
        return { company: clone(hit.c), user: { user: hit.u.user, name: hit.u.name } };
      }
      f.n = (f.n || 0) + 1; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
      try { sessionStorage.setItem(FAIL_KEY, JSON.stringify(f)); } catch (e) { }
      return { error: 'The username or password is not correct, or the account is turned off. Please check with your Novus representative.' };
    });
  }

  root.NovusClients = {
    DEMO_PASSWORD: DEMO_PASSWORD,
    list: function () { return clone(companies); },
    get: function (id) { var c = byId(id); return c ? clone(c) : null; },
    signIn: signIn,
    addCompany: function (name, names) {
      name = String(name || '').trim(); if (name.length < 3) return { error: 'Please type the company name.' };
      var id = slug(name), n = 2; while (byId(id)) id = slug(name) + '-' + n++;
      var list = (names || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
      if (list.indexOf(name) < 0) list.unshift(name);
      companies.push({ id: id, name: name, names: list, active: true, users: [] }); save();
      return { id: id };
    },
    setNames: function (id, names) { var c = byId(id); if (!c) return; c.names = names.map(function (x) { return String(x).trim(); }).filter(Boolean); save(); },
    addUser: function (id, user, name) {
      var c = byId(id); user = normUser(user);
      if (!c) return Promise.resolve({ error: 'Company not found.' });
      if (!/^[a-z0-9._-]{3,30}$/.test(user)) return Promise.resolve({ error: 'Username: 3 to 30 letters, numbers, dots, dashes or underscores.' });
      if (findUser(user)) return Promise.resolve({ error: 'That username is already taken.' });
      var pw = tempPassword();
      return hash(user, pw).then(function (h) { c.users.push({ user: user, name: String(name || '').trim() || user, hash: h, active: true }); save(); return { user: user, password: pw }; });
    },
    resetPassword: function (user) {
      var hit = findUser(user); if (!hit) return Promise.resolve({ error: 'User not found.' });
      var pw = tempPassword();
      return hash(user, pw).then(function (h) { hit.u.hash = h; save(); return { user: hit.u.user, password: pw }; });
    },
    setUserActive: function (user, on) { var hit = findUser(user); if (hit) { hit.u.active = !!on; save(); } },
    setCompanyActive: function (id, on) { var c = byId(id); if (c) { c.active = !!on; save(); } },
    reset: function () { companies = clone(SEED); try { localStorage.removeItem(KEY); } catch (e) { } save(); },
    onChange: function (fn) { listeners.push(fn); }
  };
  try { root.addEventListener('storage', function (e) { if (e.key === KEY) { companies = load(); listeners.forEach(function (f) { try { f(); } catch (x) { } }); } }); } catch (e) { }
})(window);
