const { getPublicSupabase, getAdminSupabase, sendJson, describeServerError } = require('./_lib/supabase');
const {
  PROFILE_COLUMNS,
  normalizePhone,
  isValidPhone,
  phoneToInternalEmail,
  usernameToInternalEmail,
  parseBody,
  routeFor
} = require('./_lib/auth');
const {
  cleanName,
  isValidEmail,
  isValidUsername,
  passwordProblem,
  safeEqual,
  clientIp,
  anyRateLimited,
  recordEvent,
  hashResetCode
} = require('./_lib/security');

const MIN = 60 * 1000;
const REFRESH_COOKIE = 'organic_refresh';
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days (sliding on refresh)
const SIGNUP_ROLES = ['retailer', 'shop_owner']; // Main Owner can never be chosen in public signup
const GENERIC_LOGIN_ERROR = 'Invalid phone number or password.';
const GENERIC_OWNER_ERROR = 'Invalid username or password.';
const TOO_MANY = 'Too many attempts. Please wait 15 minutes and try again.';
const FORGOT_MESSAGE =
  'If an account exists for this number, your request has been sent to the store owner. They will contact you with a reset code.';
const RESET_FAILED = 'Invalid or expired reset code.';

function isSecureRequest(req) {
  if (process.env.VERCEL === '1') return true;
  const proto = String((req && req.headers && req.headers['x-forwarded-proto']) || '').toLowerCase();
  if (proto === 'https') return true;
  return Boolean(req && req.socket && req.socket.encrypted);
}

function buildRefreshCookie(req, value, maxAgeSeconds) {
  const parts = [
    `${REFRESH_COOKIE}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'Path=/api/auth',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function setRefreshCookie(req, res, refreshToken) {
  if (!refreshToken) return;
  res.setHeader('Set-Cookie', buildRefreshCookie(req, refreshToken, REFRESH_COOKIE_MAX_AGE));
}

function clearRefreshCookie(req, res) {
  res.setHeader('Set-Cookie', buildRefreshCookie(req, '', 0));
}

function readRefreshCookie(req) {
  const header = String((req && req.headers && req.headers.cookie) || '');
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === REFRESH_COOKIE) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch (_) {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return '';
}

/** Public session returned to JS: short-lived access_token only (refresh_token lives in HttpOnly cookie). */
function sessionPayload(session) {
  return {
    access_token: session.access_token,
    expires_at: session.expires_at
  };
}

async function markLoggedIn(admin, profile) {
  const now = new Date().toISOString();
  const { error } = await admin.from('users').update({ last_login_at: now }).eq('id', profile.id);
  if (error) console.error('last_login_at update failed:', error.message);
  return { ...profile, last_login_at: now };
}

/**
 * POST /api/auth
 * Body:
 *   - { action: 'signup', name, phone, email?, password, confirm_password, role: 'retailer'|'shop_owner' }
 *   - { action: 'login', phone, password }                  (Retailers & Shop Owners)
 *   - { action: 'owner_login', username, password }         (Main Owner)
 *   - { action: 'forgot_password', phone }                  (creates a reset request for the owner)
 *   - { action: 'reset_password', phone, code, new_password, confirm_password }
 *   - { action: 'refresh', refresh_token }
 * Successful sign-in responses include `route`, decided on the server from role + status.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req);
    const action = String(body.action || '').toLowerCase();
    const ip = clientIp(req);

    if (action === 'logout') {
      clearRefreshCookie(req, res);
      return sendJson(res, 200, { logged_out: true });
    }

    if (action === 'refresh') {
      const refreshToken = readRefreshCookie(req) || String(body.refresh_token || '').trim();
      if (!refreshToken) {
        return sendJson(res, 401, { error: 'Session expired. Please log in again.' });
      }
      const pub = getPublicSupabase();
      const { data, error } = await pub.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.session) {
        clearRefreshCookie(req, res);
        return sendJson(res, 401, { error: 'Session expired. Please log in again.' });
      }
      setRefreshCookie(req, res, data.session.refresh_token);
      return sendJson(res, 200, { session: sessionPayload(data.session) });
    }

    if (action === 'signup') return await signup(req, body, ip, res);
    if (action === 'login') return await login(req, body, ip, res);
    if (action === 'owner_login') return await ownerLogin(req, body, ip, res);
    if (action === 'forgot_password') return await forgotPassword(body, ip, res);
    if (action === 'reset_password') return await resetPassword(body, ip, res);

    return sendJson(res, 400, {
      error: 'Invalid action. Use "signup", "login", "owner_login", "forgot_password", "reset_password", "refresh" or "logout".'
    });
  } catch (err) {
    console.error('/api/auth failed:', err && err.message);
    const problem = describeServerError(err);
    return sendJson(res, problem.status, { error: problem.error });
  }
};

/* ------------------------------------------------------------------ */
/* Sign up: Retailer (active) or Shop Owner (pending approval)        */
/* ------------------------------------------------------------------ */
async function signup(req, body, ip, res) {
  const name = cleanName(body.name);
  const phone = normalizePhone(body.phone);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const confirm = String(body.confirm_password === undefined ? '' : body.confirm_password);
  const role = String(body.role || '');

  if (!name) return sendJson(res, 400, { error: 'Full name is required.' });
  if (name.length > 100) return sendJson(res, 400, { error: 'Full name must be 100 characters or fewer.' });
  if (!isValidPhone(phone)) {
    return sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
  }
  if (email && !isValidEmail(email)) {
    return sendJson(res, 400, { error: 'Please enter a valid email address or leave it empty.' });
  }
  const pwdProblem = passwordProblem(password);
  if (pwdProblem) return sendJson(res, 400, { error: pwdProblem });
  if (password !== confirm) return sendJson(res, 400, { error: 'Passwords do not match.' });
  if (!SIGNUP_ROLES.includes(role)) {
    return sendJson(res, 400, { error: 'Please choose Retailer or Shop Owner.' });
  }

  const admin = getAdminSupabase();
  const pub = getPublicSupabase();

  if (await anyRateLimited(admin, [{ kind: 'signup', key: `ip:${ip}`, limit: 10, windowMs: 60 * MIN }])) {
    return sendJson(res, 429, { error: 'Too many sign-up attempts. Please try again later.' });
  }
  await recordEvent(admin, 'signup', `ip:${ip}`);

  const { data: existing, error: existErr } = await admin
    .from('users')
    .select('id')
    .eq('phone', phone)
    .maybeSingle();
  if (existErr) throw new Error(existErr.message);
  if (existing) {
    return sendJson(res, 409, { error: 'An account with this phone number already exists. Please sign in.' });
  }

  const internalEmail = phoneToInternalEmail(phone);
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: { name, phone }
  });
  if (createErr || !created || !created.user) {
    if (createErr && /already|registered|exists/i.test(createErr.message || '')) {
      return sendJson(res, 409, { error: 'An account with this phone number already exists. Please sign in.' });
    }
    throw new Error(createErr ? createErr.message : 'createUser returned no user');
  }

  const userId = created.user.id;
  const accountStatus = role === 'shop_owner' ? 'pending' : 'active';

  const { data: profile, error: profErr } = await admin
    .from('users')
    .insert({
      id: userId,
      name,
      phone,
      email: email || null,
      role,
      account_status: accountStatus,
      preferred_lang: body.preferred_lang === 'te' ? 'te' : 'en'
    })
    .select(PROFILE_COLUMNS)
    .single();

  if (profErr || !profile) {
    await admin.auth.admin.deleteUser(userId);
    if (profErr && (profErr.code === '23505' || /duplicate/i.test(profErr.message || ''))) {
      return sendJson(res, 409, { error: 'An account with this phone number already exists. Please sign in.' });
    }
    throw new Error(profErr ? profErr.message : 'profile insert returned no row');
  }

  if (role === 'shop_owner') {
    const { error: appErr } = await admin
      .from('shop_owner_applications')
      .insert({ user_id: userId, status: 'pending' });
    if (appErr) {
      // Deleting the auth user cascades to public.users
      await admin.auth.admin.deleteUser(userId);
      throw new Error(appErr.message);
    }
  }

  const { data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
    email: internalEmail,
    password
  });
  if (signInErr || !signInData || !signInData.session) {
    return sendJson(res, 201, { user: profile, route: routeFor(profile), session: null });
  }

  const user = await markLoggedIn(admin, profile);
  setRefreshCookie(req, res, signInData.session.refresh_token);
  return sendJson(res, 201, {
    user,
    route: routeFor(user),
    session: sessionPayload(signInData.session)
  });
}

/* ------------------------------------------------------------------ */
/* Sign in with phone + password (Retailers & Shop Owners)            */
/* ------------------------------------------------------------------ */
async function login(req, body, ip, res) {
  const phone = normalizePhone(body.phone);
  const password = String(body.password || '');

  if (!isValidPhone(phone)) {
    return sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
  }
  if (!password) return sendJson(res, 400, { error: 'Please enter your password.' });

  const admin = getAdminSupabase();
  const pub = getPublicSupabase();
  const phoneKey = `phone:${phone}`;
  const ipKey = `ip:${ip}`;

  const limited = await anyRateLimited(admin, [
    { kind: 'login_fail', key: phoneKey, limit: 5, windowMs: 15 * MIN },
    { kind: 'login_fail', key: ipKey, limit: 30, windowMs: 15 * MIN }
  ]);
  if (limited) return sendJson(res, 429, { error: TOO_MANY });

  const fail = async () => {
    await recordEvent(admin, 'login_fail', phoneKey);
    await recordEvent(admin, 'login_fail', ipKey);
    return sendJson(res, 401, { error: GENERIC_LOGIN_ERROR });
  };

  const { data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
    email: phoneToInternalEmail(phone),
    password
  });
  if (signInErr || !signInData || !signInData.session || !signInData.user) return fail();

  const { data: profile, error: profErr } = await admin
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('id', signInData.user.id)
    .maybeSingle();
  if (profErr) throw new Error(profErr.message);
  if (!profile || profile.role === 'owner') return fail();

  const user = await markLoggedIn(admin, profile);
  setRefreshCookie(req, res, signInData.session.refresh_token);
  return sendJson(res, 200, {
    user,
    route: routeFor(user),
    session: sessionPayload(signInData.session)
  });
}

/* ------------------------------------------------------------------ */
/* Main Owner sign in (username + password, env-based bootstrap)      */
/* ------------------------------------------------------------------ */
async function ownerLogin(req, body, ip, res) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');

  if (!isValidUsername(username) || !password) {
    return sendJson(res, 401, { error: GENERIC_OWNER_ERROR });
  }

  const admin = getAdminSupabase();
  const pub = getPublicSupabase();
  const userKey = `owner:${username}`;
  const ipKey = `ip:${ip}`;

  const limited = await anyRateLimited(admin, [
    { kind: 'owner_login_fail', key: userKey, limit: 5, windowMs: 15 * MIN },
    { kind: 'owner_login_fail', key: ipKey, limit: 30, windowMs: 15 * MIN }
  ]);
  if (limited) return sendJson(res, 429, { error: TOO_MANY });

  const fail = async () => {
    await recordEvent(admin, 'owner_login_fail', userKey);
    await recordEvent(admin, 'owner_login_fail', ipKey);
    return sendJson(res, 401, { error: GENERIC_OWNER_ERROR });
  };

  const internalEmail = usernameToInternalEmail(username);
  let { data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
    email: internalEmail,
    password
  });

  if (signInErr || !signInData || !signInData.session) {
    const bootstrapped = await bootstrapOwnerIfNeeded(admin, username, password, internalEmail);
    if (!bootstrapped) return fail();
    ({ data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
      email: internalEmail,
      password
    }));
    if (signInErr || !signInData || !signInData.session) return fail();
  }

  const { data: profile, error: profErr } = await admin
    .from('users')
    .select(PROFILE_COLUMNS)
    .eq('id', signInData.user.id)
    .maybeSingle();
  if (profErr) throw new Error(profErr.message);
  if (!profile || profile.role !== 'owner') return fail();

  const user = await markLoggedIn(admin, profile);
  setRefreshCookie(req, res, signInData.session.refresh_token);
  return sendJson(res, 200, {
    user,
    route: routeFor(user),
    session: sessionPayload(signInData.session)
  });
}

/**
 * First-time setup: when no Main Owner exists yet, the configured username
 * (OWNER_USERNAME, default "owner_owner") + OWNER_BOOTSTRAP_PASSWORD from the
 * server environment creates the owner account. Supabase Auth stores only a
 * bcrypt hash. The account is flagged must_change_password; in production the
 * owner API refuses to work until the password is changed.
 * Returns true if an owner account was created (or already raced into existence).
 */
async function bootstrapOwnerIfNeeded(admin, username, password, internalEmail) {
  const configuredUsername = String(process.env.OWNER_USERNAME || 'owner_owner').trim().toLowerCase();
  const bootstrapPassword = process.env.OWNER_BOOTSTRAP_PASSWORD || '';
  if (!bootstrapPassword || username !== configuredUsername) return false;
  if (!safeEqual(password, bootstrapPassword)) return false;

  const { data: owners, error: ownersErr } = await admin
    .from('users')
    .select('id')
    .eq('role', 'owner')
    .limit(1);
  if (ownersErr) throw new Error(ownersErr.message);
  if (owners && owners.length > 0) return false; // already set up: bootstrap password no longer works

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: { name: 'Main Owner', username }
  });
  if (createErr || !created || !created.user) {
    // Another request may have created it a moment ago — let the caller retry sign-in.
    return Boolean(createErr && /already|registered|exists/i.test(createErr.message || ''));
  }

  const { error: profErr } = await admin.from('users').insert({
    id: created.user.id,
    name: 'Main Owner',
    username,
    phone: null,
    role: 'owner',
    account_status: 'active',
    must_change_password: true
  });
  if (profErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new Error(profErr.message);
  }

  await admin.from('admin_audit_log').insert({
    actor_id: created.user.id,
    action: 'owner_bootstrapped',
    target_type: 'user',
    target_id: created.user.id,
    details: { username }
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* Forgot password: create a request the Main Owner can act on        */
/* ------------------------------------------------------------------ */
async function forgotPassword(body, ip, res) {
  const phone = normalizePhone(body.phone);
  if (!isValidPhone(phone)) {
    return sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
  }

  const admin = getAdminSupabase();
  const limited = await anyRateLimited(admin, [
    { kind: 'forgot', key: `phone:${phone}`, limit: 3, windowMs: 60 * MIN },
    { kind: 'forgot', key: `ip:${ip}`, limit: 10, windowMs: 60 * MIN }
  ]);
  if (limited) return sendJson(res, 429, { error: 'Too many requests. Please try again in an hour.' });
  await recordEvent(admin, 'forgot', `phone:${phone}`);
  await recordEvent(admin, 'forgot', `ip:${ip}`);

  const { data: user, error: userErr } = await admin
    .from('users')
    .select('id, role')
    .eq('phone', phone)
    .maybeSingle();
  if (userErr) throw new Error(userErr.message);

  if (user && user.role !== 'owner') {
    const { data: open, error: openErr } = await admin
      .from('password_reset_requests')
      .select('id')
      .eq('user_id', user.id)
      .in('status', ['open', 'code_issued'])
      .limit(1);
    if (openErr) throw new Error(openErr.message);
    if (!open || open.length === 0) {
      const { error: insErr } = await admin
        .from('password_reset_requests')
        .insert({ user_id: user.id, status: 'open' });
      // 23505: a parallel request just opened one (one active request per user,
      // enforced by password_reset_requests_one_active_key) — nothing more to do.
      if (insErr && insErr.code !== '23505') throw new Error(insErr.message);
    }
  }

  // Same answer whether or not the number is registered.
  return sendJson(res, 200, { message: FORGOT_MESSAGE });
}

/* ------------------------------------------------------------------ */
/* Reset password with the single-use code issued by the Main Owner   */
/* ------------------------------------------------------------------ */
async function resetPassword(body, ip, res) {
  const phone = normalizePhone(body.phone);
  const code = String(body.code || '');
  const newPassword = String(body.new_password || '');
  const confirm = String(body.confirm_password === undefined ? '' : body.confirm_password);

  if (!isValidPhone(phone)) {
    return sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
  }
  if (!code.trim()) return sendJson(res, 400, { error: 'Please enter the reset code.' });
  const pwdProblem = passwordProblem(newPassword);
  if (pwdProblem) return sendJson(res, 400, { error: pwdProblem });
  if (newPassword !== confirm) return sendJson(res, 400, { error: 'Passwords do not match.' });

  const admin = getAdminSupabase();
  const phoneKey = `phone:${phone}`;
  const ipKey = `ip:${ip}`;
  const limited = await anyRateLimited(admin, [
    { kind: 'reset_fail', key: phoneKey, limit: 5, windowMs: 15 * MIN },
    { kind: 'reset_fail', key: ipKey, limit: 20, windowMs: 15 * MIN }
  ]);
  if (limited) return sendJson(res, 429, { error: TOO_MANY });

  const fail = async () => {
    await recordEvent(admin, 'reset_fail', phoneKey);
    await recordEvent(admin, 'reset_fail', ipKey);
    return sendJson(res, 400, { error: RESET_FAILED });
  };

  const { data: user, error: userErr } = await admin
    .from('users')
    .select('id, role')
    .eq('phone', phone)
    .maybeSingle();
  if (userErr) throw new Error(userErr.message);
  if (!user || user.role === 'owner') return fail();

  const { data: requests, error: reqErr } = await admin
    .from('password_reset_requests')
    .select('id, reset_token_hash, reset_token_expires_at')
    .eq('user_id', user.id)
    .eq('status', 'code_issued')
    .order('handled_at', { ascending: false })
    .limit(1);
  if (reqErr) throw new Error(reqErr.message);

  const request = requests && requests[0];
  const notExpired =
    request && request.reset_token_expires_at && new Date(request.reset_token_expires_at).getTime() > Date.now();
  if (!request || !notExpired || !request.reset_token_hash || !safeEqual(hashResetCode(code), request.reset_token_hash)) {
    return fail();
  }

  // Claim the code first so it can only ever be used once.
  const { data: claimed, error: claimErr } = await admin
    .from('password_reset_requests')
    .update({ status: 'completed', completed_at: new Date().toISOString(), reset_token_hash: null })
    .eq('id', request.id)
    .eq('status', 'code_issued')
    .select('id');
  if (claimErr) throw new Error(claimErr.message);
  if (!claimed || claimed.length === 0) return fail();

  const { error: pwdErr } = await admin.auth.admin.updateUserById(user.id, { password: newPassword });
  if (pwdErr) {
    // Put the code back so the user can try again before it expires.
    await admin
      .from('password_reset_requests')
      .update({
        status: 'code_issued',
        completed_at: null,
        reset_token_hash: request.reset_token_hash
      })
      .eq('id', request.id);
    throw new Error(pwdErr.message);
  }

  return sendJson(res, 200, { message: 'Your password has been reset. Please sign in with your new password.' });
}
