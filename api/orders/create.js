const { getAdminSupabase, sendJson } = require('../_lib/supabase');
const { requireCustomer, parseBody, normalizePhone } = require('../_lib/auth');

const FREE_DELIVERY_THRESHOLD = 500;
const FLAT_DELIVERY_FEE = 40;

function generateOrderCode() {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const stamp = String(Date.now()).slice(-4);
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
 * deducts variant stock, creates Razorpay UPI order (if GPay/PhonePe),
 * and inserts parent order + child order_items.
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

    const admin = getAdminSupabase();

    // 1. Verify active delivery area
    const { data: area, error: areaErr } = await admin
      .from('areas')
      .select('id, name_en, is_active')
      .eq('id', areaId)
      .single();

    if (areaErr || !area || !area.is_active) {
      return sendJson(res, 400, { error: 'Selected delivery area is not available.' });
    }

    // 2. Fetch real DB prices & stock for all requested variants
    const variantIds = rawItems.map((i) => Number(i.variant_id)).filter((id) => Number.isInteger(id) && id > 0);
    if (variantIds.length !== rawItems.length) {
      return sendJson(res, 400, { error: 'Invalid variant_id in cart.' });
    }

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
      .in('id', variantIds);

    if (varErr || !variants) {
      return sendJson(res, 500, { error: 'Failed to verify product prices', details: varErr?.message });
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));
    let subtotal = 0;
    const verifiedItems = [];

    for (const item of rawItems) {
      const qty = Number(item.qty);
      if (!Number.isInteger(qty) || qty <= 0) {
        return sendJson(res, 400, { error: 'Item quantity must be a positive integer.' });
      }
      const v = variantMap.get(Number(item.variant_id));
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
        qty,
        current_stock: v.stock_count
      });
    }

    const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : FLAT_DELIVERY_FEE;
    const total = Number((subtotal + deliveryFee).toFixed(2));
    const orderCode = generateOrderCode();

    // 3. If UPI (GPay / PhonePe), create Razorpay order first
    let razorpayOrder = null;
    if (paymentMethod === 'upi') {
      razorpayOrder = await createRazorpayOrder(total, orderCode);
    }

    // 4. Deduct variant stock
    for (const item of verifiedItems) {
      if (item.current_stock !== null) {
        const { error: stockErr } = await admin
          .from('product_variants')
          .update({ stock_count: Math.max(0, item.current_stock - item.qty) })
          .eq('id', item.variant_id);
        if (stockErr) {
          return sendJson(res, 500, { error: 'Failed to update stock', details: stockErr.message });
        }
      }
    }

    // 5. Insert parent row into public.orders
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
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
        payment_status: 'pending',
        razorpay_order_id: razorpayOrder ? razorpayOrder.id : null,
        status: 'placed',
        subtotal: Number(subtotal.toFixed(2)),
        delivery_fee: deliveryFee,
        total
      })
      .select('*')
      .single();

    if (orderErr || !order) {
      return sendJson(res, 500, { error: 'Failed to create order', details: orderErr?.message });
    }

    // 6. Insert child rows into public.order_items
    const itemRows = verifiedItems.map(({ current_stock, ...rest }) => ({
      order_id: order.id,
      ...rest
    }));

    const { data: insertedItems, error: itemsErr } = await admin
      .from('order_items')
      .insert(itemRows)
      .select('*');

    if (itemsErr) {
      return sendJson(res, 500, { error: 'Order created, but failed to save items', details: itemsErr.message });
    }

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
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
