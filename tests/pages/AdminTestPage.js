class AdminTestPage {
  constructor(page, baseUrl = process.env.DEMO_BASE_URL || 'http://localhost:3000') {
    this.page = page;
    this.baseUrl = baseUrl;

    // Header
    this.langToggle = page.getByRole('button', { name: /EN \| తెలుగు|తెలుగు \| EN/ });

    // Owner login modal
    this.authDialog = page.getByRole('dialog', { name: /Welcome to Sri Sai Lakshmi Organic Store/i });
    this.ownerSignInSwitch = this.authDialog.getByRole('button', { name: /Sign in with username/i });
    this.ownerUsernameInput = this.authDialog.getByRole('textbox', { name: 'Username' });
    this.ownerPasswordInput = this.authDialog.getByRole('textbox', { name: 'Password' });
    this.ownerSubmitBtn = this.authDialog.getByRole('button', { name: 'Log In', exact: true });
    this.authError = page.locator('#auth-error');

    // Seller / Admin Panel
    this.adminHeading = page.getByRole('heading', { name: /Seller \/ Admin Panel/i });
    this.mainOwnerBtn = page.getByRole('button', { name: /Main Owner/i });
    this.refreshBtn = page.getByRole('button', { name: /Try again|Refresh/i }).first();
    this.lockBtn = page.getByRole('button', { name: /Lock/i });

    // Bottom Seller navigation
    this.sellerNav = page.getByRole('navigation', { name: 'Seller navigation' });
    this.bnavOrders = this.sellerNav.getByRole('button', { name: /Orders/i });
    this.bnavProducts = this.sellerNav.getByRole('button', { name: /Products/i });
    this.bnavAreas = this.sellerNav.getByRole('button', { name: /Areas/i });

    // Main Owner Dashboard
    this.ownerDashHeading = page.getByRole('heading', { name: /Main Owner Dashboard/i });
    this.ownerHomeBtn = page.getByRole('button', { name: /🏠 Home/i });
    this.ownerRefreshBtn = page.getByRole('button', { name: 'Refresh', exact: true });
    this.ownerUsersTab = page.getByRole('button', { name: 'Users', exact: true });
    this.ownerRevenueTab = page.getByRole('button', { name: /Revenue/i });
    this.ownerResetsTab = page.getByRole('button', { name: /Reset Requests/i });
    this.ownerAccountTab = page.getByRole('button', { name: 'Account', exact: true });
  }

  async openOwnerLoginModal() {
    await this.page.goto(`${this.baseUrl}/demo/welcome`);
    await this.page.getByRole('button', { name: /Log in for price/i }).first().click();
    await this.authDialog.waitFor({ state: 'visible' });
    await this.ownerSignInSwitch.click();
  }

  async submitOwnerLogin(username, password) {
    await this.ownerUsernameInput.fill(username);
    await this.ownerPasswordInput.fill(password);
    await this.ownerSubmitBtn.click();
  }

  async signInViaDemoOwner() {
    await this.page.goto(`${this.baseUrl}/demo/owner`);
    await this.adminHeading.waitFor({ state: 'visible' });
  }
}

module.exports = { AdminTestPage };
