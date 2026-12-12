
class AppPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    // The shared test server (real /api handlers + in-memory database), seeded by tests/support/store-seed.js
    this.appUrl = `${process.env.TEST_BASE_URL}/index.html`;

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

  /** Open the app already signed in (session from a sign-up / log-in API response). */
  async gotoSignedIn(authData) {
    await this.page.addInitScript((data) => {
      try {
        localStorage.setItem('organic_auth_session', JSON.stringify(data.session));
        localStorage.setItem('organic_auth_user', JSON.stringify(data.user));
      } catch (_) {
        // ignore storage errors
      }
    }, { session: authData.session, user: authData.user });
    await this.goto();
  }

  async unlockAdmin(pin = process.env.TEST_ADMIN_PIN) {
    const form = this.page.locator('#admin-pin-form');
    await form.locator('[name="pin"]').fill(pin);
    await form.locator('button[type="submit"]').click();
  }

  async unlockDelivery(pin = process.env.TEST_DELIVERY_PIN) {
    const form = this.page.locator('#delivery-pin-form');
    await form.locator('[name="pin"]').fill(pin);
    await form.locator('button[type="submit"]').click();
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
