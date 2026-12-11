const { getPublicSupabase, sendJson } = require('./_lib/supabase');

/**
 * GET /api/areas
 * Returns all active delivery areas ordered by id.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const supabase = getPublicSupabase();
    const { data, error } = await supabase
      .from('areas')
      .select('id, name_en, name_te, pincode, is_active')
      .eq('is_active', true)
      .order('id', { ascending: true });

    if (error) {
      return sendJson(res, 500, { error: 'Failed to load delivery areas', details: error.message });
    }

    return sendJson(
      res,
      200,
      { areas: data || [] },
      'public, s-maxage=60, stale-while-revalidate=120'
    );
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
