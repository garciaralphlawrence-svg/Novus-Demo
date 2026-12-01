/* Track page */
(function () {
  'use strict';
  var U = window.NovusUtil, esc = window.NovusT.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var out = $('#trackOut'), input = $('#trackNo');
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
  function tipFor(sh) { return sh.hold ? TIP.hold : sh.stage === 'customs' && TIP[sh.lane] ? TIP[sh.lane] : TIP[sh.stage]; }

  function chips() {
    // Privacy: the live site must never list real customers' tracking numbers.
    if (!DB.demo) { $('#samples').innerHTML = ''; return; }
    $('#samples').innerHTML = '<span>Sample numbers:</span>' + DB.list().slice(0, 4).map(function (s) { return '<button class="chip" type="button" data-no="' + esc(s.no) + '">' + esc(s.no) + '</button>'; }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-no]'), function (b) { b.addEventListener('click', function () { input.value = b.dataset.no; show(b.dataset.no); }); });
  }

  function show(raw) { return DB.lookup(raw).then(function (sh) { render(raw, sh); }); }
  function render(raw, sh) {
    var m = String(raw).toUpperCase().match(/NVF[\s-]?(\d{4,6})/), no = m ? 'NVF-' + m[1] : String(raw).toUpperCase().trim();
    if (sh) no = sh.no;
    try { history.replaceState(null, '', 'track.html?no=' + encodeURIComponent(no)); } catch (e) { }
    if (!sh) {
      out.innerHTML = '<div class="card empty-state" style="margin-top:28px"><h2 style="color:var(--text);font-size:20px">We couldn’t find ' + esc(no || 'that number') + '</h2><p style="margin-top:6px">Check the number on your Novus booking confirmation (it starts with NVF-), or use your HBL or container number. You can also ask the team.</p><div style="margin-top:16px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn sm" type="button" data-ask="Talk to a person">Talk to a person</button></div></div>';
      bindAsk(); return;
    }
    var st = U.stageState(sh), events = sh.events;
    var now = events.filter(function (e) { return e[3] === 'now'; })[0] || events.filter(function (e) { return e[5]; }).pop() || ['', '', 'No steps recorded yet', 'now', ''];
    var nxt = events.filter(function (e) { return e[3] === 'next'; })[0];
    var doneCount = st.filter(function (x) { return x === 'done' || x === 'skip'; }).length + (sh.stage === 'delivered' ? 0 : 0.5);
    var pct = Math.min(1, doneCount / 6);
    var pill = U.statusPill(sh);
    out.innerHTML =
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
  function bindAsk() {
    Array.prototype.forEach.call(out.querySelectorAll('[data-ask]'), function (b) { b.addEventListener('click', function () { window.NovusOpen && window.NovusOpen(b.getAttribute('data-ask')); }); });
  }
  $('#trackForm').addEventListener('submit', function (e) { e.preventDefault(); if (input.value.trim()) DB.ready().then(function () { show(input.value); }); });
  DB.ready().then(function () {
    chips();
    var pre = new URLSearchParams(location.search).get('no');
    var first = DB.list()[0];
    input.value = pre || (first ? first.no : '');
    if (input.value) show(input.value);
    DB.onChange(function () { chips(); if (input.value.trim()) show(input.value); });
  });
})();
