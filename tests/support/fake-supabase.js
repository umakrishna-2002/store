/**
 * In-memory stand-in for the Supabase JS client, used ONLY by the test
 * server (tests/support/test-server.js). It mimics the query-builder calls
 * the /api handlers make, the database constraints from supabase/schema.sql
 * that Phase 1 relies on, Supabase Auth, and the review_shop_owner_application
 * SQL function — so the real handlers can be exercised end to end.
 */
const crypto = require('crypto');

const IDENTITY_TABLES = new Set([
  'shop_owner_applications',
  'password_reset_requests',
  'auth_events',
  'admin_audit_log',
  'products',
  'product_variants',
  'areas',
  'orders',
  'order_items',
  'wishlists'
]);

const state = {
  tables: {},
  authUsers: new Map(), // id → { id, email, password, user_metadata }
  sessions: new Map(), // access_token → userId
  refresh: new Map(), // refresh_token → userId
  seq: {}
};

function reset() {
  state.tables = {
    users: [],
    shop_owner_applications: [],
    password_reset_requests: [],
    auth_events: [],
    admin_audit_log: [],
    products: [],
    product_variants: [],
    areas: [],
    orders: [],
    order_items: [],
    wishlists: []
  };
  state.authUsers.clear();
  state.sessions.clear();
  state.refresh.clear();
  state.seq = {};
}
reset();

const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const nowIso = () => new Date().toISOString();
const dbError = (message, code) => ({ message, code });

function table(name) {
  if (!state.tables[name]) state.tables[name] = [];
  return state.tables[name];
}

/* ---------------- constraints & defaults (from schema.sql) ---------------- */

function applyDefaults(name, row) {
  const r = { ...row };
  if (IDENTITY_TABLES.has(name)) {
    if (r.id !== undefined) return { error: dbError('cannot insert into identity column "id"', '428C9') };
    state.seq[name] = (state.seq[name] || 0) + 1;
    r.id = state.seq[name];
  }
  if (name === 'users') {
    r.name = r.name === undefined ? '' : r.name;
    r.phone = r.phone === undefined ? null : r.phone;
    r.username = r.username === undefined ? null : r.username;
    r.email = r.email === undefined ? null : r.email;
    r.role = r.role || 'customer';
    r.account_status = r.account_status || 'active';
    r.must_change_password = Boolean(r.must_change_password);
    r.area_id = r.area_id === undefined ? null : r.area_id;
    r.address = r.address === undefined ? '' : r.address;
    r.preferred_lang = r.preferred_lang || 'en';
    r.created_at = r.created_at || nowIso();
    r.updated_at = r.updated_at || nowIso();
    r.last_login_at = r.last_login_at === undefined ? null : r.last_login_at;
  }
  if (name === 'shop_owner_applications') {
    r.status = r.status || 'pending';
    r.submitted_at = r.submitted_at || nowIso();
    for (const k of ['reviewed_by', 'reviewed_at', 'rejection_reason']) if (r[k] === undefined) r[k] = null;
  }
  if (name === 'password_reset_requests') {
    r.status = r.status || 'open';
    r.requested_at = r.requested_at || nowIso();
    for (const k of ['handled_by', 'handled_at', 'reset_token_hash', 'reset_token_expires_at', 'completed_at']) {
      if (r[k] === undefined) r[k] = null;
    }
  }
  if (name === 'auth_events' || name === 'admin_audit_log') {
    r.created_at = r.created_at || nowIso();
    if (name === 'admin_audit_log' && r.details === undefined) r.details = {};
  }
  return { row: r };
}

function checkConstraints(name, row, ignoreRow) {
  const rows = table(name).filter((r) => r !== ignoreRow);
  if (name === 'users') {
    if (!state.authUsers.has(row.id)) return dbError('violates foreign key constraint "users_id_fkey"', '23503');
    if (!['customer', 'admin', 'delivery', 'retailer', 'shop_owner', 'owner'].includes(row.role)) {
      return dbError('violates check constraint "users_role_check"', '23514');
    }
    if (!['active', 'pending', 'approved', 'rejected'].includes(row.account_status)) {
      return dbError('violates check constraint "users_account_status_check"', '23514');
    }
    if (row.phone === null && row.username === null) {
      return dbError('violates check constraint "users_identifier_check"', '23514');
    }
    if (rows.some((r) => r.id === row.id)) return dbError('duplicate key value violates unique constraint "users_pkey"', '23505');
    if (row.phone !== null && rows.some((r) => r.phone === row.phone)) {
      return dbError('duplicate key value violates unique constraint "users_phone_key"', '23505');
    }
    if (row.username !== null && rows.some((r) => r.username && r.username.toLowerCase() === row.username.toLowerCase())) {
      return dbError('duplicate key value violates unique constraint "users_username_lower_key"', '23505');
    }
    // Part 6 (schema review)
    if (row.role === 'owner' && rows.some((r) => r.role === 'owner')) {
      return dbError('duplicate key value violates unique constraint "users_single_owner_key"', '23505');
    }
    const statusFitsRole =
      row.role === 'shop_owner'
        ? ['pending', 'approved', 'rejected'].includes(row.account_status)
        : row.account_status === 'active';
    if (!statusFitsRole) return dbError('violates check constraint "users_role_status_check"', '23514');
    if (row.phone !== null && !/^[0-9]{10}$/.test(row.phone)) {
      return dbError('violates check constraint "users_phone_format_check"', '23514');
    }
    if (row.username !== null && !/^[a-z0-9_.-]{3,40}$/.test(row.username)) {
      return dbError('violates check constraint "users_username_format_check"', '23514');
    }
  }
  if (name === 'shop_owner_applications') {
    if (!['pending', 'approved', 'rejected'].includes(row.status)) return dbError('violates check constraint', '23514');
    if (!table('users').some((u) => u.id === row.user_id)) return dbError('violates foreign key constraint', '23503');
    if (rows.some((r) => r.user_id === row.user_id)) {
      return dbError('duplicate key value violates unique constraint "shop_owner_applications_user_id_key"', '23505');
    }
  }
  if (name === 'password_reset_requests') {
    if (!['open', 'code_issued', 'completed', 'dismissed'].includes(row.status)) {
      return dbError('violates check constraint', '23514');
    }
    if (!table('users').some((u) => u.id === row.user_id)) return dbError('violates foreign key constraint', '23503');
    const active = ['open', 'code_issued'];
    if (active.includes(row.status) && rows.some((r) => r.user_id === row.user_id && active.includes(r.status))) {
      return dbError('duplicate key value violates unique constraint "password_reset_requests_one_active_key"', '23505');
    }
  }
  return null;
}

function deleteUserCascade(userId) {
  state.tables.users = table('users').filter((u) => u.id !== userId);
  state.tables.shop_owner_applications = table('shop_owner_applications').filter((a) => a.user_id !== userId);
  state.tables.password_reset_requests = table('password_reset_requests').filter((r) => r.user_id !== userId);
  for (const a of table('shop_owner_applications')) if (a.reviewed_by === userId) a.reviewed_by = null;
  for (const r of table('password_reset_requests')) if (r.handled_by === userId) r.handled_by = null;
}

/* ---------------- query builder ---------------- */

/** Top-level column names from a PostgREST select string (nested embeds ignored). */
function parseColumns(cols) {
  if (!cols || cols.trim() === '*') return null;
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of cols) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out
    .map((c) => c.trim())
    .filter(Boolean)
    .filter((c) => !c.includes('('));
}

function project(row, columns) {
  if (!columns) return clone(row);
  const out = {};
  for (const c of columns) out[c] = row[c] === undefined ? null : clone(row[c]);
  return out;
}

class Query {
  constructor(name) {
    this.name = name;
    this.op = 'select';
    this.filters = [];
    this.columns = null;
    this.selectAfterWrite = false;
    this.countMode = null;
    this.head = false;
    this.orderBy = null;
    this.limitN = null;
    this.singleMode = null;
    this.payload = null;
  }

  select(cols = '*', opts = {}) {
    if (this.op === 'select') {
      this.columns = parseColumns(cols);
      this.countMode = opts.count || null;
      this.head = Boolean(opts.head);
    } else {
      this.selectAfterWrite = true;
      this.columns = parseColumns(cols);
    }
    return this;
  }

  insert(payload) {
    this.op = 'insert';
    this.payload = payload;
    return this;
  }

  update(payload) {
    this.op = 'update';
    this.payload = payload;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col, val) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col, val) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  in(col, vals) {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }

  gte(col, val) {
    this.filters.push((r) => r[col] !== null && r[col] !== undefined && r[col] >= val);
    return this;
  }

  lte(col, val) {
    this.filters.push((r) => r[col] !== null && r[col] !== undefined && r[col] <= val);
    return this;
  }

  ilike(col, pattern) {
    const re = new RegExp(`^${String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i');
    this.filters.push((r) => re.test(String(r[col] || '')));
    return this;
  }

  or() {
    return this; // only used by product search, which Phase 1 tests don't exercise
  }

  order(col, { ascending = true } = {}) {
    this.orderBy = { col, ascending };
    return this;
  }

  limit(n) {
    this.limitN = n;
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybe';
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  then(resolve, reject) {
    let result;
    try {
      result = this.execute();
    } catch (err) {
      result = { data: null, error: dbError(err.message) };
    }
    return Promise.resolve(result).then(resolve, reject);
  }

  matching() {
    return table(this.name).filter((r) => this.filters.every((f) => f(r)));
  }

  shape(rows) {
    let out = rows;
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      out = [...out].sort((a, b) => {
        if (a[col] === b[col]) return 0;
        if (a[col] === null || a[col] === undefined) return 1;
        if (b[col] === null || b[col] === undefined) return -1;
        return (a[col] < b[col] ? -1 : 1) * (ascending ? 1 : -1);
      });
    }
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    const data = out.map((r) => project(r, this.columns));
    if (this.singleMode) {
      if (data.length > 1) return { data: null, error: dbError('multiple rows returned', 'PGRST116') };
      if (data.length === 0) {
        return this.singleMode === 'maybe'
          ? { data: null, error: null }
          : { data: null, error: dbError('no rows returned', 'PGRST116') };
      }
      return { data: data[0], error: null };
    }
    return { data, error: null };
  }

  execute() {
    if (this.op === 'select') {
      const rows = this.matching();
      if (this.head) return { data: null, count: rows.length, error: null };
      const res = this.shape(rows);
      if (this.countMode) res.count = rows.length;
      return res;
    }

    if (this.op === 'insert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const prepared = [];
      for (const raw of list) {
        const { row, error } = applyDefaults(this.name, clone(raw));
        if (error) return { data: null, error };
        const cErr = checkConstraints(this.name, row);
        if (cErr) return { data: null, error: cErr };
        prepared.push(row);
      }
      table(this.name).push(...prepared);
      if (!this.selectAfterWrite) return { data: null, error: null };
      return this.shape(prepared);
    }

    if (this.op === 'update') {
      const rows = this.matching();
      for (const r of rows) {
        const next = { ...r, ...clone(this.payload) };
        const cErr = checkConstraints(this.name, next, r);
        if (cErr) return { data: null, error: cErr };
      }
      for (const r of rows) Object.assign(r, clone(this.payload));
      if (!this.selectAfterWrite) return { data: null, error: null };
      return this.shape(rows);
    }

    if (this.op === 'delete') {
      const rows = this.matching();
      state.tables[this.name] = table(this.name).filter((r) => !rows.includes(r));
      if (!this.selectAfterWrite) return { data: null, error: null };
      return this.shape(rows);
    }
    return { data: null, error: dbError('unsupported operation') };
  }
}

/* ---------------- RPC: mirrors supabase/schema.sql Part 5f ---------------- */

function reviewShopOwnerApplication({ p_application_id, p_decision, p_reviewer, p_reason }) {
  if (!['approved', 'rejected'].includes(p_decision)) return { data: null, error: dbError('INVALID_DECISION', 'P0001') };
  const app = table('shop_owner_applications').find((a) => a.id === p_application_id);
  const reviewer = table('users').find((u) => u.id === p_reviewer && u.role === 'owner' && u.account_status === 'active');
  if (!reviewer) return { data: null, error: dbError('NOT_AUTHORIZED', 'P0001') };
  if (!app) return { data: null, error: dbError('APPLICATION_NOT_FOUND', 'P0001') };
  if (app.status === p_decision) return { data: null, error: dbError(`INVALID_STATUS:${app.status}`, 'P0001') };
  const user = table('users').find((u) => u.id === app.user_id && u.role === 'shop_owner');
  if (!user) return { data: null, error: dbError('APPLICATION_NOT_FOUND', 'P0001') };

  const reason = p_decision === 'rejected' ? String(p_reason || '').trim() || null : null;
  Object.assign(app, { status: p_decision, reviewed_by: p_reviewer, reviewed_at: nowIso(), rejection_reason: reason });
  Object.assign(user, { account_status: p_decision, updated_at: nowIso() });
  const { row } = applyDefaults('admin_audit_log', {
    actor_id: p_reviewer,
    action: `shop_owner_${p_decision}`,
    target_type: 'shop_owner_application',
    target_id: String(app.id),
    details: { user_id: app.user_id, reason }
  });
  table('admin_audit_log').push(row);
  return { data: clone(app), error: null };
}

/* ---------------- Supabase Auth ---------------- */

function issueSession(userId) {
  const access = `test-access-${crypto.randomBytes(12).toString('hex')}`;
  const refresh = `test-refresh-${crypto.randomBytes(12).toString('hex')}`;
  state.sessions.set(access, userId);
  state.refresh.set(refresh, userId);
  return {
    access_token: access,
    refresh_token: refresh,
    expires_at: Math.floor(Date.now() / 1000) + 3600
  };
}

const auth = {
  async signInWithPassword({ email, password }) {
    const user = [...state.authUsers.values()].find((u) => u.email === String(email).toLowerCase());
    if (!user || user.password !== password) {
      return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
    }
    return { data: { user: { id: user.id, email: user.email }, session: issueSession(user.id) }, error: null };
  },
  async getUser(token) {
    const id = state.sessions.get(token);
    const user = id && state.authUsers.get(id);
    if (!user) return { data: { user: null }, error: { message: 'invalid JWT' } };
    return { data: { user: { id: user.id, email: user.email } }, error: null };
  },
  async refreshSession({ refresh_token }) {
    const id = state.refresh.get(refresh_token);
    if (!id || !state.authUsers.has(id)) return { data: { session: null }, error: { message: 'invalid refresh token' } };
    state.refresh.delete(refresh_token);
    return { data: { session: issueSession(id) }, error: null };
  },
  admin: {
    async createUser({ email, password, user_metadata }) {
      const lower = String(email).toLowerCase();
      if ([...state.authUsers.values()].some((u) => u.email === lower)) {
        return { data: { user: null }, error: { message: 'A user with this email address has already been registered' } };
      }
      const id = crypto.randomUUID();
      state.authUsers.set(id, { id, email: lower, password, user_metadata: user_metadata || {} });
      return { data: { user: { id, email: lower } }, error: null };
    },
    async deleteUser(id) {
      state.authUsers.delete(id);
      deleteUserCascade(id);
      for (const [tok, uid] of state.sessions) if (uid === id) state.sessions.delete(tok);
      return { data: {}, error: null };
    },
    async updateUserById(id, { password }) {
      const user = state.authUsers.get(id);
      if (!user) return { data: null, error: { message: 'User not found' } };
      if (password !== undefined) user.password = password;
      return { data: { user: { id } }, error: null };
    }
  }
};

function createFakeClient() {
  return {
    from: (name) => new Query(name),
    rpc: async (fn, params) => {
      if (fn === 'review_shop_owner_application') return reviewShopOwnerApplication(params);
      return { data: null, error: dbError(`Could not find the function public.${fn}`, 'PGRST202') };
    },
    auth
  };
}

/** Snapshot for test assertions (auth passwords are deliberately excluded). */
function snapshot() {
  return {
    tables: clone(state.tables),
    authUsers: [...state.authUsers.values()].map((u) => ({ id: u.id, email: u.email }))
  };
}

module.exports = { createFakeClient, reset, snapshot, state };
