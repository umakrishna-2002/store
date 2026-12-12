/**
 * Local development server — no extra dependencies.
 * Serves public/ and runs the Vercel functions in api/ the same way Vercel
 * routes them (file routes, index.js and [...slug].js catch-alls).
 *
 *   npm run dev            → http://localhost:3000
 *   PORT=4000 npm run dev  → custom port
 *
 * Reads environment variables from .env (if present) without overriding
 * variables that are already set.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const API_DIR = path.join(ROOT, 'api');
const MAX_BODY = 1024 * 1024;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function loadEnvFile(file = path.join(ROOT, '.env')) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (_) {
    return false;
  }
}

/** Resolve /api/<segments> to a handler file + catch-all slug, like Vercel. */
function resolveApiRoute(segments) {
  if (segments.some((s) => s.startsWith('_') || s.startsWith('.') || s.includes('..'))) return null;

  const direct = path.join(API_DIR, ...segments);
  if (segments.length > 0 && isFile(`${direct}.js`)) return { file: `${direct}.js`, slug: null };
  if (isFile(path.join(direct, 'index.js'))) return { file: path.join(direct, 'index.js'), slug: null };

  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const catchAll = path.join(API_DIR, ...segments.slice(0, i), '[...slug].js');
    if (isFile(catchAll) && segments.length > i) {
      return { file: catchAll, slug: segments.slice(i) };
    }
  }
  return null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Adds the Vercel/Express helpers the handlers use: res.status().json(). */
function decorateResponse(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

async function handleApi(req, res, url) {
  const segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const route = resolveApiRoute(segments);
  decorateResponse(res);
  if (!route) return res.status(404).json({ error: 'Not Found' });

  const query = {};
  for (const [k, v] of url.searchParams) query[k] = v;
  if (route.slug) query.slug = route.slug;
  req.query = query;

  const raw = await readBody(req);
  const type = String(req.headers['content-type'] || '');
  if (raw && type.includes('application/json')) {
    try {
      req.body = JSON.parse(raw);
    } catch (_) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  } else {
    req.body = raw || undefined;
  }

  const handler = require(route.file);
  await handler(req, res);
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  if (!isFile(file)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Not Found');
  }
  res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

/**
 * @param {{ beforeRoutes?: (req, res, url) => Promise<boolean> }} [options]
 *   beforeRoutes: optional extra routes (demo mode); return true when handled.
 */
function createServer({ beforeRoutes = null } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (beforeRoutes && req.method === 'GET' && (await beforeRoutes(req, res, url))) return;
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        serveStatic(req, res, url);
      } else {
        res.statusCode = 405;
        res.end('Method Not Allowed');
      }
    } catch (err) {
      console.error(err);
      if (!res.headersSent) {
        res.statusCode = err.status || 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: err.status === 413 ? 'Payload too large' : 'Internal Server Error' }));
      } else {
        res.end();
      }
    }
  });
}

async function main() {
  loadEnvFile();
  const port = Number(process.env.PORT) || 3000;
  const demo = require('./demo-mode');
  let beforeRoutes = null;
  if (demo.isDemoNeeded()) {
    beforeRoutes = await demo.enableDemoMode({ port });
  }
  createServer({ beforeRoutes }).listen(port, () => {
    console.log(`Organic store dev server running at http://localhost:${port}`);
    if (beforeRoutes) {
      console.log('');
      console.log('  DEMO MODE: no Supabase keys in .env, so the app uses temporary sample data (reset on restart).');
      console.log(`  All pages + one-click sign-ins: http://localhost:${port}/demo`);
      console.log('  Add the Supabase keys to .env and restart to use the real database.');
    }
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Dev server failed to start:', err);
    process.exit(1);
  });
}

module.exports = { createServer, loadEnvFile, resolveApiRoute };
