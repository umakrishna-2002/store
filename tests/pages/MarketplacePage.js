/**
 * Page object for the Phase 1 marketplace flows (welcome, sign up / sign in,
 * account screens, Main Owner dashboard). Runs against the test server
 * (tests/support/test-server.js) started by playwright.config.js.
 */
class MarketplacePage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    this.baseUrl = process.env.TEST_BASE_URL;

    // Welcome
    this.welcome = page.locator('#welcome-screen');
    this.welcomeShopName = page.locator('#welcome-shop-name');
    this.welcomeSlogan = page.locator('#welcome-slogan');
    this.welcomeSignUp = page.locator('#welcome-signup-btn');
    this.welcomeSignIn = page.locator('#welcome-signin-btn');

    // Auth sheet
    this.authModal = page.locator('#auth-modal');
    this.authError = page.locator('#auth-error');
    this.signupForm = page.locator('#signup-form');
    this.loginForm = page.locator('#login-form');
    this.ownerForm = page.locator('#owner-login-form');
    this.forgotForm = page.locator('#forgot-form');
    this.resetForm = page.locator('#reset-form');
    this.forgotSuccess = page.locator('#forgot-success');

    // Account screens
    this.retailerHome = page.locator('#view-retailer-home');
    this.sellerHome = page.locator('#view-seller-home');
    this.statusView = page.locator('#view-account-status');
    this.statusCard = page.locator('#account-status-card');
    this.ownerView = page.locator('#view-owner');
    this.ownerBanner = page.locator('#owner-password-banner');
    this.toast = page.locator('#toast');
  }

  url(path = '/') {
    return `${this.baseUrl}${path}`;
  }

  async goto() {
    await this.page.goto(this.url('/'));
  }

  async openSignUp() {
    await this.welcomeSignUp.click();
  }

  async openSignIn() {
    await this.welcomeSignIn.click();
  }

  async fillSignup({ name = '', phone = '', email = '', password = '', confirm = password, role = '' }) {
    await this.page.fill('#signup-name', name);
    await this.page.fill('#signup-phone', phone);
    await this.page.fill('#signup-email', email);
    await this.page.fill('#signup-password', password);
    await this.page.fill('#signup-confirm', confirm);
    // Retailer is preselected; only change it when a test asks for a role.
    if (role) await this.page.selectOption('#signup-role', role);
  }

  async submitSignup() {
    await this.signupForm.locator('button[type="submit"]').click();
  }

  async signUp(data) {
    await this.goto();
    await this.openSignUp();
    await this.fillSignup(data);
    await this.submitSignup();
  }

  async signIn(phone, password) {
    await this.goto();
    await this.openSignIn();
    await this.page.fill('#login-phone', phone);
    await this.page.fill('#login-password', password);
    await this.loginForm.locator('button[type="submit"]').click();
  }

  async ownerSignIn(username, password) {
    await this.goto();
    await this.openSignIn();
    await this.page.locator('#owner-login-link').click();
    await this.page.fill('#owner-username', username);
    await this.page.fill('#owner-password', password);
    await this.ownerForm.locator('button[type="submit"]').click();
  }

  async logout() {
    await this.page.locator('.view.active [data-account-action="logout"]').first().click();
  }

  ownerTab(name) {
    return this.page.locator(`[data-owner-tab="${name}"]`);
  }

  applicationCard(name) {
    return this.page.locator('#owner-applications-panel .application-card', { hasText: name });
  }

  resetCard(name) {
    return this.page.locator('#owner-resets-panel .reset-card', { hasText: name });
  }

  /** Session stored by the app after sign-in (to call the API as that user). */
  async accessToken() {
    return this.page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('organic_auth_session') || 'null');
      return s ? s.access_token : null;
    });
  }
}

module.exports = { MarketplacePage };
