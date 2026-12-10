/* Novus operations dashboard.
   Shipment numbers (active, customs, holds, free time, pipeline, alerts, latest updates) are computed
   from the shipment database (js/db.js). Revenue, quotes, lanes, customers and AI questions stay sample. */
(function () {
  'use strict';
  var esc = window.NovusT.esc, STAGES = window.NovusUtil.STAGES;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function money(n) { return n >= 1e6 ? '₱' + (n / 1e6).toFixed(2) + 'M' : '₱' + Math.round(n / 1000) + 'k'; }

  /* ---------- sample figures that do not come from shipments ---------- */
  var D = {
    30: {
      kpi: [['Active shipments', 142, '', '+9 vs last 30d', 'up'], ['On time', 94.2, '%', '+1.6 pts', 'up'], ['In customs', 23, '', '3 on hold', 'down'], ['Revenue this month', 8420000, 'peso', '+12%', 'up'], ['Quotes pending', 31, '', '9 older than 3 days', 'down'], ['Avg clearance', 2.8, ' days', '−0.4 days', 'up']],
      stages: [28, 47, 12, 23, 9, 186],
      lanes: [['Shanghai → Manila · FCL', 38], ['Shenzhen → Manila · LCL', 31], ['Manila → Cebu · Domestic', 22], ['Busan → Manila · LCL', 18], ['Clark ↔ Tokyo · Air', 14], ['Singapore → Manila · LCL', 11]],
      cust: [['Customer A · PEZA locator, Laguna', 1420000], ['Customer B · retail chain, Metro Manila', 1110000], ['Customer C · perishables importer, Valenzuela', 860000], ['Customer D · machinery, Cavite', 640000], ['Customer E · online seller, Pasig', 380000]],
      funnel: [['Quote requests', 214], ['Quoted', 188], ['Accepted', 71], ['Booked', 64]],
      asked: 412, gaps: 12,
      top: [['Do you handle perishable cargo?', 46], ['Where is my shipment? (tracking)', 41], ['Do you clear PEZA cargo?', 37], ['How much is LCL from China?', 33], ['Can you handle triangular shipments?', 19], ['Are you accredited? (PEZA, CAB…)', 15]],
      gap: [['May warehousing ba kayo?', 6], ['What are your office hours?', 4], ['Do you offer cargo insurance?', 3], ['May branch ba kayo sa Cebu?', 2]],
      src: [['Novus AI chat', 34], ['Google search', 26], ['Facebook', 15], ['Referrals', 13], ['AI assistants (ChatGPT, Gemini…)', 7], ['Phone / walk-in', 5]]
    },
    90: {
      kpi: [['Active shipments', 142, '', '+21 vs prior 90d', 'up'], ['On time', 92.8, '%', '+0.9 pts', 'up'], ['In customs', 23, '', '3 on hold', 'down'], ['Revenue (90 days)', 24900000, 'peso', '+8%', 'up'], ['Quotes pending', 31, '', '9 older than 3 days', 'down'], ['Avg clearance', 3.1, ' days', '−0.2 days', 'up']],
      stages: [28, 47, 12, 23, 9, 541],
      lanes: [['Shanghai → Manila · FCL', 104], ['Shenzhen → Manila · LCL', 92], ['Manila → Cebu · Domestic', 70], ['Busan → Manila · LCL', 49], ['Clark ↔ Tokyo · Air', 41], ['Singapore → Manila · LCL', 36]],
      cust: [['Customer A · PEZA locator, Laguna', 4210000], ['Customer B · retail chain, Metro Manila', 3380000], ['Customer C · perishables importer, Valenzuela', 2470000], ['Customer D · machinery, Cavite', 1960000], ['Customer E · online seller, Pasig', 1020000]],
      funnel: [['Quote requests', 598], ['Quoted', 531], ['Accepted', 197], ['Booked', 181]],
      asked: 1184, gaps: 29,
      top: [['Do you handle perishable cargo?', 129], ['Where is my shipment? (tracking)', 118], ['Do you clear PEZA cargo?', 104], ['How much is LCL from China?', 97], ['Can you handle triangular shipments?', 52], ['Are you accredited? (PEZA, CAB…)', 44]],
      gap: [['May warehousing ba kayo?', 15], ['What are your office hours?', 11], ['Do you offer cargo insurance?', 8], ['May branch ba kayo sa Cebu?', 6]],
      src: [['Novus AI chat', 31], ['Google search', 28], ['Facebook', 16], ['Referrals', 14], ['AI assistants (ChatGPT, Gemini…)', 6], ['Phone / walk-in', 5]]
    }
  };
  var DB = window.ShipmentDB, U = window.ShipmentDB.util;

  var period = 30;

  function spark(up) {
    var pts = [], v = 50; for (var i = 0; i < 14; i++) { v += (rnd() - (up ? 0.38 : 0.6)) * 14; v = Math.max(8, Math.min(92, v)); pts.push(v); }
    return '<svg viewBox="0 0 140 30" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="' + (up ? 'var(--ok)' : 'var(--accent)') + '" stroke-width="2" stroke-linejoin="round" points="' + pts.map(function (p, i) { return (i * 140 / 13).toFixed(1) + ',' + (30 - p * 0.28).toFixed(1); }).join(' ') + '"/></svg>';
  }
  function countUp(el, to, fmt) {
    if (reduce) { el.textContent = fmt(to); return; }
    var t0 = null; requestAnimationFrame(function step(t) { if (!t0) t0 = t; var k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); });
  }

  function stats() {
    var L = DB.list(), today = U.today(), o = { all: L, active: [], customs: [], hold: [], red: [], yellow: [], green: [], ft: [], delivered: [], byStage: [[], [], [], [], [], []] };
    var KEYS = ['booked', 'transit', 'arrived', 'customs', 'released', 'delivered'];
    L.forEach(function (s) {
      var k = KEYS.indexOf(s.stage);
      if (s.stage === 'delivered') {
        var d = s.events.filter(function (e) { return e[4] === 'Delivered' && e[5]; }).pop(), when = d ? d[5] : s.updated;
        if (when && U.daysBetween(when, today) <= period) { o.delivered.push(s); o.byStage[5].push(s); }
        return;
      }
      o.active.push(s); o.byStage[k].push(s);
      if (s.stage === 'customs') { o.customs.push(s); if (s.hold) o.hold.push(s); else if (s.lane === 'red') o.red.push(s); else if (s.lane === 'yellow') o.yellow.push(s); else if (s.lane === 'green') o.green.push(s); }
      if (s.freeTimeEnds && ['arrived', 'customs'].indexOf(s.stage) > -1) { var left = U.daysBetween(today, s.freeTimeEnds); if (left <= 3) o.ft.push({ s: s, left: left }); }
    });
    o.ft.sort(function (a, b) { return a.left - b.left; });
    return o;
  }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : (b || a + 's')); }
  function short(p) { return String(p).replace(/\s*\(.*?\)/, '').split(',')[0]; }

  function render() {
    var d = D[period], o = stats(); seed = period;
    var newest = o.all.slice().sort(function (a, b) { return a.updated < b.updated ? 1 : -1; })[0];
    $('#dUpd').textContent = newest ? 'Last shipment update ' + newest.updatedLabel : 'No shipment updates yet';
    /* briefing */
    var need = o.red.length + o.yellow.length + o.hold.length, stale = 9;
    $('#bMain').textContent = 'The shipment database shows ' + plural(o.active.length, 'active shipment') + ', ' + o.customs.length + ' of them in customs. Today, the thing to watch is customs: ' + plural(need, 'entry', 'entries') + ' need a person' + (o.ft.length ? ', and ' + plural(o.ft.length, 'shipment') + ' are close to the end of free time.' : '.');
    var cParts = [];
    if (o.red.length) cParts.push(plural(o.red.length, 'red-lane exam') + ' (' + o.red.map(function (s) { return s.no; }).join(', ') + ')');
    if (o.yellow.length) cParts.push(plural(o.yellow.length, 'yellow-lane document check') + ' (' + o.yellow.map(function (s) { return s.no; }).join(', ') + ')');
    if (o.hold.length) cParts.push(plural(o.hold.length, 'entry', 'entries') + ' on hold (' + o.hold.map(function (s) { return s.no; }).join(', ') + ')');
    $('#bList').innerHTML =
      '<li><b>Customs:</b> ' + (cParts.length ? esc(cParts.join(', ')) + '.' : 'nothing needs a person right now.') + (o.ft.length ? ' Book pull-out trucks for ' + esc(o.ft.map(function (f) { return f.s.no; }).join(', ')) + ' before free time ends.' : '') + '</li>' +
      '<li><b>Sales (sample):</b> ' + d.funnel[2][1] + ' of ' + d.funnel[0][1] + ' quotes accepted. Follow up the ' + stale + ' oldest today.</li>' +
      '<li><b>Novus AI (sample):</b> answered ' + d.asked.toLocaleString() + ' client questions. ' + d.gaps + ' it couldn’t answer are listed as content gaps below.</li>';
    /* KPIs: the first four come from the shipment database */
    var kpi = [
      ['Active shipments', o.active.length, '', 'From the shipment database', 'up'],
      ['In customs', o.customs.length, '', o.hold.length + ' on hold · ' + o.red.length + ' red lane', o.hold.length + o.red.length ? 'down' : 'up'],
      ['Free-time alerts', o.ft.length, '', 'Free time ends within 3 days', o.ft.length ? 'down' : 'up'],
      ['Delivered (' + period + ' days)', o.delivered.length, '', 'From the shipment database', 'up'],
      [d.kpi[3][0], d.kpi[3][1], 'peso', 'Sample figure · ' + d.kpi[3][3], 'up'],
      ['Quotes pending', d.kpi[4][1], '', 'Sample · ' + d.kpi[4][3], 'down']
    ];
    $('#kpis').innerHTML = kpi.map(function (k, i) { return '<div class="kpi"><small>' + k[0] + '</small><b data-k="' + i + '">0</b><em class="' + k[4] + '">' + esc(k[3]) + '</em>' + spark(k[4] === 'up') + '</div>'; }).join('');
    kpi.forEach(function (k, i) {
      var el = $('[data-k="' + i + '"]'), dec = String(k[1]).indexOf('.') > -1;
      countUp(el, k[1], function (v) { return k[2] === 'peso' ? money(v) : (dec ? v.toFixed(1) : Math.round(v)) + k[2]; });
    });
    /* stages (from the database) */
    var cur = $('.stage.on') ? +$('.stage.on').dataset.s : 3;
    var counts = o.byStage.map(function (a) { return a.length; }), max = Math.max.apply(null, counts.slice(0, 5).concat([1]));
    $('#stages').innerHTML = STAGES.map(function (s, i) { return '<button class="stage' + (i === cur ? ' on' : '') + '" data-s="' + i + '"><small>' + s + (i === 5 ? ' (' + period + 'd)' : '') + '</small><b>' + counts[i] + '</b><i style="transform:scaleX(' + (i === 5 ? 1 : counts[i] / max).toFixed(2) + ')"></i></button>'; }).join('');
    $$('.stage').forEach(function (b) { b.addEventListener('click', function () { $$('.stage').forEach(function (x) { x.classList.toggle('on', x === b); }); table(+b.dataset.s, o); }); });
    table(cur, o);
    alerts(o);
    latest(o);
    delays(o);
    /* bars */
    function bars(el, rows, fmt, acc) {
      var m = rows[0][1];
      el.innerHTML = rows.map(function (r) { return '<div class="bar-row' + (acc ? ' hl' : '') + '"><b title="' + esc(r[0]) + '">' + esc(r[0]) + '</b><span>' + fmt(r[1]) + '</span><div class="track"><i data-w="' + (r[1] / m * 100).toFixed(1) + '"></i></div></div>'; }).join('');
      requestAnimationFrame(function () { setTimeout(function () { $$('i[data-w]', el).forEach(function (i) { i.style.width = i.dataset.w + '%'; }); }, 60); });
    }
    bars($('#lanesBars'), d.lanes, function (v) { return v + ' shipments'; });
    bars($('#custBars'), d.cust, money, true);
    /* funnel */
    var f0 = d.funnel[0][1], cols = ['var(--ink)', 'var(--ink-3)', '#3a4b6b', 'var(--accent)'];
    $('#funnel').innerHTML = d.funnel.map(function (r, i) { return '<div style="width:' + (r[1] / f0 * 100).toFixed(1) + '%;background:' + cols[i] + '"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>'; }).join('');
    $('#funnelNote').textContent = 'Win rate ' + Math.round(d.funnel[3][1] / d.funnel[0][1] * 100) + '% · quotes that started in Novus AI convert best (sample).';
    /* asked */
    askedTab(document.querySelector('#asked .tabs .on').dataset.t);
    /* donut */
    var colors = ['var(--accent)', 'var(--ink)', '#3b5b8c', '#8aa0bf', '#14965f', '#cfc9bd'], tot = 0, acc = 0, C = 2 * Math.PI * 52;
    d.src.forEach(function (s) { tot += s[1]; });
    var arcs = d.src.map(function (s, i) { var len = s[1] / tot * C, a = '<circle r="52" cx="70" cy="70" fill="none" stroke="' + colors[i] + '" stroke-width="20" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '" transform="rotate(-90 70 70)"/>'; acc += len; return a; }).join('');
    $('#donut').innerHTML = '<svg viewBox="0 0 140 140" role="img" aria-label="Lead sources">' + arcs + '<text x="70" y="68" text-anchor="middle" style="font:800 20px var(--font);fill:var(--text)">' + d.funnel[0][1] + '</text><text x="70" y="84" text-anchor="middle" style="font:600 9px var(--font);fill:var(--muted)">quote requests</text></svg>' +
      '<ul class="legend">' + d.src.map(function (s, i) { return '<li><span class="sw" style="background:' + colors[i] + '"></span>' + esc(s[0]) + '<em>' + s[1] + '%</em></li>'; }).join('') + '</ul>';
  }

  function table(i, o) {
    var rows = (o || stats()).byStage[i], today = U.today();
    var body = rows.map(function (s) {
      var days = s.stageSince ? U.daysBetween(s.stageSince, today) : 0;
      var inStage = i === 5 ? 'Delivered ' + U.label(s.latestDate) : days <= 0 ? 'Today' : plural(days, 'day');
      return '<tr><td class="mono"><a href="' + esc(window.ShipmentDB.trackUrl(s.no)) + '" style="color:inherit">' + esc(s.no) + '</a></td><td>' + esc(s.consignee) + '</td><td>' + esc(short(s.origin) + ' → ' + short(s.destination)) + '</td><td><span class="pill ' + window.NovusUtil.statusPill(s) + '" style="margin-right:6px">' + esc(s.status) + (s.lane && s.stage === 'customs' && !s.hold ? ' · ' + esc(s.lane) : '') + '</span>' + esc(s.latest) + '</td><td>' + inStage + '</td></tr>';
    }).join('');
    if (!body) body = '<tr><td colspan="5" style="color:var(--muted)">No shipments in this stage right now.</td></tr>';
    $('#stageTbl').innerHTML = '<thead><tr><th>Shipment</th><th>Customer</th><th>Lane</th><th>Status</th><th>In stage</th></tr></thead><tbody>' + body + '</tbody>';
  }

  function alerts(o) {
    var A = [];
    o.red.forEach(function (s) { A.push(['bad', 'Red lane', s.no + ' · ' + short(s.destination), s.latest]); });
    o.hold.forEach(function (s) { A.push(['bad', 'On hold', s.no + ' · ' + short(s.destination), s.latest]); });
    o.yellow.forEach(function (s) { A.push(['warn', 'Yellow lane', s.no + ' · ' + short(s.destination), s.latest]); });
    o.ft.forEach(function (f) { A.push(['warn', 'Free time', f.s.no + ' · free time ends ' + U.label(f.s.freeTimeEnds), f.left < 0 ? 'Free time ended ' + plural(-f.left, 'day') + ' ago; demurrage may be running. Pull out today.' : f.left === 0 ? 'Free time ends today. The pull-out truck should go out today.' : plural(f.left, 'day') + ' left at the port. Book the pull-out truck today.']); });
    o.green.forEach(function (s) { A.push(['ok', 'Green lane', s.no + ' · ' + short(s.destination), s.latest]); });
    $('#alerts').innerHTML = A.length ? A.slice(0, 6).map(function (a) { return '<li><span class="pill ' + a[0] + '"><span class="dot"></span>' + a[1] + '</span><b>' + esc(a[2]) + '</b><p>' + esc(a[3]) + '</p></li>'; }).join('')
      : '<li><span class="pill ok"><span class="dot"></span>All clear</span><b>Nothing needs a person right now</b><p>No red lanes, holds or free-time deadlines in the shipment database.</p></li>';
  }

  /* delays by cause: who each delayed shipment is waiting on */
  function delays(o) {
    var DB = window.ShipmentDB, list = o.all.filter(function (s) { return s.delay; }), by = {};
    list.forEach(function (s) { by[s.delay.by] = (by[s.delay.by] || 0) + 1; });
    var cust = by.customer || 0, other = list.length - cust;
    $('#dlySum').innerHTML = '<div class="dly-big"><b>' + list.length + '</b><span>delayed shipments</span></div>' +
      '<div class="dly-split"><div class="you"><b>' + cust + '</b><span>waiting on the customer</span></div><div><b>' + other + '</b><span>other causes</span></div></div>' +
      '<ul class="dly-causes">' + Object.keys(DB.DELAYS).filter(function (k) { return by[k]; }).map(function (k) { return '<li class="' + (k === 'customer' ? 'you' : '') + '"><span>' + esc(DB.DELAYS[k]) + '</span><b>' + by[k] + '</b></li>'; }).join('') + '</ul>';
    $('#dlyList').innerHTML = list.length ? list.sort(function (a, b) { return a.delay.customer === b.delay.customer ? 0 : a.delay.customer ? -1 : 1; }).map(function (s) {
      return '<li><span><a class="mono" href="' + esc(DB.trackUrl(s.no)) + '" style="color:inherit;font-weight:800">' + esc(s.no) + '</a> <span class="pill ' + (s.delay.customer ? 'warn' : 'sim') + '" style="margin:0 6px">' + esc(s.delay.label) + '</span>' + esc(s.delay.reason) + '</span><em>since ' + esc(s.delay.sinceLabel) + '</em></li>';
    }).join('') : '<li><span>No delays right now.</span></li>';
  }

  function latest(o) {
    var L = o.all.slice().sort(function (a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0; }).slice(0, 6);
    $('#latestList').innerHTML = L.map(function (s) {
      return '<li><span><a class="mono" href="' + esc(window.ShipmentDB.trackUrl(s.no)) + '" style="color:inherit;font-weight:800">' + esc(s.no) + '</a> <span class="pill ' + window.NovusUtil.statusPill(s) + '" style="margin:0 6px">' + esc(s.status) + '</span>' + esc(s.latest) + (s.isNew || s.edited ? ' <span class="pill acc" style="margin-left:4px">Updated here</span>' : '') + '</span><em>' + esc(s.updatedLabel) + '</em></li>';
    }).join('');
  }

  function askedTab(t) {
    var d = D[period], html = '';
    if (t === 'top') {
      var live = [];
      try { live = JSON.parse(localStorage.getItem('novus.asked.v1') || '[]').slice(-3).reverse(); } catch (e) { }
      html += live.map(function (q) { return '<li class="live"><span><span class="pill acc" style="margin-right:6px">Live</span>' + esc(q.q) + '</span><em>just now</em></li>'; }).join('');
      html += d.top.map(function (q) { return '<li><span>' + esc(q[0]) + '</span><em>' + q[1] + '×</em></li>'; }).join('');
    } else {
      var liveG = [];
      try { liveG = JSON.parse(localStorage.getItem('novus.asked.v1') || '[]').filter(function (q) { return q.gap; }).slice(-2).reverse(); } catch (e) { }
      html += liveG.map(function (q) { return '<li class="gap"><span><span class="pill acc" style="margin-right:6px">Live</span>' + esc(q.q) + '</span><button class="btn sm dark" type="button" data-fix>Add answer</button></li>'; }).join('');
      html += d.gap.map(function (q) { return '<li class="gap"><span>' + esc(q[0]) + ' <em>· ' + q[1] + '×</em></span><button class="btn sm dark" type="button" data-fix>Add answer</button></li>'; }).join('');
      html += '<li style="background:none;padding:6px 2px;color:var(--muted);font-size:12.5px">Each answer you add goes into the Novus knowledge base, so Novus AI, the website FAQ and llms.txt all learn it at once.</li>';
    }
    $('#qlist').innerHTML = html;
    $$('[data-fix]').forEach(function (b) { b.addEventListener('click', function () { b.outerHTML = '<span class="pill ok">Drafted for review</span>'; }); });
  }
  $$('#asked .tabs button').forEach(function (b) { b.addEventListener('click', function () { $$('#asked .tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); askedTab(b.dataset.t); }); });
  $$('.seg button').forEach(function (b) { b.addEventListener('click', function () { $$('.seg button').forEach(function (x) { x.classList.toggle('on', x === b); }); period = +b.dataset.p; render(); }); });

  /* lane view (drawn SVG, no map tiles) */
  (function lanes() {
    var svg = $('#lanes');
    function P(lon, lat) { return [(lon - 98) / (142 - 98) * 640, (38 - lat) / 38 * 360]; }
    var home = P(121, 14.6), g = '';
    for (var x = 8; x < 640; x += 16) for (var y = 8; y < 360; y += 16) g += '<circle class="grid-dot" cx="' + x + '" cy="' + y + '" r="1"/>';
    var L = [['Shanghai', 'SHA', 121.5, 31.2, 38], ['Shenzhen', 'SZX', 114.1, 22.5, 31], ['Busan', 'PUS', 129, 35.1, 18], ['Tokyo', 'TYO', 139.7, 35.7, 14], ['Singapore', 'SIN', 103.8, 1.3, 11], ['Cebu', 'CEB', 123.9, 10.3, 22], ['Ho Chi Minh', 'SGN', 106.7, 10.8, 7]];
    var paths = [];
    L.forEach(function (l, i) {
      var b = P(l[2], l[3]), mx = (home[0] + b[0]) / 2, my = (home[1] + b[1]) / 2, dd = Math.hypot(b[0] - home[0], b[1] - home[1]);
      var c = [mx + (b[1] - home[1]) * 0.25, my - dd * 0.25];
      var dstr = 'M' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + ' Q' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ' ' + home[0].toFixed(1) + ' ' + home[1].toFixed(1);
      g += '<path class="ln" id="dl' + i + '" d="' + dstr + '" stroke-width="' + (1 + l[4] / 9).toFixed(1) + '"/>';
      var lx = b[0] + (b[0] > 560 ? -8 : 8), anc = b[0] > 560 ? 'end' : 'start';
      g += '<circle class="nd" cx="' + b[0].toFixed(1) + '" cy="' + b[1].toFixed(1) + '" r="3.5"/><text x="' + lx.toFixed(1) + '" y="' + (b[1] - 4).toFixed(1) + '" text-anchor="' + anc + '">' + l[0] + '</text><text class="n" x="' + lx.toFixed(1) + '" y="' + (b[1] + 9).toFixed(1) + '" text-anchor="' + anc + '">' + l[4] + ' active</text>';
      paths.push({ i: i, n: Math.max(1, Math.round(l[4] / 9)) });
    });
    g += '<circle cx="' + home[0] + '" cy="' + home[1] + '" r="14" fill="rgba(96,165,250,.22)"/><circle class="nd hub" cx="' + home[0] + '" cy="' + home[1] + '" r="6"/><text x="' + (home[0] + 12) + '" y="' + (home[1] + 4) + '" style="fill:#fff;font-weight:800">Manila</text>';
    svg.innerHTML = g;
    var dots = [];
    paths.forEach(function (p) {
      var el = svg.querySelector('#dl' + p.i), len = el.getTotalLength();
      for (var k = 0; k < p.n; k++) { var c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '2.4'); c.setAttribute('class', 'pk'); svg.appendChild(c); dots.push({ el: el, len: len, c: c, t: (k / p.n + rnd() * 0.2) % 1, v: 0.0012 + rnd() * 0.0012 }); }
    });
    function place() { dots.forEach(function (o) { var pt = o.el.getPointAtLength(o.t * o.len); o.c.setAttribute('cx', pt.x.toFixed(1)); o.c.setAttribute('cy', pt.y.toFixed(1)); }); }
    place();
    if (reduce) return;
    var vis = true; if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; }).observe(svg);
    (function frame() { if (vis) { dots.forEach(function (o) { o.t = (o.t + o.v) % 1; }); place(); } requestAnimationFrame(frame); })();
  })();

  DB.ready().then(function () { render(); var m = $('#main'); if (m) m.classList.remove('nv-pending'); DB.onChange(render); });
})();
