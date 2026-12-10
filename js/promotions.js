/* Promotions page (staff): add, edit, schedule and remove homepage promotions. Data: js/promos.js. */
(function () {
  'use strict';
  var P = window.NovusPromos, card = window.NovusPromoCard, esc = window.NovusT.esc;
  var $ = function (s) { return document.querySelector(s); };
  var img = '';

  $('#pLink').innerHTML = Object.keys(P.LINKS).map(function (k) { return '<option value="' + k + '">' + esc(P.LINKS[k][0]) + '</option>'; }).join('');
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function msg(t, k) { var m = $('#pMsg'); m.textContent = t || ''; m.className = 'form-msg' + (k ? ' ' + k : ''); }
  function form() {
    return { id: $('#pId').value, tag: $('#pTag').value, theme: $('#pTheme').value, title: $('#pHead').value, text: $('#pText').value, start: $('#pStart').value, end: $('#pEnd').value, link: $('#pLink').value, cta: $('#pCta').value, image: img };
  }
  /* Novus shows no prices on the website: warn (not block) if a promo mentions one */
  function warn() {
    var f = form(), t = f.title + ' ' + f.text + ' ' + f.cta;
    $('#pWarn').textContent = /₱|\bphp\b|\bpeso|\d+\s*%|\boff\b.*\d|\d[\d,]*\.\d{2}\b/i.test(t) ? 'Heads-up: this looks like it has a price or discount. Novus’s website shows no prices, and rates are given through the quote form.' : '';
  }
  function preview() { var f = form(); f.cta = f.cta || P.LINKS[f.link][0]; $('#pPrev').innerHTML = card(f); warn(); }
  ['input', 'change'].forEach(function (ev) { $('#pform').addEventListener(ev, preview); });

  function clear() {
    $('#pform').reset(); $('#pId').value = ''; img = ''; $('#pStart').value = today(); $('#pLink').value = 'quote';
    $('#pImgPrev').hidden = $('#pImgDel').hidden = true; $('#fTitle').textContent = 'Add a promotion'; $('#pNew').hidden = true; $('#pSave').textContent = 'Save promotion';
    preview();
  }
  function edit(id) {
    var p = P.all().filter(function (x) { return x.id === id; })[0]; if (!p) return;
    $('#pId').value = p.id; $('#pTag').value = p.tag; $('#pTheme').value = p.theme; $('#pHead').value = p.title; $('#pText').value = p.text;
    $('#pStart').value = p.start; $('#pEnd').value = p.end; $('#pLink').value = p.link; $('#pCta').value = p.cta; img = p.image || '';
    $('#pImgPrev').src = img; $('#pImgPrev').hidden = $('#pImgDel').hidden = !img;
    $('#fTitle').textContent = 'Edit: ' + p.title; $('#pNew').hidden = false; $('#pSave').textContent = 'Save changes';
    preview(); msg(''); window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* picture: made smaller in the browser so it loads fast on the homepage */
  $('#pImg').addEventListener('change', function () {
    var f = this.files[0]; this.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return msg('Please choose a JPG or PNG picture.', 'bad');
    if (f.size > 10 * 1024 * 1024) return msg('That picture is over 10 MB.', 'bad');
    var url = URL.createObjectURL(f), im = new Image();
    im.onload = function () {
      var s = Math.min(1, 1400 / im.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      img = c.toDataURL('image/jpeg', 0.78);
      $('#pImgPrev').src = img; $('#pImgPrev').hidden = $('#pImgDel').hidden = false; preview();
    };
    im.onerror = function () { URL.revokeObjectURL(url); msg('That picture could not be opened.', 'bad'); };
    im.src = url;
  });
  $('#pImgDel').addEventListener('click', function () { img = ''; $('#pImgPrev').hidden = $('#pImgDel').hidden = true; preview(); });

  $('#pform').addEventListener('submit', function (e) {
    e.preventDefault();
    var r = P.save(form());
    if (!r.ok) return msg(r.error, 'bad');
    var st = P.state(r.promo);
    msg(st === 'live' ? 'Saved. It is on the homepage now.' : st === 'scheduled' ? 'Saved. It appears on the homepage on its start date.' : 'Saved, but its end date has passed, so it is hidden.', 'ok');
    clear();
  });
  $('#pNew').addEventListener('click', function () { clear(); msg(''); });

  var LBL = { live: ['ok', 'Live on homepage'], scheduled: ['acc', 'Scheduled'], ended: ['sim', 'Ended (hidden)'] };
  function fmt(d) { return d ? new Date(d + 'T00:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No end'; }
  var armed = {};
  function table() {
    var L = P.all();
    $('#pTbl').innerHTML = '<thead><tr><th>Promotion</th><th>Shows</th><th>Status</th><th></th></tr></thead><tbody>' +
      (L.length ? L.map(function (p) {
        var st = LBL[P.state(p)];
        return '<tr><td><b>' + esc(p.title) + '</b>' + (p.tag ? '<br><small style="color:var(--muted)">' + esc(p.tag) + '</small>' : '') + '</td><td style="white-space:nowrap">' + esc(fmt(p.start)) + ' – ' + esc(fmt(p.end)) + '</td><td><span class="pill ' + st[0] + '">' + st[1] + '</span></td>' +
          '<td style="white-space:nowrap"><button class="btn sm ghost" type="button" data-edit="' + esc(p.id) + '">Edit</button> <button class="btn sm ghost" type="button" data-del="' + esc(p.id) + '">Remove</button></td></tr>';
      }).join('') : '<tr><td colspan="4" style="color:var(--muted)">No promotions yet. The homepage section stays hidden until one is live.</td></tr>') + '</tbody>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-edit]'), function (b) { b.addEventListener('click', function () { edit(b.dataset.edit); }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.dataset.del;
        if (!armed[id]) { armed[id] = 1; b.textContent = 'Click again to remove'; setTimeout(function () { armed[id] = 0; b.textContent = 'Remove'; }, 4000); return; }
        P.remove(id); msg('Promotion removed.', 'ok');
      });
    });
    $('#resetPromos').hidden = !P.changed();
  }
  $('#resetPromos').addEventListener('click', function () { P.reset(); clear(); msg('Back to the sample promotions.', 'ok'); });

  P.ready().then(function () { clear(); table(); P.onChange(table); });
})();
