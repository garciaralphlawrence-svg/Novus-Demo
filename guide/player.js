/* Novus platform guide · slide player
   Arrow keys, Space, Page Up/Down, swipe, or the buttons move between slides. F = full screen.
   #5 in the address opens slide 5. Each slide's motion plays again when it is shown. */
(function () {
  'use strict';
  var slides = Array.prototype.slice.call(document.querySelectorAll('.stage > section'));
  var stage = document.getElementById('stage'), pos = document.getElementById('pos');
  var cur = -1;

  slides.forEach(function (s, i) {
    var f = s.querySelector('.foot-r'); if (f) f.textContent = String(i + 1);
  });

  function fit() {
    var k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = 'scale(' + k + ') translate(-50%, -50%)';
  }
  function go(n) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (n === cur) return;
    if (cur > -1) slides[cur].hidden = true;
    cur = n;
    var s = slides[n];
    s.hidden = false;                           // showing it again restarts its CSS motion
    Array.prototype.forEach.call(s.querySelectorAll('svg'), function (g) {
      try { if (g.setCurrentTime) { g.setCurrentTime(0); g.unpauseAnimations(); } } catch (e) { }
    });
    pos.textContent = (n + 1) + ' / ' + slides.length;
    try { history.replaceState(null, '', '#' + (n + 1)); } catch (e) { }
  }
  function next() { go(cur + 1); }
  function prev() { go(cur - 1); }

  document.getElementById('next').addEventListener('click', next);
  document.getElementById('prev').addEventListener('click', prev);
  document.getElementById('fs').addEventListener('click', full);
  function full() {
    if (document.fullscreenElement) document.exitFullscreen().catch(function () { });
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () { });
  }
  document.addEventListener('keydown', function (e) {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].indexOf(e.key) > -1) { e.preventDefault(); next(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].indexOf(e.key) > -1) { e.preventDefault(); prev(); }
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(slides.length - 1);
    else if (e.key === 'f' || e.key === 'F') full();
  });
  stage.addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    if (e.clientX < window.innerWidth * 0.3) prev(); else next();
  });
  var x0 = null;
  document.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) { if (dx < 0) next(); else prev(); }
  }, { passive: true });

  var idleT; function awake() { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(function () { document.body.classList.add('idle'); }, 3000); }
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, awake, { passive: true }); });
  awake();

  window.addEventListener('resize', fit);
  fit();
  go((parseInt(location.hash.slice(1), 10) || 1) - 1);
})();
