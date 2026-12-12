/* Staff page clients.html: manage key client companies and their sign-ins for the Novus Client app. */
(function () {
  'use strict';
  var C = window.NovusClients, DB = window.ShipmentDB;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function msg(el, text, kind) { el.textContent = text || ''; el.className = 'form-msg' + (kind ? ' ' + kind : ''); }
  var shown = {};   // one-time temporary passwords, shown once per company card

  function render() {
    var list = C.list(), box = $('#cList');
    box.innerHTML = list.map(function (c) {
      var ships = DB.forClient(c.names), open = ships.filter(function (s) { return s.status !== 'Delivered'; }).length;
      var pw = shown[c.id];
      return '<article class="card cl-card' + (c.active ? '' : ' off') + '">' +
        '<div class="c-head"><div><h2>' + esc(c.name) + (c.active ? '' : ' <span class="pill bad">Turned off</span>') + '</h2>' +
        '<p>' + ships.length + ' shipment' + (ships.length === 1 ? '' : 's') + ' found · ' + open + ' still open</p></div>' +
        '<div class="ctrls"><button class="btn sm ghost" type="button" data-co="' + esc(c.id) + '">' + (c.active ? 'Turn off company' : 'Turn on company') + '</button></div></div>' +
        '<p class="cl-names"><b>Names in your export:</b> ' + c.names.map(function (n) { return '<span class="pill sim">' + esc(n) + '</span>'; }).join(' ') + ' <button class="btn sm ghost" type="button" data-names="' + esc(c.id) + '">Edit names</button></p>' +
        (pw ? '<div class="cl-pw" role="status"><b>Temporary password for <span class="mono">' + esc(pw.user) + '</span>: <span class="mono">' + esc(pw.password) + '</span></b><span>Send it to the client privately. It will not be shown again.</span></div>' : '') +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Username</th><th>Name</th><th>Status</th><th></th></tr></thead><tbody>' +
        (c.users.length ? c.users.map(function (u) {
          return '<tr><td class="mono">' + esc(u.user) + '</td><td>' + esc(u.name) + '</td><td>' + (u.active ? '<span class="pill ok">Active</span>' : '<span class="pill bad">Off</span>') + '</td>' +
            '<td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" type="button" data-rs="' + esc(u.user) + '" data-c="' + esc(c.id) + '">Reset password</button> <button class="btn sm ghost" type="button" data-ua="' + esc(u.user) + '" data-on="' + (u.active ? '0' : '1') + '">' + (u.active ? 'Turn off' : 'Turn on') + '</button></td></tr>';
        }).join('') : '<tr><td colspan="4" style="color:var(--muted)">No users yet.</td></tr>') +
        '</tbody></table></div>' +
        '<form class="cl-add" data-add="' + esc(c.id) + '" novalidate><input name="u" placeholder="New username, e.g. juan.ops" maxlength="30" aria-label="New username"><input name="n" placeholder="Person or team name" maxlength="60" aria-label="Person or team name"><button class="btn sm" type="submit">Add user</button><span class="form-msg" role="status"></span></form>' +
        '</article>';
    }).join('');
    bind();
  }
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-co]'), function (b) { b.addEventListener('click', function () { var c = C.get(b.dataset.co); C.setCompanyActive(c.id, !c.active); }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-ua]'), function (b) { b.addEventListener('click', function () { C.setUserActive(b.dataset.ua, b.dataset.on === '1'); }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rs]'), function (b) {
      b.addEventListener('click', function () { C.resetPassword(b.dataset.rs).then(function (r) { if (!r.error) { shown = {}; shown[b.dataset.c] = r; } render(); }); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-names]'), function (b) {
      b.addEventListener('click', function () {
        var c = C.get(b.dataset.names), v = window.prompt('Names in your export for ' + c.name + ' (separate with ;)', c.names.join('; '));
        if (v != null) C.setNames(c.id, v.split(';'));
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-add]'), function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = f.querySelector('.form-msg');
        C.addUser(f.dataset.add, f.u.value, f.n.value).then(function (r) {
          if (r.error) return msg(m, r.error, 'bad');
          shown = {}; shown[f.dataset.add] = r; render();
        });
      });
    });
  }
  $('#cform').addEventListener('submit', function (e) {
    e.preventDefault();
    var r = C.addCompany($('#cName').value, $('#cNames').value.split(/\n/));
    if (r.error) return msg($('#cMsg'), r.error, 'bad');
    msg($('#cMsg'), 'Company added. Now add its users below.', 'ok');
    $('#cName').value = ''; $('#cNames').value = '';
  });
  $('#resetClients').addEventListener('click', function () {
    if (window.confirm('Put the sample client accounts back? Companies and users you added in this browser will be removed.')) { shown = {}; C.reset(); }
  });
  C.onChange(render);
  DB.ready().then(function () { render(); DB.onChange(render); });
})();
