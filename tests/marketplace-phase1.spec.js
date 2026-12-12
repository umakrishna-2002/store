const { test, expect } = require('@playwright/test');
const { MarketplacePage } = require('./pages/MarketplacePage');

/**
 * Sri Sai Lakshmi Organic Store — Phase 1 acceptance scenarios 01–18
 * (Organic_Food_Marketplace_Phase_1_Project_Specification.pdf, section 9).
 *
 * Runs against tests/support/test-server.js: the real /api handlers with an
 * in-memory fake of Supabase. Tests run one at a time because they share it.
 */
test.describe.configure({ mode: 'serial' });

const BASE = () => process.env.TEST_BASE_URL;
const OWNER_USER = 'owner_owner';
const OWNER_PASS = () => process.env.OWNER_BOOTSTRAP_PASSWORD;
const GOOD_PASSWORD = 'Harvest2026';

const SLOGANS = [
  'Start Fresh, Live Healthy',
  'Love Nature, Eat Better',
  'Grow Healthy, Live Happy',
  'Fresh Food, Fresh Life',
  'Choose Green, Stay Healthy',
  'Eat Natural, Feel Wonderful',
  'Good Food, Good Health',
  'Pure Nature, Pure Living',
  'Harvest Goodness, Live Better',
  'Eat Organic, Stay Energetic',
  'Nature Feeds, Health Leads',
  'End Fresh, Begin Healthy'
];

async function api(request, path, { method = 'POST', data, token } = {}) {
  const res = await request.fetch(`${BASE()}${path}`, {
    method,
    data,
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  let body = {};
  try {
    body = await res.json();
  } catch (_) {
    body = {};
  }
  return { status: res.status(), body };
}

async function apiSignup(request, { name, phone, role, email = '', password = GOOD_PASSWORD }) {
  return api(request, '/api/auth', {
    data: { action: 'signup', name, phone, email, password, confirm_password: password, role }
  });
}

async function apiLogin(request, phone, password = GOOD_PASSWORD) {
  return api(request, '/api/auth', { data: { action: 'login', phone, password } });
}

async function apiOwnerToken(request) {
  const res = await api(request, '/api/auth', {
    data: { action: 'owner_login', username: OWNER_USER, password: OWNER_PASS() }
  });
  expect(res.status).toBe(200);
  return res.body.session.access_token;
}

async function serverState(request) {
  const res = await request.get(`${BASE()}/__test__/state`);
  return res.json();
}

test.beforeEach(async ({ request }) => {
  await request.post(`${BASE()}/__test__/reset`);
});

test.describe('Sri Sai Lakshmi Organic Store Phase 1 — Welcome, Sign Up, Sign In & Approvals', () => {
  test('01. Visitor sees the shop name and the current month slogan', async ({ page }) => {
    const app = new MarketplacePage(page);
    await app.goto();

    await expect(app.welcome).toBeVisible();
    await expect(app.welcomeShopName).toHaveText('Sri Sai Lakshmi Organic Store');
    const expected = SLOGANS[new Date().getMonth()];
    await expect(app.welcomeSlogan).toHaveText(expected);
    await expect(app.welcomeSignUp).toBeVisible();
    await expect(app.welcomeSignIn).toBeVisible();

    await app.openSignUp();
    await expect(page.locator('#auth-modal-title')).toHaveText('Welcome to Sri Sai Lakshmi Organic Store');
    await page.locator('#close-auth-btn').click();

    // Telugu toggle on the welcome screen
    await page.locator('#welcome-lang-toggle').click();
    await expect(app.welcomeSignIn).toHaveText('లాగిన్');
    await app.openSignIn();
    await expect(page.locator('#auth-modal-title')).toHaveText('Sri Sai Lakshmi Organic Storeకు స్వాగతం');
  });

  test('02. Slogan follows the calendar month for all 12 months (no manual update)', async ({ page }) => {
    const app = new MarketplacePage(page);
    for (let month = 0; month < 12; month += 1) {
      await page.clock.setFixedTime(new Date(2027, month, 15, 10, 0, 0));
      await app.goto();
      await expect(app.welcomeSlogan).toHaveText(SLOGANS[month]);
      expect(SLOGANS[month].replace(/,/g, '').split(/\s+/).length).toBeLessThanOrEqual(5);
    }
  });

  test('03. Sign up rejects missing mandatory fields and invalid phone numbers', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.goto();
    await app.openSignUp();

    await app.submitSignup();
    await expect(app.authError).toHaveText('Full name is required.');

    await app.fillSignup({ name: 'Asha', phone: '12345', password: GOOD_PASSWORD, role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Please enter a valid 10-digit phone number.');

    await app.fillSignup({ name: 'Asha', phone: '1234567890', password: GOOD_PASSWORD, role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Please enter a valid 10-digit phone number.');

    await app.fillSignup({ name: 'Asha', phone: '9848011111', password: '', role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Password must be at least 8 characters.');

    await app.fillSignup({ name: 'Asha', phone: '9848011111', password: 'onlyletters', role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Password must include at least one letter and one number.');

    // Retailer is the default account type; there is no empty choice to submit.
    await expect(page.locator('#signup-role')).toHaveValue('retailer');
    await expect(page.locator('#signup-role option')).toHaveCount(2);

    // The server enforces the same rules (never trust the browser)
    const missingName = await apiSignup(request, { name: '   ', phone: '9848011111', role: 'retailer' });
    expect(missingName.status).toBe(400);
    const badPhone = await apiSignup(request, { name: 'Asha', phone: '5848011111', role: 'retailer' });
    expect(badPhone.status).toBe(400);
    const ownerRole = await apiSignup(request, { name: 'Asha', phone: '9848011111', role: 'owner' });
    expect(ownerRole.status).toBe(400);
    const noRole = await apiSignup(request, { name: 'Asha', phone: '9848011111', role: '' });
    expect(noRole.status).toBe(400);
    expect(noRole.body.error).toBe('Please choose Retailer or Shop Owner.');
    const state = await serverState(request);
    expect(state.tables.users).toHaveLength(0);
  });

  test('04. Email is optional, but validated when entered', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.goto();
    await app.openSignUp();
    await app.fillSignup({ name: 'Bala', phone: '9848022222', email: 'bala@', password: GOOD_PASSWORD, role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Please enter a valid email address or leave it empty.');

    const badEmail = await apiSignup(request, { name: 'Bala', phone: '9848022222', role: 'retailer', email: 'not-an-email' });
    expect(badEmail.status).toBe(400);

    // Without email → account created
    await app.fillSignup({ name: 'Bala', phone: '9848022222', email: '', password: GOOD_PASSWORD, role: 'retailer' });
    await app.submitSignup();
    await expect(app.retailerHome).toHaveClass(/active/);

    // With a valid email → stored (lower-cased)
    const withEmail = await apiSignup(request, { name: 'Chitra', phone: '9848022223', role: 'retailer', email: 'Chitra@Example.com' });
    expect(withEmail.status).toBe(201);
    const state = await serverState(request);
    const byPhone = Object.fromEntries(state.tables.users.map((u) => [u.phone, u]));
    expect(byPhone['9848022222'].email).toBeNull();
    expect(byPhone['9848022223'].email).toBe('chitra@example.com');
  });

  test('05. Passwords must match and are never stored in the profile table', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.goto();
    await app.openSignUp();
    await app.fillSignup({ name: 'Dev', phone: '9848033333', password: GOOD_PASSWORD, confirm: 'Harvest2027', role: 'retailer' });
    await app.submitSignup();
    await expect(app.authError).toHaveText('Passwords do not match.');

    const mismatch = await api(request, '/api/auth', {
      data: { action: 'signup', name: 'Dev', phone: '9848033333', password: GOOD_PASSWORD, confirm_password: 'x', role: 'retailer' }
    });
    expect(mismatch.status).toBe(400);

    const ok = await apiSignup(request, { name: 'Dev', phone: '9848033333', role: 'retailer' });
    expect(ok.status).toBe(201);
    // Neither the API response nor public.users carries the password or any hash
    expect(JSON.stringify(ok.body)).not.toContain(GOOD_PASSWORD);
    const state = await serverState(request);
    const row = state.tables.users.find((u) => u.phone === '9848033333');
    expect(JSON.stringify(row)).not.toContain(GOOD_PASSWORD);
    expect(Object.keys(row).filter((k) => /password_hash|^password$|confirm/.test(k))).toEqual([]);
  });

  test('06. Duplicate phone number registration is rejected', async ({ page, request }) => {
    const first = await apiSignup(request, { name: 'Esha', phone: '9848044444', role: 'retailer' });
    expect(first.status).toBe(201);

    const app = new MarketplacePage(page);
    await app.signUp({ name: 'Esha Again', phone: '+91 98480 44444', password: GOOD_PASSWORD, role: 'shop_owner' });
    await expect(app.authError).toHaveText('An account with this phone number already exists. Please sign in.');
    const state = await serverState(request);
    expect(state.tables.users).toHaveLength(1);
    expect(state.tables.shop_owner_applications).toHaveLength(0);
  });

  test('07. Retailer sign up creates an ACTIVE retailer and opens Retailer home', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.signUp({ name: 'Farah Retail', phone: '9848055555', email: 'farah@shop.in', password: GOOD_PASSWORD, role: 'retailer' });

    await expect(app.welcome).toBeHidden();
    await expect(app.retailerHome).toHaveClass(/active/);
    await expect(app.retailerHome).toContainText('Welcome, Farah Retail');
    await expect(app.retailerHome).toContainText('Your retailer account is active.');
    await expect(app.retailerHome.locator('.status-chip').first()).toHaveText('Active');

    const state = await serverState(request);
    const user = state.tables.users.find((u) => u.phone === '9848055555');
    expect(user.role).toBe('retailer');
    expect(user.account_status).toBe('active');
  });

  test('08. Shop Owner sign up creates a PENDING account and shows the submitted confirmation', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.signUp({ name: 'Gopal Stores', phone: '9848066666', password: GOOD_PASSWORD, role: 'shop_owner' });

    await expect(app.statusView).toHaveClass(/active/);
    await expect(app.statusCard).toHaveAttribute('data-status', 'pending');
    await expect(app.statusView).toContainText('Application submitted');
    await expect(app.statusView.locator('.status-chip')).toHaveText('Pending');
    await expect(app.sellerHome).not.toHaveClass(/active/);

    const state = await serverState(request);
    const user = state.tables.users.find((u) => u.phone === '9848066666');
    expect(user.role).toBe('shop_owner');
    expect(user.account_status).toBe('pending');
    expect(state.tables.shop_owner_applications).toHaveLength(1);
    expect(state.tables.shop_owner_applications[0]).toMatchObject({ user_id: user.id, status: 'pending' });
  });

  test('09. Pending Shop Owner cannot reach seller pages or APIs', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.signUp({ name: 'Hari Pending', phone: '9848077777', password: GOOD_PASSWORD, role: 'shop_owner' });
    await expect(app.statusView).toHaveClass(/active/);
    const token = await app.accessToken();

    // Seller API refused on the server
    const seller = await api(request, '/api/account/seller', { method: 'GET', token });
    expect(seller.status).toBe(403);
    expect(seller.body.route).toBe('pending');
    // Shopping APIs refused too
    const profile = await api(request, '/api/profile', { method: 'GET', token });
    expect(profile.status).toBe(403);

    // Even forcing the seller screen in the browser sends the user back to the pending page
    await page.evaluate(() => window.App.switchView('seller-home'));
    await expect(app.statusView).toHaveClass(/active/);

    // Reload: still pending
    await page.reload();
    await expect(app.statusView).toHaveClass(/active/);
    await expect(app.statusView).toContainText('Pending approval');
  });

  test('10. Main Owner signs in with the configured development bootstrap credentials', async ({ page, request }) => {
    const app = new MarketplacePage(page);
    await app.ownerSignIn(OWNER_USER, 'wrong-password-1');
    await expect(app.authError).toHaveText('Invalid username or password.');

    await page.fill('#owner-password', OWNER_PASS());
    await app.ownerForm.locator('button[type="submit"]').click();
    await expect(app.ownerView).toHaveClass(/active/);
    await expect(app.ownerView).toContainText('Main Owner Dashboard');
    // Temporary password must be changed before going live
    await expect(app.ownerBanner).toContainText('Temporary setup password in use');

    const state = await serverState(request);
    const owner = state.tables.users.find((u) => u.role === 'owner');
    expect(owner).toMatchObject({ username: 'owner_owner', phone: null, must_change_password: true });
    expect(JSON.stringify(state)).not.toContain(OWNER_PASS());

    // Owner cannot be reached through the phone sign-in, and public signup can't create one
    const asPhone = await apiSignup(request, { name: 'X', phone: '9848000001', role: 'owner' });
    expect(asPhone.status).toBe(400);

    // Changing the password clears the warning; the bootstrap password stops working
    await app.ownerTab('account').click();
    const form = page.locator('#owner-account-panel .js-change-password-form');
    await form.locator('[name="current_password"]').fill(OWNER_PASS());
    await form.locator('[name="new_password"]').fill('NewOwnerPass99');
    await form.locator('[name="confirm_password"]').fill('NewOwnerPass99');
    await form.locator('button[type="submit"]').click();
    await expect(app.toast).toHaveText('Password changed.');
    await expect(app.ownerBanner).toBeHidden();

    const oldLogin = await api(request, '/api/auth', {
      data: { action: 'owner_login', username: OWNER_USER, password: OWNER_PASS() }
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await api(request, '/api/auth', {
      data: { action: 'owner_login', username: OWNER_USER, password: 'NewOwnerPass99' }
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.user.must_change_password).toBe(false);
  });

  test('11. Main Owner views pending applications and approves / rejects them', async ({ page, request }) => {
    await apiSignup(request, { name: 'Indu Organics', phone: '9848088881', role: 'shop_owner', email: 'indu@shop.in' });
    await apiSignup(request, { name: 'Jaya Traders', phone: '9848088882', role: 'shop_owner' });
    await apiSignup(request, { name: 'Kiran Retail', phone: '9848088883', role: 'retailer' });

    const app = new MarketplacePage(page);
    await app.ownerSignIn(OWNER_USER, OWNER_PASS());
    await expect(app.ownerView).toHaveClass(/active/);
    await expect(page.locator('#owner-kpi-pending')).toHaveText('2');

    const indu = app.applicationCard('Indu Organics');
    await expect(indu).toContainText('+91 9848088881');
    await expect(indu).toContainText('indu@shop.in');
    await expect(indu).toContainText('Submitted');
    await expect(indu.locator('.status-chip')).toHaveText('Pending');
    await expect(app.applicationCard('Kiran Retail')).toHaveCount(0); // retailers never need approval

    await indu.locator('[data-app-action="approve"]').click();
    await expect(app.toast).toHaveText('Shop Owner approved.');
    await expect(app.applicationCard('Indu Organics')).toHaveCount(0);

    const jaya = app.applicationCard('Jaya Traders');
    await jaya.locator('[data-app-action="reject"]').click();
    await jaya.locator('.js-reject-reason').fill('Could not verify GST number');
    await jaya.locator('[data-app-action="confirm-reject"]').click();
    await expect(app.toast).toHaveText('Application rejected.');
    await expect(page.locator('#owner-kpi-pending')).toHaveText('0');

    await page.selectOption('#owner-app-filter', 'all');
    await expect(app.applicationCard('Indu Organics').locator('.status-chip')).toHaveText('Approved');
    await expect(app.applicationCard('Jaya Traders')).toContainText('Could not verify GST number');
    await expect(app.applicationCard('Jaya Traders')).toContainText('Main Owner'); // reviewer recorded

    const state = await serverState(request);
    const owner = state.tables.users.find((u) => u.role === 'owner');
    for (const app of state.tables.shop_owner_applications) {
      expect(app.reviewed_by).toBe(owner.id);
      expect(app.reviewed_at).toBeTruthy();
    }
    expect(state.tables.admin_audit_log.map((a) => a.action)).toEqual(
      expect.arrayContaining(['shop_owner_approved', 'shop_owner_rejected'])
    );

    // Users tab shows basic details
    await app.ownerTab('users').click();
    await expect(page.locator('#owner-users-panel .user-card')).toHaveCount(4);
    await expect(page.locator('#owner-users-panel')).toContainText('Kiran Retail');
  });

  test('12. Approved Shop Owner signs in and reaches Shop Owner home', async ({ page, request }) => {
    await apiSignup(request, { name: 'Lakshmi Farms', phone: '9848099991', role: 'shop_owner' });
    const ownerToken = await apiOwnerToken(request);
    const apps = await api(request, '/api/account/owner/applications', { method: 'GET', token: ownerToken });
    const approve = await api(request, `/api/account/owner/applications/${apps.body.applications[0].id}`, {
      method: 'PATCH',
      data: { decision: 'approved' },
      token: ownerToken
    });
    expect(approve.status).toBe(200);

    const app = new MarketplacePage(page);
    await app.signIn('9848099991', GOOD_PASSWORD);
    await expect(app.sellerHome).toHaveClass(/active/);
    await expect(app.sellerHome).toContainText('Your seller account is approved.');
    const token = await app.accessToken();
    const seller = await api(request, '/api/account/seller', { method: 'GET', token });
    expect(seller.status).toBe(200);
  });

  test('13. Rejected Shop Owner sees the rejected status and cannot use seller features', async ({ page, request }) => {
    await apiSignup(request, { name: 'Mohan Mart', phone: '9848012121', role: 'shop_owner' });
    const ownerToken = await apiOwnerToken(request);
    const apps = await api(request, '/api/account/owner/applications', { method: 'GET', token: ownerToken });
    await api(request, `/api/account/owner/applications/${apps.body.applications[0].id}`, {
      method: 'PATCH',
      data: { decision: 'rejected', reason: 'Incomplete shop address' },
      token: ownerToken
    });

    const app = new MarketplacePage(page);
    await app.signIn('9848012121', GOOD_PASSWORD);
    await expect(app.statusView).toHaveClass(/active/);
    await expect(app.statusCard).toHaveAttribute('data-status', 'rejected');
    await expect(app.statusView).toContainText('Application not approved');
    await expect(app.statusView).toContainText('Incomplete shop address');
    await expect(app.statusView).toContainText('Next step');

    const token = await app.accessToken();
    const seller = await api(request, '/api/account/seller', { method: 'GET', token });
    expect(seller.status).toBe(403);
    expect(seller.body.route).toBe('rejected');
  });

  test('14. Normal users sign in with phone + password and are routed by role / status', async ({ page, request }) => {
    await apiSignup(request, { name: 'Nila Retail', phone: '9848013131', role: 'retailer' });
    await apiSignup(request, { name: 'Om Seller', phone: '9848013132', role: 'shop_owner' });

    const app = new MarketplacePage(page);
    await app.signIn('+91 98480 13131', GOOD_PASSWORD); // formatted input is normalised
    await expect(app.retailerHome).toHaveClass(/active/);
    await app.logout();
    await expect(app.welcome).toBeVisible();

    await app.signIn('9848013132', GOOD_PASSWORD);
    await expect(app.statusView).toHaveClass(/active/);
    await expect(app.statusView).toContainText('Pending approval');

    const login = await apiLogin(request, '9848013131');
    expect(login.status).toBe(200);
    expect(login.body.route).toBe('retailer');
    expect(login.body.user.last_login_at).toBeTruthy();
  });

  test('15. Invalid sign in shows the same safe error whether or not the account exists', async ({ page, request }) => {
    await apiSignup(request, { name: 'Pari', phone: '9848014141', role: 'retailer' });
    const app = new MarketplacePage(page);

    await app.signIn('9848014199', 'Whatever123'); // not registered
    await expect(app.authError).toHaveText('Invalid phone number or password.');
    await app.signIn('9848014141', 'WrongPass123'); // registered, wrong password
    await expect(app.authError).toHaveText('Invalid phone number or password.');

    const unknown = await apiLogin(request, '9848014198', 'Whatever123');
    const wrong = await apiLogin(request, '9848014141', 'WrongPass123');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);

    // Repeated failures are rate-limited (generic message, no account hint)
    for (let i = 0; i < 4; i += 1) await apiLogin(request, '9848014141', 'WrongPass123');
    const limited = await apiLogin(request, '9848014141', GOOD_PASSWORD);
    expect(limited.status).toBe(429);
  });

  test('16. Forgot password → owner issues a one-time code → user sets a new password', async ({ page, browser, request }) => {
    await apiSignup(request, { name: 'Ravi Kumar', phone: '9848015151', role: 'retailer', email: 'ravi@shop.in' });

    // User requests a reset (same answer for unknown numbers)
    const app = new MarketplacePage(page);
    await app.goto();
    await app.openSignIn();
    await page.locator('#forgot-password-link').click();
    await page.fill('#forgot-phone', '9848015151');
    await app.forgotForm.locator('button[type="submit"]').click();
    await expect(app.forgotSuccess).toContainText('If an account exists for this number');
    const unknown = await api(request, '/api/auth', { data: { action: 'forgot_password', phone: '9848015199' } });
    expect(unknown.status).toBe(200);
    expect(unknown.body.message).toContain('If an account exists for this number');

    // Owner sees the request with contact details — never a password
    const ownerPage = await browser.newPage();
    const ownerApp = new MarketplacePage(ownerPage);
    await ownerApp.ownerSignIn(OWNER_USER, OWNER_PASS());
    await expect(ownerApp.ownerView).toHaveClass(/active/);
    await expect(ownerPage.locator('#owner-kpi-resets')).toHaveText('1');
    await ownerApp.ownerTab('resets').click();
    const card = ownerApp.resetCard('Ravi Kumar');
    await expect(card).toContainText('+91 9848015151');
    await expect(card).toContainText('ravi@shop.in');
    await expect(ownerPage.locator('#view-owner')).not.toContainText(GOOD_PASSWORD);
    await card.locator('[data-reset-action="code"]').click();
    const code = (await card.locator('[data-reset-code]').textContent()).trim();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await expect(card.locator('.status-chip')).toHaveText('Code issued');

    const state = await serverState(request);
    const reqRow = state.tables.password_reset_requests[0];
    expect(reqRow.status).toBe('code_issued');
    expect(reqRow.reset_token_hash).not.toContain(code.replace('-', '')); // only a hash is stored
    expect(reqRow.handled_by).toBeTruthy();

    // Wrong code fails, right code works exactly once
    await page.locator('#forgot-form [data-auth-switch="reset"]').click();
    await expect(page.locator('#reset-phone')).toHaveValue('9848015151');
    await page.fill('#reset-code', 'AAAA-BBBB');
    await page.fill('#reset-password', 'FreshStart2027');
    await page.fill('#reset-confirm', 'FreshStart2027');
    await app.resetForm.locator('button[type="submit"]').click();
    await expect(app.authError).toHaveText('Invalid or expired reset code.');

    await page.fill('#reset-code', code.toLowerCase());
    await app.resetForm.locator('button[type="submit"]').click();
    await expect(app.toast).toHaveText('Password reset. Please sign in with your new password.');
    await expect(app.loginForm).toBeVisible();

    const reuse = await api(request, '/api/auth', {
      data: { action: 'reset_password', phone: '9848015151', code, new_password: 'Another2028', confirm_password: 'Another2028' }
    });
    expect(reuse.status).toBe(400);

    expect((await apiLogin(request, '9848015151', GOOD_PASSWORD)).status).toBe(401);
    expect((await apiLogin(request, '9848015151', 'FreshStart2027')).status).toBe(200);
    await ownerPage.close();
  });

  test('17. Unauthorised users cannot use Main Owner routes or APIs', async ({ page, request }) => {
    await apiSignup(request, { name: 'Sita Retail', phone: '9848016161', role: 'retailer' });
    await apiSignup(request, { name: 'Tara Seller', phone: '9848016162', role: 'shop_owner' });
    const retailerToken = (await apiLogin(request, '9848016161')).body.session.access_token;
    const sellerToken = (await apiLogin(request, '9848016162')).body.session.access_token;

    const ownerRoutes = [
      ['GET', '/api/account/owner/summary'],
      ['GET', '/api/account/owner/applications'],
      ['PATCH', '/api/account/owner/applications/1'],
      ['GET', '/api/account/owner/users'],
      ['GET', '/api/account/owner/reset-requests'],
      ['POST', '/api/account/owner/reset-requests/1/code']
    ];
    for (const [method, path] of ownerRoutes) {
      expect((await api(request, path, { method, data: { decision: 'approved' } })).status).toBe(401);
      expect((await api(request, path, { method, data: { decision: 'approved' }, token: retailerToken })).status).toBe(403);
      expect((await api(request, path, { method, data: { decision: 'approved' }, token: sellerToken })).status).toBe(403);
      expect((await api(request, path, { method, data: { decision: 'approved' }, token: 'forged-token' })).status).toBe(401);
    }
    const state = await serverState(request);
    expect(state.tables.shop_owner_applications[0].status).toBe('pending');

    // In the browser, a retailer forced onto the owner screen sees no owner data
    const app = new MarketplacePage(page);
    await app.signIn('9848016161', GOOD_PASSWORD);
    await expect(app.retailerHome).toHaveClass(/active/);
    await page.evaluate(() => window.App.switchView('owner'));
    await expect(app.retailerHome).toHaveClass(/active/);
    await expect(page.locator('#owner-applications-panel .application-card')).toHaveCount(0);
  });

  for (const viewport of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 }
  ]) {
    test(`18. Welcome, sign up and sign in work on ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const app = new MarketplacePage(page);
      await app.goto();

      const noHorizontalScroll = () =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

      await expect(app.welcome).toBeVisible();
      await expect(app.welcomeShopName).toBeInViewport();
      await expect(app.welcomeSignUp).toBeInViewport();
      await expect(app.welcomeSignIn).toBeInViewport();
      expect(await noHorizontalScroll()).toBe(true);

      await app.openSignUp();
      await expect(app.signupForm).toBeVisible();
      for (const id of ['#signup-name', '#signup-phone', '#signup-email', '#signup-password', '#signup-confirm', '#signup-role']) {
        await expect(page.locator(id)).toBeVisible();
      }
      await app.fillSignup({ name: 'Uma', phone: '9848017171', password: GOOD_PASSWORD, role: 'retailer' });
      await app.submitSignup();
      await expect(app.retailerHome).toHaveClass(/active/);
      expect(await noHorizontalScroll()).toBe(true);

      await app.logout();
      await app.signIn('9848017171', GOOD_PASSWORD);
      await expect(app.retailerHome).toHaveClass(/active/);
    });
  }

  test('Welcome motion respects reduced-motion and keyboard users can reach Sign Up / Sign In', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const app = new MarketplacePage(page);
    await app.goto();
    const animation = await page.locator('.welcome-particles .glow').first().evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');
    await expect(page.locator('.welcome-leaves .leaf').first()).toBeHidden();

    // Background app is inert while the welcome screen is open
    await expect(page.locator('.app-main')).toHaveAttribute('inert', '');
    await app.welcomeSignIn.focus();
    await page.keyboard.press('Enter');
    await expect(app.loginForm).toBeVisible();
    await expect(page.locator('#login-phone')).toBeFocused();
  });
  test('Explore about the company opens the About page with the shop name and the farmers-with-cow image', async ({ page }) => {
    const app = new MarketplacePage(page);
    await app.goto();

    // The old "Just browsing" shortcut is gone; the welcome screen links to the About page instead.
    await expect(page.locator('#welcome-explore-btn')).toHaveCount(0);
    const aboutLink = page.locator('#welcome-about-link');
    await expect(aboutLink).toHaveText('Explore about the company →');
    await aboutLink.click();

    await expect(page).toHaveURL(/\/about\.html$/);
    await expect(page.locator('#about-shop-name')).toHaveText('Sri Sai Lakshmi Organic Store');
    const cow = page.getByRole('img', { name: /white cow/ });
    await expect(cow).toBeVisible();
    expect(await cow.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('#about-slogan')).toHaveText(SLOGANS[new Date().getMonth()]);
    const centered = await page.locator('#about-shop-name').evaluate((el) => getComputedStyle(el).textAlign);
    expect(centered).toBe('center');

    await page.locator('#about-lang-toggle').click();
    await expect(page.locator('#about-back-link')).toHaveText('← వెనక్కి');
    await page.locator('#about-lang-toggle').click();
    await expect(page.locator('#about-back-link')).toHaveText('← Back');

    await page.locator('#about-back-link').click();
    await expect(app.welcome).toBeVisible();
    await expect(app.welcomeShopName).toHaveText('Sri Sai Lakshmi Organic Store');
  });

  test('Shop name is shown in full and centered in the header after sign in', async ({ page }) => {
    const app = new MarketplacePage(page);
    await app.signUp({ name: 'Ravi', phone: '9848012121', password: GOOD_PASSWORD });
    await expect(app.retailerHome).toHaveClass(/active/);

    const brand = page.locator('.app-header .brand-title');
    await expect(brand).toHaveText('Sri Sai Lakshmi Organic Store');
    const fit = await brand.evaluate((el) => ({
      align: getComputedStyle(el.parentElement).textAlign,
      clipped: el.scrollWidth > el.clientWidth
    }));
    expect(fit).toEqual({ align: 'center', clipped: false });
    await expect(page).toHaveTitle(/^Sri Sai Lakshmi Organic Store/);
  });

  test('Setup problems are explained in plain words instead of "Something went wrong"', async () => {
    const { describeServerError } = require('../api/_lib/supabase');
    expect(describeServerError(new Error('Missing required environment variable: SUPABASE_URL'))).toEqual({
      status: 503,
      error: 'The store is not connected to its database yet, so sign up and log in are unavailable. Please contact the store owner.'
    });
    expect(describeServerError(new Error('TypeError: fetch failed')).error).toBe(
      'We could not reach the store database. Please check your internet connection and try again in a few minutes.'
    );
    expect(describeServerError(new Error('relation "public.users" does not exist')).error).toBe(
      'The store database is not fully set up yet. Please contact the store owner.'
    );
    expect(describeServerError(new Error('boom'))).toEqual({
      status: 500,
      error: 'Something went wrong on our side. Please try again.'
    });

    // The real sign-up handler, run with no Supabase keys configured (like a fresh checkout without .env)
    const saved = { url: process.env.SUPABASE_URL, anon: process.env.SUPABASE_ANON_KEY, svc: process.env.SUPABASE_SERVICE_ROLE_KEY };
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_ANON_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      const handler = require('../api/auth');
      const reply = {};
      const res = {
        setHeader() {},
        status(code) {
          reply.status = code;
          return this;
        },
        json(body) {
          reply.body = body;
          return this;
        }
      };
      const req = {
        method: 'POST',
        headers: {},
        socket: { remoteAddress: '127.0.0.1' },
        body: { action: 'signup', name: 'Phani', phone: '9494297585', password: GOOD_PASSWORD, confirm_password: GOOD_PASSWORD, role: 'retailer' }
      };
      const origError = console.error;
      console.error = () => {};
      try {
        await handler(req, res);
      } finally {
        console.error = origError;
      }
      expect(reply.status).toBe(503);
      expect(reply.body.error).toContain('not connected to its database');
    } finally {
      if (saved.url !== undefined) process.env.SUPABASE_URL = saved.url;
      if (saved.anon !== undefined) process.env.SUPABASE_ANON_KEY = saved.anon;
      if (saved.svc !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = saved.svc;
    }
  });
  test('Direct links open the store, admin and delivery screens without the welcome screen', async ({ page }) => {
    const app = new MarketplacePage(page);
    for (const view of ['shop', 'admin', 'delivery']) {
      await page.goto(app.url('/#' + view));
      await expect(page.locator('#view-' + view)).toHaveClass(/active/);
      await expect(app.welcome).toBeHidden();
    }
    // Unknown links fall back to the welcome screen (fresh page load)
    await page.goto('about:blank');
    await page.goto(app.url('/#owner'));
    await expect(app.welcome).toBeVisible();
  });
  test('Without Supabase keys, npm run dev starts in demo mode with working one-click links to every page', async ({ page, request }) => {
    const { spawn } = require('child_process');
    const path = require('path');
    const port = 3197;
    const env = { ...process.env, PORT: String(port), SUPABASE_URL: '', SUPABASE_ANON_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '' };
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'dev-server.js')], { env });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    try {
      await expect.poll(() => output, { timeout: 15000 }).toContain('DEMO MODE');
      const base = `http://localhost:${port}`;

      const index = await request.get(`${base}/demo`);
      expect(index.status()).toBe(200);
      expect(await index.text()).toContain('demo pages');

      const expected = {
        retailer: '#view-retailer-home',
        seller: '#view-seller-home',
        pending: '#view-account-status',
        rejected: '#view-account-status',
        owner: '#view-owner',
        store: '#view-shop',
        admin: '#view-admin',
        delivery: '#view-delivery'
      };
      for (const [slug, view] of Object.entries(expected)) {
        await page.goto(`${base}/demo/${slug}`);
        await expect(page.locator(view)).toHaveClass(/active/);
      }

      // Sign-up works in demo mode (the error the owner saw before the database was connected)
      const signup = await request.post(`${base}/api/auth`, {
        data: { action: 'signup', name: 'Phani', phone: '9494297585', password: GOOD_PASSWORD, confirm_password: GOOD_PASSWORD, role: 'retailer' }
      });
      expect(signup.status()).toBe(201);
      expect((await request.get(`${base}/demo/nope`)).status()).toBe(404);
    } finally {
      child.kill();
    }
  });
  test('Schema review: two quick Forgot Password taps open only one reset request', async ({ request }) => {
    const signup = await apiSignup(request, { name: 'Kavya', phone: '9848013131', role: 'retailer' });
    expect(signup.status).toBe(201);
    const [a, b] = await Promise.all([
      api(request, '/api/auth', { data: { action: 'forgot_password', phone: '9848013131' } }),
      api(request, '/api/auth', { data: { action: 'forgot_password', phone: '9848013131' } })
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const state = await serverState(request);
    expect(state.tables.password_reset_requests.filter((r) => ['open', 'code_issued'].includes(r.status))).toHaveLength(1);
  });

  test('Schema review: old rate-limit events are cleaned up, recent ones are kept', async () => {
    const fake = require('./support/fake-supabase');
    const { purgeOldEvents } = require('../api/_lib/security');
    fake.reset();
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const client = fake.createFakeClient();
    await client.from('auth_events').insert([
      { kind: 'login_fail', key: 'phone:9848013131', created_at: old },
      { kind: 'login_fail', key: 'phone:9848013131' }
    ]);
    await purgeOldEvents(client);
    expect(fake.state.tables.auth_events).toHaveLength(1);
    expect(fake.state.tables.auth_events[0].created_at).not.toBe(old);
  });
});
