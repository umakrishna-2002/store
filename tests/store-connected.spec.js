const { test, expect } = require('@playwright/test');
const { AppPage } = require('./pages/AppPage');
const { seedStore, signupRetailer, serverState, call } = require('./support/store-seed');

/**
 * Phase 3/4: the store, cart, checkout, orders, wishlist, profile, Seller / Admin
 * and Delivery screens talk to the real /api endpoints. Every test drives the
 * screen and then checks what was saved in the (in-memory) database.
 */
test.describe.configure({ mode: 'serial' });

const db = async (request) => (await serverState(request)).tables;
const variantOf = (tables, productName, weight) => {
  const product = tables.products.find((p) => p.name_en === productName);
  return tables.product_variants.find((v) => v.product_id === product.id && v.weight === weight);
};

/** Signed-in retailer on the shop screen. */
async function openShopAs(page, authData) {
  const app = new AppPage(page);
  await app.gotoSignedIn(authData);
  await page.locator('[data-account-action="browse"]').click();
  await expect(app.viewLocator('shop')).toHaveClass(/active/);
  await expect(app.productCards.first()).toBeVisible();
  return app;
}

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept());
});

test('Store shows the database catalogue; new products appear; empty and failed loads are explained', async ({ page, request }) => {
  await seedStore(request);
  const app = new AppPage(page);
  await app.goto();
  await expect(app.productCards).toHaveCount(6);

  await call(request, 'POST', '/api/admin/products', {
    pin: 'admin',
    data: { name_en: 'Cold Pressed Groundnut Oil', category: 'cooking oils', variants: [{ weight: '1L', price: 260, stock_count: 9 }] }
  });
  await page.reload();
  await expect(app.productCards).toHaveCount(7);
  await expect(app.productGrid).toContainText('Cold Pressed Groundnut Oil');

  // The database can't be reached: say so and offer a retry
  await page.route('**/api/products**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'We could not reach the store database.' }) })
  );
  await page.reload();
  await expect(app.productGrid).toContainText("Couldn't load products.");
  await expect(app.productGrid).toContainText('We could not reach the store database.');
  await page.unroute('**/api/products**');
  await app.productGrid.locator('[data-action="retry-catalog"]').click();
  await expect(app.productCards).toHaveCount(7);

  // An empty store says so (never shows made-up sample products)
  await request.post(`${process.env.TEST_BASE_URL}/__test__/reset`);
  await page.reload();
  await expect(app.productGrid).toContainText('No products in the store yet');
  await expect(app.productCards).toHaveCount(0);
});

test('Retailer places a Cash on Delivery order: server prices, stock deducted, order listed in My Orders', async ({ page, request }) => {
  await seedStore(request);
  const ravi = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  const app = await openShopAs(page, ravi);

  const card = app.productCards.first(); // Foxtail Millet
  await card.locator('.variant-btn[data-weight="1kg"]').click();
  await card.locator('[data-action="add"]').click();
  await card.locator('[data-action="inc"]').click();
  await expect(app.cartBarTotal).toHaveText('₹280'); // 2 × 120 + 40 delivery

  await app.openCartBtn.click();
  const form = page.locator('#checkout-form');
  await expect(form.locator('[name="customerName"]')).toHaveValue('Ravi Kumar');
  await expect(form.locator('[name="phone"]')).toHaveValue('9848012345');
  await form.locator('[name="areaId"]').selectOption({ label: 'Lakshmi Puram' });
  await form.locator('[name="address"]').fill('Flat 204, Sai Krupa Apts');
  await form.locator('[name="slot"]').selectOption('evening');
  await form.locator('button[type="submit"]').click();

  await expect(app.viewLocator('orders')).toHaveClass(/active/);
  await expect(app.orderCards).toHaveCount(1);
  await expect(app.cartBar).toBeHidden();

  const tables = await db(request);
  expect(tables.orders).toHaveLength(1);
  const order = tables.orders[0];
  expect(order).toMatchObject({
    customer_name: 'Ravi Kumar',
    customer_phone: '9848012345',
    address: 'Flat 204, Sai Krupa Apts',
    slot: 'evening',
    payment_method: 'cod',
    payment_status: 'pending',
    status: 'placed',
    subtotal: 240,
    delivery_fee: 40,
    total: 280
  });
  expect(tables.order_items.filter((i) => i.order_id === order.id)).toEqual([
    expect.objectContaining({ product_name_en: 'Foxtail Millet', weight: '1kg', unit_price: 120, qty: 2 })
  ]);
  expect(variantOf(tables, 'Foxtail Millet', '1kg').stock_count).toBe(18);

  await expect(app.orderCards.first()).toContainText(order.order_code);
  await expect(app.orderCards.first()).toContainText('Placed');
  await expect(app.orderCards.first()).toContainText('₹280');

  // Shop shows the new stock level (cart never exceeds it)
  await app.navigateTo('shop');
  await expect(app.productCards).toHaveCount(6);
});

test('Checkout shows the server stock message and trims the cart to what is left', async ({ page, request }) => {
  const seeded = await seedStore(request);
  const ravi = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  const app = await openShopAs(page, ravi);

  const moong = app.page.locator(`[data-product-id="${seeded.products[3].id}"]`);
  await moong.locator('.variant-btn[data-weight="5kg"]').click();
  await moong.locator('[data-action="add"]').click();
  await moong.locator('[data-action="inc"]').click();
  await expect(moong.locator('.qty-stepper span')).toHaveText('2');

  // Someone else bought most of it meanwhile
  const pack = seeded.products[3].variants.find((v) => v.weight === '5kg');
  await call(request, 'PATCH', `/api/admin/products/${seeded.products[3].id}`, {
    pin: 'admin',
    data: { variant: { id: pack.id, stock_count: 1 } }
  });

  await app.openCartBtn.click();
  const form = page.locator('#checkout-form');
  await form.locator('[name="areaId"]').selectOption({ index: 1 });
  await form.locator('[name="address"]').fill('12-3, Main Road');
  await form.locator('button[type="submit"]').click();

  await expect(page.locator('#checkout-error')).toContainText('Only 1 pack(s) left for Organic Moong Dal (5kg).');
  await expect(page.locator('#checkout-modal-body .qty-stepper span')).toHaveText('1');
  expect((await db(request)).orders).toHaveLength(0);
});

test('Checkout uses Pay on Delivery (Cash / UPI QR) only with no online gateway selector', async ({ page, request }) => {
  await seedStore(request);
  const ravi = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  const app = await openShopAs(page, ravi);

  await app.clickAddOnProduct(0);
  await app.openCartBtn.click();
  const form = page.locator('#checkout-form');
  await expect(form.locator('[data-testid="pay-on-delivery-box"]')).toContainText('Pay on Delivery (Cash / UPI QR)');
  await expect(form.locator('select[name="paymentMethod"]')).toHaveCount(0);

  await form.locator('[name="areaId"]').selectOption({ index: 1 });
  await form.locator('[name="address"]').fill('12-3, Main Road');
  await form.locator('button[type="submit"]').click();

  await expect(app.viewLocator('orders')).toHaveClass(/active/);
  const orders = (await db(request)).orders;
  expect(orders).toHaveLength(1);
  expect(orders[0].payment_method).toBe('cod');
  expect(orders[0].payment_status).toBe('pending');
});

test('Customer cancels a placed order from My Orders: database status and stock are restored', async ({ page, request }) => {
  const seeded = await seedStore(request, { orders: true });
  const app = new AppPage(page);
  await app.gotoSignedIn(seeded.retailer);
  await page.locator('[data-account-action="orders"]').click();

  await expect(app.orderCards).toHaveCount(2);
  const placedCard = page.locator(`[data-order-code="${seeded.orders[0].order_code}"]`);
  const outCard = page.locator(`[data-order-code="${seeded.orders[1].order_code}"]`);
  await expect(outCard.locator('[data-cancel-order]')).toHaveCount(0); // only "placed" orders can be cancelled
  expect(variantOf(await db(request), 'Foxtail Millet', '1kg').stock_count).toBe(18);

  await placedCard.locator('[data-cancel-order]').click();
  await expect(placedCard.locator('.status-chip')).toHaveText('Cancelled');

  const tables = await db(request);
  expect(tables.orders.find((o) => o.id === seeded.orders[0].id).status).toBe('cancelled');
  expect(variantOf(tables, 'Foxtail Millet', '1kg').stock_count).toBe(20);
  expect(variantOf(tables, 'Organic Toor Dal', '1kg').stock_count).toBe(25);

  // Track by order code
  await page.locator('#track-order-input').fill(seeded.orders[1].order_code);
  await expect(app.orderCards).toHaveCount(1);

  // Reorder a cancelled order puts its packs back in the cart
  await page.locator('#track-order-input').fill('');
  await placedCard.locator('[data-reorder-id]').click();
  await expect(app.viewLocator('shop')).toHaveClass(/active/);
  await expect(app.cartBarItems).toHaveText('3 items');
});

test('Saved products and profile details are stored on the account', async ({ page, request }) => {
  const seeded = await seedStore(request);
  const ravi = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  const app = await openShopAs(page, ravi);

  const firstFav = app.productCards.first().locator('[data-action="toggle-fav"]');
  await firstFav.click();
  await expect(firstFav).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => (await db(request)).wishlists.map((w) => w.product_id))
    .toEqual([seeded.products[0].id]);

  // Comes back from the server after a reload (not from this browser's storage)
  await page.evaluate(() => localStorage.removeItem('organic_favorites'));
  await page.reload();
  await page.locator('[data-account-action="browse"]').click();
  await expect(app.productCards.first().locator('[data-action="toggle-fav"]')).toHaveAttribute('aria-pressed', 'true');

  // Profile: name, area and address saved in public.users
  await page.locator('#settings-btn').click();
  const form = page.locator('#profile-form');
  await expect(form.locator('[name="name"]')).toHaveValue('Ravi Kumar');
  await form.locator('[name="name"]').fill('Ravi K');
  await form.locator('[name="areaId"]').selectOption({ label: 'Sri Rama Colony' });
  await form.locator('[name="address"]').fill('Plot 9, Temple Street');
  await form.locator('button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('Profile saved');

  const user = (await db(request)).users.find((u) => u.phone === '9848012345');
  expect(user).toMatchObject({ name: 'Ravi K', area_id: seeded.areas[3].id, address: 'Plot 9, Temple Street' });
  await expect(page.locator('#profile-content')).toContainText('Foxtail Millet'); // wishlist card

  // Remove from the wishlist on the profile screen
  await page.locator('[data-profile-remove-fav]').click();
  await expect.poll(async () => (await db(request)).wishlists.length).toBe(0);

  // Checkout is pre-filled from the saved profile
  await page.locator('#close-profile-btn').click();
  await app.navigateTo('shop');
  await app.clickAddOnProduct(1);
  await app.openCartBtn.click();
  const checkout = page.locator('#checkout-form');
  await expect(checkout.locator('[name="address"]')).toHaveValue('Plot 9, Temple Street');
  await expect(checkout.locator('[name="areaId"]')).toHaveValue(String(seeded.areas[3].id));
});

test('Seller / Admin: PIN gate, order workflow, price & stock edits, in-stock switch, areas and delete — all saved', async ({ page, request }) => {
  const seeded = await seedStore(request, { orders: true });
  const app = new AppPage(page);
  await app.goto();
  await app.navigateTo('admin');

  // Locked until the PIN is right
  await expect(page.locator('#admin-pin-form')).toBeVisible();
  await expect(app.adminPanelLocator('orders')).toBeHidden();
  await app.unlockAdmin('000000');
  await expect(page.locator('#admin-pin-form')).toContainText('Wrong PIN. Please try again.');
  await app.unlockAdmin();
  await expect(page.locator('#admin-pin-form')).toBeHidden();

  const kpis = page.locator('#admin-kpi-strip');
  await expect(kpis).toContainText('₹1060'); // 465 + 595 from the two seeded orders
  const placed = page.locator(`[data-admin-order-id="${seeded.orders[0].order_code}"]`);
  await expect(placed).toContainText('Ravi Kumar');

  await placed.locator('[data-order-action="confirmed"]').click();
  await expect(placed.locator('.admin-card-head .status-chip')).toHaveText('Packed');
  await expect.poll(async () => (await db(request)).orders.find((o) => o.id === seeded.orders[0].id).status).toBe('confirmed');
  await placed.locator('[data-order-action="out_for_delivery"]').click();
  await expect(placed.locator('.admin-card-head .status-chip')).toHaveText('Out for Delivery');
  await expect.poll(async () => (await db(request)).orders.find((o) => o.id === seeded.orders[0].id).status).toBe('out_for_delivery');

  // Products: edit Foxtail 500g price + stock
  await app.clickAdminTab('products');
  const foxtail = page.locator(`[data-admin-product-id="${seeded.products[0].id}"]`);
  await foxtail.locator('[data-admin-weight="500g"]').click();
  await foxtail.locator('.variant-price-input').fill('70');
  await foxtail.locator('.variant-stock-input').fill('3');
  await foxtail.locator('.save-variant-btn').click();
  await expect.poll(async () => variantOf(await db(request), 'Foxtail Millet', '500g')).toMatchObject({ price: 70, stock_count: 3 });

  // Out-of-stock switch
  const little = page.locator(`[data-admin-product-id="${seeded.products[1].id}"]`);
  await little.locator('.prod-stock-toggle').uncheck();
  await expect.poll(async () => (await db(request)).products.find((p) => p.id === seeded.products[1].id).in_stock).toBe(false);

  // Add a product from the form
  await page.locator('#toggle-add-product-btn').click();
  const addForm = page.locator('#admin-add-product-form');
  await addForm.locator('[name="name_en"]').fill('Jaggery Powder');
  await addForm.locator('[name="category"]').fill('sweets');
  await addForm.locator('[name="weight"]').fill('500g');
  await addForm.locator('[name="price"]').fill('85');
  await addForm.locator('[name="stock"]').fill('12');
  await addForm.locator('button[type="submit"]').click();
  await expect(page.locator('#admin-products-panel')).toContainText('Jaggery Powder');
  expect(variantOf(await db(request), 'Jaggery Powder', '500g')).toMatchObject({ price: 85, stock_count: 12 });

  // Delete a product
  await page.locator(`[data-admin-product-id="${seeded.products[5].id}"] .delete-prod-btn`).click();
  await expect(page.locator(`[data-admin-product-id="${seeded.products[5].id}"]`)).toHaveCount(0);
  expect((await db(request)).products.some((p) => p.name_en === 'Organic Red Rice')).toBe(false);

  // Areas: add and remove
  await app.clickAdminTab('areas');
  const areaForm = page.locator('#admin-add-area-form');
  await areaForm.locator('[name="name_en"]').fill('Kothapet');
  await areaForm.locator('button[type="submit"]').click();
  await expect(app.adminPanelLocator('areas')).toContainText('Kothapet');
  const kothapet = (await db(request)).areas.find((a) => a.name_en === 'Kothapet');
  expect(kothapet).toBeTruthy();
  await page.locator(`.remove-area-btn[data-area-id="${kothapet.id}"]`).click();
  await expect(app.adminPanelLocator('areas')).not.toContainText('Kothapet');
  expect((await db(request)).areas.some((a) => a.name_en === 'Kothapet')).toBe(false);

  // The shop shows the seller's changes
  await app.navigateTo('shop');
  const shopFoxtail = page.locator(`[data-product-id="${seeded.products[0].id}"]`);
  await shopFoxtail.locator('.variant-btn[data-weight="500g"]').click();
  await expect(shopFoxtail.locator('.price-tag')).toHaveText('₹70');
  await expect(page.locator(`[data-product-id="${seeded.products[1].id}"]`)).toContainText('Out of Stock');
  await expect(app.productGrid).toContainText('Jaggery Powder');

  // Lock forgets the PIN
  await app.navigateTo('admin');
  await page.locator('[data-admin-lock]').click();
  await expect(page.locator('#admin-pin-form')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('organic_admin_pin'))).toBeNull();
});

test('Delivery partner: PIN, cash to collect, mark delivered → order delivered and COD paid', async ({ page, request }) => {
  const seeded = await seedStore(request, { orders: true });
  const app = new AppPage(page);
  await app.goto();
  await app.navigateTo('delivery');

  await app.unlockDelivery('000000');
  await expect(page.locator('#delivery-pin-form')).toContainText('Wrong PIN. Please try again.');
  await app.unlockDelivery();

  const list = page.locator('#delivery-list');
  await expect(list.locator('.cod-summary-banner')).toContainText('₹595');
  await expect(page.locator('#delivery-count')).toHaveText('1');
  const card = page.locator(`[data-delivery-order-id="${seeded.orders[1].order_code}"]`);
  await expect(card).toContainText('Ravi Kumar');
  await expect(card).toContainText('Collect Cash: ₹595');

  await card.locator('[data-deliver-id]').click();
  await expect(page.locator('#delivery-count')).toHaveText('0');
  await expect(list.locator('.cod-summary-banner')).toContainText('₹0');
  const saved = (await db(request)).orders.find((o) => o.id === seeded.orders[1].id);
  expect(saved).toMatchObject({ status: 'delivered', payment_status: 'paid' });

  await list.locator('[data-delivery-filter="delivered"]').click();
  await expect(card).toContainText('Delivered');
});

test('Connected screens fit a 360px phone without sideways scrolling', async ({ page, request }) => {
  const seeded = await seedStore(request, { orders: true });
  await page.setViewportSize({ width: 360, height: 740 });
  const app = new AppPage(page);
  const noOverflow = async (label) => {
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, label).toBeLessThanOrEqual(360);
  };

  await app.gotoSignedIn(seeded.retailer);
  await page.locator('[data-account-action="browse"]').click();
  await expect(app.productCards).toHaveCount(6);
  await noOverflow('shop');

  await app.clickAddOnProduct(0);
  await app.openCartBtn.click();
  await expect(page.locator('#checkout-form')).toBeVisible();
  await noOverflow('checkout');
  await app.closeModal();

  await page.locator('#bnav-order-again').click();
  await expect(app.orderCards).toHaveCount(2);
  await noOverflow('orders');

  await page.locator('#settings-btn').click();
  await expect(page.locator('#profile-form')).toBeVisible();
  await noOverflow('profile');

  await page.evaluate(() => window.App.switchView('admin'));
  await app.unlockAdmin();
  await expect(page.locator(`[data-admin-order-id="${seeded.orders[0].order_code}"]`)).toBeVisible();
  await noOverflow('admin orders');
  await app.clickAdminTab('products');
  await noOverflow('admin products');

  await page.evaluate(() => window.App.switchView('delivery'));
  await app.unlockDelivery();
  await expect(page.locator('.cod-summary-banner')).toBeVisible();
  await noOverflow('delivery');
});

test('Cart bar stays on customer screens, and logging out empties the cart for the next person', async ({ page, request }) => {
  await seedStore(request);
  const ravi = await signupRetailer(request, { name: 'Ravi Kumar', phone: '9848012345' });
  const app = await openShopAs(page, ravi);

  await app.clickAddOnProduct(0);
  await expect(app.cartBar).toBeVisible();
  await app.navigateTo('admin');
  await expect(app.cartBar).toBeHidden();
  await app.navigateTo('shop');
  await expect(app.cartBar).toBeVisible();

  // Kept across a reload…
  await page.reload();
  await page.locator('[data-account-action="browse"]').click();
  await expect(app.cartBarItems).toHaveText('1 item');

  // …but not after logging out
  await page.locator('#settings-btn').click();
  await page.locator('#profile-logout-btn').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('organic_cart') || '[]'))).toEqual([]);
});
