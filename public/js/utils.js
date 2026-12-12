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

  /* Sign-up / sign-in validation — mirrors api/_lib/auth.js + api/_lib/security.js */

  /** "+91 98480-12345", "919848012345", "09848012345" → "9848012345". */
  function normalizePhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    return digits;
  }

  /** Indian mobile: 10 digits starting with 6–9. */
  function isValidPhone(phone) {
    return /^[6-9]\d{9}$/.test(String(phone || ''));
  }

  function isValidEmail(email) {
    const s = String(email || '');
    return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
  }

  /** Returns an i18n key describing the problem, or null if the password is strong enough. */
  function passwordProblemKey(password) {
    const pwd = String(password || '');
    if (pwd.length < 8) return 'auth_short_password';
    if (pwd.length > 72) return 'auth_long_password';
    if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) return 'auth_weak_password';
    return null;
  }

  /** Format an ISO timestamp for display ("12 Dec 2026, 10:30 am"). */
  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  window.Utils = {
    escapeHtml,
    safeImageUrl,
    normalizePhone,
    isValidPhone,
    isValidEmail,
    passwordProblemKey,
    formatDateTime
  };
})();
