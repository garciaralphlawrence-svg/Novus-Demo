/* Novus · added by the server to every staff page on the LIVE site (see server/worker.js).
   - shows who is signed in, with "My account" and "Sign out"
   - hides links to pages this person's role can't open (the server blocks them anyway)
   - signs the person out after the idle limit, with a 2-minute warning
   The Boardroom screen is a display, so it skips the idle sign-out (its 12-hour limit still applies). */
(function () {
  'use strict';
  var page = (location.pathname.split('/').pop() || '').toLowerCase();
  var STAFF = ['dashboard.html', 'updates.html', 'boardroom.html', 'applicants.html', 'visibility.html', 'staff.html'];
  var NAMES = { operations: 'Operations', hr: 'HR', management: 'Management', admin: 'Admin' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function post(path, body) { return fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); }
  function signOut(reason) {
    post('/api/auth/logout', { reason: reason }).catch(function () { }).then(function () {
      location.replace(reason === 'idle' ? 'login.html?expired=1&next=' + encodeURIComponent(page) : 'login.html?out=1');
    });
  }

  fetch('/api/auth/me', { credentials: 'same-origin' }).then(function (r) {
    if (r.status === 401) { location.replace('login.html?expired=1&next=' + encodeURIComponent(page)); return null; }
    return r.ok ? r.json() : null;
  }).then(function (me) {
    if (!me) return;
    // hide links this role can't open
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) {
      var h = (a.getAttribute('href') || '').toLowerCase();
      if (STAFF.indexOf(h) > -1 && me.pages.indexOf(h) === -1) a.remove();
    });
    // sidebar: admins get a link to Staff accounts
    var nav = document.querySelector('.side nav');
    if (nav && me.pages.indexOf('staff.html') > -1 && !nav.querySelector('a[href="staff.html"]')) {
      var first = nav.querySelector('small:nth-of-type(2)');
      var a = document.createElement('a'); a.href = 'staff.html'; if (page === 'staff.html') a.className = 'on';
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>Staff accounts';
      nav.insertBefore(a, first || null);
    }
    var mnav = document.querySelector('.mtop nav');
    if (mnav) {
      if (me.pages.indexOf('staff.html') > -1 && !mnav.querySelector('a[href="staff.html"]')) { var ma = document.createElement('a'); ma.href = 'staff.html'; ma.textContent = 'Staff accounts'; mnav.appendChild(ma); }
      var acc = document.createElement('a'); acc.href = 'account.html'; acc.textContent = 'My account'; mnav.appendChild(acc);
      var mo = document.createElement('a'); mo.href = '#'; mo.className = 'm-signout'; mo.textContent = 'Sign out';
      mo.addEventListener('click', function (e) { e.preventDefault(); signOut('user'); }); mnav.appendChild(mo);
    }
    // who is signed in
    var foot = document.querySelector('.side .side-foot');
    if (foot) {
      var box = document.createElement('div'); box.className = 'me-box';
      box.innerHTML = '<b title="' + esc(me.email) + '">' + esc(me.name) + '</b><small>' + esc(me.roles.map(function (r) { return NAMES[r] || r; }).join(' · ')) + '</small>' +
        '<div class="me-acts"><a href="account.html">My account</a><button type="button">Sign out</button></div>';
      box.querySelector('button').addEventListener('click', function () { signOut('user'); });
      foot.innerHTML = ''; foot.appendChild(box);
    }
    // live data: the "demo database" notes don't apply
    Array.prototype.forEach.call(document.querySelectorAll('.db-note'), function (n) { n.style.display = 'none'; });
    if (page !== 'boardroom.html') idle(me.idleMinutes || 30);
  });

  /* ---------- idle sign-out ---------- */
  function idle(minutes) {
    var limit = minutes * 60000, warnAt = limit - 2 * 60000, last = Date.now(), lastPing = Date.now(), warned = null;
    function activity() {
      last = Date.now();
      if (warned) { warned.remove(); warned = null; }
      if (Date.now() - lastPing > 4 * 60000) { lastPing = Date.now(); fetch('/api/auth/me', { credentials: 'same-origin' }).then(function (r) { if (r.status === 401) signOut('idle'); }).catch(function () { }); }
    }
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) { window.addEventListener(ev, activity, { passive: true }); });
    setInterval(function () {
      var quiet = Date.now() - last;
      if (quiet >= limit) return signOut('idle');
      if (quiet >= warnAt && !warned) {
        warned = document.createElement('div'); warned.className = 'idle-warn'; warned.setAttribute('role', 'alert');
        warned.innerHTML = '<b>Still there?</b><br>To keep Novus data safe, you will be signed out in 2 minutes.<br><button class="btn sm" type="button">Stay signed in</button>';
        warned.querySelector('button').addEventListener('click', function () { lastPing = 0; activity(); });
        document.body.appendChild(warned);
      }
    }, 15000);
  }
})();
