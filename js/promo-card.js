/* One promotion card, the same on the homepage and in the staff preview (window.NovusPromoCard). */
(function (root) {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  root.NovusPromoCard = function (p) {
    var L = root.NovusPromos.LINKS[p.link] || root.NovusPromos.LINKS.none;
    var bg = p.image ? ' style="background-image:linear-gradient(90deg,rgba(4,6,46,.86) 0%,rgba(4,6,46,.55) 55%,rgba(4,6,46,.15) 100%),url(' + p.image + ')"' : '';
    return '<article class="promo t-' + esc(p.image ? 'photo' : p.theme) + '"' + bg + '>' +
      '<div class="promo-in">' + (p.tag ? '<span class="promo-tag">' + esc(p.tag) + '</span>' : '') +
      '<h3>' + esc(p.title || 'Promotion title') + '</h3>' + (p.text ? '<p>' + esc(p.text) + '</p>' : '') +
      (L[1] ? '<a class="btn promo-btn" href="' + esc(L[1]) + '">' + esc(p.cta || L[0]) + ' <span aria-hidden="true">→</span></a>' : '') +
      (p.end ? '<small class="promo-end">Until ' + esc(new Date(p.end + 'T00:00').toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })) + '</small>' : '') +
      '</div>' + (p.sample ? '<span class="promo-sample">Sample</span>' : '') + '</article>';
  };
})(window);
