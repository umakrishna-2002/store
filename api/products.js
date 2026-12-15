const crypto = require('crypto');
const { getPublicSupabase, sendJson, describeServerError } = require('./_lib/supabase');

async function canSeePrices(req, supabase) {
  // 1. Valid Admin PIN
  const adminPin = String(process.env.ADMIN_PIN || '').trim();
  const providedPin = String(req.headers['x-admin-pin'] || '').trim();
  if (adminPin && providedPin) {
    const a = Buffer.from(providedPin, 'utf8');
    const b = Buffer.from(adminPin, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  // 2. Valid Supabase Auth JWT
  const authHeader = req.headers.authorization || req.headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) return false;
  const { data, error } = await supabase.auth.getUser(match[1].trim());
  return Boolean(!error && data && data.user);
}

/**
 * GET /api/products
 * Query params (optional):
 *   - category: filter by product category (e.g. millets, pulses, grains, oils)
 *   - q: search term matched against name_en and name_te (case-insensitive)
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const supabase = getPublicSupabase();
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    let query = supabase
      .from('products')
      .select(
        `
        id,
        name_en,
        name_te,
        desc_en,
        desc_te,
        category,
        tag_en,
        tag_te,
        image_url,
        in_stock,
        created_at,
        product_variants (
          id,
          weight,
          price,
          stock_count
        )
      `
      )
      .order('id', { ascending: true });

    if (category && category !== 'all') {
      query = query.ilike('category', category);
    }

    if (q) {
      // Strip characters that have meaning inside a PostgREST or() filter / LIKE pattern
      const safe = q.replace(/[%_,()*:"\\]/g, '').slice(0, 60);
      if (safe) {
        query = query.or(`name_en.ilike.%${safe}%,name_te.ilike.%${safe}%`);
      }
    }

    const { data, error } = await query;
    if (error) {
      console.error('Failed to load products', error.message);
      return sendJson(res, 500, { error: 'Failed to load products' });
    }

    const showPrices = await canSeePrices(req, supabase);

    // Sort variants consistently by price ascending; strip prices for guests
    const products = (data || []).map((p) => ({
      ...p,
      variants: (p.product_variants || [])
        .sort((a, b) => Number(a.price) - Number(b.price))
        .map((v) => ({
          ...v,
          price: showPrices ? v.price : null
        }))
    }));
    products.forEach((p) => delete p.product_variants);

    return sendJson(
      res,
      200,
      { products, prices_visible: showPrices },
      showPrices ? 'private, no-store' : { cdn: 'max-age=30, stale-while-revalidate=60' }
    );
  } catch (err) {
    console.error('/api/products failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
