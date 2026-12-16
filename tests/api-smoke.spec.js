const { test, expect } = require('@playwright/test');

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
const ADMIN_PIN = () => process.env.TEST_ADMIN_PIN;
const OWNER_PASSWORD = () => process.env.OWNER_BOOTSTRAP_PASSWORD;

test('API Smoke Test — critical cross-role path (Public -> Signup -> Owner Users -> Order -> Stock -> Admin Stages -> Customer Tracker)', async ({ request }) => {
  await request.post(`${BASE}/__test__/reset`);

  // Seed minimal catalog & area
  const [area] = (await (await request.post(`${BASE}/__test__/insert`, {
    data: { table: 'areas', rows: [{ name_en: 'Banjara Hills', name_te: 'బంజారా హిల్స్', pincode: '500034', is_active: true }] }
  })).json()).rows;
  const [prod] = (await (await request.post(`${BASE}/__test__/insert`, {
    data: { table: 'products', rows: [{ name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets', in_stock: true }] }
  })).json()).rows;
  const [variant] = (await (await request.post(`${BASE}/__test__/insert`, {
    data: { table: 'product_variants', rows: [{ product_id: prod.id, weight: '500g', price: 65, stock_count: 10 }] }
  })).json()).rows;

  // 1. Public endpoints
  expect((await request.get(`${BASE}/api/products`)).status()).toBe(200);
  expect((await request.get(`${BASE}/api/areas`)).status()).toBe(200);

  // 2. Customer signup
  const phone = `9${String(Date.now()).slice(-9)}`;
  const signup = await request.post(`${BASE}/api/auth`, {
    data: { action: 'signup', name: 'Smoke Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
  });
  expect(signup.status()).toBe(201);
  const custHeaders = { Authorization: `Bearer ${(await signup.json()).session.access_token}` };

  // 3. Main Owner login & verify new user in Users list
  const ownerLogin = await request.post(`${BASE}/api/auth`, {
    data: { action: 'owner_login', username: 'owner_owner', password: OWNER_PASSWORD() }
  });
  expect(ownerLogin.status()).toBe(200);
  const ownerHeaders = { Authorization: `Bearer ${(await ownerLogin.json()).session.access_token}` };
  const usersRes = await request.get(`${BASE}/api/account/owner/users`, { headers: ownerHeaders });
  expect(usersRes.status()).toBe(200);
  expect((await usersRes.json()).users.some((u) => u.phone === phone)).toBe(true);

  // 4. Customer places COD order (qty 2) & stock drops 10 -> 8
  const createOrder = await request.post(`${BASE}/api/orders/create`, {
    headers: custHeaders,
    data: {
      items: [{ variant_id: variant.id, qty: 2 }],
      area_id: area.id,
      address: 'H.No. 1, Smoke St',
      customer_name: 'Smoke Buyer',
      customer_phone: phone,
      slot: 'morning',
      payment_method: 'cod'
    }
  });
  expect(createOrder.status()).toBe(201);
  const orderId = (await createOrder.json()).order.id;

  const { tables } = await (await request.get(`${BASE}/__test__/state`)).json();
  expect(tables.product_variants.find((v) => v.id === variant.id).stock_count).toBe(8);

  // 5. Admin moves order: confirmed (Packed) -> out_for_delivery
  const adminHeaders = { 'x-admin-pin': ADMIN_PIN() };
  expect((await request.patch(`${BASE}/api/admin/orders/${orderId}`, { headers: adminHeaders, data: { status: 'confirmed' } })).status()).toBe(200);
  expect((await request.patch(`${BASE}/api/admin/orders/${orderId}`, { headers: adminHeaders, data: { status: 'out_for_delivery' } })).status()).toBe(200);

  // 6. Customer sees updated status in GET /api/orders
  const myOrders = await request.get(`${BASE}/api/orders`, { headers: custHeaders });
  expect(myOrders.status()).toBe(200);
  expect((await myOrders.json()).orders[0].status).toBe('out_for_delivery');
});
