const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
const { test, expect } = require('@playwright/test');

/**
 * Every /api endpoint, called the way public/js/api.js calls it, against the
 * real handlers + in-memory fake Supabase (tests/support/test-server.js).
 *
 * Runs its OWN test server on a separate port so the marketplace suite's
 * per-test resets can never wipe this suite's data mid-test.
 */
test.describe.configure({ mode: 'serial' });

const PORT = 3105;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = 'Harvest2026';
const ADMIN_PIN = () => process.env.TEST_ADMIN_PIN;
const DELIVERY_PIN = () => process.env.TEST_DELIVERY_PIN;
const RZP_SECRET = () => process.env.TEST_RAZORPAY_SECRET;

let server;
const ctx = {};

async function call(request, method, url, { data, token, pin } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (pin === 'admin') headers['x-admin-pin'] = ADMIN_PIN();
  if (pin === 'delivery') headers['x-delivery-pin'] = DELIVERY_PIN();
  if (pin && typeof pin === 'object') Object.assign(headers, pin);
  const res = await request.fetch(`${BASE}${url}`, { method, data, headers });
  let body = {};
  try {
    body = await res.json();
  } catch (_) {
    body = {};
  }
  return { status: res.status(), body };
}

async function insert(request, table, rows) {
  const res = await request.post(`${BASE}/__test__/insert`, { data: { table, rows } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`seed ${table} failed: ${JSON.stringify(body)}`);
  return body.rows;
}

async function state(request) {
  return (await request.get(`${BASE}/__test__/state`)).json();
}

async function signup(request, phone, role = 'retailer', name = 'Test User') {
  const res = await call(request, 'POST', '/api/auth', {
    data: { action: 'signup', name, phone, password: PASSWORD, confirm_password: PASSWORD, role }
  });
  expect(res.status).toBe(201);
  return res.body;
}

const stockOf = async (request, variantId) =>
  (await state(request)).tables.product_variants.find((v) => v.id === variantId).stock_count;

/** A server error must never carry database internals back to the browser. */
function expectCleanError(res) {
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error).not.toMatch(/violates|constraint|relation|PGRST|stack|undefined/i);
}

test.beforeAll(async ({ request }) => {
  server = spawn(process.execPath, [path.join(__dirname, 'support', 'test-server.js')], {
    env: { ...process.env, TEST_PORT: String(PORT), ADMIN_PIN: ADMIN_PIN(), DELIVERY_PIN: DELIVERY_PIN(), RAZORPAY_KEY_SECRET: RZP_SECRET() }
  });
  let out = '';
  server.stdout.on('data', (d) => (out += d));
  server.stderr.on('data', (d) => (out += d));
  await expect.poll(() => out, { timeout: 15000 }).toContain('Test server running');

  // Catalogue
  const areas = await insert(request, 'areas', [
    { name_en: 'Gandhi Nagar', name_te: 'గాంధీ నగర్', pincode: '520003' },
    { name_en: 'Closed Area', is_active: false }
  ]);
  ctx.area = areas[0];
  ctx.closedArea = areas[1];
  const products = await insert(request, 'products', [
    { name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets' },
    { name_en: 'Toor Dal', name_te: 'కంది పప్పు', category: 'pulses' },
    { name_en: 'Old Stock Rice', category: 'grains', in_stock: false }
  ]);
  [ctx.millet, ctx.dal, ctx.rice] = products;
  const variants = await insert(request, 'product_variants', [
    { product_id: ctx.millet.id, weight: '1kg', price: 220, stock_count: null },
    { product_id: ctx.millet.id, weight: '500g', price: 120, stock_count: 10 },
    { product_id: ctx.dal.id, weight: '1kg', price: 180, stock_count: 2 },
    { product_id: ctx.rice.id, weight: '1kg', price: 90, stock_count: 50 }
  ]);
  [ctx.millet1kg, ctx.millet500, ctx.dal1kg, ctx.rice1kg] = variants;

  // Accounts
  ctx.retailer = await signup(request, '9848021001', 'retailer', 'Ravi');
  ctx.other = await signup(request, '9848021002', 'retailer', 'Sita');
  ctx.pendingOwner = await signup(request, '9848021003', 'shop_owner', 'Pending Shop');
  ctx.token = ctx.retailer.session.access_token;
  ctx.otherToken = ctx.other.session.access_token;
  ctx.pendingToken = ctx.pendingOwner.session.access_token;
});

test.afterAll(() => {
  if (server) server.kill();
});

const orderBody = (items, extra = {}) => ({
  items,
  area_id: ctx.area.id,
  address: '12-3, Main Road',
  customer_name: 'Ravi',
  customer_phone: '+91 98480 21001',
  slot: 'morning',
  payment_method: 'cod',
  ...extra
});

test.describe('API endpoints (backend <-> frontend contract)', () => {
  test('Wrong HTTP methods get 405 and unknown routes 404', async ({ request }) => {
    const cases = [
      ['POST', '/api/products'],
      ['POST', '/api/areas'],
      ['GET', '/api/auth'],
      ['DELETE', '/api/profile'],
      ['PUT', '/api/wishlist'],
      ['POST', '/api/orders'],
      ['GET', '/api/orders/create'],
      ['GET', '/api/orders/cancel'],
      ['GET', '/api/payments/verify'],
      ['POST', '/api/account/me']
    ];
    for (const [method, url] of cases) {
      const res = await call(request, method, url, { token: ctx.token });
      expect(res.status, `${method} ${url}`).toBe(405);
    }
    expect((await call(request, 'GET', '/api/nope')).status).toBe(404);
    expect((await call(request, 'GET', '/api/account/nope', { token: ctx.token })).status).toBe(404);
    expect((await call(request, 'GET', '/api/admin/nope', { pin: 'admin' })).status).toBe(404);
    expect((await call(request, 'GET', '/api/delivery/nope', { pin: 'delivery' })).status).toBe(404);
  });

  test('Signed-in endpoints: 401 without/forged token, 403 for a pending Shop Owner', async ({ request }) => {
    const guarded = [
      ['GET', '/api/profile'],
      ['GET', '/api/wishlist'],
      ['GET', '/api/orders'],
      ['POST', '/api/orders/create'],
      ['POST', '/api/orders/cancel'],
      ['POST', '/api/payments/verify'],
      ['GET', '/api/account/me'],
      ['GET', '/api/account/retailer']
    ];
    for (const [method, url] of guarded) {
      expect((await call(request, method, url)).status, `${method} ${url} no token`).toBe(401);
      expect((await call(request, method, url, { token: 'forged-token' })).status, `${method} ${url} forged`).toBe(401);
    }
    // Shopping is for active retailers only
    for (const [method, url] of guarded.slice(0, 6)) {
      expect((await call(request, method, url, { token: ctx.pendingToken })).status, `${method} ${url} pending`).toBe(403);
    }
    // ...but a pending Shop Owner can still read their own account status
    expect((await call(request, 'GET', '/api/account/me', { token: ctx.pendingToken })).status).toBe(200);
  });

  test('Admin and Delivery endpoints: 401 without PIN, 403 with a wrong PIN', async ({ request }) => {
    for (const url of ['/api/admin/orders', '/api/admin/revenue', '/api/delivery/orders']) {
      expect((await call(request, 'GET', url)).status, url).toBe(401);
      const header = url.includes('admin') ? { 'x-admin-pin': '000' } : { 'x-delivery-pin': '000' };
      expect((await call(request, 'GET', url, { pin: header })).status, url).toBe(403);
    }
    // The admin PIN does not open delivery, and vice versa
    expect((await call(request, 'GET', '/api/delivery/orders', { pin: { 'x-delivery-pin': ADMIN_PIN() } })).status).toBe(403);
  });

  test('Catalogue: products with pack sizes (cheapest first), category filter, English/Telugu search, active areas', async ({ request }) => {
    const all = await call(request, 'GET', '/api/products');
    expect(all.status).toBe(200);
    expect(all.body.products.map((p) => p.name_en)).toEqual(['Foxtail Millet', 'Toor Dal', 'Old Stock Rice']);
    const millet = all.body.products[0];
    expect(millet.variants.map((v) => v.weight)).toEqual(['500g', '1kg']);
    expect(millet).not.toHaveProperty('product_variants');

    const pulses = await call(request, 'GET', '/api/products?category=PULSES');
    expect(pulses.body.products.map((p) => p.name_en)).toEqual(['Toor Dal']);
    const search = await call(request, 'GET', '/api/products?q=toor');
    expect(search.body.products.map((p) => p.name_en)).toEqual(['Toor Dal']);
    const telugu = await call(request, 'GET', `/api/products?q=${encodeURIComponent('కొర్ర')}`);
    expect(telugu.body.products.map((p) => p.name_en)).toEqual(['Foxtail Millet']);
    const weird = await call(request, 'GET', `/api/products?q=${encodeURIComponent('%,()*')}`);
    expect(weird.status).toBe(200);

    const areas = await call(request, 'GET', '/api/areas');
    expect(areas.status).toBe(200);
    expect(areas.body.areas.map((a) => a.name_en)).toEqual(['Gandhi Nagar']);
  });

  test('Profile: read, update, validation; role and phone cannot be changed', async ({ request }) => {
    const me = await call(request, 'GET', '/api/profile', { token: ctx.token });
    expect(me.status).toBe(200);
    expect(me.body.profile).toMatchObject({ name: 'Ravi', phone: '9848021001', role: 'retailer' });

    const upd = await call(request, 'PUT', '/api/profile', {
      token: ctx.token,
      data: { name: ' Ravi Kumar ', email: 'ravi@example.com', area_id: ctx.area.id, address: 'Main Road', preferred_lang: 'te', role: 'owner', phone: '9000000000' }
    });
    expect(upd.status).toBe(200);
    expect(upd.body.profile).toMatchObject({ name: 'Ravi Kumar', email: 'ravi@example.com', area_id: ctx.area.id, preferred_lang: 'te', role: 'retailer', phone: '9848021001' });

    expect((await call(request, 'PUT', '/api/profile', { token: ctx.token, data: { name: '  ' } })).status).toBe(400);
    expect((await call(request, 'PUT', '/api/profile', { token: ctx.token, data: { email: 'not-an-email' } })).status).toBe(400);
    expect((await call(request, 'PUT', '/api/profile', { token: ctx.token, data: { area_id: -4 } })).status).toBe(400);
  });

  test('Wishlist: add (twice = still one), list with product details, remove, validation', async ({ request }) => {
    const add = await call(request, 'POST', '/api/wishlist', { token: ctx.token, data: { product_id: ctx.millet.id } });
    expect(add.status).toBe(201);
    const again = await call(request, 'POST', '/api/wishlist', { token: ctx.token, data: { product_id: ctx.millet.id } });
    expect(again.status).toBe(201);

    const list = await call(request, 'GET', '/api/wishlist', { token: ctx.token });
    expect(list.status).toBe(200);
    expect(list.body.product_ids).toEqual([ctx.millet.id]);
    expect(list.body.wishlist[0].product).toMatchObject({ name_en: 'Foxtail Millet' });
    expect(list.body.wishlist[0].product.product_variants).toHaveLength(2);

    // Another user's wishlist is separate
    expect((await call(request, 'GET', '/api/wishlist', { token: ctx.otherToken })).body.product_ids).toEqual([]);

    const bad = await call(request, 'POST', '/api/wishlist', { token: ctx.token, data: { product_id: 'abc' } });
    expect(bad.status).toBe(400);
    const missing = await call(request, 'POST', '/api/wishlist', { token: ctx.token, data: { product_id: 999999 } });
    expect(missing.status).toBe(400);
    expectCleanError(missing);

    const del = await call(request, 'DELETE', `/api/wishlist?product_id=${ctx.millet.id}`, { token: ctx.token });
    expect(del.status).toBe(200);
    expect((await call(request, 'GET', '/api/wishlist', { token: ctx.token })).body.product_ids).toEqual([]);
  });

  test('Orders: server prices, delivery fee rule, stock deducted, list, cancel restores stock', async ({ request }) => {
    // The browser's price is ignored; the server uses database prices.
    const small = await call(request, 'POST', '/api/orders/create', {
      token: ctx.token,
      data: orderBody([{ variant_id: ctx.millet500.id, qty: 2, price: 1 }])
    });
    expect(small.status).toBe(201);
    expect(small.body.order).toMatchObject({ subtotal: 240, delivery_fee: 40, total: 280, status: 'placed', payment_status: 'pending', customer_phone: '9848021001' });
    expect(small.body.items).toHaveLength(1);
    expect(small.body.razorpay).toBeNull();
    expect(await stockOf(request, ctx.millet500.id)).toBe(8);

    // Duplicate lines for one pack are merged; >= 500 is free delivery; unlimited stock stays null
    const big = await call(request, 'POST', '/api/orders/create', {
      token: ctx.token,
      data: orderBody([
        { variant_id: ctx.millet1kg.id, qty: 1 },
        { variant_id: ctx.millet1kg.id, qty: 1 },
        { variant_id: ctx.dal1kg.id, qty: 1 }
      ], { slot: 'evening' })
    });
    expect(big.status).toBe(201);
    expect(big.body.order).toMatchObject({ subtotal: 620, delivery_fee: 0, total: 620, slot: 'evening' });
    expect(big.body.items.find((i) => i.variant_id === ctx.millet1kg.id).qty).toBe(2);
    expect(await stockOf(request, ctx.millet1kg.id)).toBeNull();
    expect(await stockOf(request, ctx.dal1kg.id)).toBe(1);
    ctx.bigOrder = big.body.order;
    ctx.smallOrder = small.body.order;

    const list = await call(request, 'GET', '/api/orders', { token: ctx.token });
    expect(list.status).toBe(200);
    expect(list.body.orders.map((o) => o.id).sort()).toEqual([small.body.order.id, big.body.order.id].sort());
    expect(list.body.orders.every((o) => Array.isArray(o.items) && !('order_items' in o))).toBe(true);
    expect((await call(request, 'GET', '/api/orders', { token: ctx.otherToken })).body.orders).toEqual([]);

    // Someone else cannot cancel it
    const foreign = await call(request, 'POST', '/api/orders/cancel', { token: ctx.otherToken, data: { order_id: small.body.order.id } });
    expect(foreign.status).toBe(404);

    const cancel = await call(request, 'POST', '/api/orders/cancel', { token: ctx.token, data: { order_id: small.body.order.id } });
    expect(cancel.status).toBe(200);
    expect(cancel.body.order.status).toBe('cancelled');
    expect(await stockOf(request, ctx.millet500.id)).toBe(10);
    const twice = await call(request, 'POST', '/api/orders/cancel', { token: ctx.token, data: { order_id: small.body.order.id } });
    expect(twice.status).toBe(409);
    expect((await call(request, 'POST', '/api/orders/cancel', { token: ctx.token, data: { order_id: 'x' } })).status).toBe(400);
  });

  test('Orders: validation, unavailable items, stock limits and UPI without payment setup', async ({ request }) => {
    const bad = async (data, status) => {
      const res = await call(request, 'POST', '/api/orders/create', { token: ctx.token, data });
      expect(res.status, JSON.stringify(data).slice(0, 80)).toBe(status);
      expectCleanError(res);
      return res;
    };
    await bad(orderBody([]), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 0 }]), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1.5 }]), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 101 }]), 400);
    await bad(orderBody([{ variant_id: 'abc', qty: 1 }]), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1 }], { payment_method: 'cash' }), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1 }], { customer_phone: '123' }), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1 }], { address: '' }), 400);
    await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1 }], { area_id: ctx.closedArea.id }), 400);
    await bad(orderBody([{ variant_id: ctx.rice1kg.id, qty: 1 }]), 400); // product marked out of stock
    await bad(orderBody([{ variant_id: 999999, qty: 1 }]), 400);
    const tooMany = await bad(orderBody([{ variant_id: ctx.dal1kg.id, qty: 5 }]), 409);
    expect(tooMany.body.error).toBe('Only 1 pack(s) left for Toor Dal (1kg).');

    // UPI needs Razorpay keys on the server; without them the shopper gets a clear message and no stock moves
    const before = await stockOf(request, ctx.millet500.id);
    const upi = await bad(orderBody([{ variant_id: ctx.millet500.id, qty: 1 }], { payment_method: 'upi', payment_channel: 'phonepe' }), 503);
    expect(upi.body.error).toContain('Cash on Delivery');
    expect(await stockOf(request, ctx.millet500.id)).toBe(before);
  });

  test('Payments: Razorpay signature verified on the server, idempotent, owner-only', async ({ request }) => {
    const users = (await state(request)).tables.users;
    const ravi = users.find((u) => u.phone === '9848021001');
    const [upiOrder, codOrder] = await insert(request, 'orders', [
      { order_code: 'ORG-UPI1', user_id: ravi.id, area_id: ctx.area.id, address: 'A', customer_name: 'Ravi', customer_phone: '9848021001', slot: 'morning', payment_method: 'upi', payment_channel: 'gpay', razorpay_order_id: 'order_TEST1', subtotal: 120, delivery_fee: 40, total: 160 },
      { order_code: 'ORG-COD1', user_id: ravi.id, area_id: ctx.area.id, address: 'A', customer_name: 'Ravi', customer_phone: '9848021001', slot: 'morning', payment_method: 'cod', payment_channel: 'cod', subtotal: 120, delivery_fee: 40, total: 160 }
    ]);
    ctx.upiOrder = upiOrder;
    const sign = (orderId, paymentId) => crypto.createHmac('sha256', RZP_SECRET()).update(`${orderId}|${paymentId}`).digest('hex');
    const verify = (data, token = ctx.token) => call(request, 'POST', '/api/payments/verify', { token, data });

    expect((await verify({ order_id: upiOrder.id })).status).toBe(400);
    const forged = await verify({ order_id: upiOrder.id, razorpay_order_id: 'order_TEST1', razorpay_payment_id: 'pay_1', razorpay_signature: 'f'.repeat(64) });
    expect(forged.status).toBe(400);
    expect(forged.body.error).toBe('Invalid payment signature.');

    const good = { order_id: upiOrder.id, razorpay_order_id: 'order_TEST1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_TEST1', 'pay_1') };
    expect((await verify(good, ctx.otherToken)).status).toBe(404); // not their order
    const ok = await verify(good);
    expect(ok.status).toBe(200);
    expect(ok.body.order.payment_status).toBe('paid');
    expect((await verify(good)).status).toBe(200); // retry is harmless
    const otherPayment = await verify({ ...good, razorpay_payment_id: 'pay_2', razorpay_signature: sign('order_TEST1', 'pay_2') });
    expect(otherPayment.status).toBe(409);

    // A valid signature for a different Razorpay order cannot mark a COD order paid
    const cod = await verify({ order_id: codOrder.id, razorpay_order_id: 'order_TEST1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_TEST1', 'pay_1') });
    expect(cod.status).toBe(400);
  });

  test('Admin: orders + KPIs, status rules, cancel restores stock, revenue excludes cancelled', async ({ request }) => {
    const list = await call(request, 'GET', '/api/admin/orders', { pin: 'admin' });
    expect(list.status).toBe(200);
    expect(list.body.orders.length).toBeGreaterThanOrEqual(4);
    expect(list.body.kpis).toHaveProperty('pending_orders');
    expect(list.body.kpis).toHaveProperty('low_stock_variants');
    const placedOnly = await call(request, 'GET', '/api/admin/orders?status=cancelled', { pin: 'admin' });
    expect(placedOnly.body.orders.every((o) => o.status === 'cancelled')).toBe(true);

    const big = ctx.bigOrder;
    const patch = (id, data) => call(request, 'PATCH', `/api/admin/orders/${id}`, { pin: 'admin', data });
    expect((await patch(big.id, { status: 'delivered' })).status).toBe(400); // only the delivery partner delivers
    expect((await patch(big.id, { status: 'confirmed' })).body.order.status).toBe('confirmed');
    expect((await patch(big.id, { status: 'placed' })).status).toBe(400);
    const dispatched = await patch(big.id, { status: 'out_for_delivery', delivery_agent_name: 'Mahesh', delivery_agent_phone: '9848000000' });
    expect(dispatched.status).toBe(200);
    expect(dispatched.body.order).toMatchObject({ status: 'out_for_delivery', delivery_agent_name: 'Mahesh' });
    expect((await patch(999999, { status: 'confirmed' })).status).toBe(404);

    // Unpaid UPI orders cannot leave the shop
    const users = (await state(request)).tables.users;
    const ravi = users.find((u) => u.phone === '9848021001');
    const [unpaid] = await insert(request, 'orders', [
      { order_code: 'ORG-UPI2', user_id: ravi.id, address: 'A', customer_name: 'Ravi', customer_phone: '9848021001', slot: 'morning', payment_method: 'upi', payment_channel: 'gpay', razorpay_order_id: 'order_TEST2', subtotal: 50, delivery_fee: 40, total: 90 }
    ]);
    expect((await patch(unpaid.id, { status: 'out_for_delivery' })).status).toBe(409);

    // Admin cancel of a paid UPI order: refund flagged
    const cancelPaid = await patch(ctx.upiOrder.id, { status: 'cancelled' });
    expect(cancelPaid.status).toBe(200);
    expect(cancelPaid.body.order).toMatchObject({ status: 'cancelled', payment_status: 'refund_needed' });

    const revenue = await call(request, 'GET', '/api/admin/revenue', { pin: 'admin' });
    expect(revenue.status).toBe(200);
    const sold = Object.fromEntries(revenue.body.revenue.map((r) => [`${r.product_name_en} ${r.weight}`, r.total_qty_sold]));
    expect(sold['Foxtail Millet 1kg']).toBe(2);
    expect(sold['Foxtail Millet 500g']).toBeUndefined(); // that order was cancelled
  });

  test('Admin: products and areas — create, validate-before-save edit, delete', async ({ request }) => {
    const create = (data) => call(request, 'POST', '/api/admin/products', { pin: 'admin', data });
    expect((await create({ name_en: 'Ragi' })).status).toBe(400);
    expect((await create({ name_en: 'Ragi', category: 'millets', variants: [{ weight: '1kg', price: 0 }] })).status).toBe(400);
    expect((await create({ name_en: 'Ragi', category: 'millets', variants: [{ weight: '1kg', price: 80, stock_count: -1 }] })).status).toBe(400);
    const dup = await create({ name_en: 'Ragi', category: 'millets', variants: [{ weight: '1kg', price: 80 }, { weight: '1kg', price: 90 }] });
    expect(dup.status).toBe(400);
    expectCleanError(dup);
    expect((await state(request)).tables.products.some((p) => p.name_en === 'Ragi')).toBe(false); // rolled back

    const made = await create({ name_en: ' Ragi ', name_te: 'రాగులు', category: 'Millets', variants: [{ weight: '1kg', price: 80, stock_count: 5 }] });
    expect(made.status).toBe(201);
    expect(made.body.product).toMatchObject({ name_en: 'Ragi', category: 'millets' });
    const ragi = made.body.product;
    const pack = ragi.variants[0];

    const patch = (id, data) => call(request, 'PATCH', `/api/admin/products/${id}`, { pin: 'admin', data });
    // A bad price is rejected BEFORE anything is saved
    expect((await patch(ragi.id, { name_en: 'Finger Millet', variant: { id: pack.id, price: -5 } })).status).toBe(400);
    expect((await state(request)).tables.products.find((p) => p.id === ragi.id).name_en).toBe('Ragi');
    expect((await patch(ragi.id, { name_en: '   ' })).status).toBe(400);
    expect((await patch(999999, { name_en: 'X' })).status).toBe(404);
    expect((await patch(ragi.id, { name_en: 'X', variant: { id: ctx.dal1kg.id, price: 1 } })).status).toBe(404);
    expect((await state(request)).tables.products.find((p) => p.id === ragi.id).name_en).toBe('Ragi');

    const edited = await patch(ragi.id, { name_en: 'Finger Millet', in_stock: false, variant: { id: pack.id, price: 85, stock_count: 9 } });
    expect(edited.status).toBe(200);
    expect(edited.body.product).toMatchObject({ name_en: 'Finger Millet', in_stock: false });
    const saved = (await state(request)).tables.product_variants.find((v) => v.id === pack.id);
    expect(saved).toMatchObject({ price: 85, stock_count: 9 });

    // Delete removes its pack sizes too
    expect((await call(request, 'DELETE', `/api/admin/products/${ragi.id}`, { pin: 'admin' })).status).toBe(200);
    expect((await state(request)).tables.product_variants.some((v) => v.product_id === ragi.id)).toBe(false);

    // Areas
    expect((await call(request, 'POST', '/api/admin/areas', { pin: 'admin', data: {} })).status).toBe(400);
    const area = await call(request, 'POST', '/api/admin/areas', { pin: 'admin', data: { name_en: 'Patamata', pincode: '520010' } });
    expect(area.status).toBe(201);
    expect((await call(request, 'GET', '/api/areas')).body.areas.map((a) => a.name_en)).toContain('Patamata');
    expect((await call(request, 'DELETE', `/api/admin/areas/${area.body.area.id}`, { pin: 'admin' })).status).toBe(200);
    expect((await call(request, 'GET', '/api/areas')).body.areas.map((a) => a.name_en)).not.toContain('Patamata');
  });

  test('Delivery: out-for-delivery list with COD total, mark delivered (COD becomes paid)', async ({ request }) => {
    const list = await call(request, 'GET', '/api/delivery/orders', { pin: 'delivery' });
    expect(list.status).toBe(200);
    const mine = list.body.orders.find((o) => o.id === ctx.bigOrder.id);
    expect(mine.status).toBe('out_for_delivery');
    expect(mine.items.length).toBe(2);
    expect(list.body.cod_total_to_collect).toBe(620);

    const deliver = (id) => call(request, 'PATCH', `/api/delivery/orders/${id}/deliver`, { pin: 'delivery' });
    const done = await deliver(ctx.bigOrder.id);
    expect(done.status).toBe(200);
    expect(done.body.order).toMatchObject({ status: 'delivered', payment_status: 'paid' });
    expect((await deliver(ctx.bigOrder.id)).status).toBe(409);
    expect((await deliver(ctx.smallOrder.id)).status).toBe(409); // cancelled orders can't be delivered
    expect((await deliver('abc')).status).toBe(400);
    expect((await deliver(999999)).status).toBe(404);

    // Customer sees the delivered status
    const orders = await call(request, 'GET', '/api/orders', { token: ctx.token });
    expect(orders.body.orders.find((o) => o.id === ctx.bigOrder.id).status).toBe('delivered');
  });
});
