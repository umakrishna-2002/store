const crypto = require('crypto');
const { getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const { requireCustomer, parseBody, normalizePhone } = require('../_lib/auth');
const { mapOrderRpcError } = require('../_lib/orders');
const { sendNewOrderNotification } = require('../_lib/push');

const FREE_DELIVERY_THRESHOLD = 500;
const FLAT_DELIVERY_FEE = 40;
const MAX_QTY_PER_LINE = 100;

function generateOrderCode() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = crypto.randomInt(100, 1000);
  return `ORG-${stamp}${rand}`;
}

async function createRazorpayOrder(amountInRupees, receiptCode) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are not configured on the server.');
  }

  const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: Math.round(amountInRupees * 100), // paise
      currency: 'INR',
      receipt: receiptCode
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.description || 'Failed to create Razorpay UPI order');
  }
  return { key_id: keyId, ...data };
}

/**
 * POST /api/orders/create
 * Validates cart against DB prices, computes delivery fee (>=500 free, else 40),
 * creates a Razorpay UPI order (if GPay/PhonePe), then — in ONE database
 * transaction (public.place_order) — deducts stock and inserts the order + items.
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
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return sendJson(res, 400, { error: 'Cart is empty.' });
    }

    const areaId = Number(body.area_id);
    const address = String(body.address || '').trim();
    const customerName = String(body.customer_name || '').trim();
    const customerPhone = normalizePhone(body.customer_phone);
    const slot = body.slot === 'evening' ? 'evening' : 'morning';
    const paymentMethod = body.payment_method === 'upi' ? 'upi' : body.payment_method === 'cod' ? 'cod' : '';
    const paymentChannel =
      paymentMethod === 'cod'
        ? 'cod'
        : body.payment_channel === 'phonepe'
          ? 'phonepe'
          : 'gpay';

    if (!paymentMethod) {
      return sendJson(res, 400, { error: 'Payment method must be "upi" (GPay/PhonePe) or "cod".' });
    }
    if (!areaId || !address || !customerName || customerPhone.length !== 10) {
      return sendJson(res, 400, { error: 'Name, 10-digit phone, delivery area, and address are required.' });
    }

    // 1. Merge duplicate cart lines for the same pack so stock is checked on the real total
    const qtyByVariant = new Map();
    for (const item of rawItems) {
      const variantId = Number(item && item.variant_id);
      const qty = Number(item && item.qty);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        return sendJson(res, 400, { error: 'Invalid variant_id in cart.' });
      }
      if (!Number.isInteger(qty) || qty <= 0 || qty > MAX_QTY_PER_LINE) {
        return sendJson(res, 400, { error: `Item quantity must be a whole number between 1 and ${MAX_QTY_PER_LINE}.` });
      }
      qtyByVariant.set(variantId, (qtyByVariant.get(variantId) || 0) + qty);
    }

    const admin = getAdminSupabase();

    // 2. Verify active delivery area
    const { data: area, error: areaErr } = await admin
      .from('areas')
      .select('id, name_en, is_active')
      .eq('id', areaId)
      .single();

    if (areaErr || !area || !area.is_active) {
      return sendJson(res, 400, { error: 'Selected delivery area is not available.' });
    }

    // 3. Fetch real DB prices & stock for all requested variants
    const { data: variants, error: varErr } = await admin
      .from('product_variants')
      .select(
        `
        id,
        product_id,
        weight,
        price,
        stock_count,
        products (
          id,
          name_en,
          name_te,
          category,
          in_stock
        )
      `
      )
      .in('id', Array.from(qtyByVariant.keys()));

    if (varErr || !variants) {
      console.error('Failed to verify product prices', varErr?.message);
      return sendJson(res, 500, { error: 'Failed to verify product prices' });
    }

    const variantMap = new Map(variants.map((v) => [Number(v.id), v]));
    let subtotal = 0;
    const verifiedItems = [];

    for (const [variantId, qty] of qtyByVariant) {
      const v = variantMap.get(variantId);
      if (!v || !v.products || !v.products.in_stock) {
        return sendJson(res, 400, { error: 'One or more items in your cart are unavailable.' });
      }
      if (v.stock_count !== null && v.stock_count < qty) {
        return sendJson(res, 409, {
          error: `Only ${v.stock_count} pack(s) left for ${v.products.name_en} (${v.weight}).`
        });
      }

      const unitPrice = Number(v.price);
      subtotal += unitPrice * qty;
      verifiedItems.push({
        product_id: v.product_id,
        variant_id: v.id,
        product_name_en: v.products.name_en,
        product_name_te: v.products.name_te || '',
        category: v.products.category,
        weight: v.weight,
        unit_price: unitPrice,
        qty
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : FLAT_DELIVERY_FEE;
    const total = Number((subtotal + deliveryFee).toFixed(2));
    let orderCode = generateOrderCode();

    // 4. If UPI (GPay / PhonePe), create Razorpay order first.
    //    If the DB step below fails, this Razorpay order simply stays unpaid.
    let razorpayOrder = null;
    if (paymentMethod === 'upi') {
      razorpayOrder = await createRazorpayOrder(total, orderCode);
    }

    // 5. Deduct stock + insert order + insert items atomically (supabase/schema.sql Part 4)
    const orderPayload = {
      order_code: orderCode,
      user_id: auth.user.id,
      area_id: area.id,
      area_name_snapshot: area.name_en,
      address,
      customer_name: customerName,
      customer_phone: customerPhone,
      slot,
      payment_method: paymentMethod,
      payment_channel: paymentChannel,
      razorpay_order_id: razorpayOrder ? razorpayOrder.id : null,
      subtotal,
      delivery_fee: deliveryFee,
      total
    };

    let { data: order, error: orderErr } = await admin.rpc('place_order', {
      p_order: orderPayload,
      p_items: verifiedItems
    });

    // Extremely rare order_code collision: retry once with a fresh code
    if (orderErr && orderErr.code === '23505') {
      orderCode = generateOrderCode();
      orderPayload.order_code = orderCode;
      ({ data: order, error: orderErr } = await admin.rpc('place_order', {
        p_order: orderPayload,
        p_items: verifiedItems
      }));
    }

    if (orderErr || !order) {
      const mapped = mapOrderRpcError(orderErr);
      return sendJson(res, mapped.status, mapped.body);
    }

    const { data: insertedItems } = await admin
      .from('order_items')
      .select('*')
      .eq('order_id', order.id);

    // Notify subscribed admin phones (best-effort, never blocks order response)
    await sendNewOrderNotification(admin, order);

    return sendJson(res, 201, {
      order,
      items: insertedItems || [],
      razorpay: razorpayOrder
        ? {
            key_id: razorpayOrder.key_id,
            order_id: razorpayOrder.id,
            amount: razorpayOrder.amount,
            currency: razorpayOrder.currency,
            channel: paymentChannel
          }
        : null
    });
  } catch (err) {
    console.error('/api/orders/create failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};
