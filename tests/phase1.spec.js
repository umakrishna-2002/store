const { test, expect } = require('@playwright/test');
const { AppPage } = require('./pages/AppPage');
const { seedStore } = require('./support/store-seed');

// The storefront reads its catalogue from /api: every test starts from the sample catalogue.
test.beforeEach(async ({ request }) => {
  await seedStore(request);
});

test.describe('Phase 1: Organic Store UI & Navigation (POM)', () => {
  test('1. Language toggle switches UI and product names between EN and Telugu', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    await expect(app.brandTitle).toHaveText('Sri Sai Lakshmi Organic Store');
    await expect(app.productCards.first().locator('.product-name')).toHaveText('Foxtail Millet');

    // Switch to Telugu
    await app.toggleLanguage();
    await expect(app.brandTitle).toHaveText('శ్రీ సాయి లక్ష్మి ఆర్గానిక్ స్టోర్');
    await expect(app.productCards.first().locator('.product-name')).toHaveText('కొర్రలు');

    // Switch back to English
    await app.toggleLanguage();
    await expect(app.brandTitle).toHaveText('Sri Sai Lakshmi Organic Store');
    await expect(app.productCards.first().locator('.product-name')).toHaveText('Foxtail Millet');
  });

  test('2. Shop renders 6 products (2 per row), weight updates rate, and ADD shows cart bar', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    await expect(app.productCards).toHaveCount(6);
    await expect(app.cartBar).toBeHidden();

    // Select 1kg on Foxtail Millet (index 0) -> price should become ₹120
    await app.selectProductWeight(0, '1kg');
    await expect(app.productCards.first().locator('.price-tag')).toHaveText('₹120');

    // Click + Add -> stepper appears and bottom cart bar shows 1 item & ₹160 (₹120 + ₹40 delivery)
    await app.clickAddOnProduct(0);
    await expect(app.productCards.first().locator('.qty-stepper span')).toHaveText('1');
    await expect(app.cartBar).toBeVisible();
    await expect(app.cartBarItems).toHaveText('1 item');
    await expect(app.cartBarTotal).toHaveText('₹160');
  });

  test('3. Clicking a product opens Product Detail modal with description', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    await app.openProductDetail(0);
    await expect(app.modal).toBeVisible();
    await expect(app.modalTitle).toHaveText('Foxtail Millet');
    await expect(app.modal).toContainText('Unpolished, farm-fresh organic foxtail millet');

    await app.closeModal();
    await expect(app.modal).toBeHidden();
  });

  test('4. Menu button opens sidebar and navigates to Orders (+ Home), Seller/Admin, and Delivery', async ({ page }) => {
    const app = new AppPage(page);
    await app.goto();

    // Open sidebar
    await app.openSidebar();
    await expect(app.sidebar).toHaveClass(/open/);
    await app.closeSidebarBtn.click();
    await expect(app.sidebar).not.toHaveClass(/open/);

    // Navigate to My Orders / Track (guests are asked to log in) and test Home button
    await app.navigateTo('orders');
    await expect(app.viewLocator('orders')).toHaveClass(/active/);
    await expect(page.locator('#orders-list')).toContainText('Log in to see and track your orders.');

    await app.homeFromOrdersBtn.click();
    await expect(app.viewLocator('shop')).toHaveClass(/active/);

    // Navigate to Seller / Admin and test its 3 tabs
    await app.navigateTo('admin');
    await expect(app.viewLocator('admin')).toHaveClass(/active/);
    await app.unlockAdmin();
    await app.clickAdminTab('products');
    await expect(app.adminPanelLocator('products')).toHaveClass(/active/);
    await app.clickAdminTab('areas');
    await expect(app.adminPanelLocator('areas')).toHaveClass(/active/);

    // Navigate to Delivery View
    await app.navigateTo('delivery');
    await expect(app.viewLocator('delivery')).toHaveClass(/active/);
  });
});
