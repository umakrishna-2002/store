const { test, expect } = require('@playwright/test');

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';

test.describe('HttpOnly Refresh Token Cookie Security', () => {
  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);
  });

  test('1. API sets HttpOnly SameSite=Strict 30d cookie, omits refresh_token from JSON, rotates on refresh, and clears on logout', async ({ request }) => {
    const phone = `9${String(Date.now()).slice(-9)}`;
    const signup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Cookie Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signup.status()).toBe(201);

    const setCookie = signup.headers()['set-cookie'] || '';
    expect(setCookie).toContain('organic_refresh=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api/auth');
    expect(setCookie).toContain('Max-Age=2592000');

    const body = await signup.json();
    expect(body.session.access_token).toBeTruthy();
    expect(body.session.refresh_token).toBeUndefined();

    // Refresh using ONLY the HttpOnly cookie (no refresh_token in body)
    const refresh = await request.post(`${BASE}/api/auth`, {
      data: { action: 'refresh' }
    });
    expect(refresh.status()).toBe(200);
    const refreshBody = await refresh.json();
    expect(refreshBody.session.access_token).toBeTruthy();
    expect(refreshBody.session.access_token).not.toBe(body.session.access_token);
    expect(refreshBody.session.refresh_token).toBeUndefined();
    expect(refresh.headers()['set-cookie'] || '').toContain('organic_refresh=');

    // Logout clears the HttpOnly cookie
    const logout = await request.post(`${BASE}/api/auth`, {
      data: { action: 'logout' }
    });
    expect(logout.status()).toBe(200);
    expect(logout.headers()['set-cookie'] || '').toContain('Max-Age=0');

    // Refresh after logout fails with 401
    const afterLogout = await request.post(`${BASE}/api/auth`, {
      data: { action: 'refresh' }
    });
    expect(afterLogout.status()).toBe(401);
  });

  test('2. Browser cannot read refresh_token via document.cookie or localStorage, yet silently refreshes on expired JWT', async ({ page, context }) => {
    await page.goto(`${BASE}/#shop`);

    // Sign up via browser fetch to get real browser cookies + localStorage
    const phone = `9${String(Date.now()).slice(-9)}`;
    const res = await page.evaluate(async (p) => {
      const data = await window.Api.signup({
        name: 'Browser Cookie Buyer',
        phone: p,
        password: 'Password1',
        confirm_password: 'Password1',
        role: 'retailer'
      });
      return {
        sessionJson: localStorage.getItem('organic_auth_session'),
        docCookie: document.cookie,
        token: data.session.access_token
      };
    }, phone);

    // Neither localStorage nor document.cookie exposes refresh_token
    expect(res.sessionJson).not.toContain('refresh_token');
    expect(res.docCookie).not.toContain('organic_refresh');

    // Cookie DOES exist in browser cookie jar with httpOnly: true
    const cookies = await context.cookies(`${BASE}/api/auth`);
    const refreshCookie = cookies.find((c) => c.name === 'organic_refresh');
    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie.httpOnly).toBe(true);
    expect(refreshCookie.sameSite).toBe('Strict');

    // Simulate expired access_token -> API client silently refreshes via HttpOnly cookie!
    const refreshedMe = await page.evaluate(async () => {
      localStorage.setItem('organic_auth_session', JSON.stringify({ access_token: 'expired-token', expires_at: 1 }));
      return await window.Api.getMe();
    });
    expect(refreshedMe.user.phone).toBe(phone);
  });
});
