/* Novus · Staff accounts (staff.html): admins add people, set roles, reset passwords / 2-step,
   switch accounts off, make upload API keys and read the activity log. Live site only.
   Everything is re-checked on the server; this page only shows the buttons. */
(function () {
  'use strict';
  var A = window.NovusAuth, $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var ROLES = { operations: 'Operations', hr: 'HR', management: 'Management', admin: 'Admin' };
  var ORDER = ['operations', 'hr', 'management', 'admin'];
  var users = [], meId = null, editing = null, log = [];

  if (!window.NOVUS_LIVE) {
    $('#uSub').textContent = 'Staff accounts work on the live Novus site. This demo copy has no server.';
    $$('input,button').forEach(function (x) { x.disabled = true; });
    return;
  }

  function when(ms) {
    if (!ms) return 'Never';
    var d = new Date(ms), diff = (Date.now() - ms) / 60000;
    if (diff < 1) return 'Just now';
    if (diff < 60) return Math.round(diff) + ' min ago';
    return d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function confirmBox(title, text, yes) {
    var d = $('#confirmDlg');
    $('#cfH').textContent = title; $('#cfP').textContent = text; $('#cfYes').textContent = yes || 'Yes';
    return new Promise(function (res) {
      function done(v) { $('#cfYes').onclick = $('#cfNo').onclick = null; if (d.open) d.close(); res(v); }
      $('#cfYes').onclick = function () { done(true); }; $('#cfNo').onclick = function () { done(false); };
      d.addEventListener('cancel', function () { done(false); }, { once: true });
      d.showModal();
    });
  }
  function onceBox(host, title, secret, note) {
    host.innerHTML = '<div class="once" role="status"><b>' + esc(title) + '</b><code>' + esc(secret) + '</code>' +
      '<button class="btn sm" type="button" data-copy>Copy</button> <button class="btn sm ghost" type="button" data-hide>I’ve saved it, hide</button><p style="margin-top:8px">' + esc(note) + '</p></div>';
    $('[data-copy]', host).addEventListener('click', function () {
      var b = this;
      (navigator.clipboard ? navigator.clipboard.writeText(secret) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Select and copy it'; });
    });
    $('[data-hide]', host).addEventListener('click', function () { host.innerHTML = ''; });
  }
  function roleChecks(host, selected, idp) {
    host.innerHTML = ORDER.map(function (r) {
      return '<label><input type="checkbox" value="' + r + '" id="' + idp + r + '"' + (selected.indexOf(r) > -1 ? ' checked' : '') + '>' + ROLES[r] + '</label>';
    }).join('');
  }
  function checked(host) { return $$('input:checked', host).map(function (i) { return i.value; }); }

  /* ---------------- staff table ---------------- */
  function loadUsers() {
    return A.call('GET', '/api/admin/users').then(function (j) { users = j.users; meId = j.me; renderUsers(); })
      .catch(function (err) { $('#uSub').textContent = err.message; });
  }
  function statusPills(u) {
    var p = [];
    p.push(u.active ? '<span class="pill ok mini">Active</span>' : '<span class="pill bad mini">Switched off</span>');
    if (u.locked) p.push('<span class="pill bad mini">Locked</span>');
    if (u.must_change) p.push('<span class="pill warn mini">Must set password</span>');
    p.push(u.two_step ? '<span class="pill ok mini">2-step on</span>' : '<span class="pill warn mini">2-step off</span>');
    return p.join(' ');
  }
  function renderUsers() {
    var on = users.filter(function (u) { return u.active; }).length;
    $('#uSub').textContent = on + ' active · ' + (users.length - on) + ' switched off';
    var rows = users.map(function (u) {
      var self = u.id === meId;
      var r = '<tr class="' + (u.active ? '' : 'u-row-off') + '"><td><b>' + esc(u.name) + (self ? ' <span class="pill acc mini">You</span>' : '') + '</b><br><small style="color:var(--muted)">' + esc(u.email) + '</small></td>' +
        '<td><span class="role-chips">' + u.roles.map(function (x) { return '<span class="role-chip ' + x + '">' + esc(ROLES[x] || x) + '</span>'; }).join('') + '</span></td>' +
        '<td>' + statusPills(u) + '</td><td style="white-space:nowrap">' + esc(when(u.last_login)) + '</td>' +
        '<td><div class="u-acts">' +
        '<button class="btn sm ghost" type="button" data-a="edit" data-id="' + u.id + '">Edit roles</button>' +
        '<button class="btn sm ghost" type="button" data-a="reset-password" data-id="' + u.id + '">Reset password</button>' +
        (u.two_step && !self ? '<button class="btn sm ghost" type="button" data-a="reset-2step" data-id="' + u.id + '">Reset 2-step</button>' : '') +
        (u.locked ? '<button class="btn sm ghost" type="button" data-a="unlock" data-id="' + u.id + '">Unlock</button>' : '') +
        '<button class="btn sm ghost" type="button" data-a="signout" data-id="' + u.id + '">Sign out everywhere</button>' +
        (self ? '' : '<button class="btn sm ' + (u.active ? 'dark' : '') + '" type="button" data-a="toggle" data-id="' + u.id + '">' + (u.active ? 'Switch off' : 'Switch on') + '</button>') +
        '</div></td></tr>';
      if (editing === u.id) {
        r += '<tr class="edit-row"><td colspan="5"><form data-edit="' + u.id + '" novalidate><b style="font-size:13.5px">Roles for ' + esc(u.name) + '</b><div class="role-checks" id="eRoles"></div>' +
          '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" type="submit">Save roles</button><button class="btn sm ghost" type="button" data-cancel>Cancel</button></div>' +
          '<p class="role-help">Changing roles signs this person out, so the change applies right away.</p></form></td></tr>';
      }
      return r;
    }).join('');
    $('#uTbl').innerHTML = '<thead><tr><th>Person</th><th>Roles</th><th>Status</th><th>Last sign-in</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody>';
    if (editing) {
      var u = users.filter(function (x) { return x.id === editing; })[0];
      roleChecks($('#eRoles'), u.roles, 'e_');
      $('[data-edit]').addEventListener('submit', function (e) {
        e.preventDefault();
        var roles = checked($('#eRoles'));
        if (!roles.length) return A.say($('#uMsg'), 'Choose at least one role. To stop access, use “Switch off”.', 'bad');
        A.call('POST', '/api/admin/users/' + u.id, { roles: roles }).then(function () { editing = null; A.say($('#uMsg'), 'Roles saved for ' + u.name + '.', 'ok'); loadUsers(); loadLog(); })
          .catch(function (err) { A.say($('#uMsg'), err.message, 'bad'); });
      });
      $('[data-cancel]').addEventListener('click', function () { editing = null; renderUsers(); });
    }
  }
  $('#uTbl').addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var id = +b.getAttribute('data-id'), a = b.getAttribute('data-a'), u = users.filter(function (x) { return x.id === id; })[0];
    if (!u) return;
    A.say($('#uMsg'), ''); $('#uOnce').innerHTML = '';
    if (a === 'edit') { editing = editing === id ? null : id; renderUsers(); return; }
    var Q = {
      'reset-password': ['Reset ' + u.name + '’s password?', 'They will be signed out and get a new one-time password, which you will see once.', 'Reset password'],
      'reset-2step': ['Reset ' + u.name + '’s 2-step sign-in?', 'Use this if they lost or changed their phone. They will be signed out and must set it up again.', 'Reset 2-step'],
      'unlock': ['Unlock ' + u.name + '?', 'Only do this if you are sure the wrong tries were theirs.', 'Unlock'],
      'signout': ['Sign ' + u.name + ' out everywhere?', 'Use this if a device was lost or left signed in.', 'Sign out'],
      'toggle': u.active ? ['Switch off ' + u.name + '’s account?', 'They are signed out at once and can’t sign in until an admin switches the account back on. Use this when someone leaves Novus.', 'Switch off']
        : ['Switch on ' + u.name + '’s account?', 'They can sign in again with their current password.', 'Switch on']
    }[a];
    confirmBox(Q[0], Q[1], Q[2]).then(function (ok) {
      if (!ok) return;
      var req = a === 'toggle' ? A.call('POST', '/api/admin/users/' + id, { active: !u.active }) : A.call('POST', '/api/admin/users/' + id + '/' + a, {});
      req.then(function (j) {
        if (j.temp) onceBox($('#uOnce'), 'New one-time password for ' + u.name, j.temp, 'Shown only once. Give it to ' + u.name + ' privately. They must choose their own password when they sign in.');
        else A.say($('#uMsg'), { 'reset-2step': '2-step sign-in reset.', unlock: 'Account unlocked.', signout: u.name + ' was signed out everywhere.', toggle: u.active ? 'Account switched off.' : 'Account switched on.' }[a], 'ok');
        loadUsers(); loadLog();
      }).catch(function (err) { A.say($('#uMsg'), err.message, 'bad'); });
    });
  });

  /* ---------------- add a person ---------------- */
  roleChecks($('#aRoles'), [], 'a_');
  $('#addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#aName').value.trim(), email = $('#aEmail').value.trim(), roles = checked($('#aRoles')), btn = $('#addBtn'), msg = $('#addMsg');
    if (!name || !email) return A.say(msg, 'Please enter a name and email.', 'bad');
    if (!roles.length) return A.say(msg, 'Choose at least one role.', 'bad');
    A.busy(btn, true, 'Creating…'); A.say(msg, '');
    A.call('POST', '/api/admin/users', { name: name, email: email, roles: roles }).then(function (j) {
      A.busy(btn, false); $('#addForm').reset(); roleChecks($('#aRoles'), [], 'a_');
      onceBox($('#addOnce'), 'Account created. One-time password for ' + name + ':', j.temp, 'Shown only once. Give it to ' + name + ' privately with the sign-in address. They must choose their own password at first sign-in' + (roles.indexOf('admin') > -1 || roles.indexOf('management') > -1 ? ' and turn on 2-step sign-in.' : '.'));
      loadUsers(); loadLog();
    }).catch(function (err) { A.busy(btn, false); A.say(msg, err.message, 'bad'); });
  });

  /* ---------------- API keys ---------------- */
  function loadKeys() {
    return A.call('GET', '/api/admin/keys').then(function (j) {
      $('#kTbl').innerHTML = '<thead><tr><th>Name</th><th>Starts with</th><th>Made</th><th>Last used</th><th></th></tr></thead><tbody>' +
        (j.keys.length ? j.keys.map(function (k) {
          return '<tr class="' + (k.revoked ? 'u-row-off' : '') + '"><td><b>' + esc(k.label) + '</b></td><td class="mono">' + esc(k.prefix) + '…</td><td>' + esc(when(k.created_at)) + '</td><td>' + esc(when(k.last_used)) + '</td><td>' +
            (k.revoked ? '<span class="pill bad mini">Switched off</span>' : '<button class="btn sm dark" type="button" data-revoke="' + k.id + '" data-label="' + esc(k.label) + '">Switch off</button>') + '</td></tr>';
        }).join('') : '<tr><td colspan="5" style="color:var(--muted)">No keys yet.</td></tr>') + '</tbody>';
    });
  }
  $('#kTbl').addEventListener('click', function (e) {
    var b = e.target.closest('[data-revoke]'); if (!b) return;
    confirmBox('Switch off the key “' + b.getAttribute('data-label') + '”?', 'Anything using this key stops working at once. This can’t be undone; make a new key instead.', 'Switch off').then(function (ok) {
      if (ok) A.call('POST', '/api/admin/keys/' + b.getAttribute('data-revoke') + '/revoke', {}).then(function () { loadKeys(); loadLog(); });
    });
  });
  $('#keyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var label = $('#kLabel').value.trim(); if (!label) { $('#kLabel').focus(); return; }
    A.call('POST', '/api/admin/keys', { label: label }).then(function (j) {
      $('#kLabel').value = '';
      onceBox($('#kOnce'), 'New API key “' + label + '”', j.key, 'Shown only once. Put it in Novus’s system settings (as the Bearer key). Never email it or post it in chats.');
      loadKeys(); loadLog();
    }).catch(function (err) { $('#kOnce').innerHTML = '<p class="form-msg bad">' + esc(err.message) + '</p>'; });
  });

  /* ---------------- activity log ---------------- */
  var NICE = {
    login: 'Signed in', logout: 'Signed out', login_failed: 'Sign-in failed', login_blocked_locked: 'Sign-in blocked (locked)', account_locked: 'Account locked',
    password_changed: 'Changed password', password_change_failed: 'Password change failed', '2step_on': 'Turned on 2-step', '2step_off': 'Turned off 2-step',
    user_created: 'Added staff', user_updated: 'Changed account', password_reset_by_admin: 'Reset a password', '2step_reset_by_admin': 'Reset 2-step',
    user_unlocked: 'Unlocked account', user_signed_out_everywhere: 'Signed someone out', api_key_created: 'Made API key', api_key_revoked: 'Switched off API key',
    api_key_rejected: 'API key refused', shipments_saved: 'Saved shipments', setup_admin_created: 'First admin created', setup_failed: 'Setup code wrong'
  };
  var BAD = /failed|locked|rejected|blocked/;
  function loadLog() {
    return A.call('GET', '/api/admin/audit').then(function (j) { log = j.entries; renderLog(); });
  }
  function renderLog() {
    var q = $('#lFilter').value.trim().toLowerCase();
    var rows = log.filter(function (x) { return !q || [x.email, x.action, NICE[x.action], x.detail].join(' ').toLowerCase().indexOf(q) > -1; });
    $('#lTbl').innerHTML = '<thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th><th>Network</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (x) {
        return '<tr><td style="white-space:nowrap">' + esc(when(x.at)) + '</td><td>' + esc(x.email || '·') + '</td><td><span class="pill mini ' + (BAD.test(x.action) ? 'bad' : 'sim') + '">' + esc(NICE[x.action] || x.action) + '</span></td><td>' + esc(x.detail || '') + '</td><td class="mono">' + esc(x.ip || '') + '</td></tr>';
      }).join('') : '<tr><td colspan="5" style="color:var(--muted)">Nothing matches.</td></tr>') + '</tbody>';
  }
  $('#lFilter').addEventListener('input', renderLog);

  loadUsers(); loadKeys(); loadLog();
})();
