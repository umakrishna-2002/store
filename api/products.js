const { getPublicSupabase, sendJson, describeServerError } = require('./_lib/supabase');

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

    // Sort variants consistently by price ascending
    const products = (data || []).map((p) => ({
      ...p,
      variants: (p.product_variants || []).sort((a, b) => Number(a.price) - Number(b.price))
    }));
    products.forEach((p) => delete p.product_variants);

    return sendJson(
      res,
      200,
      { products },
      { cdn: 'max-age=30, stale-while-revalidate=60' }
    );
  } catch (err) {
    console.error('/api/products failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
