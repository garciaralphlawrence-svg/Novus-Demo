/* Homepage: promotions and announcements that are live today (js/promos.js). Hidden when there are none. */
(function () {
  'use strict';
  var P = window.NovusPromos, card = window.NovusPromoCard;
  var $ = function (s) { return document.querySelector(s); };
  var sec = $('#promos'), track = $('#promoTrack'), dots = $('#promoDots'), timer = null, hover = false;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function idx() { var w = track.clientWidth || 1; return Math.round(track.scrollLeft / w); }
  function go(i) { var n = track.children.length; if (!n) return; i = (i + n) % n; track.scrollTo({ left: i * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); }
  function mark() { var i = idx(); Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('on', k === i); }); }
  function auto() { clearInterval(timer); if (!reduce && track.children.length > 1) timer = setInterval(function () { if (!hover && !document.hidden) go(idx() + 1); }, 7000); }
  function render() {
    var L = P.active();
    sec.hidden = !L.length;
    if (!L.length) { clearInterval(timer); return; }
    track.innerHTML = L.map(card).join('');
    dots.innerHTML = L.length > 1 ? L.map(function () { return '<i></i>'; }).join('') : '';
    $('#promoNav').hidden = L.length < 2;
    mark(); auto();
  }
  $('#promoPrev').addEventListener('click', function () { go(idx() - 1); auto(); });
  $('#promoNext').addEventListener('click', function () { go(idx() + 1); auto(); });
  track.addEventListener('scroll', function () { window.requestAnimationFrame(mark); }, { passive: true });
  ['mouseenter', 'focusin'].forEach(function (e) { track.addEventListener(e, function () { hover = true; }); });
  ['mouseleave', 'focusout'].forEach(function (e) { track.addEventListener(e, function () { hover = false; }); });
  P.ready().then(function () { render(); P.onChange(render); });
})();
