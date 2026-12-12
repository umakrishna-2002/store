/* Phase 1 (Marketplace): Full-screen animated welcome world
 * Shop name + monthly slogan come from js/config.js. Motion is decorative only
 * and is switched off for visitors who prefer reduced motion (see style.css).
 */
(function () {
  const screen = document.getElementById('welcome-screen');
  if (!screen) return;

  const DISMISS_KEY = 'organic_welcome_dismissed';
  const config = window.AppConfig || { shopName: 'Sri Sai Lakshmi Organic Store', getMonthlySlogan: () => '' };
  const leavesEl = document.getElementById('welcome-leaves');
  const particlesEl = document.getElementById('welcome-particles');
  const sloganEl = document.getElementById('welcome-slogan');
  const signUpBtn = document.getElementById('welcome-signup-btn');
  const signInBtn = document.getElementById('welcome-signin-btn');
  const langBtn = document.getElementById('welcome-lang-toggle');

  // Brand name everywhere it appears (welcome, auth sheet, ...)
  document.querySelectorAll('.js-shop-name').forEach((el) => {
    el.textContent = config.shopName;
  });

  function renderSlogan() {
    if (sloganEl) sloganEl.textContent = config.getMonthlySlogan(new Date());
  }

  function renderLangButton() {
    if (!langBtn || !window.I18N) return;
    langBtn.textContent = window.I18N.lang === 'en' ? 'EN | తెలుగు' : 'తెలుగు | EN';
  }

  /** Deterministic pseudo-random so the scene looks hand-placed, not noisy. */
  function seeded(seed) {
    let s = seed;
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function buildScene() {
    const rand = seeded(42);
    if (leavesEl && !leavesEl.childElementCount) {
      const leafColors = ['#8fc46a', '#6fae4f', '#b7d77a', '#e0b85a', '#4f9a4a'];
      let html = '';
      for (let i = 0; i < 14; i += 1) {
        const left = Math.round(rand() * 100);
        const delay = (rand() * 14).toFixed(2);
        const duration = (12 + rand() * 10).toFixed(2);
        const size = Math.round(12 + rand() * 14);
        const color = leafColors[i % leafColors.length];
        html += `<span class="leaf" style="left:${left}%;width:${size}px;height:${Math.round(size * 0.62)}px;background:${color};animation-delay:-${delay}s;animation-duration:${duration}s"></span>`;
      }
      leavesEl.innerHTML = html;
    }
    if (particlesEl && !particlesEl.childElementCount) {
      let html = '';
      for (let i = 0; i < 26; i += 1) {
        const left = Math.round(rand() * 100);
        const top = Math.round(35 + rand() * 60);
        const delay = (rand() * 8).toFixed(2);
        const duration = (6 + rand() * 6).toFixed(2);
        const size = (2 + rand() * 3).toFixed(1);
        html += `<span class="glow" style="left:${left}%;top:${top}%;width:${size}px;height:${size}px;animation-delay:-${delay}s;animation-duration:${duration}s"></span>`;
      }
      particlesEl.innerHTML = html;
    }
  }

  /** Everything behind the welcome screen except the auth sheet and toast. */
  function backgroundElements() {
    return document.querySelectorAll('.app-shell > :not(#auth-modal):not(#auth-backdrop):not(#toast)');
  }

  function setBackgroundInert(inert) {
    backgroundElements().forEach((el) => {
      if (inert) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    });
  }

  function isVisible() {
    return !screen.classList.contains('hidden');
  }

  function show() {
    renderSlogan();
    buildScene();
    screen.classList.remove('hidden');
    document.documentElement.classList.add('welcome-open');
    setBackgroundInert(true);
  }

  function hide() {
    screen.classList.add('hidden');
    document.documentElement.classList.remove('welcome-open');
    setBackgroundInert(false);
  }

  function wasDismissed() {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  if (signUpBtn) {
    signUpBtn.addEventListener('click', () => window.App && window.App.openAuthModal('signup'));
  }
  if (signInBtn) {
    signInBtn.addEventListener('click', () => window.App && window.App.openAuthModal('login'));
  }
  if (langBtn) {
    langBtn.addEventListener('click', () => window.I18N && window.I18N.toggleLanguage());
  }
  window.addEventListener('langchange', renderLangButton);

  renderSlogan();
  renderLangButton();

  window.Welcome = {
    show,
    hide,
    isVisible,
    wasDismissed,
    renderSlogan
  };
})();
