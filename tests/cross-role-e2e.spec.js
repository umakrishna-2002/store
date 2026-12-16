const { test, expect } = require('@playwright/test');
const { PlantestPage } = require('./pages/PlantestPage');
const { AdminTestPage } = require('./pages/AdminTestPage');

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
const OWNER_PASSWORD = () => process.env.OWNER_BOOTSTRAP_PASSWORD;
const ADMIN_PIN = () => process.env.TEST_ADMIN_PIN;

test.describe('2-Role Cross-User E2E (Customer + Admin/Main Owner)', () => {
  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);
    await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'areas',
        rows: [{ name_en: 'Banjara Hills / Main Road', name_te: 'బంజారా హిల్స్', pincode: '500034', is_active: true }]
      }
    });
    const [millet] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'products',
        rows: [{ name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets', in_stock: true }]
      }
    })).json()).rows;
    await request.post(`${BASE}/__test__/insert`, {
      data: {
        table: 'product_variants',
        rows: [
          { product_id: millet.id, weight: '500g', price: 65, stock_count: 10 },
          { product_id: millet.id, weight: '1kg', price: 125, stock_count: 10 }
        ]
      }
    });
  });

  test('Customer signup -> Owner Users list -> Order -> Admin stock drop -> Packed & Out for Delivery reflected in Customer tracker', async ({ browser }) => {
    const userContext = await browser.newContext();
    const adminContext = await browser.newContext();
    const userPage = await userContext.newPage();
    const adminPage = await adminContext.newPage();

    try {
      const customer = new PlantestPage(userPage, BASE);
      const admin = new AdminTestPage(adminPage, BASE);
      const buyerName = 'Cross Role Buyer';
      const buyerPhone = `9${String(Date.now()).slice(-9)}`;

      // 1. Customer signs up
      await customer.openDemoWelcome();
      await customer.openSignUpForm();
      await customer.fillAndSubmitSignUp({
        name: buyerName,
        phone: buyerPhone,
        password: 'Password1',
        confirmPassword: 'Password1'
      });
      await expect(customer.authDialog).toBeHidden();

      // 2. Main Owner logs in and sees the newly registered customer in Users dashboard
      await adminPage.goto(`${BASE}/#shop`);
      await adminPage.getByRole('button', { name: /Log in for price/i }).first().click();
      await admin.authDialog.waitFor({ state: 'visible' });
      await admin.ownerSignInSwitch.click();
      await admin.submitOwnerLogin('owner_owner', OWNER_PASSWORD());
      await expect(admin.authDialog).toBeHidden();

      // Unlock Seller/Admin PIN if prompted
      const pinInput = adminPage.getByRole('textbox', { name: 'PIN' });
      if (await pinInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await pinInput.fill(ADMIN_PIN());
        await adminPage.getByRole('button', { name: 'Unlock' }).click();
      }
      await expect(admin.adminHeading).toBeVisible();

      // Open Main Owner -> Users and verify buyerName & buyerPhone appear
      await admin.mainOwnerBtn.click();
      await expect(admin.ownerDashHeading).toBeVisible();
      await admin.ownerUsersTab.click();
      await expect(adminPage.locator('main')).toContainText(buyerName);
      await expect(adminPage.locator('main')).toContainText(buyerPhone);

      // 3. Return to Admin panel & verify initial stock of Foxtail Millet (500g) is 10
      await admin.ownerHomeBtn.click();
      await expect(admin.adminHeading).toBeVisible();
      await admin.bnavProducts.click();
      const stockInput = adminPage.locator('main article, main .admin-card, main div')
        .filter({ hasText: 'Foxtail Millet' })
        .locator('input[name="stock"], input[data-field="stock"]')
        .first();
      if (await stockInput.isVisible({ timeout: 1500 }).catch(() => false)) {
        await expect(stockInput).toHaveValue('10');
      }

      // 4. Customer places a COD order for 2 packs of Foxtail Millet (500g)
      await customer.addProduct('Foxtail Millet', '500g');
      await customer.openCart();
      await customer.checkoutDialog.getByRole('button', { name: '+', exact: true }).first().click();
      await customer.placeCodOrder({
        area: 'Banjara Hills / Main Road',
        address: 'H.No. 99, Cross-Role Street'
      });
      await expect(customer.checkoutDialog).toBeHidden();
      await expect(customer.ordersHeading).toBeVisible();

      const customerOrderCard = userPage.locator('main article').filter({ hasText: /ORG-/ }).first();
      await expect(customerOrderCard).toContainText('Placed');
      const orderCode = (await customerOrderCard.textContent()).match(/ORG-[A-Z0-9]+/)[0];

      // 5. Admin verifies stock decreased from 10 -> 8 in DB/UI
      const stateRes = await adminContext.request.get(`${BASE}/__test__/state`);
      const { tables } = await stateRes.json();
      const millet500 = tables.product_variants.find((v) => v.weight === '500g');
      expect(millet500.stock_count).toBe(8);

      // 6. Admin opens Orders, finds orderCode, marks Packed
      await admin.bnavOrders.click();
      await admin.refreshBtn.click();
      const adminOrderCard = adminPage.locator('main article').filter({ hasText: orderCode }).first();
      await expect(adminOrderCard).toBeVisible();
      await adminOrderCard.getByRole('button', { name: /Mark Packed/i }).click();

      // Customer refreshes My Orders -> sees Packed
      await userPage.reload();
      await customer.bnavOrderAgain.click();
      await expect(userPage.locator('main article').filter({ hasText: orderCode }).first()).toContainText('Packed');

      // 7. Admin marks Out for Delivery
      await adminPage.getByRole('button', { name: 'Packed', exact: true }).click();
      const packedCard = adminPage.locator('main article').filter({ hasText: orderCode }).first();
      await expect(packedCard).toBeVisible();
      await packedCard.getByRole('button', { name: /Out for Delivery/i }).click();

      // Customer refreshes My Orders -> sees Out for Delivery
      await userPage.reload();
      await customer.bnavOrderAgain.click();
      await expect(userPage.locator('main article').filter({ hasText: orderCode }).first()).toContainText('Out for Delivery');
    } finally {
      await userContext.close();
      await adminContext.close();
    }
  });
});
