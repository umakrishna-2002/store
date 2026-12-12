const { getAdminSupabase, sendJson, describeServerError } = require('./_lib/supabase');
const { requireCustomer, parseBody } = require('./_lib/auth');

/**
 * GET    /api/wishlist               — List logged-in customer's saved products
 * POST   /api/wishlist { product_id } — Add product to wishlist
 * DELETE /api/wishlist?product_id=1   — Remove product from wishlist
 */
module.exports = async function handler(req, res) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const auth = await requireCustomer(req, res);
    if (!auth) return;

    const admin = getAdminSupabase();

    if (req.method === 'GET') {
      const { data, error } = await admin
        .from('wishlists')
        .select(
          `
          id,
          product_id,
          created_at,
          products (
            id,
            name_en,
            name_te,
            category,
            image_url,
            in_stock,
            product_variants ( id, weight, price, stock_count )
          )
        `
        )
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Failed to load wishlist', error.message);
        return sendJson(res, 500, { error: 'Failed to load wishlist' });
      }

      const items = (data || []).map((row) => ({
        id: row.id,
        product_id: row.product_id,
        created_at: row.created_at,
        product: row.products || null
      }));

      return sendJson(res, 200, {
        wishlist: items,
        product_ids: items.map((i) => i.product_id)
      });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
      const productId = Number(body.product_id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return sendJson(res, 400, { error: 'Valid product_id is required' });
      }

      const { data, error } = await admin
        .from('wishlists')
        .upsert(
          { user_id: auth.user.id, product_id: productId },
          { onConflict: 'user_id,product_id' }
        )
        .select('id, product_id, created_at')
        .single();

      if (error) {
        console.error('Failed to add to wishlist', error.message);
        return sendJson(res, 400, { error: 'Failed to add to wishlist' });
      }

      return sendJson(res, 201, { item: data });
    }

    // DELETE /api/wishlist
    const body = parseBody(req);
    const productId = Number(req.query.product_id || body.product_id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return sendJson(res, 400, { error: 'Valid product_id is required' });
    }

    const { error } = await admin
      .from('wishlists')
      .delete()
      .eq('user_id', auth.user.id)
      .eq('product_id', productId);

    if (error) {
      console.error('Failed to remove from wishlist', error.message);
      return sendJson(res, 400, { error: 'Failed to remove from wishlist' });
    }

    return sendJson(res, 200, { removed: true, product_id: productId });
  } catch (err) {
    console.error('/api/wishlist failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
