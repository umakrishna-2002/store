const crypto = require('crypto');
const { getAdminSupabase, sendJson } = require('../_lib/supabase');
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
      .select('id, user_id, razorpay_order_id, payment_status')
      .eq('id', orderId)
      .single();

    if (fetchErr || !order || order.user_id !== auth.user.id) {
      return sendJson(res, 404, { error: 'Order not found.' });
    }

    if (order.razorpay_order_id && order.razorpay_order_id !== rzpOrderId) {
      return sendJson(res, 400, { error: 'Razorpay order ID mismatch.' });
    }

    const { data: updated, error: updErr } = await admin
      .from('orders')
      .update({
        payment_status: 'paid',
        razorpay_payment_id: rzpPaymentId,
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
      .select('id, order_code, payment_status, razorpay_payment_id, status')
      .single();

    if (updErr) {
      return sendJson(res, 500, { error: 'Failed to update payment status', details: updErr.message });
    }

    return sendJson(res, 200, { verified: true, order: updated });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
