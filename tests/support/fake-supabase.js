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
  if (name === 'product_revenue_view') return revenueView();
  if (!state.tables[name]) state.tables[name] = [];
  return state.tables[name];
}

/** Mirrors public.product_revenue_view (schema.sql Part 3): excludes cancelled orders. */
function revenueView() {
  const groups = new Map();
  for (const it of table('order_items')) {
    const order = table('orders').find((o) => o.id === it.order_id);
    if (!order || order.status === 'cancelled') continue;
    const key = [it.product_id, it.product_name_en, it.product_name_te, it.category, it.weight].join('|');
    const g = groups.get(key) || {
      product_id: it.product_id,
      product_name_en: it.product_name_en,
      product_name_te: it.product_name_te,
      category: it.category,
      weight: it.weight,
      total_qty_sold: 0,
      total_revenue: 0
    };
    g.total_qty_sold += it.qty;
    g.total_revenue = Number((g.total_revenue + it.unit_price * it.qty).toFixed(2));
    groups.set(key, g);
  }
  return [...groups.values()];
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
  const fill = (defaults) => {
    for (const [k, v] of Object.entries(defaults)) if (r[k] === undefined) r[k] = typeof v === 'function' ? v() : v;
  };
  if (name === 'products') {
    fill({ name_te: '', desc_en: '', desc_te: '', tag_en: null, tag_te: null, image_url: null, in_stock: true, created_at: nowIso, updated_at: nowIso });
  }
  if (name === 'product_variants') fill({ stock_count: null });
  if (name === 'areas') fill({ name_te: '', pincode: null, is_active: true, created_at: nowIso });
  if (name === 'orders') {
    fill({
      area_name_snapshot: '', payment_channel: null, payment_status: 'pending', razorpay_order_id: null,
      razorpay_payment_id: null, status: 'placed', delivery_fee: 0, delivery_agent_id: null,
      delivery_agent_name: null, delivery_agent_phone: null, created_at: nowIso, updated_at: nowIso
    });
  }
  if (name === 'order_items') fill({ product_name_te: '', product_id: null, variant_id: null });
  if (name === 'wishlists') fill({ created_at: nowIso });
  if (name === 'auth_events' || name === 'admin_audit_log') {
    r.created_at = r.created_at || nowIso();
    if (name === 'admin_audit_log' && r.details === undefined) r.details = {};
  }
  return { row: r };
}

function checkConstraints(name, row, ignoreRow, pending = []) {
  // pending: earlier rows of the same multi-row INSERT (checked against each other, like Postgres)
  const rows = [...table(name), ...pending].filter((r) => r !== ignoreRow);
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
  const notNull = (cols) => cols.find((c) => row[c] === null || row[c] === undefined);
  const check = (cond, label) => (cond ? null : dbError(`violates check constraint "${label}"`, '23514'));
  if (name === 'products') {
    const missing = notNull(['name_en', 'category']);
    if (missing) return dbError(`null value in column "${missing}" violates not-null constraint`, '23502');
  }
  if (name === 'product_variants') {
    const missing = notNull(['product_id', 'weight', 'price']);
    if (missing) return dbError(`null value in column "${missing}" violates not-null constraint`, '23502');
    if (!table('products').some((p) => p.id === row.product_id)) return dbError('violates foreign key constraint', '23503');
    const bad = check(row.price >= 0, 'product_variants_price_check') ||
      check(row.stock_count === null || (Number.isInteger(row.stock_count) && row.stock_count >= 0), 'product_variants_stock_count_check');
    if (bad) return bad;
    if (rows.some((r) => r.product_id === row.product_id && r.weight === row.weight)) {
      return dbError('duplicate key value violates unique constraint "product_variants_product_id_weight_key"', '23505');
    }
  }
  if (name === 'areas' && notNull(['name_en'])) return dbError('null value in column "name_en"', '23502');
  if (name === 'wishlists') {
    if (!table('users').some((u) => u.id === row.user_id)) return dbError('violates foreign key constraint', '23503');
    if (!table('products').some((p) => p.id === row.product_id)) {
      return dbError('insert or update on table "wishlists" violates foreign key constraint "fk_wishlists_product"', '23503');
    }
    if (rows.some((r) => r.user_id === row.user_id && r.product_id === row.product_id)) {
      return dbError('duplicate key value violates unique constraint "wishlists_user_id_product_id_key"', '23505');
    }
  }
  if (name === 'orders') {
    const missing = notNull(['order_code', 'user_id', 'address', 'customer_name', 'customer_phone', 'subtotal', 'total']);
    if (missing) return dbError(`null value in column "${missing}" violates not-null constraint`, '23502');
    const bad = check(['morning', 'evening'].includes(row.slot), 'orders_slot_check') ||
      check(['upi', 'cod'].includes(row.payment_method), 'orders_payment_method_check') ||
      check(row.payment_channel === null || ['gpay', 'phonepe', 'cod'].includes(row.payment_channel), 'orders_payment_channel_check') ||
      check(['pending', 'paid', 'refund_needed'].includes(row.payment_status), 'orders_payment_status_check') ||
      check(['placed', 'confirmed', 'out_for_delivery', 'delivered', 'cancelled'].includes(row.status), 'orders_status_check');
    if (bad) return bad;
    if (rows.some((r) => r.order_code === row.order_code)) {
      return dbError('duplicate key value violates unique constraint "orders_order_code_key"', '23505');
    }
  }
  if (name === 'order_items') {
    const bad = check(Number.isInteger(row.qty) && row.qty > 0, 'order_items_qty_check') || check(row.unit_price >= 0, 'order_items_unit_price_check');
    if (bad) return bad;
  }
  return null;
}

/** ON DELETE behaviour of the store tables (schema.sql Parts 1-3). */
function afterDelete(name, removed) {
  const ids = new Set(removed.map((r) => r.id));
  if (name === 'products') {
    state.tables.product_variants = table('product_variants').filter((v) => !ids.has(v.product_id)); // CASCADE
    state.tables.wishlists = table('wishlists').filter((w) => !ids.has(w.product_id)); // CASCADE
    for (const it of table('order_items')) if (ids.has(it.product_id)) it.product_id = null; // SET NULL
  }
  if (name === 'product_variants') {
    for (const it of table('order_items')) if (ids.has(it.variant_id)) it.variant_id = null;
  }
  if (name === 'areas') {
    for (const u of table('users')) if (ids.has(u.area_id)) u.area_id = null;
    for (const o of table('orders')) if (ids.has(o.area_id)) o.area_id = null;
  }
}

function deleteUserCascade(userId) {
  state.tables.users = table('users').filter((u) => u.id !== userId);
  state.tables.shop_owner_applications = table('shop_owner_applications').filter((a) => a.user_id !== userId);
  state.tables.password_reset_requests = table('password_reset_requests').filter((r) => r.user_id !== userId);
  for (const a of table('shop_owner_applications')) if (a.reviewed_by === userId) a.reviewed_by = null;
  for (const r of table('password_reset_requests')) if (r.handled_by === userId) r.handled_by = null;
}

/* ---------------- query builder ---------------- */

/**
 * Parses a PostgREST select string into { all, cols, embeds } — including
 * embedded relations such as "id, product_variants ( id, price )".
 */
function parseColumns(cols) {
  const text = String(cols || '*').replace(/\s+/g, ' ');
  const items = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      items.push(cur);
      cur = '';
    } else cur += ch;
  }
  items.push(cur);
  const sel = { all: false, cols: [], embeds: [] };
  for (const item of items.map((c) => c.trim()).filter(Boolean)) {
    const m = /^([a-z_]+)\s*\((.*)\)$/.exec(item);
    if (m) sel.embeds.push({ rel: m[1], sub: parseColumns(m[2]) });
    else if (item === '*') sel.all = true;
    else sel.cols.push(item);
  }
  return sel;
}

const singular = (n) => n.replace(/s$/, '');

/**
 * Embedded relation, resolved the way PostgREST does through foreign keys:
 * many-to-one when this row has <rel>_id (wishlists -> products),
 * otherwise one-to-many through <this table>_id (orders -> order_items).
 */
function embed(row, name, { rel, sub }) {
  const fk = `${singular(rel)}_id`;
  if (row[fk] !== undefined) {
    const parent = table(rel).find((r) => r.id === row[fk]);
    return parent ? project(parent, sub, rel) : null;
  }
  const back = `${singular(name)}_id`;
  return table(rel)
    .filter((r) => r[back] === row.id)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((r) => project(r, sub, rel));
}

function project(row, sel, name) {
  if (!sel) return clone(row);
  const out = sel.all || (sel.cols.length === 0 && sel.embeds.length === 0) ? clone(row) : {};
  for (const c of sel.cols) out[c] = row[c] === undefined ? null : clone(row[c]);
  for (const e of sel.embeds) out[e.rel] = embed(row, name, e);
  return out;
}

function likeRegex(pattern) {
  return new RegExp(`^${String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i');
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
    const re = likeRegex(pattern);
    this.filters.push((r) => re.test(String(r[col] || '')));
    return this;
  }

  /** PostgREST or(): "name_en.ilike.%x%,name_te.ilike.%x%" (ilike / eq). */
  or(expr) {
    const tests = String(expr)
      .split(',')
      .map((part) => {
        const [col, op, ...rest] = part.split('.');
        const val = rest.join('.');
        if (op === 'ilike') {
          const re = likeRegex(val);
          return (r) => re.test(String(r[col] || ''));
        }
        if (op === 'eq') return (r) => String(r[col]) === val;
        throw new Error(`fake or(): unsupported operator ${op}`);
      });
    this.filters.push((r) => tests.some((t) => t(r)));
    return this;
  }

  upsert(payload, { onConflict = 'id' } = {}) {
    this.op = 'upsert';
    this.payload = payload;
    this.conflictCols = onConflict.split(',').map((c) => c.trim());
    return this;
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
    const data = out.map((r) => project(r, this.columns, this.name));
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
        const cErr = checkConstraints(this.name, row, undefined, prepared);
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

    if (this.op === 'upsert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const written = [];
      for (const raw of list) {
        const existing = table(this.name).find((r) => this.conflictCols.every((c) => r[c] === raw[c]));
        if (existing) {
          const next = { ...existing, ...clone(raw) };
          const cErr = checkConstraints(this.name, next, existing);
          if (cErr) return { data: null, error: cErr };
          Object.assign(existing, clone(raw));
          written.push(existing);
        } else {
          const { row, error } = applyDefaults(this.name, clone(raw));
          if (error) return { data: null, error };
          const cErr = checkConstraints(this.name, row);
          if (cErr) return { data: null, error: cErr };
          table(this.name).push(row);
          written.push(row);
        }
      }
      if (!this.selectAfterWrite) return { data: null, error: null };
      return this.shape(written);
    }

    if (this.op === 'delete') {
      const rows = this.matching();
      state.tables[this.name] = table(this.name).filter((r) => !rows.includes(r));
      afterDelete(this.name, rows);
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

/* ---------------- RPC: mirrors supabase/schema.sql Part 4c / 4d ---------------- */

/** All-or-nothing: on any error every table is restored, like a rolled-back transaction. */
function transaction(fn) {
  const saved = clone(state.tables);
  const seq = clone(state.seq);
  try {
    return fn();
  } catch (err) {
    state.tables = saved;
    state.seq = seq;
    return { data: null, error: dbError(err.message, err.code || 'P0001') };
  }
}

function insertRow(name, raw) {
  const { row, error } = applyDefaults(name, raw);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const cErr = checkConstraints(name, row);
  if (cErr) throw Object.assign(new Error(cErr.message), { code: cErr.code });
  table(name).push(row);
  return row;
}

function placeOrder({ p_order, p_items }) {
  return transaction(() => {
    for (const item of p_items) {
      const v = table('product_variants').find((x) => x.id === Number(item.variant_id));
      const qty = Number(item.qty);
      if (!v || !(v.stock_count === null || v.stock_count >= qty)) throw new Error(`INSUFFICIENT_STOCK:${item.variant_id}`);
      if (v.stock_count !== null) v.stock_count -= qty;
    }
    const o = p_order;
    const order = insertRow('orders', {
      order_code: o.order_code,
      user_id: o.user_id,
      area_id: o.area_id === null || o.area_id === undefined ? null : Number(o.area_id),
      area_name_snapshot: o.area_name_snapshot || '',
      address: o.address,
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      slot: o.slot,
      payment_method: o.payment_method,
      payment_channel: o.payment_channel === undefined ? null : o.payment_channel,
      payment_status: 'pending',
      razorpay_order_id: o.razorpay_order_id === undefined ? null : o.razorpay_order_id,
      status: 'placed',
      subtotal: Number(o.subtotal),
      delivery_fee: Number(o.delivery_fee),
      total: Number(o.total)
    });
    for (const i of p_items) {
      insertRow('order_items', {
        order_id: order.id,
        product_id: Number(i.product_id),
        variant_id: Number(i.variant_id),
        product_name_en: i.product_name_en,
        product_name_te: i.product_name_te || '',
        category: i.category,
        weight: i.weight,
        unit_price: Number(i.unit_price),
        qty: Number(i.qty)
      });
    }
    return { data: clone(order), error: null };
  });
}

function cancelOrder({ p_order_id, p_user_id = null }) {
  return transaction(() => {
    const order = table('orders').find((o) => o.id === p_order_id);
    if (!order || (p_user_id !== null && order.user_id !== p_user_id)) throw new Error('ORDER_NOT_FOUND');
    if (['delivered', 'cancelled'].includes(order.status) || (p_user_id !== null && order.status !== 'placed')) {
      throw new Error(`INVALID_STATUS:${order.status}`);
    }
    for (const it of table('order_items').filter((x) => x.order_id === order.id && x.variant_id !== null)) {
      const v = table('product_variants').find((x) => x.id === it.variant_id);
      if (v && v.stock_count !== null) v.stock_count += it.qty;
    }
    order.status = 'cancelled';
    if (order.payment_status === 'paid') order.payment_status = 'refund_needed';
    order.updated_at = nowIso();
    return { data: clone(order), error: null };
  });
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
      if (fn === 'place_order') return placeOrder(params);
      if (fn === 'cancel_order') return cancelOrder(params);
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
