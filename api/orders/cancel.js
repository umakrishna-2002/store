const { getAdminSupabase, sendJson } = require('../_lib/supabase');
const { requireCustomer, parseBody } = require('../_lib/auth');

/**
 * POST /api/orders/cancel
 * Cancels the logged-in customer's own order ONLY when status = 'placed'.
 * Flips payment_status from 'paid' -> 'refund_needed' when applicable.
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
    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, order_code, user_id, status, payment_status')
      .eq('id', orderId)
      .single();

    if (fetchErr || !order || order.user_id !== auth.user.id) {
      return sendJson(res, 404, { error: 'Order not found.' });
    }

    if (order.status !== 'placed') {
      return sendJson(res, 409, {
        error: `Order cannot be cancelled because its status is already "${order.status}".`
      });
    }

    const nextPaymentStatus =
      order.payment_status === 'paid' ? 'refund_needed' : order.payment_status;

    const { data: updated, error: updErr } = await admin
      .from('orders')
      .update({
        status: 'cancelled',
        payment_status: nextPaymentStatus,
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
      .select('id, order_code, status, payment_status, updated_at')
      .single();

    if (updErr) {
      return sendJson(res, 500, { error: 'Failed to cancel order', details: updErr.message });
    }

    return sendJson(res, 200, { cancelled: true, order: updated });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
