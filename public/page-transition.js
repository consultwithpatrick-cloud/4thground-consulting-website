(function () {
  if (window.__ptInstalled) return;
  window.__ptInstalled = true;

  var STORAGE_KEY = '__pt_inTransition';
  var DELAY_BEFORE_NAV = 50; // ms for overlay to render before navigation

  var style = document.createElement('style');
  style.textContent = [
    '.page-transition-overlay{',
    '  position:fixed;inset:0;z-index:9999;',
    '  display:flex;align-items:center;justify-content:center;',
    '  background:rgba(250,249,246,0.94);',
    '  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);',
    '  opacity:0;visibility:hidden;pointer-events:none;',
    '  transition:opacity 240ms cubic-bezier(0.16,1,0.3,1),visibility 240ms;',
    '}',
    '.page-transition-overlay.visible{opacity:1;visibility:visible;pointer-events:auto;}',
    '.page-transition-overlay svg{width:96px;height:96px;}',
    '.page-transition-overlay circle{transform-origin:50px 50px;}',
    /* Ring 1: Wayside ground (sparse scattered, drifting away) */
    '.pt-ring-wayside{animation:pt-spin-ccw 8s linear infinite;}',
    /* Ring 2: Rocky ground (brittle, unstable, fast) */
    '.pt-ring-rocky{animation:pt-spin-cw 3s linear infinite;}',
    /* Ring 3: Thorny ground (tangled, choking) */
    '.pt-ring-thorny{animation:pt-spin-ccw 5s linear infinite;}',
    /* Ring 4: Good ground (4th ground) is intentionally still */
    /* Seed at center: the 30x/60x/100x harvest, alive */
    '.pt-seed{animation:pt-pulse 1.6s ease-in-out infinite;}',
    '@keyframes pt-spin-ccw{to{transform:rotate(-360deg);}}',
    '@keyframes pt-spin-cw{to{transform:rotate(360deg);}}',
    '@keyframes pt-pulse{0%,100%{transform:scale(1);opacity:1;}50%{transform:scale(1.5);opacity:0.55;}}',
    '@media (prefers-reduced-motion: reduce){',
    '  .page-transition-overlay{transition:opacity 100ms;}',
    '  .pt-ring-wayside,.pt-ring-rocky,.pt-ring-thorny,.pt-seed{animation:none;}',
    '}'
  ].join('');
  document.head.appendChild(style);

  var overlay = document.createElement('div');
  overlay.className = 'page-transition-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML =
    '<svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Loading">' +
      // Wayside ground (outermost, sparsely scattered seeds, faded)
      '<circle class="pt-ring-wayside" cx="50" cy="50" r="44" stroke="#E5DCD3" stroke-width="1.2" stroke-dasharray="0.5 6" stroke-linecap="round"/>' +
      // Rocky ground (short broken fragments, brittle)
      '<circle class="pt-ring-rocky" cx="50" cy="50" r="34" stroke="#3A3A3B" stroke-width="1.2" stroke-dasharray="3 5" stroke-opacity="0.42"/>' +
      // Thorny ground (denser tangled dashes)
      '<circle class="pt-ring-thorny" cx="50" cy="50" r="24" stroke="#806983" stroke-width="1.2" stroke-dasharray="5 3" stroke-opacity="0.6"/>' +
      // 4th ground / good ground (still, rooted, full Forest)
      '<circle cx="50" cy="50" r="14" stroke="#586B55" stroke-width="1.8"/>' +
      // Seed at center (the 30x/60x/100x harvest)
      '<circle class="pt-seed" cx="50" cy="50" r="3.5" fill="#586B55"/>' +
    '</svg>';

  function init() {
    if (!document.body) return;
    document.body.appendChild(overlay);

    if (sessionStorage.getItem(STORAGE_KEY) === '1') {
      sessionStorage.removeItem(STORAGE_KEY);
      overlay.classList.add('visible');
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          setTimeout(function () { overlay.classList.remove('visible'); }, 60);
        });
      });
    }

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      if (a.target === '_blank' || a.hasAttribute('download')) return;
      if (a.hasAttribute('data-no-transition')) return;
      var href = a.getAttribute('href');
      if (!href) return;
      if (href.charAt(0) === '#' ||
          href.indexOf('mailto:') === 0 ||
          href.indexOf('tel:') === 0 ||
          href.indexOf('javascript:') === 0) return;
      var url;
      try { url = new URL(href, location.href); } catch (_) { return; }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;

      e.preventDefault();
      sessionStorage.setItem(STORAGE_KEY, '1');
      overlay.classList.add('visible');
      setTimeout(function () { window.location.href = url.href; }, DELAY_BEFORE_NAV);
    });

    window.addEventListener('pageshow', function () {
      if (overlay.classList.contains('visible')) overlay.classList.remove('visible');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
