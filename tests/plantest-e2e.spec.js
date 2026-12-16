const { test, expect } = require('@playwright/test');
const { PlantestPage } = require('./pages/PlantestPage');

test.describe('Plantest UI E2E Scenarios', () => {
  const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
  const uniquePhone = () => `9${String(Date.now()).slice(-9)}`;

  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);
    await request.post(`${BASE}/__test__/insert`, {
      data: { table: 'areas', rows: [{ name_en: 'Banjara Hills / Main Road', name_te: 'బంజారా హిల్స్', pincode: '500034', is_active: true }] }
    });
    const [millet, little, dal] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'products',
        rows: [
          { name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets', in_stock: true },
          { name_en: 'Little Millet', name_te: 'సామలు', category: 'millets', in_stock: true },
          { name_en: 'Organic Toor Dal', name_te: 'కందిపప్పు', category: 'pulses', in_stock: true }
        ]
      }
    })).json()).rows;
    await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'product_variants',
        rows: [
          { product_id: millet.id, weight: '500g', price: 65, stock_count: 10 },
          { product_id: millet.id, weight: '1kg', price: 125, stock_count: 10 },
          { product_id: little.id, weight: '500g', price: 75, stock_count: 10 },
          { product_id: dal.id, weight: '500g', price: 95, stock_count: 10 },
          { product_id: dal.id, weight: '1kg', price: 185, stock_count: 10 }
        ]
      }
    });
  });

  test('1. Sign Up — unhappy paths show error banner, happy path enters store', async ({ page }) => {
    const app = new PlantestPage(page);
    await app.openDemoWelcome();
    await app.openSignUpForm();

    // Unhappy path 1: short mobile number (< 10 digits)
    await app.fillAndSubmitSignUp({
      name: 'Test Buyer',
      phone: '98765',
      password: 'Password1',
      confirmPassword: 'Password1'
    });
    await expect(app.authError).toBeVisible();

    // Unhappy path 2: short password (< 8 chars)
    await app.fillAndSubmitSignUp({
      name: 'Test Buyer',
      phone: uniquePhone(),
      password: 'abc1',
      confirmPassword: 'abc1'
    });
    await expect(app.authError).toBeVisible();

    // Unhappy path 3: mismatched confirm password
    await app.fillAndSubmitSignUp({
      name: 'Test Buyer',
      phone: uniquePhone(),
      password: 'Password1',
      confirmPassword: 'Password2'
    });
    await expect(app.authError).toBeVisible();

    // Happy path: valid credentials -> lands in store with prices & + Add unlocked
    await app.fillAndSubmitSignUp({
      name: 'Test Buyer',
      phone: uniquePhone(),
      password: 'Password1',
      confirmPassword: 'Password1'
    });
    await expect(app.authDialog).toBeHidden();
    await expect(app.productCard('Foxtail Millet').getByRole('button', { name: /\+ Add/i })).toBeVisible();
  });

  test('2. Add items of different weights/prices, verify View Cart banner, place order & verify Order Again', async ({ page }) => {
    const app = new PlantestPage(page);
    await app.openDemoWelcome();
    await app.openSignUpForm();

    await app.fillAndSubmitSignUp({
      name: 'E2E Shopper',
      phone: uniquePhone(),
      password: 'Password1',
      confirmPassword: 'Password1'
    });
    await expect(app.authDialog).toBeHidden();

    // Add items of different weights & prices
    await app.addProduct('Foxtail Millet', '500g');
    await app.addProduct('Organic Toor Dal', '1kg');

    // Verify cart banner with "View Cart →"
    await expect(app.viewCartBtn).toBeVisible();
    await expect(app.cartBarTotal).toBeVisible();

    // Open cart & place COD order
    await app.openCart();
    await expect(app.checkoutDialog).toContainText('Foxtail Millet');
    await expect(app.checkoutDialog).toContainText('Organic Toor Dal');

    await app.placeCodOrder({
      area: 'Banjara Hills / Main Road',
      address: 'H.No. 42, Organic Lane'
    });
    await expect(app.checkoutDialog).toBeHidden();
    await expect(app.ordersHeading).toBeVisible();

    // Navigate to Order Again dashboard and verify recently ordered items appear
    await app.bnavOrderAgain.click();
    await expect(app.ordersHeading).toBeVisible();
    await expect(page.locator('main')).toContainText('Foxtail Millet (500g)');
    await expect(page.locator('main')).toContainText('Organic Toor Dal (1kg)');
  });

  test('3. Search bar filtering, sorting, and language toggle (EN | తెలుగు)', async ({ page }) => {
    const app = new PlantestPage(page);
    await app.openDemoWelcome();
    await app.openSignUpForm();

    await app.fillAndSubmitSignUp({
      name: 'Search Buyer',
      phone: uniquePhone(),
      password: 'Password1',
      confirmPassword: 'Password1'
    });
    await expect(app.authDialog).toBeHidden();

    // Search by a few letters
    await app.searchBox.fill('mil');
    await expect(page.locator('article')).toHaveCount(2);
    await expect(page.getByText('Foxtail Millet').first()).toBeVisible();

    // Clear search and test sorting
    await app.searchBox.fill('');
    await app.sortSelect.selectOption({ label: 'Price: High → Low' });
    await expect(page.locator('article').first()).toBeVisible();
    await app.sortSelect.selectOption({ label: 'Price: Low → High' });
    await expect(page.locator('article').first()).toBeVisible();

    // Toggle language to Telugu and verify Telugu script renders live
    await app.langToggle.click();
    await expect(page.locator('main')).toContainText(/[\u0C00-\u0C7F]/);
  });
});

test.describe('Plantest API Scenarios (from TABLE-1)', () => {
  const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
  const uniquePhone = () => `9${String(Date.now()).slice(-9)}`;

  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);
    const [area] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: { table: 'areas', rows: [{ name_en: 'Banjara Hills', name_te: 'బంజారా హిల్స్', pincode: '500034', is_active: true }] }
    })).json()).rows;
    const [millet, dal, rice] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'products',
        rows: [
          { name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets', in_stock: true },
          { name_en: 'Organic Toor Dal', name_te: 'కందిపప్పు', category: 'pulses', in_stock: true },
          { name_en: 'Sona Masoori Rice', name_te: 'సోనా మసూరి బియ్యం', category: 'grains', in_stock: true }
        ]
      }
    })).json()).rows;
    await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'product_variants',
        rows: [
          { product_id: millet.id, weight: '500g', price: 65, stock_count: 10 },
          { product_id: dal.id, weight: '1kg', price: 180, stock_count: 10 },
          { product_id: rice.id, weight: '5kg', price: 420, stock_count: 10 }
        ]
      }
    });
    expect(area.id).toBeTruthy();
  });

  test('API 1. POST /api/auth — signup unhappy paths (400/409) & happy path (201)', async ({ request }) => {
    const phone = uniquePhone();

    // Unhappy: short mobile number
    const badPhone = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'API Buyer', phone: '98765', password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(badPhone.status()).toBe(400);

    // Unhappy: short password
    const badPass = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'API Buyer', phone, password: 'abc1', confirm_password: 'abc1', role: 'retailer' }
    });
    expect(badPass.status()).toBe(400);

    // Unhappy: mismatched confirm_password
    const mismatch = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'API Buyer', phone, password: 'Password1', confirm_password: 'Password2', role: 'retailer' }
    });
    expect(mismatch.status()).toBe(400);

    // Happy path: valid signup -> 201
    const ok = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'API Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(ok.status()).toBe(201);
    const body = await ok.json();
    expect(body.session?.access_token).toBeTruthy();
    expect(body.route).toBe('retailer');

    // Unhappy: duplicate phone -> 409
    const dup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'API Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(dup.status()).toBe(409);
  });

  test('API 2. POST /api/orders/create — guards (401/400) & COD order creation (201)', async ({ request }) => {
    // Unauthenticated -> 401
    const unauth = await request.post(`${BASE}/api/orders/create`, { data: {} });
    expect(unauth.status()).toBe(401);

    // Sign up a fresh retailer to get a valid JWT
    const phone = uniquePhone();
    const signupRes = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Order API Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signupRes.status()).toBe(201);
    const token = (await signupRes.json()).session.access_token;
    const headers = { Authorization: `Bearer ${token}` };

    // Fetch live variant & area
    const productsBody = await (await request.get(`${BASE}/api/products`, { headers })).json();
    const areasBody = await (await request.get(`${BASE}/api/areas`)).json();
    const variant = productsBody.products[0].variants[0];
    const areaId = areasBody.areas[0].id;

    // Unhappy: empty cart -> 400
    const emptyCart = await request.post(`${BASE}/api/orders/create`, {
      headers,
      data: { items: [], area_id: areaId, address: 'Main Rd', customer_name: 'Order API Buyer', customer_phone: phone, payment_method: 'cod' }
    });
    expect(emptyCart.status()).toBe(400);

    // Unhappy: invalid payment_method -> 400
    const badPay = await request.post(`${BASE}/api/orders/create`, {
      headers,
      data: { items: [{ variant_id: variant.id, qty: 1 }], area_id: areaId, address: 'Main Rd', customer_name: 'Order API Buyer', customer_phone: phone, payment_method: 'card' }
    });
    expect(badPay.status()).toBe(400);

    // Happy path: valid COD order -> 201
    const created = await request.post(`${BASE}/api/orders/create`, {
      headers,
      data: {
        items: [{ variant_id: variant.id, qty: 1 }],
        area_id: areaId,
        address: 'H.No 10, Main Rd',
        customer_name: 'Order API Buyer',
        customer_phone: phone,
        slot: 'morning',
        payment_method: 'cod'
      }
    });
    expect(created.status()).toBe(201);
    const orderBody = await created.json();
    const expectedSub = Number(variant.price);
    const expectedFee = expectedSub >= 500 ? 0 : 40;
    expect(orderBody.order.order_code).toMatch(/^ORG-/);
    expect(Number(orderBody.order.subtotal)).toBe(expectedSub);
    expect(Number(orderBody.order.delivery_fee)).toBe(expectedFee);
    expect(Number(orderBody.order.total)).toBe(expectedSub + expectedFee);
    expect(orderBody.order.payment_status).toBe('pending');
  });

  test('API 3. Multi-category, multi-weight/price cart -> POST /api/orders/create & GET /api/orders', async ({ request }) => {
    const phone = uniquePhone();
    const signupRes = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Multi Cat Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signupRes.status()).toBe(201);
    const token = (await signupRes.json()).session.access_token;
    const headers = { Authorization: `Bearer ${token}` };

    const { products } = await (await request.get(`${BASE}/api/products`, { headers })).json();
    const { areas } = await (await request.get(`${BASE}/api/areas`)).json();

    const milletVar = products.find((p) => p.category === 'millets').variants[0]; // 500g, ₹65
    const pulseVar = products.find((p) => p.category === 'pulses').variants[0];   // 1kg, ₹180
    const grainVar = products.find((p) => p.category === 'grains').variants[0];   // 5kg, ₹420

    const created = await request.post(`${BASE}/api/orders/create`, {
      headers,
      data: {
        items: [
          { variant_id: milletVar.id, qty: 1 },
          { variant_id: pulseVar.id, qty: 1 },
          { variant_id: grainVar.id, qty: 1 }
        ],
        area_id: areas[0].id,
        address: 'Plot 7, Multi-Category St',
        customer_name: 'Multi Cat Buyer',
        customer_phone: phone,
        slot: 'evening',
        payment_method: 'cod'
      }
    });

    expect(created.status()).toBe(201);
    const body = await created.json();
    expect(body.items).toHaveLength(3);
    expect(body.items.map((i) => i.category).sort()).toEqual(['grains', 'millets', 'pulses']);
    expect(body.items.map((i) => i.weight).sort()).toEqual(['1kg', '500g', '5kg']);
    expect(Number(body.order.subtotal)).toBe(665); // 65 + 180 + 420
    expect(Number(body.order.delivery_fee)).toBe(0); // >= ₹500 free delivery
    expect(Number(body.order.total)).toBe(665);
    expect(body.order.order_code).toMatch(/^ORG-/);

    const history = await request.get(`${BASE}/api/orders`, { headers });
    expect(history.status()).toBe(200);
    const { orders } = await history.json();
    expect(orders[0].id).toBe(body.order.id);
    expect(orders[0].items).toHaveLength(3);
  });

  test('API 4. Wishlist — POST add, GET verify, DELETE remove (/api/wishlist)', async ({ request }) => {
    // Unauthenticated guard -> 401
    expect((await request.get(`${BASE}/api/wishlist`)).status()).toBe(401);

    const phone = uniquePhone();
    const signupRes = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Wishlist Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signupRes.status()).toBe(201);
    const token = (await signupRes.json()).session.access_token;
    const headers = { Authorization: `Bearer ${token}` };

    const { products } = await (await request.get(`${BASE}/api/products`, { headers })).json();
    const p1 = products[0].id;
    const p2 = products[1].id;

    // Invalid product_id -> 400
    expect((await request.post(`${BASE}/api/wishlist`, { headers, data: { product_id: 0 } })).status()).toBe(400);

    // Add 2 products (heart icon) -> 201
    expect((await request.post(`${BASE}/api/wishlist`, { headers, data: { product_id: p1 } })).status()).toBe(201);
    expect((await request.post(`${BASE}/api/wishlist`, { headers, data: { product_id: p2 } })).status()).toBe(201);

    // Verify both in GET /api/wishlist -> 200
    const list1 = await request.get(`${BASE}/api/wishlist`, { headers });
    expect(list1.status()).toBe(200);
    expect((await list1.json()).product_ids).toEqual(expect.arrayContaining([p1, p2]));

    // Remove p1 -> 200
    const del = await request.delete(`${BASE}/api/wishlist?product_id=${p1}`, { headers });
    expect(del.status()).toBe(200);
    expect((await del.json()).removed).toBe(true);

    // Verify only p2 remains
    const list2 = await request.get(`${BASE}/api/wishlist`, { headers });
    expect((await list2.json()).product_ids).toEqual([p2]);
  });

  test('API 5. Logout — clearing session revokes protected APIs (401) and hides guest prices', async ({ request }) => {
    const phone = uniquePhone();
    const signupRes = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Logout Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signupRes.status()).toBe(201);
    const token = (await signupRes.json()).session.access_token;

    // While signed in: /api/account/me -> 200 & prices visible
    const meAuthed = await request.get(`${BASE}/api/account/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(meAuthed.status()).toBe(200);

    // After logout (token cleared on client): protected routes -> 401, /api/products -> prices_visible: false
    expect((await request.get(`${BASE}/api/account/me`)).status()).toBe(401);
    expect((await request.get(`${BASE}/api/orders`)).status()).toBe(401);
    expect((await request.get(`${BASE}/api/wishlist`)).status()).toBe(401);

    const guestProducts = await (await request.get(`${BASE}/api/products`)).json();
    expect(guestProducts.prices_visible).toBe(false);
  });
});
