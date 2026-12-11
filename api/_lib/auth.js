const { getPublicSupabase, sendJson } = require('./supabase');

/**
 * Normalize a 10-digit mobile number and map it to an internal identifier
 * for Supabase Auth (zero SMS or customer email required).
 */
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

function phoneToInternalEmail(phone) {
  return `91${phone}@prakriti.local`;
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (_) {
      return {};
    }
  }
  return req.body;
}

/**
 * Verifies the customer's Supabase JWT from Authorization: Bearer <token>.
 * Returns { user, token } on success, or sends 401 and returns null.
 */
async function requireCustomer(req, res) {
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    sendJson(res, 401, { error: 'Authentication required' });
    return null;
  }

  const token = match[1].trim();
  const supabase = getPublicSupabase();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data || !data.user) {
    sendJson(res, 401, { error: 'Invalid or expired session. Please log in again.' });
    return null;
  }

  return { user: data.user, token };
}

module.exports = {
  normalizePhone,
  phoneToInternalEmail,
  parseBody,
  requireCustomer
};
