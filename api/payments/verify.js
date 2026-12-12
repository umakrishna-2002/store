const crypto = require('crypto');
const { getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const { requireCustomer, parseBody } = require('../_lib/auth');

/**
 * POST /api/payments/verify
 * Verifies Razorpay UPI (GPay / PhonePe) HMAC SHA-256 signature server-side
 * before marking public.orders.payment_status = 'paid'.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const auth = await requireCustomer(req, res);
    if (!auth) return;

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return sendJson(res, 500, { error: 'Razorpay secret is not configured on the server.' });
    }

    const body = parseBody(req);
    const orderId = Number(body.order_id);
    const rzpOrderId = String(body.razorpay_order_id || '').trim();
    const rzpPaymentId = String(body.razorpay_payment_id || '').trim();
    const rzpSignature = String(body.razorpay_signature || '').trim();

    if (!orderId || !rzpOrderId || !rzpPaymentId || !rzpSignature) {
      return sendJson(res, 400, { error: 'Missing required payment verification fields.' });
    }

    // Verify HMAC SHA-256 signature
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(rzpSignature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    const isValid = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

    if (!isValid) {
      return sendJson(res, 400, { error: 'Invalid payment signature.' });
    }

    const admin = getAdminSupabase();
    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, user_id, payment_method, razorpay_order_id, razorpay_payment_id, payment_status, status')
      .eq('id', orderId)
      .single();

    if (fetchErr || !order || order.user_id !== auth.user.id) {
      return sendJson(res, 404, { error: 'Order not found.' });
    }

    // The signature only proves payment for *a* Razorpay order. It must be the
    // one created for THIS order (COD orders have none, so they can never match).
    if (order.payment_method !== 'upi' || !order.razorpay_order_id || order.razorpay_order_id !== rzpOrderId) {
      return sendJson(res, 400, { error: 'Razorpay order ID mismatch.' });
    }

    const selectCols = 'id, order_code, payment_status, razorpay_payment_id, status';

    // Idempotent: a retried verify for an already-recorded payment succeeds quietly
    if (order.payment_status !== 'pending') {
      if (order.razorpay_payment_id === rzpPaymentId) {
        const { data: current } = await admin.from('orders').select(selectCols).eq('id', order.id).single();
        return sendJson(res, 200, { verified: true, order: current });
      }
      return sendJson(res, 409, { error: 'Payment for this order has already been recorded.' });
    }

    // Paid after the customer cancelled -> the money must be refunded
    const nextStatus = order.status === 'cancelled' ? 'refund_needed' : 'paid';

    let { data: updated, error: updErr } = await admin
      .from('orders')
      .update({
        payment_status: nextStatus,
        razorpay_payment_id: rzpPaymentId,
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
      .eq('payment_status', 'pending')
      .select(selectCols)
      .maybeSingle();

    if (updErr) {
      console.error('Failed to update payment status', updErr.message);
      return sendJson(res, 500, { error: 'Failed to update payment status' });
    }
    if (!updated) {
      return sendJson(res, 409, { error: 'Payment for this order has already been recorded.' });
    }

    // Order was cancelled between our read and our write: flag the refund
    if (updated.status === 'cancelled' && updated.payment_status === 'paid') {
      ({ data: updated } = await admin
        .from('orders')
        .update({ payment_status: 'refund_needed', updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .select(selectCols)
        .single());
    }

    return sendJson(res, 200, { verified: true, order: updated });
  } catch (err) {
    console.error('/api/payments/verify failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
