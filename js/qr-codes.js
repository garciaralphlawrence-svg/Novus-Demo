/* Shipment updates page (staff): QR codes for customer emails.
   Staff upload a file of shipment codes (or use the file they just uploaded), and get one QR code per
   shipment. The QR holds a private tracking link (track.html?k=<secret key>, see ShipmentDB.token),
   so customers never type a tracking number: they scan it with their phone, or upload the picture on
   the Track page. Each QR can be downloaded as a PNG to attach to the email, and the full list can be
   downloaded as Excel for a mail merge. */
(function () {
  'use strict';
  var DB = window.ShipmentDB, esc = window.NovusT.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var items = [];

  function msg(text, kind) { var m = $('#qrMsg'); m.textContent = text || ''; m.className = 'form-msg' + (kind ? ' ' + kind : ''); }
  function download(href, name) {
    var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { if (/^blob:/.test(href)) URL.revokeObjectURL(href); a.remove(); }, 1500);
  }

  /* one QR picture: name on top, the code, the tracking number under it */
  function picture(sh, url) {
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    var n = q.getModuleCount(), cell = 10, quiet = 4, qs = (n + quiet * 2) * cell, top = 70, bottom = 100;
    var c = document.createElement('canvas'); c.width = qs; c.height = qs + top + bottom;
    var x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#0a0f44'; x.textAlign = 'center';
    x.font = '800 26px Inter, Segoe UI, Arial, sans-serif'; x.fillText('NOVUS FREIGHT INC.', qs / 2, 44);
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + quiet) * cell, top + (r + quiet) * cell, cell, cell);
    x.font = '700 30px JetBrains Mono, Consolas, monospace'; x.fillText(sh.no, qs / 2, top + qs + 38);
    x.fillStyle = '#536878'; x.font = '500 19px Inter, Segoe UI, Arial, sans-serif'; x.fillText('Scan with your phone, or upload this picture', qs / 2, top + qs + 70);
    x.fillText('on the Novus Track page', qs / 2, top + qs + 94);
    return c.toDataURL('image/png');
  }
  function emailText(sh, url) {
    return 'Track your shipment ' + sh.no + ' (' + sh.origin + ' to ' + sh.destination + '):\n' +
      '1. Scan the attached QR code with your phone camera, or\n' +
      '2. Open the Novus Track page and upload the QR picture.\n' +
      'Direct link: ' + url + '\n' +
      'This QR code is for your shipment only. Please do not share it publicly.';
  }

  function make(list, from) {
    var seen = {}, missing = [];
    items = [];
    list.forEach(function (code) {
      var sh = DB.find(code) || DB.get(code);
      if (!sh) { if (String(code).trim()) missing.push(String(code).trim()); return; }
      if (seen[sh.no]) return; seen[sh.no] = 1;
      var url = DB.trackUrl(sh.no, true);
      items.push({ sh: sh, url: url, png: picture(sh, url) });
    });
    render(from, missing);
  }
  function render(from, missing) {
    var out = $('#qrOut');
    if (!items.length) { out.hidden = true; msg(missing.length ? 'None of these codes are in the shipment database yet: ' + missing.slice(0, 6).join(', ') + (missing.length > 6 ? '…' : '') + '. Upload their shipment details first.' : 'No shipment codes found.', 'bad'); return; }
    msg(items.length + ' QR code' + (items.length === 1 ? '' : 's') + ' ready' + (from ? ' from ' + from : '') + '.' + (missing.length ? ' Not in the database (skipped): ' + missing.slice(0, 6).join(', ') + (missing.length > 6 ? '…' : '') + '.' : ''), missing.length ? 'bad' : 'ok');
    $('#qrCount').textContent = items.length + ' shipment' + (items.length === 1 ? '' : 's');
    $('#qrGrid').innerHTML = items.map(function (it, i) {
      return '<figure class="qr-item"><img src="' + it.png + '" alt="QR code for ' + esc(it.sh.no) + '" width="180" height="250">' +
        '<figcaption><b class="mono">' + esc(it.sh.no) + '</b><span>' + esc(it.sh.consignee || '') + '</span><span>' + esc(it.sh.status) + '</span></figcaption>' +
        '<div class="qr-acts"><button class="btn sm" type="button" data-dl="' + i + '">Download PNG</button><button class="btn sm ghost" type="button" data-copy="' + i + '">Copy email text</button><a class="btn sm ghost" href="' + esc(it.url) + '" target="_blank" rel="noopener">Test</a></div></figure>';
    }).join('');
    $$('[data-dl]', out).forEach(function (b) { b.addEventListener('click', function () { var it = items[+b.dataset.dl]; download(it.png, 'Novus-QR-' + it.sh.no + '.png'); }); });
    $$('[data-copy]', out).forEach(function (b) {
      b.addEventListener('click', function () {
        var it = items[+b.dataset.copy], t = emailText(it.sh, it.url);
        var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy email text'; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { window.prompt('Copy this text:', t); });
        else window.prompt('Copy this text:', t);
      });
    });
    out.hidden = false;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- inputs ---------- */
  function codesFromRows(rows) {
    if (!rows.length) return [];
    var keys = Object.keys(rows[0]);
    var col = keys.filter(function (h) { return /tracking|shipment|^code|hbl|container|^no\.?$/i.test(String(h).trim()); })[0] || keys[0];
    return rows.map(function (r) { return String(r[col] == null ? '' : r[col]).trim(); }).filter(Boolean);
  }
  function readFile(file) {
    if (!file) return;
    var name = file.name || 'file', ext = name.split('.').pop().toLowerCase();
    if (['csv', 'txt', 'xlsx', 'xls'].indexOf(ext) < 0) return msg('Please choose an .xlsx or .csv file.', 'bad');
    if (file.size > 5 * 1024 * 1024) return msg('That file is over 5 MB.', 'bad');
    var fr = new FileReader(), csv = ext === 'csv' || ext === 'txt';
    fr.onerror = function () { msg('Could not read that file.', 'bad'); };
    fr.onload = function () {
      try {
        var X = window.XLSX, wb = csv ? X.read(fr.result, { type: 'string', raw: true }) : X.read(new Uint8Array(fr.result), { type: 'array' });
        var rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
        var codes = codesFromRows(rows);
        if (!codes.length) return msg('No shipment codes found. Put them in a column named tracking_no.', 'bad');
        make(codes, name);
      } catch (e) { msg('That file could not be read as a spreadsheet.', 'bad'); }
    };
    if (csv) fr.readAsText(file); else fr.readAsArrayBuffer(file);
  }
  var drop = $('#qrDrop'), fileIn = $('#qrFile');
  fileIn.addEventListener('change', function () { readFile(fileIn.files[0]); fileIn.value = ''; });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) readFile(f); });
  $('#qrAll').addEventListener('click', function () { DB.ready().then(function () { make(DB.list().map(function (s) { return s.no; }), 'the shipment database'); }); });

  /* ---------- bulk downloads ---------- */
  $('#qrDlAll').addEventListener('click', function () {
    items.forEach(function (it, i) { setTimeout(function () { download(it.png, 'Novus-QR-' + it.sh.no + '.png'); }, i * 350); });
    msg('Downloading ' + items.length + ' picture' + (items.length === 1 ? '' : 's') + '. If the browser asks, allow multiple downloads.', 'ok');
  });
  $('#qrList').addEventListener('click', function () {
    var X = window.XLSX, wb = X.utils.book_new();
    var ws = X.utils.json_to_sheet(items.map(function (it) {
      return { tracking_no: it.sh.no, consignee: it.sh.consignee || '', status: it.sh.status, tracking_link: it.url, qr_picture: 'Novus-QR-' + it.sh.no + '.png', email_text: emailText(it.sh, it.url) };
    }));
    ws['!cols'] = [{ wch: 14 }, { wch: 28 }, { wch: 12 }, { wch: 70 }, { wch: 24 }, { wch: 60 }];
    X.utils.book_append_sheet(wb, ws, 'QR links');
    X.writeFile(wb, 'novus-qr-links.xlsx');
  });

  /* the shipment upload above can hand over the codes it just saved */
  window.NovusQR = { make: make };
})();
