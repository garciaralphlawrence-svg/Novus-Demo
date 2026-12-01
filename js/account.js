/* Novus · My account (account.html): password, 2-step sign-in, sign out. Live site only. */
(function () {
  'use strict';
  var A = window.NovusAuth, $ = function (s) { return document.querySelector(s); };
  var ROLE_HELP = { operations: 'Operations', hr: 'HR', management: 'Management', admin: 'Admin' };
  var me = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  if (!window.NOVUS_LIVE) {
    $('#who').textContent = 'Accounts work on the live Novus site. This demo copy has no server.';
    Array.prototype.forEach.call(document.querySelectorAll('input,button'), function (x) { x.disabled = true; });
    return;
  }

  function confirmBox(title, text, yes) {
    var d = $('#confirmDlg');
    $('#cfH').textContent = title; $('#cfP').textContent = text; $('#cfYes').textContent = yes || 'Yes';
    return new Promise(function (res) {
      function done(v) { $('#cfYes').onclick = $('#cfNo').onclick = null; d.close(); res(v); }
      $('#cfYes').onclick = function () { done(true); }; $('#cfNo').onclick = function () { done(false); };
      d.addEventListener('cancel', function () { done(false); }, { once: true });
      d.showModal();
    });
  }

  function render() {
    $('#who').textContent = 'Signed in as ' + me.name + ' · ' + me.roleNames.join(', ');
    $('#idleMin').textContent = me.idleMinutes;
    $('#details').innerHTML = '<dt>Name</dt><dd>' + esc(me.name) + '</dd><dt>Email</dt><dd>' + esc(me.email) + '</dd><dt>Roles</dt><dd><span class="role-chips">' +
      me.roles.map(function (r) { return '<span class="role-chip ' + r + '">' + esc(ROLE_HELP[r] || r) + '</span>'; }).join('') + '</span></dd>' +
      '<dt>Pages you can open</dt><dd>' + esc(me.pages.filter(function (p) { return p !== 'account.html'; }).map(function (p) { return { 'dashboard.html': 'Operations dashboard', 'updates.html': 'Shipment updates', 'boardroom.html': 'Boardroom screen', 'applicants.html': 'Applicants', 'visibility.html': 'AI visibility', 'staff.html': 'Staff accounts' }[p] || p; }).join(', ') || 'None yet') + '</dd>';
    var b = '';
    if (me.mustChange) b = '<div class="banner warn"><b>Step 1: choose your own password.</b> You signed in with a one-time password from an admin. Set your own below to continue.</div>';
    else if (me.needs2fa) b = '<div class="banner warn"><b>One more step: turn on 2-step sign-in.</b> Your role can see sensitive Novus data, so it needs a code from your phone. Set it up below to continue.</div>';
    else if (new URLSearchParams(location.search).get('ready')) b = '<div class="banner ok">All set. Your account is ready. <a href="' + esc(me.home) + '">Go to my page</a></div>';
    $('#setupBanner').innerHTML = b;
    $('#pwCard').style.outline = me.mustChange ? '2px solid var(--warn)' : '';
    $('#tfCard').style.outline = !me.mustChange && me.needs2fa ? '2px solid var(--warn)' : '';
    renderTwoStep();
    if (me.mustChange) $('#cur').focus();
  }

  function renderTwoStep() {
    var body = $('#tfBody');
    $('#tfPill').innerHTML = me.twoStep ? '<span class="pill ok"><span class="dot"></span>On</span>' : '<span class="pill warn"><span class="dot"></span>Off</span>';
    if (me.mustChange) { body.innerHTML = '<p style="color:var(--muted);font-size:14px">Change your password first, then set this up.</p>'; return; }
    if (me.twoStep) {
      body.innerHTML = '<p style="font-size:14px">2-step sign-in is on. Keep your authenticator app on your phone. If you change phones, ask an admin to reset it, then set it up again.</p>' +
        (me.twoStepRequired ? '<p style="font-size:13px;color:var(--muted);margin-top:8px">Your role needs it, so it can’t be turned off.</p>'
          : '<form id="offForm" style="margin-top:12px" novalidate><div class="fld"><label for="offPw">Your password (to turn it off)</label><input id="offPw" type="password" autocomplete="current-password" maxlength="200"></div><button class="btn sm ghost" type="submit">Turn off 2-step sign-in</button></form>');
      var off = $('#offForm');
      if (off) off.addEventListener('submit', function (e) {
        e.preventDefault();
        confirmBox('Turn off 2-step sign-in?', 'Your account will be protected by your password only.', 'Turn off').then(function (ok) {
          if (!ok) return;
          A.call('POST', '/api/auth/2step/off', { password: $('#offPw').value }).then(function (j) { me = j.me; render(); A.say($('#tfMsg'), '2-step sign-in is off.', 'ok'); })
            .catch(function (err) { A.say($('#tfMsg'), err.message, 'bad'); });
        });
      });
      return;
    }
    body.innerHTML = '<ol class="steps-ol"><li>Install <b>Google Authenticator</b> or <b>Microsoft Authenticator</b> on your phone (free).</li><li>Tap <b>Start setup</b>, then scan the square code with the app.</li><li>Type the 6-digit code the app shows.</li></ol>' +
      '<button class="btn" type="button" id="tfStart" style="margin-top:12px">Start setup</button><div id="tfSetup"></div>';
    $('#tfStart').addEventListener('click', startSetup);
  }

  function startSetup() {
    var btn = $('#tfStart'); A.busy(btn, true, 'Preparing…'); A.say($('#tfMsg'), '');
    A.call('POST', '/api/auth/2step/start').then(function (j) {
      btn.style.display = 'none';
      var qr = window.qrcode(0, 'M'); qr.addData(j.uri); qr.make();
      $('#tfSetup').innerHTML = '<div class="qr-box"><div class="qr"><img alt="Square code to scan with your authenticator app" src="' + qr.createDataURL(5, 0) + '"></div>' +
        '<div style="flex:1;min-width:200px;font-size:13.5px">Can’t scan? In the app choose “Enter a setup key” and type:<code class="secret">' + esc(j.secret.replace(/(.{4})/g, '$1 ').trim()) + '</code><span style="color:var(--muted);font-size:12.5px">Keep this private. Don’t screenshot or share it.</span></div></div>' +
        '<form id="tfForm" novalidate><div class="fld"><label for="tfCode">6-digit code from the app</label><input id="tfCode" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" style="max-width:220px"></div><button class="btn" type="submit" id="tfBtn">Turn on 2-step sign-in</button></form>';
      $('#tfCode').focus();
      $('#tfForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var b = $('#tfBtn'); A.busy(b, true, 'Checking…');
        A.call('POST', '/api/auth/2step/confirm', { code: $('#tfCode').value.replace(/\D/g, '') }).then(function (r) {
          var wasNeeded = me.needs2fa; me = r.me;
          if (wasNeeded && !me.mustChange && !me.needs2fa) { location.replace('account.html?ready=1'); return; }
          render(); A.say($('#tfMsg'), '2-step sign-in is on. You will be asked for a code each time you sign in.', 'ok');
        }).catch(function (err) { A.busy(b, false); A.say($('#tfMsg'), err.message, 'bad'); $('#tfCode').select(); });
      });
    }).catch(function (err) { A.busy(btn, false); A.say($('#tfMsg'), err.message, 'bad'); });
  }

  $('#pwForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#pwMsg'), btn = $('#pwBtn'), npw = $('#npw').value;
    if (!$('#cur').value || !npw) return A.say(msg, 'Please fill in both passwords.', 'bad');
    if (npw !== $('#npw2').value) return A.say(msg, 'The two new passwords don’t match.', 'bad');
    if (npw.length < 12) return A.say(msg, 'Use at least 12 characters.', 'bad');
    A.busy(btn, true, 'Saving…');
    A.call('POST', '/api/auth/password', { current: $('#cur').value, password: npw }).then(function (j) {
      A.busy(btn, false); $('#pwForm').reset();
      var wasMust = me.mustChange; me = j.me;
      if (wasMust && !me.needs2fa) { location.replace('account.html?ready=1'); return; }
      render(); A.say($('#pwMsg'), 'Password changed. Your other devices were signed out.', 'ok');
    }).catch(function (err) { A.busy(btn, false); A.say(msg, err.message, 'bad'); });
  });

  $('#outBtn').addEventListener('click', function () {
    A.call('POST', '/api/auth/logout', {}).then(function () { location.replace('login.html?out=1'); }, function () { location.replace('login.html?out=1'); });
  });

  A.call('GET', '/api/auth/me').then(function (j) { me = j; render(); })
    .catch(function (err) { if (err.status === 401) location.replace('login.html?expired=1&next=account.html'); else $('#who').textContent = err.message; });
})();
