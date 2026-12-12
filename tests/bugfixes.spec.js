const { test, expect } = require('@playwright/test');
const { AppPage } = require('./pages/AppPage');
const { seedStore } = require('./support/store-seed');

let seeded;
test.beforeEach(async ({ request }) => {
  seeded = await seedStore(request, { orders: true });
});

test.describe('Regression: bug fixes (code review Dec 2026)', () => {
  test('Product names containing HTML are shown as text, never executed', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    const evilName = '<img src=x onerror="window.__xss=1">Evil Dal';
    await app.navigateTo('admin');
    await app.unlockAdmin();
    await app.clickAdminTab('products');
    await page.locator('#toggle-add-product-btn').click();
    const form = page.locator('#admin-add-product-form');
    await form.locator('[name="name_en"]').fill(evilName);
    await form.locator('[name="category"]').fill('pulses');
    await form.locator('[name="price"]').fill('99');
    await form.locator('button[type="submit"]').click();

    await expect(page.locator('#admin-products-panel')).toContainText(evilName);
    await app.navigateTo('shop');
    await expect(page.locator('#product-grid')).toContainText(evilName);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#admin-products-panel img[src="x"]')).toHaveCount(0);
  });

  test('Cart quantity cannot exceed available stock', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    // Product #2, 5kg pack has 5 in stock in the sample catalog
    const card = app.productCards.nth(1);
    await card.locator('.variant-btn[data-weight="5kg"]').click();
    await card.locator('[data-action="add"]').click();
    for (let i = 0; i < 8; i++) {
      await card.locator('[data-action="inc"]').click();
    }
    await expect(card.locator('.qty-stepper span')).toHaveText('5');
  });

  test('Seller "Mark Packed" uses the DB status "confirmed" and shows as Packed', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    await app.navigateTo('admin');
    await app.unlockAdmin();
    const code = seeded.orders[0].order_code;
    const orderCard = page.locator(`[data-admin-order-id="${code}"]`);
    await orderCard.locator('[data-order-action="confirmed"]').click();
    await expect(page.locator(`[data-admin-order-id="${code}"] .status-chip`).first()).toHaveText('Packed');
  });
});
