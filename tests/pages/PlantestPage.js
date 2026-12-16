class PlantestPage {
  constructor(page, baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3100') {
    this.page = page;
    this.baseUrl = baseUrl;

    // Header & navigation
    this.langToggle = page.getByRole('button', { name: 'EN | తెలుగు' });
    this.bnavHome = page.locator('#bnav-home');
    this.bnavOrderAgain = page.locator('#bnav-order-again');

    // Auth modal
    this.authDialog = page.getByRole('dialog', { name: /Welcome to Sri Sai Lakshmi Organic Store/i });
    this.signUpTab = this.authDialog.getByRole('tab', { name: 'Sign Up' });
    this.authError = page.locator('#auth-error');
    this.signUpName = this.authDialog.getByRole('textbox', { name: 'Full Name' });
    this.signUpPhone = this.authDialog.getByRole('textbox', { name: 'Phone Number' });
    this.signUpPassword = this.authDialog.getByRole('textbox', { name: 'Password', exact: true });
    this.signUpConfirm = this.authDialog.getByRole('textbox', { name: 'Confirm password' });
    this.createAccountBtn = this.authDialog.getByRole('button', { name: 'Create Account' });

    // Storefront
    this.searchBox = page.getByRole('searchbox');
    this.sortSelect = page.getByRole('combobox', { name: /Sort products/i });
    this.cartBar = page.locator('#cart-bar');
    this.cartBarTotal = page.locator('#cart-bar-total');
    this.viewCartBtn = page.getByRole('button', { name: /View Cart|కార్ట్/ });

    // Checkout dialog
    this.checkoutDialog = page.getByRole('dialog', { name: /Your Cart & Checkout|కార్ట్/i });
    this.areaSelect = this.checkoutDialog.getByRole('combobox').nth(0);
    this.addressInput = this.checkoutDialog.getByRole('textbox', { name: /House No\./i });
    this.placeOrderBtn = this.checkoutDialog.getByRole('button', { name: /Place Order|ఆర్డర్ చేయండి/i });
    this.ordersHeading = page.getByRole('heading', { name: /My Orders & Tracking/i });
  }

  async openDemoWelcome() {
    await this.page.goto(`${this.baseUrl}/#shop`);
    await this.page.getByText('Foxtail Millet').first().waitFor({ state: 'visible' });
  }

  async openSignUpForm() {
    await this.page.getByRole('button', { name: /Log in for price/i }).first().click();
    await this.authDialog.waitFor({ state: 'visible' });
    await this.signUpTab.click();
  }

  async fillAndSubmitSignUp({ name, phone, password, confirmPassword }) {
    await this.signUpName.fill(name);
    await this.signUpPhone.fill(phone);
    await this.signUpPassword.fill(password);
    await this.signUpConfirm.fill(confirmPassword);
    await this.createAccountBtn.click();
  }

  productCard(name) {
    return this.page.locator('article').filter({ hasText: name }).first();
  }

  async addProduct(name, variant) {
    const card = this.productCard(name);
    if (variant) {
      await card.getByRole('button', { name: variant, exact: true }).click();
    }
    await card.getByRole('button', { name: /\+ Add/i }).click();
  }

  async openCart() {
    await this.viewCartBtn.click();
    await this.checkoutDialog.waitFor({ state: 'visible' });
  }

  async placeCodOrder({ area, address }) {
    await this.areaSelect.selectOption({ label: area });
    await this.addressInput.fill(address);
    await this.placeOrderBtn.click();
  }
}

module.exports = { PlantestPage };
