const { getAdminSupabase, sendJson } = require('../_lib/supabase');
const { requirePin } = require('../_lib/pin');

function getSlugParts(req) {
  const raw = req.query && req.query.slug;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw) return raw.split('/').filter(Boolean);
  const path = String(req.url || '').split('?')[0].replace(/^\/api\/delivery\/?/, '');
  return path ? path.split('/').filter(Boolean) : [];
}

/**
 * Unified PIN-protected Delivery Partner Router (/api/delivery/*)
 *  - GET   /api/delivery/orders
 *  - PATCH /api/delivery/orders/[id]/deliver
 */
module.exports = async function handler(req, res) {
  if (!requirePin(req, res, { headerName: 'x-delivery-pin', envName: 'DELIVERY_PIN', label: 'Delivery' })) {
    return;
  }

  const parts = getSlugParts(req);
  const admin = getAdminSupabase();

  try {
    // 1. GET /api/delivery/orders
    if (parts[0] === 'orders' && parts.length === 1 && req.method === 'GET') {
      const { data, error } = await admin
        .from('orders')
        .select('*, order_items(*)')
        .in('status', ['out_for_delivery', 'delivered'])
        .order('created_at', { ascending: false });

      if (error) {
        return sendJson(res, 500, { error: 'Failed to load delivery orders', details: error.message });
      }

      const orders = (data || []).map((o) => {
        const items = o.order_items || [];
        const copy = { ...o, items };
        delete copy.order_items;
        return copy;
      });

      const codTotalToCollect = orders
        .filter((o) => o.status === 'out_for_delivery' && o.payment_method === 'cod')
        .reduce((sum, o) => sum + Number(o.total || 0), 0);

      return sendJson(res, 200, {
        orders,
        cod_total_to_collect: Number(codTotalToCollect.toFixed(2))
      });
    }

    // 2. PATCH /api/delivery/orders/[id]/deliver
    if (parts[0] === 'orders' && parts[1] && parts[2] === 'deliver' && req.method === 'PATCH') {
      const orderId = Number(parts[1]);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return sendJson(res, 400, { error: 'Valid order ID is required.' });
      }

      const { data: existing, error: fetchErr } = await admin
        .from('orders')
        .select('id, status, payment_method, payment_status')
        .eq('id', orderId)
        .single();

      if (fetchErr || !existing) {
        return sendJson(res, 404, { error: 'Order not found.' });
      }

      // Only orders the seller has dispatched can be delivered
      // (never a placed, cancelled, or already-delivered order).
      if (existing.status !== 'out_for_delivery') {
        return sendJson(res, 409, {
          error: `Only orders that are out for delivery can be marked delivered (this one is "${existing.status}").`
        });
      }

      const nextPaymentStatus =
        existing.payment_method === 'cod' ? 'paid' : existing.payment_status;

      const { data: updated, error: updErr } = await admin
        .from('orders')
        .update({
          status: 'delivered',
          payment_status: nextPaymentStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', orderId)
        .eq('status', 'out_for_delivery')
        .select('id, order_code, status, payment_method, payment_status, updated_at')
        .maybeSingle();

      if (updErr) {
        return sendJson(res, 500, { error: 'Failed to mark order delivered', details: updErr.message });
      }
      if (!updated) {
        return sendJson(res, 409, { error: 'Order status changed meanwhile. Please refresh.' });
      }

      return sendJson(res, 200, { delivered: true, order: updated });
    }

    return sendJson(res, 404, { error: 'Delivery endpoint not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
