/* Track page: customers open their shipment with the QR code from their Novus email
   (upload the picture, paste a screenshot, scan with the camera, or open the link in the QR).
   There is no typing box on purpose: tracking numbers are easy to guess, the QR key is not. */
(function () {
  'use strict';
  var U = window.NovusUtil, esc = window.NovusT.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var out = $('#trackOut'), current = '';
  var DB = window.ShipmentDB;
  var TIP = {
    booked: 'Space is confirmed. Nothing for you to do yet; Novus will tell you once it departs.',
    transit: 'Your cargo is on its way. Novus prepares the customs entry while it travels, so clearance starts the day it arrives.',
    arrived: 'Your cargo is at the port. Novus is lodging the customs entry now.',
    customs: 'This is the Bureau of Customs step. Novus has lodged the entry and is following it through assessment. No action needed unless the team calls you.',
    green: 'This is the Bureau of Customs step. Assessment is done; once duties are confirmed paid, BOC releases the cargo and Novus dispatches the truck. No action needed unless the team calls you.',
    yellow: 'BOC assigned the yellow lane, which means a document check. Novus’s brokers are handling it; the team will call you if a document is needed from you.',
    red: 'BOC assigned the red lane, which means a physical exam of the cargo. A Novus broker attends the exam, then the release follows.',
    hold: 'The customs entry is on hold until a missing document arrives. The Novus team will contact you about what is needed.',
    released: 'BOC has released your cargo and the truck is on the way. Please have someone ready to receive and sign.',
    delivered: 'Delivered and signed for. The proof of delivery is in your Novus records.'
  };
  /* Privacy: anyone with a tracking number can open this page, so the customer's name is partly hidden. */
  function maskName(n) {
    return String(n || '').split(/\s+/).filter(Boolean).map(function (w) { return w.length <= 2 ? w : w.slice(0, 2) + '•••'; }).join(' ') || '·';
  }
  function tipFor(sh) { if (sh.delay && sh.delay.customer) return 'Your shipment is paused until Novus receives what is listed in the yellow box above. Once you send it, Novus continues right away and this page updates.'; return sh.hold ? TIP.hold : sh.stage === 'customs' && TIP[sh.lane] ? TIP[sh.lane] : TIP[sh.stage]; }

  /* demo only: sample QR codes to try (the live site never lists customers' shipments) */
  function chips() {
    var box = $('#samples');
    if (!DB.demo || !window.qrcode) { box.hidden = true; box.innerHTML = ''; return; }
    var L = DB.list().slice(0, 3);
    box.innerHTML = '<p><b>Demo: try a sample QR code.</b> Click one to open it, or save the picture and upload it above, like a customer would.</p><div class="qs-row">' +
      L.map(function (s) { return '<button type="button" class="qs" data-k="' + esc(DB.token(s.no)) + '" title="Open sample shipment ' + esc(s.no) + '"><img alt="Sample QR code for ' + esc(s.no) + '" src="' + qrData(DB.trackUrl(s.no, true)) + '"><span class="mono">' + esc(s.no) + '</span></button>'; }).join('') + '</div>';
    box.hidden = false;
    Array.prototype.forEach.call(box.querySelectorAll('[data-k]'), function (b) { b.addEventListener('click', function () { open(b.dataset.k); }); });
  }
  function qrData(text) { var q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createDataURL(4, 2); }

  /* ---------- open a shipment from a QR key ---------- */
  function keyFrom(text) {
    var t = String(text || '').trim(), k = '';
    try { k = new URL(t, location.href).searchParams.get('k') || ''; } catch (e) { }
    if (!k && /^[0-9a-z]{22}$/i.test(t)) k = t;
    return k.toLowerCase();
  }
  function open(k) {
    current = k;
    return DB.ready().then(function () { return DB.lookupToken(k); }).then(function (sh) { render(k, sh); return sh; });
  }
  function say(text, kind) { var m = $('#qrMsg'); m.textContent = text || ''; m.className = 'form-msg qr-msg' + (kind ? ' ' + kind : ''); }
  function fromText(text) {
    var k = keyFrom(text);
    if (!k) { say('This QR code is not a Novus tracking code. Please use the QR code from your Novus email.', 'bad'); return; }
    open(k).then(function (sh) { say(sh ? 'QR code read. Showing ' + sh.no + '.' : '', sh ? 'ok' : ''); if (sh) out.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  /* ---------- read a QR picture ---------- */
  function decodeCanvas(c, w, h) {
    var d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
    var r = window.jsQR && window.jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' });
    return r && r.data ? r.data : '';
  }
  function readImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) return say('Please upload a picture (PNG or JPG) of the QR code.', 'bad');
    if (file.size > 15 * 1024 * 1024) return say('That picture is over 15 MB. Please use a smaller one or a screenshot.', 'bad');
    say('Reading the QR code…');
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var found = '', c = document.createElement('canvas');
      [1400, 900, 600, 2000].some(function (max) {
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
        c.width = w; c.height = h; var x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        found = decodeCanvas(c, w, h); return !!found;
      });
      URL.revokeObjectURL(url);
      if (!found) return say('No QR code found in this picture. Try a clearer picture, or crop it to just the QR code.', 'bad');
      fromText(found);
    };
    img.onerror = function () { URL.revokeObjectURL(url); say('That file could not be opened as a picture.', 'bad'); };
    img.src = url;
  }
  var fileIn = $('#qrFile'), drop = $('#qrDrop');
  fileIn.addEventListener('change', function () { readImage(fileIn.files[0]); fileIn.value = ''; });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) readImage(f); });
  document.addEventListener('paste', function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) if (/^image\//.test(items[i].type)) { e.preventDefault(); readImage(items[i].getAsFile()); return; }
  });

  /* ---------- scan with the camera ---------- */
  var cam = $('#cam'), vid = $('#camVid'), stream = null, scanT = null, scanC = document.createElement('canvas');
  function stopCam() {
    clearTimeout(scanT); scanT = null;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; vid.srcObject = null; cam.hidden = true;
  }
  function scan() {
    if (!stream) return;
    if (vid.readyState >= 2 && vid.videoWidth) {
      var s = Math.min(1, 720 / Math.max(vid.videoWidth, vid.videoHeight)), w = Math.round(vid.videoWidth * s), h = Math.round(vid.videoHeight * s);
      scanC.width = w; scanC.height = h; scanC.getContext('2d', { willReadFrequently: true }).drawImage(vid, 0, 0, w, h);
      var txt = decodeCanvas(scanC, w, h);
      if (txt) { stopCam(); fromText(txt); return; }
    }
    scanT = setTimeout(scan, 180);
  }
  $('#camBtn').addEventListener('click', function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return say('This browser cannot use the camera. Please upload a picture of the QR code instead.', 'bad');
    say('Opening the camera…');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (st) {
      stream = st; vid.srcObject = st; cam.hidden = false; say('');
      vid.play().catch(function () { }); scan();
      cam.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }).catch(function () { say('The camera could not be opened (permission was not given). You can upload a picture of the QR code instead.', 'bad'); });
  });
  $('#camStop').addEventListener('click', stopCam);
  window.addEventListener('pagehide', stopCam);

  function render(k, sh) {
    if (k) { try { history.replaceState(null, '', 'track.html?k=' + encodeURIComponent(k)); } catch (e) { } }
    if (!sh && !k) { out.innerHTML = ''; return; }
    if (!sh) {
      out.innerHTML = '<div class="card empty-state" style="margin-top:28px"><h2 style="color:var(--text);font-size:20px">This QR code doesn’t match a shipment</h2><p style="margin-top:6px">It may be from an old email, or the shipment has been closed. Please use the QR code from your latest Novus email, or ask the team to send it again.</p><div style="margin-top:16px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn sm" type="button" data-ask="Talk to a person">Talk to a person</button></div></div>';
      bindAsk(); return;
    }
    var st = U.stageState(sh), events = sh.events;
    var now = events.filter(function (e) { return e[3] === 'now'; })[0] || events.filter(function (e) { return e[5]; }).pop() || ['', '', 'No steps recorded yet', 'now', ''];
    var nxt = events.filter(function (e) { return e[3] === 'next'; })[0];
    var doneCount = st.filter(function (x) { return x === 'done' || x === 'skip'; }).length + (sh.stage === 'delivered' ? 0 : 0.5);
    var pct = Math.min(1, doneCount / 6);
    var pill = U.statusPill(sh);
    out.innerHTML = delayBox(sh) +
      '<div class="tr-grid">' +
      '<div class="card reveal in" style="padding:26px">' +
      '<div class="tr-head"><div><small style="color:var(--muted);font-weight:700">' + esc(sh.direction) + ' · ' + esc(sh.mode) + '</small><h2>' + esc(sh.no) + '</h2></div><span class="pill ' + pill + '"><span class="dot"></span>' + esc(now[0]) + '</span></div>' +
      '<div class="tr-route"><div><small>From</small><b>' + esc(sh.origin) + '</b></div>' +
      '<svg viewBox="0 0 200 60" aria-hidden="true"><path class="base" d="M6 50 Q100 -10 194 50"/><path class="prog-l" id="progL" d="M6 50 Q100 -10 194 50"/><circle cx="6" cy="50" r="5" style="fill:var(--ink)"/><circle cx="194" cy="50" r="5" style="fill:' + (pct >= 1 ? 'var(--accent)' : 'var(--line)') + '"/><circle id="progDot" r="6" style="fill:var(--accent)"/></svg>' +
      '<div class="r2"><small>To</small><b>' + esc(sh.destination) + '</b></div></div>' +
      '<div class="pipe">' + U.STAGES.map(function (s, i) { var x = st[i] === 'skip' ? 'done' : st[i]; return '<div class="' + x + '"><i></i><span>' + s + '</span></div>'; }).join('') + '</div>' +
      '<dl class="kv" style="margin-top:22px"><dt>Latest</dt><dd>' + esc(now[2]) + (now[1] ? ' · ' + esc(now[1]) : '') + '</dd><dt>Next</dt><dd>' + (nxt ? esc(nxt[2]) : 'Completed') + '</dd><dt>ETA</dt><dd>' + esc(sh.eta) + '</dd><dt>Vessel / flight</dt><dd>' + esc(sh.vessel) + '</dd><dt>Container / AWB</dt><dd class="mono">' + esc(sh.container || '·') + '</dd>' + (sh.hbl ? '<dt>HBL / HAWB</dt><dd class="mono">' + esc(sh.hbl) + '</dd>' : '') + (sh.lane && sh.stage !== 'booked' ? '<dt>BOC lane</dt><dd>' + esc(sh.lane.charAt(0).toUpperCase() + sh.lane.slice(1)) + ' lane</dd>' : '') + '<dt>Consignee</dt><dd title="Partly hidden for privacy">' + esc(maskName(sh.consignee)) + '</dd></dl>' +
      '<p class="tr-src">Source: Novus shipment database (sample)' + (sh.updatedLabel ? ' · last update ' + esc(sh.updatedLabel) : '') + '</p>' +
      '</div>' +
      '<div style="display:grid;gap:20px;align-content:start">' +
      '<div class="card tr-ai"><span class="ai-tag">' + window.NovusIcons.spark.replace('<svg', '<svg style="width:14px;height:14px"') + 'Novus AI, in plain words</span><p>' + esc(tipFor(sh)) + '</p><div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn sm" type="button" data-ask="Track ' + esc(sh.no) + '">Ask about this shipment</button><button class="btn sm ghost" type="button" style="color:#fff" data-ask="Talk to a person">Talk to a person</button></div></div>' +
      '<div class="card"><h3 style="font-size:15px;font-weight:800;margin-bottom:14px">Timeline</h3><ol class="tl">' +
      events.map(function (e) { var boc = e[0] === 'Customs'; return '<li class="' + e[3] + '"><i></i><b>' + esc(e[4] || e[0]) + (boc ? ' <span class="tag" style="background:var(--accent-soft);color:var(--accent)">BOC</span>' : '') + (e[1] ? ' <time>' + esc(e[1]) + '</time>' : '') + '</b><p>' + esc(e[2]) + '</p></li>'; }).join('') +
      '</ol></div></div></div>';
    // animate progress along the arc
    var path = $('#progL'), dot = $('#progDot'), len = path.getTotalLength(), target = pct;
    path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
    var t0 = null, reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function step(ts) {
      if (!t0) t0 = ts; var k = reduce ? 1 : Math.min(1, (ts - t0) / 1300), e = 1 - Math.pow(1 - k, 3), v = target * e;
      path.style.strokeDashoffset = len * (1 - v);
      var p = path.getPointAtLength(len * v); dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
    bindAsk();
  }
  /* a delay, told plainly: if it is waiting on the customer, say exactly what is needed from them */
  function delayBox(sh) {
    var d = sh.delay; if (!d) return '';
    if (d.customer) return '<div class="delay-box you" role="alert"><span class="dl-k">Action needed from you</span><h3>Your shipment is waiting on you</h3><p>' + esc(d.reason || 'Novus needs something from you to continue. Please contact your Novus representative.') + '</p>' +
      '<p class="dl-s">Waiting since ' + esc(d.sinceLabel || 'recently') + '. The shipment moves again as soon as Novus receives it.</p><div class="dl-a"><button class="btn sm" type="button" data-ask="Talk to a person">Contact Novus</button></div></div>';
    return '<div class="delay-box"><span class="dl-k">Delayed · ' + esc(d.label) + '</span><h3>There is a delay, but nothing is needed from you</h3><p>' + esc(d.reason || 'Novus is following it up.') + '</p><p class="dl-s">Since ' + esc(d.sinceLabel || 'recently') + '. Novus updates this page as soon as it moves.</p></div>';
  }
  function bindAsk() {
    Array.prototype.forEach.call(out.querySelectorAll('[data-ask]'), function (b) { b.addEventListener('click', function () { window.NovusOpen && window.NovusOpen(b.getAttribute('data-ask')); }); });
  }
  /* ---------- tabs: name + reference no. | QR code ---------- */
  function tab(which) {
    var ref = which === 'ref';
    $('#tabRef').setAttribute('aria-selected', ref); $('#tabQr').setAttribute('aria-selected', !ref);
    $('#refPane').hidden = !ref; $('#qrPane').hidden = ref;
    if (!ref) stopCam();
  }
  $('#tabRef').addEventListener('click', function () { tab('ref'); });
  $('#tabQr').addEventListener('click', function () { tab('qr'); });

  /* ---------- client name + reference no. ----------
     Both must match the SAME shipment. A miss always gives the same answer, whatever was wrong,
     so the page never confirms that a number exists. Demo: wrong tries are counted in this tab;
     live: the server counts them per visitor and answers one shipment per request. */
  var FAIL_KEY = 'novus.track.fails', MAX_FAILS = 5, WAIT_S = 60;
  function fails() { try { return JSON.parse(sessionStorage.getItem(FAIL_KEY) || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } }
  function setFails(f) { try { sessionStorage.setItem(FAIL_KEY, JSON.stringify(f)); } catch (e) { } }
  function refSay(text, kind) { var m = $('#refMsg'); m.textContent = text || ''; m.className = 'form-msg qr-msg' + (kind ? ' ' + kind : ''); }
  $('#refForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#refName').value.trim(), no = $('#refNo').value.trim(), f = fails(), now = Date.now();
    if (f.until > now) return refSay('Too many tries. Please wait ' + Math.ceil((f.until - now) / 1000) + ' seconds, or use the QR code in your Novus email.', 'bad');
    if (!name || !no) return refSay('Please type both your company name and the shipment reference no.', 'bad');
    DB.ready().then(function () {
      var sh = DB.matchClient(name, no);
      current = '';
      if (!sh) {
        f.n = (f.n || 0) + 1; if (f.n >= MAX_FAILS) { f.until = now + WAIT_S * 1000; f.n = 0; }
        setFails(f); render('', null);
        return refSay('We could not find a shipment with that name and reference no. together. Please check both, exactly as they appear on your Novus documents, or contact your Novus representative.', 'bad');
      }
      setFails({ n: 0, until: 0 });
      refSay('Showing ' + sh.no + '.', 'ok');
      render('', sh); out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  function refChips() {
    var box = $('#refSamples');
    if (!DB.demo) { box.hidden = true; return; }
    box.innerHTML = '<p><b>Demo: try these sample details.</b> Then change one letter of the number to see that nothing is shown.</p><div class="ref-try">' +
      [['Bayside Industrial Supply Inc.', 'NVF-24117'], ['Luntian Foods', 'NVF-24109'], ['Isla Retail Stores', 'NVF-24130']].map(function (x) {
        return '<button type="button" class="btn sm ghost" data-n="' + esc(x[0]) + '" data-r="' + esc(x[1]) + '">' + esc(x[0]) + ' · <span class="mono">' + esc(x[1]) + '</span></button>';
      }).join('') + '</div>';
    box.hidden = false;
    Array.prototype.forEach.call(box.querySelectorAll('[data-n]'), function (b) { b.addEventListener('click', function () { $('#refName').value = b.dataset.n; $('#refNo').value = b.dataset.r; $('#refName').focus(); }); });
  }

  DB.ready().then(function () {
    chips(); refChips();
    var p = new URLSearchParams(location.search), k = keyFrom(p.get('k') || '');
    if (k) { tab('qr'); open(k); }
    else if (p.get('no')) say('For your privacy, tracking now opens only with the QR code from your Novus email.', 'bad');
    DB.onChange(function () { chips(); if (current) open(current); });
  });
})();
