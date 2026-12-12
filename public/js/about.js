/* Phase 1 (Marketplace): "Explore about the company" page
 * Shop name + monthly slogan come from js/config.js; labels from js/i18n.js.
 */
(function () {
  const config = window.AppConfig || { shopName: 'Sri Sai Lakshmi Organic Store', getMonthlySlogan: () => '' };
  const sloganEl = document.getElementById('about-slogan');
  const langBtn = document.getElementById('about-lang-toggle');

  document.querySelectorAll('.js-shop-name').forEach((el) => {
    el.textContent = config.shopName;
  });

  function render() {
    if (window.I18N) window.I18N.applyTranslations();
    if (sloganEl) sloganEl.textContent = config.getMonthlySlogan(new Date());
    if (langBtn && window.I18N) {
      langBtn.textContent = window.I18N.lang === 'en' ? 'EN | తెలుగు' : 'తెలుగు | EN';
    }
  }

  if (langBtn) {
    langBtn.addEventListener('click', () => window.I18N && window.I18N.toggleLanguage());
  }
  window.addEventListener('langchange', render);

  render();
})();
