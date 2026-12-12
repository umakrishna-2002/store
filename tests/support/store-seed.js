/**
 * Seeds the shared test server (tests/support/test-server.js) with the sample
 * catalogue through the REAL admin API, exactly like the Seller / Admin screen
 * does, and optionally a retailer with orders.
 */
const { SAMPLE_PRODUCTS, SAMPLE_AREAS } = require('../../scripts/sample-catalog');

const BASE = () => process.env.TEST_BASE_URL;
const PASSWORD = 'Harvest2026';

async function call(request, method, url, { data, token, pin } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (pin === 'admin') headers['x-admin-pin'] = process.env.TEST_ADMIN_PIN;
  if (pin === 'delivery') headers['x-delivery-pin'] = process.env.TEST_DELIVERY_PIN;
  const res = await request.fetch(`${BASE()}${url}`, { method, data, headers });
  let body = {};
  try {
    body = await res.json();
  } catch (_) {
    body = {};
  }
  if (res.status() >= 300) throw new Error(`${method} ${url} → ${res.status()}: ${JSON.stringify(body)}`);
  return body;
}

/**
 * Wipes the fake database, then adds the 6 sample products and 4 areas.
 * With `orders: true` also signs up retailer Ravi (9848012345) and places two
 * COD orders: one "placed", one "out_for_delivery".
 */
async function seedStore(request, { orders = false } = {}) {
  await request.post(`${BASE()}/__test__/reset`);
  const areas = [];
  for (const a of SAMPLE_AREAS) areas.push((await call(request, 'POST', '/api/admin/areas', { data: a, pin: 'admin' })).area);
  const products = [];
  for (const p of SAMPLE_PRODUCTS) {
    products.push((await call(request, 'POST', '/api/admin/products', { data: p, pin: 'admin' })).product);
  }
  const seeded = { areas, products, orders: [] };
  if (!orders) return seeded;

  const retailer = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  seeded.retailer = retailer;
  const pack = (i, w) => products[i].variants.find((v) => v.weight === w).id;
  const place = (items, slot) =>
    call(request, 'POST', '/api/orders/create', {
      token: retailer.session.access_token,
      data: {
        items,
        area_id: areas[1].id,
        address: 'H.No 4-2-18, Near Water Tank',
        customer_name: 'Ravi Kumar',
        customer_phone: '9848012345',
        slot,
        payment_method: 'cod'
      }
    });
  const first = (await place([{ variant_id: pack(0, '1kg'), qty: 2 }, { variant_id: pack(2, '1kg'), qty: 1 }], 'morning')).order;
  const second = (await place([{ variant_id: pack(4, '5kg'), qty: 1 }, { variant_id: pack(3, '1kg'), qty: 1 }], 'evening')).order;
  await call(request, 'PATCH', `/api/admin/orders/${second.id}`, { data: { status: 'out_for_delivery' }, pin: 'admin' });
  seeded.orders = [first, second];
  return seeded;
}

async function signupRetailer(request, { name, phone }) {
  return call(request, 'POST', '/api/auth', {
    data: { action: 'signup', name, phone, password: PASSWORD, confirm_password: PASSWORD, role: 'retailer' }
  });
}

async function serverState(request) {
  return (await request.get(`${BASE()}/__test__/state`)).json();
}

module.exports = { seedStore, signupRetailer, serverState, call, PASSWORD };
