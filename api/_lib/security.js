const crypto = require('crypto');

/* ------------------------------------------------------------------ */
/* Input validation (mirrors the checks in public/js/app.js)          */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9_.-]{3,40}$/i;

/** Trim and collapse whitespace; '' when missing. */
function cleanName(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

function isValidEmail(email) {
  return email.length <= 254 && EMAIL_RE.test(email);
}

function isValidUsername(username) {
  return USERNAME_RE.test(String(username || ''));
}

/**
 * Password strength: 8–72 characters (72 is bcrypt's limit) with at least
 * one letter and one number. Returns an error message or null.
 */
function passwordProblem(password) {
  const pwd = String(password || '');
  if (pwd.length < 8) return 'Password must be at least 8 characters.';
  if (pwd.length > 72) return 'Password must be 72 characters or fewer.';
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

/** Constant-time string comparison. */
function safeEqual(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ------------------------------------------------------------------ */
/* Rate limiting (stored in public.auth_events — works on serverless) */
/* ------------------------------------------------------------------ */

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req.headers['x-real-ip'] || '') || (req.socket && req.socket.remoteAddress) || 'unknown';
}

/**
 * True when `kind` has happened `limit` or more times for `key` within the
 * window. Throws on database errors so callers fail closed.
 */
async function isRateLimited(admin, { kind, key, limit, windowMs }) {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await admin
    .from('auth_events')
    .select('id', { count: 'exact' })
    .eq('kind', kind)
    .eq('key', key)
    .gte('created_at', since)
    .limit(0);
  if (error) throw new Error(`rate limit check failed: ${error.message || error.code || JSON.stringify(error)}`);
  return (count || 0) >= limit;
}

const EVENT_RETENTION_MS = 2 * 24 * 60 * 60 * 1000; // longest rate-limit window is 1 hour
const CLEANUP_EVERY = 50; // roughly one cleanup per 50 recorded events

async function recordEvent(admin, kind, key) {
  const { error } = await admin.from('auth_events').insert({ kind, key });
  if (error) throw new Error(`rate limit record failed: ${error.message}`);
  if (crypto.randomInt(CLEANUP_EVERY) === 0) await purgeOldEvents(admin);
}

/** Keeps auth_events small. Best effort: a failed cleanup never blocks a request. */
async function purgeOldEvents(admin) {
  try {
    const cutoff = new Date(Date.now() - EVENT_RETENTION_MS).toISOString();
    const { error } = await admin.from('auth_events').delete().lte('created_at', cutoff);
    if (error) console.error('auth_events cleanup failed:', error.message);
  } catch (err) {
    console.error('auth_events cleanup failed:', err && err.message);
  }
}

/** Checks several limits; true if any is exceeded. */
async function anyRateLimited(admin, checks) {
  for (const check of checks) {
    if (await isRateLimited(admin, check)) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Password reset codes (owner-assisted, single use, short lived)     */
/* ------------------------------------------------------------------ */

const RESET_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const RESET_CODE_TTL_MS = 30 * 60 * 1000;

/** 8 random characters shown as XXXX-XXXX. */
function generateResetCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += RESET_CODE_ALPHABET[crypto.randomInt(RESET_CODE_ALPHABET.length)];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function normalizeResetCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Only this hash is stored; the code itself is shown once to the owner. */
function hashResetCode(code) {
  return crypto.createHash('sha256').update(normalizeResetCode(code)).digest('hex');
}

module.exports = {
  cleanName,
  isValidEmail,
  isValidUsername,
  passwordProblem,
  safeEqual,
  clientIp,
  isRateLimited,
  recordEvent,
  purgeOldEvents,
  anyRateLimited,
  generateResetCode,
  normalizeResetCode,
  hashResetCode,
  RESET_CODE_TTL_MS
};
