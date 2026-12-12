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

function sendJson(res, statusCode, payload, cacheHeader) {
  if (cacheHeader) {
    res.setHeader('Cache-Control', cacheHeader);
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
