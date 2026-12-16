const { test, expect } = require('@playwright/test');

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
const CONCURRENT_USERS = 20;

function stats(durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  const avg = Math.round(sorted.reduce((s, v) => s + v, 0) / sorted.length);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  const max = sorted[sorted.length - 1];
  return { avg, p95, max };
}

test.describe('Performance & Concurrency Suite (20 Concurrent Users)', () => {
  const ctx = {};

  test.beforeAll(async ({ request }) => {
    await request.post(`${BASE}/__test__/reset`);

    const [area] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: { table: 'areas', rows: [{ name_en: 'Banjara Hills', name_te: 'బంజారా హిల్స్', pincode: '500034', is_active: true }] }
    })).json()).rows;
    const [prod] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: { table: 'products', rows: [{ name_en: 'Foxtail Millet', name_te: 'కొర్రలు', category: 'millets', in_stock: true }] }
    })).json()).rows;
    const [variant] = (await (await request.post(`${BASE}/__test__/insert`, {
      data: { table: 'product_variants', rows: [{ product_id: prod.id, weight: '500g', price: 65, stock_count: 10 }] }
    })).json()).rows;

    const phone = `9${String(Date.now()).slice(-9)}`;
    const signup = await request.post(`${BASE}/api/auth`, {
      data: { action: 'signup', name: 'Perf Buyer', phone, password: 'Password1', confirm_password: 'Password1', role: 'retailer' }
    });
    expect(signup.status()).toBe(201);

    ctx.areaId = area.id;
    ctx.variantId = variant.id;
    ctx.phone = phone;
    ctx.token = (await signup.json()).session.access_token;
  });

  test('1. 20 concurrent users reading GET /api/products & GET /api/areas', async ({ request }) => {
    const timed = async (url) => {
      const start = Date.now();
      const res = await request.get(`${BASE}${url}`, { headers: { Authorization: `Bearer ${ctx.token}` } });
      return { status: res.status(), ms: Date.now() - start };
    };

    const prodResults = await Promise.all(Array.from({ length: CONCURRENT_USERS }, () => timed('/api/products')));
    const areaResults = await Promise.all(Array.from({ length: CONCURRENT_USERS }, () => timed('/api/areas')));

    expect(prodResults.every((r) => r.status === 200)).toBe(true);
    expect(areaResults.every((r) => r.status === 200)).toBe(true);

    const pStats = stats(prodResults.map((r) => r.ms));
    const aStats = stats(areaResults.map((r) => r.ms));
    console.log(`[PERF] 20x GET /api/products -> avg: ${pStats.avg}ms, p95: ${pStats.p95}ms, max: ${pStats.max}ms`);
    console.log(`[PERF] 20x GET /api/areas    -> avg: ${aStats.avg}ms, p95: ${aStats.p95}ms, max: ${aStats.max}ms`);

    expect(pStats.p95).toBeLessThan(500);
    expect(aStats.p95).toBeLessThan(500);
  });

  test('2. 20 concurrent checkouts for same item (stock = 10) -> zero overselling', async ({ request }) => {
    const placeOne = async (i) => {
      const start = Date.now();
      const res = await request.post(`${BASE}/api/orders/create`, {
        headers: { Authorization: `Bearer ${ctx.token}` },
        data: {
          items: [{ variant_id: ctx.variantId, qty: 1 }],
          area_id: ctx.areaId,
          address: `H.No ${i + 1}, Perf Lane`,
          customer_name: `Perf Buyer ${i + 1}`,
          customer_phone: ctx.phone,
          slot: 'morning',
          payment_method: 'cod'
        }
      });
      return { status: res.status(), ms: Date.now() - start };
    };

    const results = await Promise.all(Array.from({ length: CONCURRENT_USERS }, (_, i) => placeOne(i)));
    const succeeded = results.filter((r) => r.status === 201).length;
    const outOfStock = results.filter((r) => r.status === 409).length;
    const cStats = stats(results.map((r) => r.ms));

    console.log(`[PERF] 20x POST /api/orders/create -> 201: ${succeeded}, 409: ${outOfStock} | avg: ${cStats.avg}ms, p95: ${cStats.p95}ms, max: ${cStats.max}ms`);

    expect(succeeded).toBe(10);
    expect(outOfStock).toBe(10);
    expect(cStats.p95).toBeLessThan(1000);

    // Confirm final DB stock is exactly 0 (no negative stock)
    const { tables } = await (await request.get(`${BASE}/__test__/state`)).json();
    expect(tables.product_variants.find((v) => v.id === ctx.variantId).stock_count).toBe(0);
  });

  test('3. Storefront UI page load stays under 2000ms budget', async ({ page }) => {
    const start = Date.now();
    await page.goto(`${BASE}/#shop`, { waitUntil: 'load' });
    await page.getByText('Foxtail Millet').first().waitFor({ state: 'visible' });
    const totalMs = Date.now() - start;

    const timing = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
        loadEvent: nav ? Math.round(nav.loadEventEnd) : 0,
        fcp: fcp ? Math.round(fcp.startTime) : 0
      };
    });

    console.log(`[PERF] Storefront UI -> total: ${totalMs}ms, DCL: ${timing.domContentLoaded}ms, load: ${timing.loadEvent}ms, FCP: ${timing.fcp}ms`);
    expect(totalMs).toBeLessThan(2000);
  });
});
