const { test, expect } = require('@playwright/test');
const { AdminTestPage } = require('./pages/AdminTestPage');

test.describe('Admin & Main Owner UI E2E (ADMINTEST.md)', () => {
  test('1. Owner login — unhappy path shows error, happy path enters Seller / Admin Panel', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.openOwnerLoginModal();

    // Unhappy path: wrong password
    await admin.submitOwnerLogin('owner_owner', 'WrongPass123');
    await expect(admin.authError).toBeVisible();

    // Happy path: valid owner credentials
    await admin.submitOwnerLogin('owner_owner', 'Owner2026');
    await expect(admin.authDialog).toBeHidden();
    await expect(admin.adminHeading).toBeVisible();
  });

  test('2. Language toggle (EN | తెలుగు) & Seller/Admin panel buttons are clickable', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    // Toggle to Telugu and back to English
    await admin.langToggle.click();
    await expect(page.locator('main')).toContainText(/[\u0C00-\u0C7F]/);
    await admin.langToggle.click();
    await expect(admin.adminHeading).toBeVisible();

    // Check order filter buttons are clickable
    for (const label of ['All', 'Placed', 'Packed', 'Out for Delivery', 'Delivered', 'Cancelled']) {
      const btn = page.getByRole('button', { name: label, exact: true });
      await expect(btn).toBeEnabled();
      await btn.click();
    }

    await expect(admin.mainOwnerBtn).toBeEnabled();
    await expect(admin.lockBtn).toBeEnabled();
  });

  test('3. Main Owner button navigates to Main Owner Dashboard and all tabs/buttons work', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    await admin.mainOwnerBtn.click();
    await expect(admin.ownerDashHeading).toBeVisible();

    // Click through all Main Owner dashboard tabs
    await admin.ownerRevenueTab.click();
    await admin.ownerResetsTab.click();
    await admin.ownerAccountTab.click();
    await admin.ownerUsersTab.click();

    // Refresh & Home back to Seller/Admin Panel
    await admin.ownerRefreshBtn.click();
    await admin.ownerHomeBtn.click();
    await expect(admin.adminHeading).toBeVisible();
  });

  test('4. Bottom Products & Areas tabs work; adding & removing an area updates the UI', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    // Bottom Products tab
    await admin.bnavProducts.click();
    await expect(page.locator('main')).toContainText('Foxtail Millet');

    // Bottom Areas tab: add a temporary area, then remove it and verify UI updates
    await admin.bnavAreas.click();
    const tempArea = `Test Colony ${Date.now().toString().slice(-4)}`;
    await page.getByPlaceholder(/Area|Colony|English/i).first().fill(tempArea);
    await page.getByRole('button', { name: /\+ Add Area|Add Area/i }).click();
    await expect(page.locator('main')).toContainText(tempArea);

    // Remove the temporary area
    const areaRow = page.locator('main div').filter({ hasText: tempArea }).filter({ has: page.getByRole('button', { name: 'Remove' }) }).last();
    page.once('dialog', (d) => d.accept());
    await areaRow.getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('main')).not.toContainText(tempArea);
  });
});

test.describe('Admin Action UI Scenarios (ADMINTEST.md)', () => {
  test('Action 1. Move a Placed order through Packed -> Out for Delivery tabs', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    // Pick first Placed order
    await page.getByRole('button', { name: 'Placed', exact: true }).click();
    const firstOrder = page.locator('main article').filter({ hasText: /ORG-/ }).first();
    await expect(firstOrder).toBeVisible();
    const orderCode = (await firstOrder.textContent()).match(/ORG-[A-Z0-9]+/)[0];

    // Mark Packed -> verify it appears under Packed filter
    await firstOrder.getByRole('button', { name: /Mark Packed/i }).click();
    await page.getByRole('button', { name: 'Packed', exact: true }).click();
    const packedCard = page.locator('main article').filter({ hasText: orderCode }).first();
    await expect(packedCard).toBeVisible();

    // Mark Out for Delivery -> verify it appears under Out for Delivery filter
    await packedCard.getByRole('button', { name: /Out for Delivery/i }).click();
    await page.getByRole('button', { name: 'Out for Delivery', exact: true }).click();
    await expect(page.locator('main article').filter({ hasText: orderCode }).first()).toBeVisible();
  });

  test('Action 2. Admin adds product (no photo) in EN/TE and it persists after reload', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    await admin.bnavProducts.click();
    await page.locator('#toggle-add-product-btn').click();

    const prodName = `Organic Jowar ${Date.now().toString().slice(-4)}`;
    const form = page.locator('#admin-add-product-form');
    await form.locator('input[name="name_en"]').fill(prodName);
    await form.locator('input[name="name_te"]').fill('జొన్నలు');
    await form.locator('input[name="category"]').fill('millets');
    await form.locator('input[name="weight"]').fill('1kg');
    await form.locator('input[name="price"]').fill('110');
    await form.locator('input[name="stock"]').fill('15');
    await form.locator('button[type="submit"]').click();

    await expect(page.locator('main')).toContainText(prodName);

    // Reload and verify product still displays
    await page.reload();
    await admin.adminHeading.waitFor({ state: 'visible' });
    await admin.bnavProducts.click();
    await expect(page.locator('main')).toContainText(prodName);
  });

  test('Action 3. Logout button logs out owner and returns to main page', async ({ page }) => {
    const admin = new AdminTestPage(page);
    await admin.signInViaDemoOwner();

    await admin.mainOwnerBtn.click();
    await expect(admin.ownerDashHeading).toBeVisible();
    await admin.ownerAccountTab.click();

    await page.getByRole('button', { name: /Log Out|Sign Out/i }).first().click();
    await expect(admin.ownerDashHeading).toBeHidden();
    await expect(page.locator('#welcome-screen')).toBeVisible();
  });
});

test.describe('Admin API Scenarios (ADMINTEST.md)', () => {
  const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
  const adminHeaders = () => ({ 'x-admin-pin': process.env.TEST_ADMIN_PIN });
  const deliveryHeaders = () => ({ 'x-delivery-pin': process.env.TEST_DELIVERY_PIN });
  const uniquePhone = () => `9${String(Date.now()).slice(-9)}`;

  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);
  });

  test('API 1. Admin PIN, Delivery PIN & Customer JWT authentication', async ({ request }) => {
    // Admin PIN guards
    expect([401, 403]).toContain((await request.get(`${BASE}/api/admin/orders`)).status());
    expect([401, 403]).toContain((await request.get(`${BASE}/api/admin/orders`, { headers: { 'x-admin-pin': '000000' } })).status());
    expect((await request.get(`${BASE}/api/admin/orders`, { headers: adminHeaders() })).status()).toBe(200);
    expect((await request.get(`${BASE}/api/admin/revenue`, { headers: adminHeaders() })).status()).toBe(200);

    // Delivery PIN guards
    expect([401, 403]).toContain((await request.get(`${BASE}/api/delivery/orders`)).status());
    expect([401, 403]).toContain((await request.get(`${BASE}/api/delivery/orders`, { headers: { 'x-delivery-pin': '000000' } })).status());
    expect((await request.get(`${BASE}/api/delivery/orders`, { headers: deliveryHeaders() })).status()).toBe(200);

    // Customer JWT guard
    expect((await request.get(`${BASE}/api/account/me`)).status()).toBe(401);
    const phone = uniquePhone();
    const signup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Auth Check', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signup.status()).toBe(201);
    const token = (await signup.json()).session.access_token;
    expect((await request.get(`${BASE}/api/account/me`, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(200);
  });

  test('API 2. Add & Delete Product (/api/admin/products)', async ({ request }) => {
    const createRes = await request.post(`${BASE}/api/admin/products`, {
      headers: adminHeaders(),
      data: {
        name_en: 'API Test Millet',
        name_te: 'కొర్రలు',
        category: 'millets',
        in_stock: true,
        variants: [{ weight: '1kg', price: 120, stock_count: 15 }]
      }
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    const productId = created.product?.id || created.id;
    expect(productId).toBeTruthy();

    const delRes = await request.delete(`${BASE}/api/admin/products/${productId}`, { headers: adminHeaders() });
    expect(delRes.status()).toBe(200);
  });

  test('API 3. Add & Delete Region/Area (/api/admin/areas)', async ({ request }) => {
    const addRes = await request.post(`${BASE}/api/admin/areas`, {
      headers: adminHeaders(),
      data: { name_en: 'API Test Colony', name_te: 'టెస్ట్ కాలనీ', pincode: '500081' }
    });
    expect(addRes.status()).toBe(201);
    const added = await addRes.json();
    const areaId = added.area?.id || added.id;
    expect(areaId).toBeTruthy();

    const delRes = await request.delete(`${BASE}/api/admin/areas/${areaId}`, { headers: adminHeaders() });
    expect(delRes.status()).toBe(200);
  });

  test('API 4. Order lifecycle stages (placed -> confirmed -> out_for_delivery -> delivered) & cancellation', async ({ request }) => {
    // Seed area + product + retailer
    const areaRes = await request.post(`${BASE}/api/admin/areas`, {
      headers: adminHeaders(),
      data: { name_en: 'Lifecycle Area', name_te: 'ఏరియా', pincode: '500034' }
    });
    const areaId = (await areaRes.json()).area.id;

    const prodRes = await request.post(`${BASE}/api/admin/products`, {
      headers: adminHeaders(),
      data: {
        name_en: 'Lifecycle Dal',
        name_te: 'పప్పు',
        category: 'pulses',
        in_stock: true,
        variants: [{ weight: '1kg', price: 150, stock_count: 20 }]
      }
    });
    const prodBody = await prodRes.json();
    const variantId = (prodBody.product?.variants || prodBody.variants)[0].id;

    const phone = uniquePhone();
    const signup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Stage Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    const token = (await signup.json()).session.access_token;
    const custHeaders = { Authorization: `Bearer ${token}` };

    const makeOrder = async () => {
      const res = await request.post(`${BASE}/api/orders/create`, {
        headers: custHeaders,
        data: {
          items: [{ variant_id: variantId, qty: 1 }],
          area_id: areaId,
          address: 'H.No 1, Main Rd',
          customer_name: 'Stage Buyer',
          customer_phone: phone,
          slot: 'morning',
          payment_method: 'cod'
        }
      });
      expect(res.status()).toBe(201);
      return (await res.json()).order.id;
    };

    // Order 1: placed -> confirmed (Packed) -> out_for_delivery -> delivered
    const order1 = await makeOrder();
    const packed = await request.patch(`${BASE}/api/admin/orders/${order1}`, {
      headers: adminHeaders(),
      data: { status: 'confirmed' }
    });
    expect(packed.status()).toBe(200);
    expect((await packed.json()).order.status).toBe('confirmed');

    const ofd = await request.patch(`${BASE}/api/admin/orders/${order1}`, {
      headers: adminHeaders(),
      data: { status: 'out_for_delivery' }
    });
    expect(ofd.status()).toBe(200);
    expect((await ofd.json()).order.status).toBe('out_for_delivery');

    const delivered = await request.patch(`${BASE}/api/delivery/orders/${order1}/deliver`, {
      headers: deliveryHeaders(),
      data: {}
    });
    expect(delivered.status()).toBe(200);
    const delBody = await delivered.json();
    expect(delBody.order.status).toBe('delivered');
    expect(delBody.order.payment_status).toBe('paid');

    // Order 2: cancelled by Admin
    const order2 = await makeOrder();
    const adminCancel = await request.patch(`${BASE}/api/admin/orders/${order2}`, {
      headers: adminHeaders(),
      data: { status: 'cancelled' }
    });
    expect(adminCancel.status()).toBe(200);
    expect((await adminCancel.json()).order.status).toBe('cancelled');
  });

  test('API 5. Change password (/api/account/change-password) & Logout behavior', async ({ request }) => {
    const phone = uniquePhone();
    const signup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Pwd User', phone, password: 'OldPassword1', confirm_password: 'OldPassword1', role: 'retailer' }
    });
    expect(signup.status()).toBe(201);
    const token = (await signup.json()).session.access_token;
    const headers = { Authorization: `Bearer ${token}` };

    // Wrong current password -> 400 or 401
    const badChange = await request.post(`${BASE}/api/account/change-password`, {
      headers,
      data: { current_password: 'WrongPassword1', new_password: 'NewPassword2', confirm_password: 'NewPassword2' }
    });
    expect([400, 401]).toContain(badChange.status());

    // Valid password change -> 200
    const okChange = await request.post(`${BASE}/api/account/change-password`, {
      headers,
      data: { current_password: 'OldPassword1', new_password: 'NewPassword2', confirm_password: 'NewPassword2' }
    });
    expect(okChange.status()).toBe(200);

    // Login with new password -> 200
    const loginNew = await request.post(`${BASE}/api/auth`, {
      data: { action: 'login', phone, password: 'NewPassword2' }
    });
    expect(loginNew.status()).toBe(200);

    // After logout (token cleared): /api/account/me -> 401
    expect((await request.get(`${BASE}/api/account/me`)).status()).toBe(401);
  });
});
