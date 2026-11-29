/* Applicants (team page): ranked CVs, Novus AI verdict + recommendation per applicant.
   Data: NovusHiring (js/hiring-data.js), demo storage in this browser. */
(function () {
  'use strict';
  var H = window.NovusHiring, esc = window.NovusT.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var STATUS = { 'new': 'New', interview: 'Invited to interview', phone: 'Phone screen', hold: 'On file', declined: 'Thank-you sent' };
  var PILL = { strong: 'ok', possible: 'warn', low: 'bad' };
  var fBand = '', fJob = '', sel = new URLSearchParams(location.search).get('id'), data = [];

  $('#apJob').innerHTML = '<option value="">All jobs</option>' + H.jobs.map(function (j) { return '<option value="' + j.id + '">' + esc(j.title) + '</option>'; }).join('');

  function when(t) {
    var d = Math.floor((Date.now() - t) / 864e5);
    return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago';
  }
  function first(n) { return String(n).replace(/\s*\(demo\)$/, '').split(' ')[0]; }
  function ring(score, band) {
    var c = 2 * Math.PI * 22, off = c * (1 - score / 100);
    return '<svg class="ap-ring ' + band + '" viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="22"/><circle class="v" cx="27" cy="27" r="22" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/><text x="27" y="31.5" text-anchor="middle">' + score + '</text></svg>';
  }

  function briefing() {
    var s = data.filter(function (a) { return a.r.band === 'strong'; }), p = data.filter(function (a) { return a.r.band === 'possible'; }), l = data.filter(function (a) { return a.r.band === 'low'; });
    var newS = s.filter(function (a) { return a.status === 'new'; });
    var top = newS[0] || s[0];
    var mv = l.filter(function (a) { return a.r.alt; });
    $('#apMain').textContent = data.length + ' applicants across ' + H.jobs.length + ' openings. ' +
      (top ? (newS.length ? 'Call ' + top.name.replace(/\s*\(demo\)$/, '') + ' first (' + H.job(top.job).title + ', ' + top.r.overall + ' fit).' : 'All strong fits have been contacted.') : 'No strong fits yet: widen the search or repost the openings.');
    $('#apList').innerHTML =
      '<li><b>' + s.length + ' strong fit' + (s.length === 1 ? '' : 's') + '.</b> ' + (newS.length ? newS.length + ' still waiting for a call.' : 'All contacted.') + '</li>' +
      '<li><b>' + p.length + ' possible fit' + (p.length === 1 ? '' : 's') + '.</b> A 10-minute phone screen each will settle it.</li>' +
      '<li><b>' + l.length + ' low fit' + (l.length === 1 ? '' : 's') + '.</b> ' + (mv.length ? mv.length + ' would suit another opening better.' : 'Send a polite thank-you.') + '</li>';
    var k = [['Applicants', data.length, 'This month'], ['Strong fit', s.length, 'Invite to interview'], ['Possible fit', p.length, 'Phone screen first'], ['Low fit', l.length, mv.length ? mv.length + ' fit another role' : 'Keep on file']];
    $('#apKpis').innerHTML = k.map(function (x, i) { return '<div class="kpi ap-k' + i + '"><small>' + x[0] + '</small><b>' + x[1] + '</b><em class="flat">' + esc(x[2]) + '</em></div>'; }).join('');
  }

  function rows() {
    var list = data.filter(function (a) { return (!fBand || a.r.band === fBand) && (!fJob || a.job === fJob); });
    $('#apSub').textContent = list.length + ' shown · best fit first';
    if (!list.length) { $('#apRows').innerHTML = '<li class="ap-empty">No applicants match this filter.</li>'; return; }
    if (!sel || !data.some(function (a) { return a.id === sel; })) sel = list[0].id;
    $('#apRows').innerHTML = list.map(function (a) {
      return '<li><button type="button" class="ap-row' + (a.id === sel ? ' on' : '') + '" data-id="' + esc(a.id) + '" aria-pressed="' + (a.id === sel) + '">' + ring(a.r.overall, a.r.band) +
        '<span class="ap-who"><b>' + esc(a.name) + (a.sample ? '' : ' <span class="pill acc">New</span>') + '</b><small>' + esc(H.job(a.job).title) + ' · ' + when(a.at) + '</small>' +
        '<span class="ap-line">' + esc(a.r.verdict) + '</span></span>' +
        '<span class="ap-tags"><span class="pill ' + PILL[a.r.band] + '">' + a.r.bandLabel + '</span>' + (a.status !== 'new' ? '<span class="pill sim">' + STATUS[a.status] + '</span>' : '') + '</span></button></li>';
    }).join('');
  }

  function bar(label, v) { return '<div class="ap-bar"><span>' + label + '</span><i><b style="width:' + v + '%"></b></i><em>' + v + '</em></div>'; }
  function detail() {
    var a = data.filter(function (x) { return x.id === sel; })[0], el = $('#apDetail');
    if (!a) { el.innerHTML = '<p class="ap-empty">Choose an applicant to see the screening.</p>'; return; }
    var r = a.r, job = H.job(a.job), nm = first(a.name);
    var acts = r.band === 'strong' ? [['interview', 'Invite to interview'], ['hold', 'Keep on file']]
      : r.band === 'possible' ? [['phone', 'Schedule a phone screen'], ['interview', 'Invite to interview'], ['declined', 'Send a thank-you']]
      : [['declined', 'Send a thank-you'], ['hold', 'Keep on file']];
    el.innerHTML =
      '<div class="ap-d-top">' + ring(r.overall, r.band) + '<div><h3>' + esc(a.name) + '</h3><p>' + esc(job.title) + '</p><p class="ap-contact"><a href="mailto:' + esc(a.email) + '">' + esc(a.email) + '</a> · ' + esc(a.phone) + '</p></div></div>' +
      '<div class="ap-verdict ' + r.band + '"><span class="ai-badge">Novus AI</span><b>' + esc(r.verdict) + '</b><p>' + esc(r.advice) + '</p></div>' +
      '<div class="ap-bars">' + bar('Skills', r.parts.skills) + bar('Experience', r.parts.experience) + bar('Degree and license', r.parts.education) + bar('Achievements', r.parts.achievements) + '</div>' +
      '<div class="ap-cols"><div><h4>Strengths</h4><ul class="ap-ok">' + (r.strengths.length ? r.strengths.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') : '<li class="none">None found</li>') + '</ul></div>' +
      '<div><h4>Check or missing</h4><ul class="ap-gap">' + (r.gaps.length ? r.gaps.slice(0, 5).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') : '<li class="none">Nothing missing</li>') + '</ul></div></div>' +
      (r.achievements.length ? '<h4>Achievements found in the CV</h4><ul class="ap-ach">' + r.achievements.slice(0, 4).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      '<dl class="kv ap-kv"><dt>Experience found</dt><dd>' + (r.years >= 1 ? Math.round(r.years) + ' years' : r.years ? 'Under 1 year' : 'Not clear') + ' (needs ' + job.years + ')</dd><dt>Education</dt><dd>' + esc(r.degree) + '</dd>' +
      (job.license ? '<dt>' + esc(job.license.label) + '</dt><dd>' + (r.license ? 'License found' : 'Not found') + '</dd>' : '') +
      '<dt>CV</dt><dd>' + esc(a.file || 'CV') + '</dd><dt>Status</dt><dd>' + STATUS[a.status] + '</dd></dl>' +
      '<div class="ap-acts">' + acts.map(function (x, i) { return '<button type="button" class="btn sm' + (i ? ' ghost' : '') + '" data-act="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
      (r.alt ? '<button type="button" class="btn sm dark" data-move="' + r.alt.job + '">Move to ' + esc(r.alt.title) + '</button>' : '') + '</div>' +
      '<p class="form-msg" id="apMsg" role="status"></p>' +
      '<details class="ap-cv"><summary>Read the CV text</summary><pre>' + esc(a.cv || '') + '</pre></details>';
    $$('[data-act]', el).forEach(function (b) {
      b.addEventListener('click', function () {
        var s = b.getAttribute('data-act'); H.setStatus(a.id, s);
        var m = s === 'interview' ? 'Marked as invited. In the live version this emails ' + nm + ' an interview invite with your available times.'
          : s === 'phone' ? 'Marked for a phone screen. Check in the call: ' + (r.gaps[0] || 'their most recent role.')
          : s === 'declined' ? 'Marked. In the live version this sends ' + nm + ' a polite thank-you email.' : 'Kept on file for future openings.';
        refresh(); var mm = $('#apMsg'); if (mm) { mm.className = 'form-msg ok'; mm.textContent = m; }
      });
    });
    var mv = $('[data-move]', el);
    if (mv) mv.addEventListener('click', function () { H.move(a.id, mv.getAttribute('data-move')); refresh(); var mm = $('#apMsg'); if (mm) { mm.className = 'form-msg ok'; mm.textContent = 'Moved and re-screened for ' + H.job(mv.getAttribute('data-move')).title + '.'; } });
  }

  function jobsTable() {
    $('#apJobTbl').innerHTML = '<thead><tr><th>Position</th><th>Team</th><th>Applicants</th><th>Strong fit</th><th>Best applicant</th></tr></thead><tbody>' +
      H.jobs.map(function (j) {
        var a = data.filter(function (x) { return x.job === j.id; }), s = a.filter(function (x) { return x.r.band === 'strong'; });
        return '<tr><td><b>' + esc(j.title) + '</b></td><td>' + esc(j.team) + '</td><td>' + a.length + '</td><td>' + (s.length ? '<span class="pill ok">' + s.length + '</span>' : '<span class="pill sim">0</span>') + '</td><td>' +
          (a[0] ? '<button type="button" class="ap-link" data-id="' + esc(a[0].id) + '">' + esc(a[0].name) + ' · ' + a[0].r.overall + '</button>' : '<span class="muted">No applicants yet</span>') + '</td></tr>';
      }).join('') + '</tbody>';
  }

  function refresh() { data = H.all(); briefing(); rows(); detail(); jobsTable(); }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('.ap-row, .ap-link'); if (!b) return;
    sel = b.getAttribute('data-id');
    if (b.classList.contains('ap-link')) { fBand = ''; fJob = ''; $('#apJob').value = ''; $$('#apBand button').forEach(function (x) { x.classList.toggle('on', !x.getAttribute('data-b')); }); }
    rows(); detail();
    if (window.innerWidth < 1040 || b.classList.contains('ap-link')) $('#apDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#apBand').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    fBand = b.getAttribute('data-b'); $$('button', this).forEach(function (x) { x.classList.toggle('on', x === b); }); sel = null; rows(); detail();
  });
  $('#apJob').addEventListener('change', function () { fJob = this.value; sel = null; rows(); detail(); });
  var armed = 0;
  $('#apReset').addEventListener('click', function () {
    var b = this;
    if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = 'Click again to reset'; setTimeout(function () { b.textContent = 'Reset demo data'; }, 4000); return; }
    armed = 0; b.textContent = 'Reset demo data'; H.reset(); sel = null; refresh();
  });
  window.addEventListener('storage', function (e) { if (e.key === 'novus.applicants.v1') refresh(); });

  refresh();
  if (new URLSearchParams(location.search).get('id')) setTimeout(function () { var on = $('.ap-row.on'); if (on && window.innerWidth < 1040) $('#apDetail').scrollIntoView({ block: 'start' }); }, 400);
})();
