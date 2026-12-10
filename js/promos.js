/* =====================================================================
   NOVUS · PROMOTIONS  (window.NovusPromos)
   Promotions and announcements shown on the homepage. Staff add and edit
   them on promotions.html; each one shows only between its start and end
   dates, so an ended promo disappears on its own.

     demo -> sample promos from data/promotions.json, changes saved in this
             browser (localStorage novus.promos.v1)
     live -> the same list from the server (to build at go-live)

   A promo: { id, title, text, tag, start, end, cta, link, image, theme, order }
     link  = one of LINKS below (never a free URL, so a promo can't send people anywhere unsafe)
     image = optional picture (data URL made smaller on upload) or ''
     theme = 'navy' | 'blue' | 'light' (used when there is no picture)
   ===================================================================== */
(function (root) {
  'use strict';
  var KEY = 'novus.promos.v1', SEED_URL = 'data/promotions.json?v=1';
  var LINKS = {
    quote: ['Get a quote', 'quote.html'],
    ask: ['Ask Novus AI', 'ask.html'],
    track: ['Track a shipment', 'track.html'],
    contact: ['Contact us', 'index.html#contact'],
    services: ['Our services', 'index.html#services'],
    careers: ['Careers', 'careers.html'],
    none: ['No button', '']
  };
  var seed = [], local = null, readyP = null, listeners = [];

  function s(v) { return v == null ? '' : String(v).trim(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function load() { try { local = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { local = null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(local)); return true; } catch (e) { return false; } }
  function all() { return (local || seed).slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0) || (a.start < b.start ? -1 : 1); }); }
  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) { } }); }
  function state(p, t) {
    t = t || today();
    if (p.start && t < p.start) return 'scheduled';
    if (p.end && t > p.end) return 'ended';
    return 'live';
  }
  function clean(p) {
    var link = LINKS[p.link] ? p.link : 'none';
    return {
      id: s(p.id) || 'p' + Date.now().toString(36),
      title: s(p.title).slice(0, 80), text: s(p.text).slice(0, 260), tag: s(p.tag).slice(0, 30),
      start: /^\d{4}-\d{2}-\d{2}$/.test(p.start) ? p.start : today(), end: /^\d{4}-\d{2}-\d{2}$/.test(p.end) ? p.end : '',
      cta: s(p.cta).slice(0, 30) || LINKS[link][0], link: link,
      image: /^data:image\/(png|jpeg|webp);base64,/.test(p.image || '') ? p.image : '',
      theme: ['navy', 'blue', 'light'].indexOf(p.theme) > -1 ? p.theme : 'navy',
      order: +p.order || 0, sample: !!p.sample
    };
  }

  root.NovusPromos = {
    LINKS: LINKS,
    ready: function () {
      if (readyP) return readyP;
      load();
      readyP = fetch(SEED_URL, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { promos: [] }; })
        .then(function (j) { seed = (j.promos || []).map(clean); }).catch(function () { seed = []; });
      return readyP;
    },
    all: all,
    active: function () { var t = today(); return all().filter(function (p) { return state(p, t) === 'live'; }); },
    state: state,
    save: function (p) {
      var c = clean(p), L = all(), i = L.map(function (x) { return x.id; }).indexOf(c.id);
      if (!c.title) return { ok: false, error: 'Give the promotion a title.' };
      if (c.end && c.end < c.start) return { ok: false, error: 'The end date is before the start date.' };
      if (i > -1) L[i] = c; else L.push(c);
      local = L;
      if (!save()) return { ok: false, error: 'Not saved: this browser has no room left (try a smaller picture).' };
      emit(); return { ok: true, promo: c };
    },
    remove: function (id) { local = all().filter(function (p) { return p.id !== id; }); save(); emit(); },
    reset: function () { local = null; try { localStorage.removeItem(KEY); } catch (e) { } emit(); },
    changed: function () { return !!local; },
    onChange: function (fn) { listeners.push(fn); }
  };
  try { root.addEventListener('storage', function (e) { if (e.key === KEY) { load(); emit(); } }); } catch (e) { }
})(window);
