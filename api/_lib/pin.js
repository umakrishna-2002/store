const crypto = require('crypto');
const { sendJson } = require('./supabase');

/**
 * Verifies a server-side PIN from the given request header using timing-safe comparison.
 * Never expose ADMIN_PIN or DELIVERY_PIN to the browser.
 */
function requirePin(req, res, { headerName, envName, label }) {
  const expected = process.env[envName];
  if (!expected) {
    sendJson(res, 500, { error: `${label} PIN is not configured on the server.` });
    return false;
  }

  const provided = String(
    req.headers[headerName] || req.headers[headerName.toLowerCase()] || ''
  ).trim();

  if (!provided) {
    sendJson(res, 401, { error: `${label} PIN required.` });
    return false;
  }

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(String(expected).trim(), 'utf8');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!ok) {
    sendJson(res, 403, { error: `Invalid ${label} PIN.` });
    return false;
  }

  return true;
}

module.exports = { requirePin };
