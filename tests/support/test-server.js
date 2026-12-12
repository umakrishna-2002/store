/**
 * Test server for Playwright: the real dev server (scripts/dev-server.js)
 * with the real /api handlers, but backed by the in-memory fake Supabase so
 * tests need no network, database or secrets.
 *
 * Test-only control routes (never part of the real app):
 *   POST /__test__/reset   → wipe all fake data
 *   GET  /__test__/state   → snapshot of fake tables (no passwords)
 *   POST /__test__/insert  → { table, rows } insert seed rows (products, areas, orders...)
 */
const http = require('http');
const path = require('path');
const fake = require('./fake-supabase');

// Swap the Supabase factories BEFORE any handler is loaded (handlers
// destructure them at require time).
const supabaseLib = require(path.resolve(__dirname, '../../api/_lib/supabase.js'));
supabaseLib.getPublicSupabase = () => fake.createFakeClient();
supabaseLib.getAdminSupabase = () => fake.createFakeClient();

process.env.OWNER_USERNAME = process.env.OWNER_USERNAME || 'owner_owner';
if (!process.env.OWNER_BOOTSTRAP_PASSWORD) {
  throw new Error('Set OWNER_BOOTSTRAP_PASSWORD for the test server (playwright.config.js does this).');
}

const { createServer } = require('../../scripts/dev-server');

const app = createServer();
const appListener = app.listeners('request')[0];
const port = Number(process.env.TEST_PORT) || 3100;

http
  .createServer((req, res) => {
    if (req.url === '/__test__/reset' && req.method === 'POST') {
      fake.reset();
      res.setHeader('Content-Type', 'application/json');
      return res.end('{"ok":true}');
    }
    if (req.url === '/__test__/insert' && req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', async () => {
        res.setHeader('Content-Type', 'application/json');
        try {
          const { table, rows } = JSON.parse(raw);
          const { data, error } = await fake.createFakeClient().from(table).insert(rows).select('*');
          res.statusCode = error ? 400 : 200;
          res.end(JSON.stringify(error ? { error } : { rows: data }));
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return undefined;
    }
    if (req.url === '/__test__/state' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(fake.snapshot()));
    }
    return appListener(req, res);
  })
  .listen(port, () => {
    console.log(`Test server running at http://localhost:${port}`);
  });
