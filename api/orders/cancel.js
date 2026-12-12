const { getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const { requireCustomer, parseBody } = require('../_lib/auth');
const { mapOrderRpcError } = require('../_lib/orders');

/**
 * POST /api/orders/cancel
 * Cancels the logged-in customer's own order ONLY when status = 'placed'.
 * Runs public.cancel_order in one transaction: locks the order, returns the
 * packs to stock, and flips payment_status 'paid' -> 'refund_needed'.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const auth = await requireCustomer(req, res);
    if (!auth) return;

    const body = parseBody(req);
    const orderId = Number(body.order_id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return sendJson(res, 400, { error: 'Valid order_id is required.' });
    }

    const admin = getAdminSupabase();
    const { data: updated, error } = await admin.rpc('cancel_order', {
      p_order_id: orderId,
      p_user_id: auth.user.id
    });

    if (error || !updated) {
      const mapped = mapOrderRpcError(error);
      return sendJson(res, mapped.status, mapped.body);
    }

    return sendJson(res, 200, {
      cancelled: true,
      order: {
        id: updated.id,
        order_code: updated.order_code,
        status: updated.status,
        payment_status: updated.payment_status,
        updated_at: updated.updated_at
      }
    });
  } catch (err) {
    console.error('/api/orders/cancel failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
