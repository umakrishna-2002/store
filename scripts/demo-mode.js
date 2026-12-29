/**
 * Local DEMO MODE for `npm run dev` — used automatically when .env has no
 * Supabase keys yet, so every screen can be opened before the real database
 * is connected.
 *
 * - All /api handlers are the real ones, but they talk to an in-memory fake of
 *   Supabase (tests/support/fake-supabase.js). Data is lost on restart.
 * - Sample accounts are created through the real sign-up / approval handlers.
 * - /demo lists one-click links that sign in as each account type.
 *
 * Never used on Vercel: only scripts/dev-server.js loads this file.
 */
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const fake = require(path.join(ROOT, 'tests/support/fake-supabase.js'));
const { SAMPLE_PRODUCTS, SAMPLE_AREAS } = require('./sample-catalog');
const supabaseLib = require(path.join(ROOT, 'api/_lib/supabase.js'));

const DEMO_PASSWORD = 'Demo2026';
const DEMO_OWNER_PASSWORD = 'Owner2026';

/** Demo accounts, keyed by the URL slug used in /demo/<slug>. */
const ACCOUNTS = {
  retailer: { label: 'Customer (buyer) — Shop', name: 'Ravi Kumar', phone: '9000000001', role: 'retailer' }
};

function isDemoNeeded() {
  return !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY;
}

/** Call a real /api handler in-process and return { status, body }. */
async function invoke(file, { method = 'POST', body, slug, token, headers = {} } = {}) {
  const handler = require(path.join(ROOT, file));
  const reply = { status: 200, body: null, headers: {} };
  const req = {
    method,
    headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    socket: { remoteAddress: '127.0.0.1' },
    query: slug ? { slug } : {},
    body
  };
  const res = {
    setHeader(name, val) {
      reply.headers[String(name).toLowerCase()] = val;
    },
    getHeader(name) {
      return reply.headers[String(name).toLowerCase()];
    },
    status(code) {
      reply.status = code;
      return res;
    },
    json(payload) {
      reply.body = payload;
      return res;
    },
    end() {}
  };
  await handler(req, res);
  return reply;
}

function login(phone) {
  return invoke('api/auth.js', { body: { action: 'login', phone, password: DEMO_PASSWORD } });
}

function ownerLogin() {
  return invoke('api/auth.js', {
    body: { action: 'owner_login', username: process.env.OWNER_USERNAME, password: process.env.OWNER_BOOTSTRAP_PASSWORD }
  });
}

async function seed() {
  for (const acc of Object.values(ACCOUNTS)) {
    const res = await invoke('api/auth.js', {
      body: {
        action: 'signup',
        name: acc.name,
        phone: acc.phone,
        password: DEMO_PASSWORD,
        confirm_password: DEMO_PASSWORD,
        role: acc.role
      }
    });
    if (res.status >= 300) throw new Error(`Demo sign-up failed for ${acc.name}: ${res.body && res.body.error}`);
  }

  const owner = await ownerLogin();
  if (owner.status !== 200) throw new Error(`Demo owner sign-in failed: ${owner.body && owner.body.error}`);
  const token = owner.body.session.access_token;

  const apps = await invoke('api/account/[...slug].js', {
    method: 'GET',
    slug: ['owner', 'applications'],
    token
  });
  const list = (apps.body && apps.body.applications) || [];
  for (const acc of Object.values(ACCOUNTS)) {
    if (!acc.decision) continue;
    const app = list.find((a) => a.phone === acc.phone);
    if (!app) throw new Error(`Demo application not found for ${acc.name}`);
    const res = await invoke('api/account/[...slug].js', {
      method: 'PATCH',
      slug: ['owner', 'applications', String(app.id)],
      token,
      body:
        acc.decision === 'rejected'
          ? { decision: 'rejected', reason: 'Shop documents were not clear. Please apply again with a clear photo.' }
          : { decision: 'approved' }
    });
    if (res.status !== 200) throw new Error(`Demo ${acc.decision} failed for ${acc.name}: ${res.body && res.body.error}`);
  }

  await seedStore();

  // Sign-up rate limits count per IP; clear them so the visitor can sign up freely.
  fake.state.tables.auth_events = [];
}

function expectOk(res, what) {
  if (res.status >= 300) throw new Error(`Demo ${what} failed: ${res.body && res.body.error}`);
  return res.body;
}

/**
 * Sample catalogue + a few orders, created through the real admin, order and
 * delivery endpoints (the same calls the screens make).
 */
async function seedStore() {
  const adminHeaders = { 'x-admin-pin': process.env.ADMIN_PIN };
  const admin = (method, slug, body) =>
    invoke('api/admin/[...slug].js', { method, slug, body, headers: adminHeaders });

  for (const area of SAMPLE_AREAS) expectOk(await admin('POST', ['areas'], area), 'area');
  const products = [];
  for (const product of SAMPLE_PRODUCTS) {
    products.push(expectOk(await admin('POST', ['products'], product), 'product').product);
  }

  const retailer = expectOk(await login(ACCOUNTS.retailer.phone), 'retailer sign-in');
  const token = retailer.session.access_token;
  const areaId = (await invoke('api/areas.js', { method: 'GET' })).body.areas[1].id;
  const pack = (productIdx, weight) => products[productIdx].variants.find((v) => v.weight === weight).id;
  const placeOrder = async (items, slot) =>
    expectOk(
      await invoke('api/orders/create.js', {
        token,
        body: {
          items,
          area_id: areaId,
          address: 'H.No 4-2-18, Near Water Tank',
          customer_name: ACCOUNTS.retailer.name,
          customer_phone: ACCOUNTS.retailer.phone,
          slot,
          payment_method: 'cod'
        }
      }),
      'order'
    ).order;

  // 1. Just placed (the seller can pack / dispatch / cancel it)
  await placeOrder([{ variant_id: pack(0, '1kg'), qty: 2 }, { variant_id: pack(2, '1kg'), qty: 1 }], 'morning');
  // 2. Out for delivery (Admin can mark it delivered)
  const second = await placeOrder([{ variant_id: pack(4, '5kg'), qty: 1 }, { variant_id: pack(3, '1kg'), qty: 1 }], 'evening');
  expectOk(await admin('PATCH', ['orders', String(second.id)], { status: 'out_for_delivery' }), 'dispatch');
  // 3. Delivered & Paid (so Revenue Dashboard shows Collected vs Pending immediately)
  const third = await placeOrder([{ variant_id: pack(0, '1kg'), qty: 3 }, { variant_id: pack(1, '500g'), qty: 2 }], 'morning');
  expectOk(await admin('PATCH', ['orders', String(third.id)], { status: 'delivered' }), 'deliver');
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** JSON that is safe inside an inline <script>. */
const scriptJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<style>
  body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; background: #fbf8f1; color: #23201c; margin: 0; }
  main { max-width: 640px; margin: 0 auto; padding: 24px 18px 40px; }
  h1 { color: #1e4631; font-size: 1.4rem; margin: 0 0 6px; }
  .note { background: #fff4d6; border: 1px solid #ecd08a; border-radius: 12px; padding: 10px 12px; font-size: 0.9rem; }
  h2 { font-size: 1rem; margin: 22px 0 8px; color: #1e4631; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
  a.card { display: block; background: #fff; border: 1px solid #e5dccb; border-radius: 12px; padding: 12px 14px; color: inherit; text-decoration: none; }
  a.card:hover { border-color: #1e4631; }
  a.card b { color: #1e4631; }
  code, small { color: #655d53; }
</style></head><body><main>${body}</main></body></html>`;
}

/** Signed-in redirect: store the session where js/api.js keeps it, then open the app. */
function signInPage(data) {
  return page(
    'Signing in…',
    `<p>Signing in…</p><script>
  try {
    localStorage.setItem('organic_auth_session', JSON.stringify(${scriptJson(data.session)}));
    localStorage.setItem('organic_auth_user', JSON.stringify(${scriptJson(data.user)}));
  } catch (_) {}
  location.replace('/');
</script>`
  );
}

/** Guest deep link: sign out, skip the welcome screen and open one view. */
function guestPage(view) {
  return page(
    'Opening…',
    `<p>Opening…</p><script>
  try {
    localStorage.removeItem('organic_auth_session');
    localStorage.removeItem('organic_auth_user');
    sessionStorage.setItem('organic_welcome_dismissed', '1');
  } catch (_) {}
  location.replace('/#${view}');
</script>`
  );
}

function indexPage(port) {
  const base = `http://localhost:${port}`;
  const link = (href, title, sub) =>
    `<li><a class="card" href="${esc(href)}"><b>${esc(title)}</b><br /><small>${esc(base + href)}${sub ? ' · ' + esc(sub) : ''}</small></a></li>`;
  const accountLinks = Object.entries(ACCOUNTS)
    .map(([slug, a]) => link(`/demo/${slug}`, a.label, `phone ${a.phone} / ${DEMO_PASSWORD}`))
    .join('');
  return page(
    'Demo pages — Sri Sai Lakshmi Organic Store',
    `<h1>Sri Sai Lakshmi Organic Store — demo pages</h1>
<p class="note"><b>Demo mode:</b> the real database is not connected yet (no Supabase keys in <code>.env</code>), so the app runs on
a temporary in-memory database (sample products, areas and two orders) that resets when the server restarts. Every screen talks to the real <code>/api</code> endpoints. Once you add the keys and restart, demo mode switches off by itself.</p>
<h2>Public pages</h2><ul>
${link('/demo/welcome', 'Welcome screen (shop name, slogan, Sign Up / Sign In)', '')}
${link('/about.html', 'About the company (shop name + cow photo)', '')}
${link('/demo/store', 'Store (product catalogue, cart)', 'guest')}
</ul>
<h2>Sign in as…</h2><ul>
${accountLinks}
${link('/demo/owner', 'Main Owner — dashboard (applications, users, reset requests)', `username ${process.env.OWNER_USERNAME} / ${DEMO_OWNER_PASSWORD}`)}
</ul>
<h2>Staff pages</h2><ul>
${link('/demo/admin', 'Admin panel', `PIN ${process.env.ADMIN_PIN}`)}
</ul>
<p><small>You can also sign up new accounts normally on the welcome screen — they work until the server restarts.</small></p>`
  );
}

/**
 * Switch the API to the in-memory database and seed sample accounts.
 * Returns an async (req, res, url) → boolean handler for the /demo routes.
 */
async function enableDemoMode({ port }) {
  supabaseLib.getPublicSupabase = () => fake.createFakeClient();
  supabaseLib.getAdminSupabase = () => fake.createFakeClient();
  process.env.OWNER_USERNAME = process.env.OWNER_USERNAME || 'owner_owner';
  process.env.OWNER_BOOTSTRAP_PASSWORD = DEMO_OWNER_PASSWORD;
  process.env.ADMIN_PIN = process.env.ADMIN_PIN || '1234';
  process.env.DELIVERY_PIN = process.env.DELIVERY_PIN || '5678';

  await seed();

  return async function handleDemo(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/demo') {
      sendHtml(res, 200, indexPage(port));
      return true;
    }
    const m = /^\/demo\/([a-z-]+)$/.exec(p);
    if (!m) return false;
    const slug = m[1];

    if (slug === 'welcome') {
      res.setHeader('Set-Cookie', 'organic_refresh=; HttpOnly; Path=/api/auth; SameSite=Strict; Max-Age=0');
      sendHtml(
        res,
        200,
        page(
          'Opening…',
          `<script>try{localStorage.removeItem('organic_auth_session');localStorage.removeItem('organic_auth_user');sessionStorage.removeItem('organic_welcome_dismissed');}catch(_){}location.replace('/');</script>`
        )
      );
      return true;
    }
    if (slug === 'store') {
      res.setHeader('Set-Cookie', 'organic_refresh=; HttpOnly; Path=/api/auth; SameSite=Strict; Max-Age=0');
      return sendHtml(res, 200, guestPage('shop')), true;
    }
    if (slug === 'admin' || slug === 'delivery') {
      res.setHeader('Set-Cookie', 'organic_refresh=; HttpOnly; Path=/api/auth; SameSite=Strict; Max-Age=0');
      return sendHtml(res, 200, guestPage(slug)), true;
    }

    let result = null;
    if (slug === 'owner') result = await ownerLogin();
    else if (ACCOUNTS[slug]) result = await login(ACCOUNTS[slug].phone);
    else return false;

    if (!result || result.status !== 200 || !result.body.session) {
      const msg = (result && result.body && result.body.error) || 'Sign in failed';
      sendHtml(res, 500, page('Demo sign-in failed', `<h1>Demo sign-in failed</h1><p>${esc(msg)}</p><p><a href="/demo">Back to demo pages</a></p>`));
      return true;
    }
    if (result.headers && result.headers['set-cookie']) {
      res.setHeader('Set-Cookie', result.headers['set-cookie']);
    }
    sendHtml(res, 200, signInPage(result.body));
    return true;
  };
}

module.exports = { isDemoNeeded, enableDemoMode, ACCOUNTS, DEMO_PASSWORD, DEMO_OWNER_PASSWORD };
