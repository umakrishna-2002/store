const { getPublicSupabase, getAdminSupabase, sendJson } = require('./_lib/supabase');
const { normalizePhone, phoneToInternalEmail, parseBody } = require('./_lib/auth');

/**
 * POST /api/auth
 * Body:
 *   - { action: 'signup', name, phone, password }
 *   - { action: 'login', phone, password }
 *   - { action: 'refresh', refresh_token }
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req);
    const action = String(body.action || '').toLowerCase();

    if (action === 'refresh') {
      const refreshToken = String(body.refresh_token || '').trim();
      if (!refreshToken) {
        return sendJson(res, 400, { error: 'refresh_token is required' });
      }
      const pub = getPublicSupabase();
      const { data, error } = await pub.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.session) {
        return sendJson(res, 401, { error: 'Session expired. Please log in again.' });
      }
      return sendJson(res, 200, {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at
        }
      });
    }

    const phone = normalizePhone(body.phone);
    const password = String(body.password || '');

    if (phone.length !== 10) {
      return sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
    }
    if (password.length < 6) {
      return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
    }

    const internalEmail = phoneToInternalEmail(phone);
    const pub = getPublicSupabase();
    const admin = getAdminSupabase();

    if (action === 'signup') {
      const name = String(body.name || '').trim();
      if (!name) {
        return sendJson(res, 400, { error: 'Full name is required.' });
      }

      // Check if phone already exists in public.users
      const { data: existing } = await admin
        .from('users')
        .select('id')
        .eq('phone', phone)
        .maybeSingle();

      if (existing) {
        return sendJson(res, 409, { error: 'An account with this phone number already exists. Please log in.' });
      }

      // Create auth user immediately confirmed (no email verification needed)
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: { name, phone }
      });

      if (createErr || !created.user) {
        return sendJson(res, 400, { error: createErr ? createErr.message : 'Failed to create account.' });
      }

      // Create matching public.users profile row
      const { data: profile, error: profErr } = await admin
        .from('users')
        .insert({
          id: created.user.id,
          name,
          phone,
          role: 'customer',
          preferred_lang: body.preferred_lang === 'te' ? 'te' : 'en'
        })
        .select('id, name, phone, email, role, area_id, address, preferred_lang')
        .single();

      if (profErr) {
        // Roll back auth user if profile insert fails
        await admin.auth.admin.deleteUser(created.user.id);
        return sendJson(res, 500, { error: 'Failed to save user profile', details: profErr.message });
      }

      // Sign in to issue a real 1-hour JWT + refresh token
      const { data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
        email: internalEmail,
        password
      });

      if (signInErr || !signInData.session) {
        return sendJson(res, 500, { error: 'Account created, but auto-login failed. Please log in.' });
      }

      return sendJson(res, 201, {
        user: profile,
        session: {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          expires_at: signInData.session.expires_at
        }
      });
    }

    if (action === 'login') {
      const { data: signInData, error: signInErr } = await pub.auth.signInWithPassword({
        email: internalEmail,
        password
      });

      if (signInErr || !signInData.session || !signInData.user) {
        return sendJson(res, 401, { error: 'Invalid phone number or password.' });
      }

      const { data: profile } = await admin
        .from('users')
        .select('id, name, phone, email, role, area_id, address, preferred_lang')
        .eq('id', signInData.user.id)
        .maybeSingle();

      return sendJson(res, 200, {
        user: profile || {
          id: signInData.user.id,
          name: signInData.user.user_metadata?.name || 'Customer',
          phone,
          role: 'customer',
          preferred_lang: 'en'
        },
        session: {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          expires_at: signInData.session.expires_at
        }
      });
    }

    return sendJson(res, 400, { error: 'Invalid action. Use "signup", "login", or "refresh".' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};
