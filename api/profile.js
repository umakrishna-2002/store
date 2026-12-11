const { getAdminSupabase, sendJson } = require('./_lib/supabase');
const { requireCustomer, parseBody } = require('./_lib/auth');

/**
 * GET /api/profile  — Read logged-in customer's profile
 * PUT /api/profile  — Update logged-in customer's profile (name, email, area_id, address, preferred_lang)
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const auth = await requireCustomer(req, res);
    if (!auth) return;

    const admin = getAdminSupabase();

    if (req.method === 'GET') {
      const { data, error } = await admin
        .from('users')
        .select('id, name, phone, email, role, area_id, address, preferred_lang, created_at')
        .eq('id', auth.user.id)
        .single();

      if (error) {
        return sendJson(res, 404, { error: 'Profile not found', details: error.message });
      }
      return sendJson(res, 200, { profile: data });
    }

    // PUT /api/profile
    const body = parseBody(req);
    const updates = { updated_at: new Date().toISOString() };

    if (typeof body.name === 'string') updates.name = body.name.trim();
    if (typeof body.email === 'string') updates.email = body.email.trim() || null;
    if (body.area_id !== undefined) {
      updates.area_id = body.area_id ? Number(body.area_id) : null;
    }
    if (typeof body.address === 'string') updates.address = body.address.trim();
    if (body.preferred_lang === 'en' || body.preferred_lang === 'te') {
      updates.preferred_lang = body.preferred_lang;
    }

    const { data, error } = await admin
      .from('users')
      .update(updates)
      .eq('id', auth.user.id)
      .select('id, name, phone, email, role, area_id, address, preferred_lang, updated_at')
      .single();

    if (error) {
      return sendJson(res, 400, { error: 'Failed to update profile', details: error.message });
    }

    return sendJson(res, 200, { profile: data });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
