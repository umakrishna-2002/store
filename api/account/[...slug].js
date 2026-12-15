const { getPublicSupabase, getAdminSupabase, sendJson, describeServerError } = require('../_lib/supabase');
const {
  PROFILE_COLUMNS,
  parseBody,
  routeFor,
  requireAccount,
  phoneToInternalEmail,
  usernameToInternalEmail
} = require('../_lib/auth');
const {
  passwordProblem,
  safeEqual,
  isRateLimited,
  recordEvent,
  generateResetCode,
  hashResetCode,
  RESET_CODE_TTL_MS
} = require('../_lib/security');
const { isPushConfigured } = require('../_lib/push');

const MIN = 60 * 1000;
const SERVER_ERROR = 'Something went wrong. Please try again.';
const USER_LIST_COLUMNS = 'id, name, phone, username, email, role, account_status, created_at, last_login_at';
const RESET_REQUEST_COLUMNS =
  'id, user_id, status, requested_at, handled_by, handled_at, reset_token_expires_at, completed_at';
const ROLE_FILTERS = ['retailer', 'shop_owner', 'owner', 'customer', 'admin', 'delivery'];

function getSlugParts(req) {
  const raw = req.query && req.query.slug;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw) return raw.split('/').filter(Boolean);
  const path = String(req.url || '').split('?')[0].replace(/^\/api\/account\/?/, '');
  return path ? path.split('/').filter(Boolean) : [];
}

function queryParam(req, name) {
  const val = req.query && req.query[name];
  return typeof val === 'string' ? val.trim() : '';
}

/** The owner must replace the bootstrap password before using the dashboard in production. */
function ownerPasswordChangeEnforced() {
  return process.env.VERCEL_ENV === 'production' || process.env.ENFORCE_OWNER_PASSWORD_CHANGE === 'true';
}

function mapReviewError(error) {
  const msg = String((error && error.message) || '');
  if (msg.startsWith('APPLICATION_NOT_FOUND')) {
    return { status: 404, body: { error: 'Application not found.' } };
  }
  if (msg.startsWith('NOT_AUTHORIZED')) {
    return { status: 403, body: { error: 'Only the Main Owner can review applications.' } };
  }
  if (msg.startsWith('INVALID_DECISION')) {
    return { status: 400, body: { error: 'Decision must be "approved" or "rejected".' } };
  }
  if (msg.startsWith('INVALID_STATUS')) {
    const current = msg.split(':')[1] || 'unknown';
    return { status: 409, body: { error: `This application is already ${current}.` } };
  }
  if (error && error.code === 'PGRST202') {
    return {
      status: 500,
      body: { error: 'Database is missing the approval function. Run Part 5 of supabase/schema.sql.' }
    };
  }
  console.error('review_shop_owner_application failed:', msg);
  return { status: 500, body: { error: SERVER_ERROR } };
}

async function audit(admin, actorId, action, targetType, targetId, details = {}) {
  const { error } = await admin.from('admin_audit_log').insert({
    actor_id: actorId,
    action,
    target_type: targetType,
    target_id: targetId === null || targetId === undefined ? null : String(targetId),
    details
  });
  if (error) console.error('audit log insert failed:', error.message);
}

/** Loads users by id → Map(id → user) with list-safe columns. */
async function loadUsersById(admin, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await admin.from('users').select(USER_LIST_COLUMNS).in('id', unique);
  if (error) throw new Error(error.message);
  return new Map((data || []).map((u) => [u.id, u]));
}

async function countRows(admin, table, apply) {
  let query = admin.from(table).select('id', { count: 'exact', head: true });
  query = apply(query);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count || 0;
}

/**
 * Signed-in account router (/api/account/*) — Supabase JWT required on every route.
 *  - GET    /api/account/me                            any signed-in user → { user, route }
 *  - GET    /api/account/retailer                      active Retailer only (Phase 1 placeholder)
 *  - GET    /api/account/seller                        APPROVED Shop Owner only (Phase 1 placeholder)
 *  - POST   /api/account/change-password               any signed-in user
 *  - GET    /api/account/owner/summary                 Main Owner only
 *  - GET    /api/account/owner/applications?status=    Main Owner only (pending|approved|rejected|all)
 *  - PATCH  /api/account/owner/applications/[id]       Main Owner only { decision, reason? }
 *  - GET    /api/account/owner/users?role=             Main Owner only
 *  - GET    /api/account/owner/reset-requests?status=  Main Owner only (active|completed|dismissed|all)
 *  - POST   /api/account/owner/reset-requests/[id]/code  Main Owner only → one-time reset code
 *  - PATCH  /api/account/owner/reset-requests/[id]     Main Owner only { status: 'dismissed' }
 */
module.exports = async function handler(req, res) {
  try {
    const parts = getSlugParts(req);
    const [section, resource, id, sub] = parts;

    if (section === 'push' && parts.length === 1) {
      const auth = await requireAccount(req, res);
      if (!auth) return;
      const admin = getAdminSupabase();

      if (req.method === 'GET') {
        const { data, error } = await admin
          .from('push_subscriptions')
          .select('id, endpoint')
          .eq('user_id', auth.user.id);
        if (error) {
          console.error('Failed to load customer push status:', error.message);
          return sendJson(res, 500, { error: 'Failed to load notification status.' });
        }
        return sendJson(res, 200, {
          configured: isPushConfigured(),
          vapid_public_key: process.env.VAPID_PUBLIC_KEY || null,
          subscribed: (data || []).length > 0
        });
      }

      if (req.method === 'POST') {
        const body = parseBody(req);
        const sub = body.subscription || {};
        const endpoint = String(sub.endpoint || '').trim();
        const p256dh = String(sub.keys?.p256dh || '').trim();
        const authKey = String(sub.keys?.auth || '').trim();
        if (!endpoint || !p256dh || !authKey) {
          return sendJson(res, 400, { error: 'Valid browser push subscription is required.' });
        }
        const { error } = await admin
          .from('push_subscriptions')
          .upsert(
            {
              user_id: auth.user.id,
              label: auth.user.name || 'Customer Phone',
              endpoint,
              p256dh,
              auth: authKey
            },
            { onConflict: 'endpoint' }
          );
        if (error) {
          console.error('Failed to save customer push subscription:', error.message);
          return sendJson(res, 400, { error: 'Failed to enable order notifications.' });
        }
        return sendJson(res, 201, { subscribed: true });
      }

      if (req.method === 'DELETE') {
        const body = parseBody(req);
        const endpoint = String(body.endpoint || '').trim();
        let query = admin.from('push_subscriptions').delete().eq('user_id', auth.user.id);
        if (endpoint) query = query.eq('endpoint', endpoint);
        const { error } = await query;
        if (error) {
          console.error('Failed to remove customer push subscription:', error.message);
          return sendJson(res, 400, { error: 'Failed to turn off notifications.' });
        }
        return sendJson(res, 200, { subscribed: false });
      }

      return methodNotAllowed(res, 'GET, POST, DELETE');
    }

    if (section === 'me' && parts.length === 1) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
      const auth = await requireAccount(req, res);
      if (!auth) return;
      let application = null;
      if (auth.profile.role === 'shop_owner') {
        const { data, error } = await getAdminSupabase()
          .from('shop_owner_applications')
          .select('status, submitted_at, reviewed_at, rejection_reason')
          .eq('user_id', auth.profile.id)
          .maybeSingle();
        if (error) throw new Error(error.message);
        application = data || null;
      }
      return sendJson(res, 200, { user: auth.profile, route: routeFor(auth.profile), application });
    }

    if (section === 'retailer' && parts.length === 1) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
      const auth = await requireAccount(req, res, { roles: ['retailer', 'customer'], statuses: ['active'] });
      if (!auth) return;
      return sendJson(res, 200, {
        user: auth.profile,
        message: 'Retailer home. Browsing, cart and ordering arrive in Phase 3.'
      });
    }

    if (section === 'seller' && parts.length === 1) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
      const auth = await requireAccount(req, res, { roles: ['shop_owner'], statuses: ['approved'] });
      if (!auth) return;
      return sendJson(res, 200, {
        user: auth.profile,
        message: 'Shop Owner home. Product and stock management arrive in Phase 2.'
      });
    }

    if (section === 'change-password' && parts.length === 1) {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
      const auth = await requireAccount(req, res);
      if (!auth) return;
      return await changePassword(req, res, auth);
    }

    if (section === 'owner') {
      const auth = await requireAccount(req, res, { roles: ['owner'] });
      if (!auth) return;
      if (auth.profile.must_change_password && ownerPasswordChangeEnforced()) {
        return sendJson(res, 403, {
          error: 'Please change the temporary owner password before continuing.',
          code: 'PASSWORD_CHANGE_REQUIRED'
        });
      }
      const admin = getAdminSupabase();

      if (resource === 'summary' && parts.length === 2) {
        if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
        const [pendingApplications, activeResetRequests, retailers, shopOwners] = await Promise.all([
          countRows(admin, 'shop_owner_applications', (q) => q.eq('status', 'pending')),
          countRows(admin, 'password_reset_requests', (q) => q.in('status', ['open', 'code_issued'])),
          countRows(admin, 'users', (q) => q.in('role', ['retailer', 'customer'])),
          countRows(admin, 'users', (q) => q.eq('role', 'shop_owner'))
        ]);
        return sendJson(res, 200, {
          summary: { pendingApplications, activeResetRequests, retailers, shopOwners }
        });
      }

      if (resource === 'revenue' && parts.length === 2) {
        if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
        return await getOwnerRevenue(req, res, admin);
      }

      if (resource === 'applications') {
        if (parts.length === 2) {
          if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
          return await listApplications(req, res, admin);
        }
        if (parts.length === 3) {
          if (req.method !== 'PATCH') return methodNotAllowed(res, 'PATCH');
          return await reviewApplication(req, res, admin, auth, id);
        }
      }

      if (resource === 'users' && parts.length === 2) {
        if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
        const role = queryParam(req, 'role');
        let query = admin.from('users').select(USER_LIST_COLUMNS).order('created_at', { ascending: false }).limit(500);
        if (role === 'retailer') query = query.in('role', ['retailer', 'customer']);
        else if (ROLE_FILTERS.includes(role)) query = query.eq('role', role);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return sendJson(res, 200, { users: data || [] });
      }

      if (resource === 'reset-requests') {
        if (parts.length === 2) {
          if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
          return await listResetRequests(req, res, admin);
        }
        if (parts.length === 4 && sub === 'code') {
          if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
          return await issueResetCode(res, admin, auth, id);
        }
        if (parts.length === 3) {
          if (req.method !== 'PATCH') return methodNotAllowed(res, 'PATCH');
          return await dismissResetRequest(req, res, admin, auth, id);
        }
      }
    }

    return sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    console.error('/api/account failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};

function methodNotAllowed(res, allow) {
  res.setHeader('Allow', allow);
  return sendJson(res, 405, { error: 'Method Not Allowed' });
}

function parseId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/* ------------------------------------------------------------------ */
async function changePassword(req, res, auth) {
  const body = parseBody(req);
  const current = String(body.current_password || '');
  const next = String(body.new_password || '');
  const confirm = String(body.confirm_password === undefined ? '' : body.confirm_password);
  const profile = auth.profile;

  if (!current) return sendJson(res, 400, { error: 'Please enter your current password.' });
  const problem = passwordProblem(next);
  if (problem) return sendJson(res, 400, { error: problem });
  if (next !== confirm) return sendJson(res, 400, { error: 'Passwords do not match.' });
  if (next === current) return sendJson(res, 400, { error: 'New password must be different from the current one.' });
  if (profile.role === 'owner' && process.env.OWNER_BOOTSTRAP_PASSWORD && safeEqual(next, process.env.OWNER_BOOTSTRAP_PASSWORD)) {
    return sendJson(res, 400, { error: 'Choose a password different from the temporary setup password.' });
  }

  const admin = getAdminSupabase();
  const key = `user:${profile.id}`;
  if (await isRateLimited(admin, { kind: 'change_pwd_fail', key, limit: 5, windowMs: 15 * MIN })) {
    return sendJson(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
  }

  const loginEmail = profile.phone ? phoneToInternalEmail(profile.phone) : usernameToInternalEmail(profile.username);
  const pub = getPublicSupabase();
  const { data: check, error: checkErr } = await pub.auth.signInWithPassword({ email: loginEmail, password: current });
  if (checkErr || !check || !check.user || check.user.id !== profile.id) {
    await recordEvent(admin, 'change_pwd_fail', key);
    return sendJson(res, 400, { error: 'Current password is incorrect.' });
  }

  const { error: updErr } = await admin.auth.admin.updateUserById(profile.id, { password: next });
  if (updErr) throw new Error(updErr.message);

  const { data: updated, error: profErr } = await admin
    .from('users')
    .update({ must_change_password: false, updated_at: new Date().toISOString() })
    .eq('id', profile.id)
    .select(PROFILE_COLUMNS)
    .single();
  if (profErr) throw new Error(profErr.message);

  if (profile.role === 'owner') {
    await audit(admin, profile.id, 'owner_password_changed', 'user', profile.id);
  }
  return sendJson(res, 200, { message: 'Password changed.', user: updated, route: routeFor(updated) });
}

/* ------------------------------------------------------------------ */
async function listApplications(req, res, admin) {
  const status = queryParam(req, 'status') || 'pending';
  let query = admin
    .from('shop_owner_applications')
    .select('id, user_id, status, submitted_at, reviewed_by, reviewed_at, rejection_reason')
    .order('submitted_at', { ascending: false })
    .limit(500);
  if (['pending', 'approved', 'rejected'].includes(status)) query = query.eq('status', status);
  else if (status !== 'all') return sendJson(res, 400, { error: 'status must be pending, approved, rejected or all.' });

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const apps = data || [];
  const users = await loadUsersById(admin, apps.flatMap((a) => [a.user_id, a.reviewed_by]));

  const applications = apps.map((a) => {
    const u = users.get(a.user_id) || {};
    const reviewer = a.reviewed_by ? users.get(a.reviewed_by) : null;
    return {
      id: a.id,
      user_id: a.user_id,
      status: a.status,
      submitted_at: a.submitted_at,
      reviewed_at: a.reviewed_at,
      reviewed_by_name: reviewer ? reviewer.name : null,
      rejection_reason: a.rejection_reason,
      name: u.name || '',
      phone: u.phone || '',
      email: u.email || ''
    };
  });
  return sendJson(res, 200, { applications });
}

async function reviewApplication(req, res, admin, auth, rawId) {
  const appId = parseId(rawId);
  if (!appId) return sendJson(res, 400, { error: 'Invalid application id.' });

  const body = parseBody(req);
  const decision = String(body.decision || '');
  if (!['approved', 'rejected'].includes(decision)) {
    return sendJson(res, 400, { error: 'Decision must be "approved" or "rejected".' });
  }
  const reason = String(body.reason || '').trim().slice(0, 500);

  const { data, error } = await admin.rpc('review_shop_owner_application', {
    p_application_id: appId,
    p_decision: decision,
    p_reviewer: auth.profile.id,
    p_reason: reason || null
  });
  if (error) {
    const mapped = mapReviewError(error);
    return sendJson(res, mapped.status, mapped.body);
  }
  const application = Array.isArray(data) ? data[0] : data;
  return sendJson(res, 200, { application });
}

/* ------------------------------------------------------------------ */
async function listResetRequests(req, res, admin) {
  const status = queryParam(req, 'status') || 'active';
  let query = admin
    .from('password_reset_requests')
    .select(RESET_REQUEST_COLUMNS)
    .order('requested_at', { ascending: false })
    .limit(500);
  if (status === 'active') query = query.in('status', ['open', 'code_issued']);
  else if (['open', 'code_issued', 'completed', 'dismissed'].includes(status)) query = query.eq('status', status);
  else if (status !== 'all') return sendJson(res, 400, { error: 'Invalid status filter.' });

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = data || [];
  const users = await loadUsersById(admin, rows.flatMap((r) => [r.user_id, r.handled_by]));

  const requests = rows.map((r) => {
    const u = users.get(r.user_id) || {};
    const handler = r.handled_by ? users.get(r.handled_by) : null;
    return {
      ...r,
      handled_by_name: handler ? handler.name : null,
      name: u.name || '',
      phone: u.phone || '',
      email: u.email || '',
      role: u.role || ''
    };
  });
  return sendJson(res, 200, { requests });
}

async function issueResetCode(res, admin, auth, rawId) {
  const reqId = parseId(rawId);
  if (!reqId) return sendJson(res, 400, { error: 'Invalid request id.' });

  const code = generateResetCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS).toISOString();

  const { data, error } = await admin
    .from('password_reset_requests')
    .update({
      status: 'code_issued',
      reset_token_hash: hashResetCode(code),
      reset_token_expires_at: expiresAt,
      handled_by: auth.profile.id,
      handled_at: now.toISOString()
    })
    .eq('id', reqId)
    .in('status', ['open', 'code_issued'])
    .select(RESET_REQUEST_COLUMNS);
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    return sendJson(res, 409, { error: 'This request is already closed.' });
  }

  await audit(admin, auth.profile.id, 'reset_code_issued', 'password_reset_request', reqId, {
    user_id: data[0].user_id
  });
  // The plain code is returned exactly once so the owner can pass it to the user.
  return sendJson(res, 200, { request: data[0], code, expires_at: expiresAt });
}

async function dismissResetRequest(req, res, admin, auth, rawId) {
  const reqId = parseId(rawId);
  if (!reqId) return sendJson(res, 400, { error: 'Invalid request id.' });
  const body = parseBody(req);
  if (body.status !== 'dismissed') {
    return sendJson(res, 400, { error: 'Only status "dismissed" can be set here.' });
  }

  const { data, error } = await admin
    .from('password_reset_requests')
    .update({
      status: 'dismissed',
      reset_token_hash: null,
      reset_token_expires_at: null,
      handled_by: auth.profile.id,
      handled_at: new Date().toISOString()
    })
    .eq('id', reqId)
    .in('status', ['open', 'code_issued'])
    .select(RESET_REQUEST_COLUMNS);
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    return sendJson(res, 409, { error: 'This request is already closed.' });
  }

  await audit(admin, auth.profile.id, 'reset_request_dismissed', 'password_reset_request', reqId, {
    user_id: data[0].user_id
  });
  return sendJson(res, 200, { request: data[0] });
}

async function getOwnerRevenue(req, res, admin) {
  const monthFilter = queryParam(req, 'month') || 'all';
  const { data: ordersData, error } = await admin
    .from('orders')
    .select('id, status, payment_status, subtotal, delivery_fee, total, created_at, order_items(product_id, product_name_en, product_name_te, category, weight, unit_price, qty)')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  const allOrders = ordersData || [];
  const monthSet = new Set();
  allOrders.forEach((o) => {
    if (o.created_at) monthSet.add(String(o.created_at).slice(0, 7));
  });
  const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  const filtered =
    monthFilter === 'all'
      ? allOrders
      : allOrders.filter((o) => String(o.created_at || '').startsWith(monthFilter));

  let totalOrders = 0;
  let cancelledOrders = 0;
  let totalPacksSold = 0;
  let totalRevenue = 0;
  let collectedRevenue = 0;
  let pendingRevenue = 0;

  const catMap = new Map();
  const prodMap = new Map();

  for (const o of filtered) {
    if (o.status === 'cancelled') {
      cancelledOrders += 1;
      continue;
    }
    totalOrders += 1;
    const orderTotal = Number(o.total || 0);
    totalRevenue += orderTotal;
    if (o.payment_status === 'paid') collectedRevenue += orderTotal;
    else pendingRevenue += orderTotal;

    const seenCatsInOrder = new Set();
    for (const it of o.order_items || []) {
      const qty = Number(it.qty || 0);
      const rev = Number(it.unit_price || 0) * qty;
      totalPacksSold += qty;

      const catKey = String(it.category || 'other').toLowerCase();
      if (!catMap.has(catKey)) {
        catMap.set(catKey, { category: catKey, orders_count: 0, packs_sold: 0, revenue: 0 });
      }
      const c = catMap.get(catKey);
      if (!seenCatsInOrder.has(catKey)) {
        c.orders_count += 1;
        seenCatsInOrder.add(catKey);
      }
      c.packs_sold += qty;
      c.revenue += rev;

      const pKey = `${it.product_id || it.product_name_en}::${it.weight}`;
      if (!prodMap.has(pKey)) {
        prodMap.set(pKey, {
          product_id: it.product_id,
          product_name_en: it.product_name_en,
          product_name_te: it.product_name_te || '',
          category: catKey,
          weight: it.weight,
          packs_sold: 0,
          revenue: 0
        });
      }
      const p = prodMap.get(pKey);
      p.packs_sold += qty;
      p.revenue += rev;
    }
  }

  const byCategory = Array.from(catMap.values())
    .map((c) => ({ ...c, revenue: Number(c.revenue.toFixed(2)) }))
    .sort((a, b) => b.revenue - a.revenue);

  const byProduct = Array.from(prodMap.values())
    .map((p) => ({ ...p, revenue: Number(p.revenue.toFixed(2)) }))
    .sort((a, b) => b.revenue - a.revenue);

  return sendJson(res, 200, {
    month: monthFilter,
    months,
    summary: {
      total_orders: totalOrders,
      cancelled_orders: cancelledOrders,
      total_packs_sold: totalPacksSold,
      total_revenue: Number(totalRevenue.toFixed(2)),
      collected_revenue: Number(collectedRevenue.toFixed(2)),
      pending_revenue: Number(pendingRevenue.toFixed(2))
    },
    bestseller: byProduct[0] || null,
    by_category: byCategory,
    by_product: byProduct
  });
}
