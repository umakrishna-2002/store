const { getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const { requireCustomer } = require('../_lib/auth');

/**
 * GET /api/orders
 * Lists the logged-in customer's own orders + nested order_items (newest first).
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const auth = await requireCustomer(req, res);
    if (!auth) return;

    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('orders')
      .select(
        `
        id,
        order_code,
        area_id,
        area_name_snapshot,
        address,
        customer_name,
        customer_phone,
        slot,
        payment_method,
        payment_channel,
        payment_status,
        status,
        subtotal,
        delivery_fee,
        total,
        delivery_agent_name,
        delivery_agent_phone,
        created_at,
        updated_at,
        order_items (
          id,
          product_id,
          variant_id,
          product_name_en,
          product_name_te,
          category,
          weight,
          unit_price,
          qty
        )
      `
      )
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Failed to load orders', error.message);
      return sendJson(res, 500, { error: 'Failed to load orders' });
    }

    const orders = (data || []).map((o) => ({
      ...o,
      items: o.order_items || []
    }));
    orders.forEach((o) => delete o.order_items);

    return sendJson(res, 200, { orders });
  } catch (err) {
    console.error('/api/orders failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
