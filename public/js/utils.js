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

  /** "Order {code} placed" + { code: 'ORG-1' } → "Order ORG-1 placed" (plain text, escape before innerHTML). */
  function fill(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g,(m, key) => (vars[key] === undefined ? m : String(vars[key])));
  }

  /**
   * Staff PIN screen for the Seller / Admin and Delivery views. The PIN is only
   * kept for this browser tab (sessionStorage) and is checked by the server on
   * every request; a wrong PIN comes back as 401/403 and the screen locks again.
   */
  function pinGateHtml({ formId, title, hint, error }) {
    const t = window.I18N ? window.I18N.t : (k) => k;
    return `
      <form id="${escapeHtml(formId)}" class="admin-form-card staff-pin-form" autocomplete="off">
        <strong>${escapeHtml(title)}</strong>
        <p style="font-size:0.82rem;color:var(--muted);margin:0;">${escapeHtml(hint)}</p>
        <input class="input" name="pin" type="password" inputmode="numeric" autocomplete="off" required
          placeholder="${escapeHtml(t('staff_pin_placeholder'))}" aria-label="${escapeHtml(t('staff_pin_placeholder'))}" />
        <p class="auth-error ${error ? '' : 'hidden'}" role="alert">${escapeHtml(error || '')}</p>
        <button class="btn btn-primary" type="submit">${escapeHtml(t('staff_pin_unlock'))}</button>
      </form>`;
  }

  /** True when a staff request failed because the PIN is missing or wrong. */
  function isPinError(err) {
    return Boolean(err && (err.status === 401 || err.status === 403));
  }

  /**
   * Shrink a photo before it is saved with the product (max 480px, JPEG), so
   * the catalogue stays fast on mobile data. Resolves to a data: URL.
   */
  function resizeImageFile(file, maxSize = 480) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type || '')) {
        reject(new Error('not an image'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode failed'));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  window.Utils = {
    escapeHtml,
    safeImageUrl,
    normalizePhone,
    isValidPhone,
    isValidEmail,
    passwordProblemKey,
    formatDateTime,
    fill,
    pinGateHtml,
    isPinError,
    resizeImageFile
  };
})();
