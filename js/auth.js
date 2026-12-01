/* Novus · sign-in and first-admin setup (login.html, setup.html), plus small helpers
   shared by account.html and staff.html (window.NovusAuth). Live site only. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function call(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: 'same-origin',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Something went wrong (' + r.status + '). Please try again.'); e.status = r.status; e.data = j; throw e; }
        return j;
      });
    }, function () { throw new Error('Can’t reach the server. Check your internet connection and try again.'); });
  }
  function say(el, text, kind) { if (!el) return; el.textContent = text || ''; el.className = 'form-msg' + (kind ? ' ' + kind : ''); }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Please wait…'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }
  function wireShow(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-show]'), function (b) {
      b.addEventListener('click', function () {
        var i = document.getElementById(b.getAttribute('data-show')), show = i.type === 'password';
        i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
        b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    });
  }
  function safeNext(n) { return /^[a-z]+\.html$/.test(n || '') ? n : ''; }
  window.NovusAuth = { call: call, say: say, busy: busy, wireShow: wireShow };
  wireShow();

  function demoOnly(form) {
    if (window.NOVUS_LIVE) return false;
    var b = document.createElement('div'); b.className = 'banner info';
    b.textContent = 'Staff sign-in works on the live Novus site. This demo copy has no server, so team pages here open without signing in.';
    form.insertBefore(b, form.querySelector('.fld'));
    Array.prototype.forEach.call(form.querySelectorAll('input,button[type=submit]'), function (x) { x.disabled = true; });
    return true;
  }

  /* ---------------- login.html ---------------- */
  var pwForm = document.body.getAttribute('data-page') === 'login' ? $('#pwForm') : null;
  if (pwForm && !demoOnly(pwForm)) {
    var qs = new URLSearchParams(location.search), next = safeNext(qs.get('next')), ticket = null;
    if (qs.get('expired')) $('#pwBanner').innerHTML = '<div class="banner warn">You were signed out to keep Novus data safe (no activity, or your session ended). Please sign in again.</div>';
    if (qs.get('out')) $('#pwBanner').innerHTML = '<div class="banner ok">You are signed out.</div>';
    try { history.replaceState(null, '', 'login.html' + (next ? '?next=' + next : '')); } catch (e) { }
    $('#email').focus();

    pwForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('#email').value.trim(), pw = $('#password').value, btn = $('#pwBtn'), msg = $('#pwMsg');
      if (!email || !pw) return say(msg, 'Please enter your email and password.', 'bad');
      busy(btn, true, 'Signing in…'); say(msg, '');
      call('POST', '/api/auth/login', { email: email, password: pw, next: next }).then(function (j) {
        if (j.twoStep) {
          ticket = j.ticket; $('#password').value = '';
          pwForm.hidden = true; $('#codeForm').hidden = false; $('#code').focus();
          return;
        }
        location.replace(j.next || 'account.html');
      }).catch(function (err) {
        busy(btn, false); say(msg, err.message, 'bad'); $('#password').value = ''; $('#password').focus();
      });
    });

    $('#codeForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var code = $('#code').value.replace(/\D/g, ''), btn = $('#codeBtn'), msg = $('#codeMsg');
      if (code.length !== 6) return say(msg, 'Please type all 6 digits.', 'bad');
      busy(btn, true, 'Checking…'); say(msg, '');
      call('POST', '/api/auth/2step', { ticket: ticket, code: code, next: next }).then(function (j) {
        location.replace(j.next || 'account.html');
      }).catch(function (err) {
        busy(btn, false); $('#code').value = '';
        if (err.data && err.data.restart) { location.replace('login.html?expired=1' + (next ? '&next=' + next : '')); return; }
        say(msg, err.message, 'bad'); $('#code').focus();
      });
    });
    $('#code').addEventListener('input', function () {
      var v = this.value.replace(/\D/g, '').slice(0, 6); this.value = v;
      if (v.length === 6) $('#codeForm').requestSubmit();
    });
  }

  /* ---------------- setup.html ---------------- */
  var setupForm = document.body.getAttribute('data-page') === 'setup' ? $('#setupForm') : null;
  if (setupForm && !demoOnly(setupForm)) {
    setupForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('#setupBtn'), msg = $('#setupMsg');
      busy(btn, true, 'Creating…'); say(msg, '');
      call('POST', '/api/setup', { token: $('#token').value.trim(), name: $('#name').value.trim(), email: $('#email').value.trim(), password: $('#password').value })
        .then(function () {
          setupForm.innerHTML = '<h1>Admin account created</h1><p class="sub">Next: sign in. You will be asked to turn on 2-step sign-in with an authenticator app on your phone.</p><a class="btn lg" href="login.html">Go to sign-in</a>';
        })
        .catch(function (err) { busy(btn, false); say(msg, err.message, 'bad'); });
    });
  }
})();
