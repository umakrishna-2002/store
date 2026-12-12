const { getPublicSupabase, getAdminSupabase, sendJson, describeServerError } = require('./supabase');

/** Columns that are safe to return to the browser (never hashes, tokens or secrets). */
const PROFILE_COLUMNS =
  'id, name, phone, username, email, role, account_status, must_change_password, area_id, address, preferred_lang, created_at, last_login_at';

/**
 * Normalize an Indian mobile number to 10 digits.
 * Accepts "98480 12345", "+91 98480-12345", "919848012345" and "09848012345".
 */
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/** A valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9. */
function isValidPhone(phone) {
  return /^[6-9]\d{9}$/.test(String(phone || ''));
}

/** Supabase Auth needs an email-shaped login id; phone users never see it. */
function phoneToInternalEmail(phone) {
  return `91${phone}@prakriti.local`;
}

/** The Main Owner signs in with a username, mapped the same way. */
function usernameToInternalEmail(username) {
  return `${String(username || '').toLowerCase()}@owner.prakriti.local`;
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
 * Where an account should land after sign-in. Decided on the server from the
 * stored role + account status — never from anything the browser sends.
 *  - 'owner'    → Main Owner dashboard
 *  - 'seller'   → approved Shop Owner home
 *  - 'pending'  → Shop Owner awaiting approval
 *  - 'rejected' → Shop Owner whose application was rejected
 *  - 'retailer' → Retailer home (also existing 'customer' accounts)
 */
function routeFor(profile) {
  if (!profile) return 'retailer';
  if (profile.role === 'owner') return 'owner';
  if (profile.role === 'shop_owner') {
    if (profile.account_status === 'approved') return 'seller';
    if (profile.account_status === 'rejected') return 'rejected';
    return 'pending';
  }
  return 'retailer';
}

/**
 * Verifies the Supabase JWT from Authorization: Bearer <token> and loads the
 * user's profile fresh from the database (so approval / rejection takes
 * effect immediately). Optionally restricts by role and account status.
 * Returns { user, profile, token } on success, or sends 401/403 and returns null.
 */
async function requireAccount(req, res, { roles = null, statuses = null } = {}) {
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

  const admin = getAdminSupabase();
  const { data: profile, error: profErr } = await admin
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('id', data.user.id)
    .maybeSingle();

  if (profErr) {
    console.error('requireAccount profile lookup failed:', profErr.message);
    const problem = describeServerError(profErr);
    sendJson(res, problem.status, { error: problem.error });
    return null;
  }
  if (!profile) {
    sendJson(res, 403, { error: 'Account profile not found. Please contact support.' });
    return null;
  }

  const roleOk = !roles || roles.includes(profile.role);
  const statusOk = !statuses || statuses.includes(profile.account_status);
  if (!roleOk || !statusOk) {
    sendJson(res, 403, {
      error: 'You do not have access to this area.',
      route: routeFor(profile)
    });
    return null;
  }

  return { user: data.user, profile, token };
}

/**
 * Shopping endpoints (profile, wishlist, orders, payments): active Retailers
 * and existing customer accounts only. Pending / rejected Shop Owners and the
 * Main Owner are refused on the server, not just hidden in the UI.
 */
async function requireCustomer(req, res) {
  return requireAccount(req, res, {
    roles: ['customer', 'retailer'],
    statuses: ['active']
  });
}

module.exports = {
  PROFILE_COLUMNS,
  normalizePhone,
  isValidPhone,
  phoneToInternalEmail,
  usernameToInternalEmail,
  parseBody,
  routeFor,
  requireAccount,
  requireCustomer
};
