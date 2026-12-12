const { createClient } = require('@supabase/supabase-js');

function getEnv(name) {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

/**
 * Public Supabase client (uses anon key, obeys RLS).
 * Use for public read-only storefront endpoints (/api/products, /api/areas).
 */
function getPublicSupabase() {
  return createClient(getEnv('SUPABASE_URL'), getEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

/**
 * Admin Supabase client (uses service_role key, bypasses RLS).
 * NEVER expose to the browser — server-side /api/* mutations only.
 */
function getAdminSupabase() {
  return createClient(getEnv('SUPABASE_URL'), getEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

/**
 * cache: a Cache-Control string, or { cdn } to let only the CDN (Vercel) cache the
 * answer for a few seconds while browsers always ask again — so a customer never
 * sees a stale catalogue after the seller changes it.
 */
function sendJson(res, statusCode, payload, cache) {
  if (typeof cache === 'string') {
    res.setHeader('Cache-Control', cache);
  } else if (cache && cache.cdn) {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('CDN-Cache-Control', cache.cdn);
  }
  return res.status(statusCode).json(payload);
}

/**
 * Turn an unexpected server failure into a message a shopper can act on.
 * Setup problems (missing .env keys, tables not created, database unreachable)
 * get their own wording; anything else stays generic so internals never leak.
 */
function describeServerError(err) {
  const msg = String((err && err.message) || err || '');
  if (/Missing required environment variable/i.test(msg)) {
    return {
      status: 503,
      error: 'The store is not connected to its database yet, so sign up and log in are unavailable. Please contact the store owner.'
    };
  }
  if (/Razorpay/i.test(msg)) {
    return {
      status: 503,
      error: 'Online payment (GPay / PhonePe) is not available right now. Please choose Cash on Delivery or try again later.'
    };
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|network/i.test(msg)) {
    return {
      status: 503,
      error: 'We could not reach the store database. Please check your internet connection and try again in a few minutes.'
    };
  }
  if (/does not exist|Could not find the (table|function|column)|schema cache|Invalid API key/i.test(msg)) {
    return {
      status: 503,
      error: 'The store database is not fully set up yet. Please contact the store owner.'
    };
  }
  return { status: 500, error: 'Something went wrong on our side. Please try again.' };
}

module.exports = {
  getPublicSupabase,
  getAdminSupabase,
  sendJson,
  describeServerError
};
