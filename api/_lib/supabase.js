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

module.exports = {
  getPublicSupabase,
  getAdminSupabase,
  sendJson
};
