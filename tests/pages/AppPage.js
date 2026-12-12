const path = require('path');
const { pathToFileURL } = require('url');

class AppPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    this.appUrl = pathToFileURL(path.resolve(__dirname, '../../public/index.html')).href;

    // Header & Sidebar locators
    this.menuBtn = page.locator('#menu-btn');
    this.closeSidebarBtn = page.locator('#close-sidebar-btn');
    this.sidebar = page.locator('#sidebar');
    this.brandTitle = page.locator('.brand-title');
    this.langToggleBtn = page.locator('#lang-toggle');

    // Shop locators
    this.productGrid = page.locator('#product-grid');
    this.productCards = page.locator('#product-grid .product-card');
    this.cartBar = page.locator('#cart-bar');
    this.cartBarItems = page.locator('#cart-bar-items');
    this.cartBarTotal = page.locator('#cart-bar-total');
    this.openCartBtn = page.locator('#open-cart-btn');

    // Modal locators
    this.modal = page.locator('#checkout-modal');
    this.modalTitle = page.locator('#checkout-modal-title');
    this.closeModalBtn = page.locator('#close-cart-btn');

    // Orders view locators
    this.homeFromOrdersBtn = page.locator('#view-orders [data-go-view="shop"]');
    this.orderCards = page.locator('#orders-list .card');
  }

  async goto() {
    // Phase 1 marketplace: guests first see the welcome world. These legacy store
    // tests exercise the shop itself, so mark the welcome screen as already seen.
    if (!this.welcomeSkipped) {
      await this.page.addInitScript(() => {
        try {
          sessionStorage.setItem('organic_welcome_dismissed', '1');
        } catch (_) {
          // ignore storage errors
        }
      });
      this.welcomeSkipped = true;
    }
    await this.page.goto(this.appUrl);
  }

  async toggleLanguage() {
    await this.langToggleBtn.click();
  }

  async openSidebar() {
    await this.menuBtn.click();
  }

  async navigateTo(viewName) {
    // "My Orders / Track" lives in the customer bottom nav ("Order Again"), not the sidebar
    if (viewName === 'orders') {
      await this.page.locator('#bnav-order-again').click();
      return;
    }
    await this.openSidebar();
    await this.page.locator(`.nav-item[data-view="${viewName}"]`).click();
  }

  viewLocator(viewName) {
    return this.page.locator(`#view-${viewName}`);
  }

  async selectProductWeight(cardIndex, weight) {
    const card = this.productCards.nth(cardIndex);
    await card.locator(`.variant-btn[data-weight="${weight}"]`).click();
  }

  async clickAddOnProduct(cardIndex) {
    const card = this.productCards.nth(cardIndex);
    await card.locator('[data-action="add"]').click();
  }

  async openProductDetail(cardIndex) {
    const card = this.productCards.nth(cardIndex);
    await card.locator('.product-name').click();
  }

  async closeModal() {
    await this.closeModalBtn.click();
  }

  async clickAdminTab(tabName) {
    await this.page.locator(`.tab-btn[data-admin-tab="${tabName}"]`).click();
  }

  adminPanelLocator(tabName) {
    return this.page.locator(`#admin-${tabName}-panel`);
  }
}

module.exports = { AppPage };
