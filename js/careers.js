/* Careers page: openings + apply with CV upload.
   The CV is read in this browser (PDF via self-hosted pdf.js, DOCX via the
   self-hosted SheetJS zip reader, TXT as is), then pre-screened by
   NovusHiring.screen(). Applicants never see their score; the Novus team
   sees it on applicants.html. Demo: saved in this browser only. */
(function () {
  'use strict';
  var N = window.NOVUS, H = window.NovusHiring, esc = window.NovusT.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var MAX = 5 * 1024 * 1024;

  /* values */
  var vals = (N.company && N.company.values) || [];
  $('#crValues').innerHTML = vals.map(function (v) { return '<li><b>' + esc(v.name) + '</b><span>' + esc(v.text.split('. ')[0].replace(/\.$/, '')) + '.</span></li>'; }).join('');

  /* openings */
  var teams = ['All teams'];
  H.jobs.forEach(function (j) { if (teams.indexOf(j.team) < 0) teams.push(j.team); });
  var cur = 'All teams';
  $('#crFilter').innerHTML = teams.map(function (t) { return '<button type="button" aria-pressed="' + (t === cur) + '">' + esc(t) + '</button>'; }).join('');
  function ago(d) { return d === 0 ? 'Posted today' : d === 1 ? 'Posted yesterday' : 'Posted ' + d + ' days ago'; }
  function list(a) { return '<ul>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function renderJobs() {
    var js = H.jobs.filter(function (j) { return cur === 'All teams' || j.team === cur; });
    $('#openSub').textContent = js.length + ' open position' + (js.length === 1 ? '' : 's') + (cur === 'All teams' ? '' : ' in ' + cur.toLowerCase()) + ' · sample openings for this demo';
    $('#crJobs').innerHTML = js.map(function (j) {
      return '<article class="cr-job card" id="job-' + j.id + '">' +
        '<div class="cr-job-top"><span class="pill acc">' + esc(j.team) + '</span><span class="cr-ago">' + ago(j.posted) + '</span></div>' +
        '<h3>' + esc(j.title) + '</h3>' +
        '<p class="cr-meta">' + esc(j.type) + ' · ' + esc(j.place) + '</p>' +
        '<p class="cr-sum">' + esc(j.summary) + '</p>' +
        '<details class="cr-more"><summary>See the full job</summary>' +
          '<h4>What you will do</h4>' + list(j.duties) + '<h4>What we need</h4>' + list(j.need) + '<h4>Nice to have</h4>' + list(j.nice) +
        '</details>' +
        '<div class="cr-job-f"><a class="btn sm" href="#apply" data-apply="' + j.id + '">Apply for this job</a></div></article>';
    }).join('');
  }
  $('#crFilter').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    cur = b.textContent; $$('button', this).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); renderJobs();
  });
  renderJobs();
  $$('.nv-pending').forEach(function (el) { el.classList.remove('nv-pending'); });

  /* apply form */
  var f = $('#crForm'), msg = $('#crMsg');
  f.job.innerHTML = H.jobs.map(function (j) { return '<option value="' + j.id + '">' + esc(j.title) + '</option>'; }).join('');
  var pre = new URLSearchParams(location.search).get('job');
  if (pre && H.job(pre)) f.job.value = pre;
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-apply]'); if (!a) return;
    e.preventDefault(); f.job.value = a.getAttribute('data-apply');
    $('#apply').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(function () { f.name.focus({ preventScroll: true }); }, 600);
  });

  var cv = { text: '', file: '' };
  function say(t, cls) { msg.className = 'form-msg' + (cls ? ' ' + cls : ''); msg.textContent = t; }

  function loadScript(src) {
    return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  }
  function readPdf(buf) {
    return import('../assets/js/pdfjs/pdf.min.mjs').then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/js/pdfjs/pdf.worker.min.mjs', location.href).href;
      return pdfjs.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true, enableXfa: false }).promise;
    }).then(function (doc) {
      var n = Math.min(doc.numPages, 8), jobs = [];
      for (var i = 1; i <= n; i++) jobs.push(doc.getPage(i).then(function (p) { return p.getTextContent(); }).then(function (tc) {
        var out = '', lastY = null;
        tc.items.forEach(function (it) { var y = it.transform ? Math.round(it.transform[5]) : null; if (lastY !== null && y !== lastY) out += '\n'; out += it.str + (it.hasEOL ? '\n' : ''); lastY = y; });
        return out;
      }));
      return Promise.all(jobs).then(function (pages) { return pages.join('\n'); });
    });
  }
  function readDocx(buf) {
    var go = window.XLSX ? Promise.resolve() : loadScript('assets/js/xlsx.full.min.js');
    return go.then(function () {
      var z = window.XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
      var e = window.XLSX.CFB.find(z, 'word/document.xml') || window.XLSX.CFB.find(z, '/word/document.xml');
      if (!e) throw new Error('not a docx');
      var xml = new TextDecoder('utf-8').decode(e.content);
      var doc = new DOMParser().parseFromString(xml.replace(/<\/w:p>/g, '</w:p>\n').replace(/<w:tab\/>/g, ' ').replace(/<w:br\/>/g, '\n'), 'application/xml');
      return (doc.documentElement.textContent || '').replace(/\n{3,}/g, '\n\n');
    });
  }
  function readFile(file) {
    if (file.size > MAX) return Promise.reject(new Error('That file is over 5 MB. Please upload a smaller file.'));
    var name = file.name.toLowerCase();
    return file.arrayBuffer().then(function (buf) {
      if (/\.pdf$/.test(name) || file.type === 'application/pdf') return readPdf(buf);
      if (/\.docx$/.test(name)) return readDocx(buf);
      if (/\.txt$/.test(name) || /^text\//.test(file.type)) return new TextDecoder('utf-8').decode(buf);
      throw new Error('Please upload a PDF, Word (.docx) or text file.');
    });
  }
  function takeFile(file) {
    if (!file) return;
    $('#crFileName').textContent = file.name;
    say('Reading your CV…');
    readFile(file).then(function (t) {
      t = String(t || '').trim();
      if (t.length < 60) { cv = { text: '', file: '' }; say('We couldn’t read text from this file (it may be a scanned image). Please paste your CV text below instead.', 'bad'); $('#crPasteBox').open = true; return; }
      cv = { text: t.slice(0, 20000), file: file.name };
      say('CV ready: ' + file.name + ' (' + t.split(/\s+/).length + ' words).', 'ok');
    }).catch(function (err) {
      cv = { text: '', file: '' };
      say(err && /5 MB|PDF, Word/.test(err.message) ? err.message : 'We couldn’t open this file. Try a PDF or paste your CV text below.', 'bad');
    });
  }
  var drop = $('#crDrop'), inp = $('#crFile');
  inp.addEventListener('change', function () { takeFile(inp.files[0]); });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var fl = e.dataTransfer && e.dataTransfer.files[0]; if (fl) takeFile(fl); });

  /* demo samples (fictional people) */
  $$('[data-sample]').forEach(function (b) {
    b.addEventListener('click', function () {
      var s = H.samples.filter(function (x) { return x.id === b.getAttribute('data-sample'); })[0]; if (!s) return;
      f.job.value = s.job; f.name.value = s.name + ' (demo)'; f.email.value = s.email; f.phone.value = s.phone;
      $('#crText').value = s.cv; $('#crPasteBox').open = true; cv = { text: '', file: '' }; $('#crFileName').textContent = 'Drop your CV here';
      f.consent.checked = true;
      say('Sample applicant filled in for ' + H.job(s.job).title + '. Press Send application.', 'ok');
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var bad = [];
    ['name', 'email', 'phone'].forEach(function (n) {
      var el = f[n], ok = el.value.trim() && (n !== 'email' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value.trim()));
      el.classList.toggle('err', !ok); if (!ok) bad.push(el);
    });
    if (bad.length) { say('Please add your name, a valid email and your mobile number.', 'bad'); bad[0].focus(); return; }
    var text = cv.text || $('#crText').value.trim();
    if (text.length < 60) { say('Please upload your CV or paste it in the box.', 'bad'); return; }
    if (!f.consent.checked) { say('Please tick the consent box so Novus can review your application.', 'bad'); return; }
    var btn = $('#crSubmit'); btn.disabled = true; say('Sending…');
    setTimeout(function () {
      var rec = H.add({ name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), job: f.job.value, cv: text, file: cv.file || 'Pasted text' });
      var job = H.job(rec.job);
      f.hidden = true;
      var d = $('#crDone'); d.hidden = false;
      d.innerHTML = '<div class="cr-done-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
        '<h3>Application received.</h3>' +
        '<p>Thank you, ' + esc(rec.name.split(' ')[0]) + '. Your application for <b>' + esc(job.title) + '</b> is with the Novus team. If you are shortlisted, we will call or email you.</p>' +
        (window.NOVUS_LIVE ? '' : '<div class="cr-demo-next" role="note"><b>Demo only</b><p>Applicants don’t see this part. See how Novus AI pre-screened this CV for the hiring team:</p>' +
        '<a class="btn sm" href="applicants.html?id=' + encodeURIComponent(rec.id) + '">Open the team’s Applicants page</a> <button type="button" class="btn sm ghost" id="crAgain">Send another</button></div>') + (window.NOVUS_LIVE ? '<button type="button" class="btn sm ghost" id="crAgain" style="margin-top:14px">Send another</button>' : '');
      $('#crAgain').addEventListener('click', function () {
        f.reset(); cv = { text: '', file: '' }; $('#crFileName').textContent = 'Drop your CV here'; $('#crPasteBox').open = false;
        d.hidden = true; f.hidden = false; btn.disabled = false; say('');
      });
      d.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 500);
  });
})();
