/* Shared helpers (loaded first) */
(function () {
  const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '`': '&#96;'
  };

  /**
   * Escape any value before interpolating it into an innerHTML template.
   * Use for ALL data that a customer, seller or the database can control
   * (names, addresses, phones, product text, image URLs, order codes...).
   */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPES[ch]);
  }

  /** Only allow image sources we generate or host (https, data:image). */
  function safeImageUrl(url) {
    const s = String(url || '').trim();
    if (/^https:\/\//i.test(s) || /^data:image\//i.test(s) || /^\/(?!\/)/.test(s)) {
      return escapeHtml(s);
    }
    return '';
  }

  window.Utils = { escapeHtml, safeImageUrl };
})();
