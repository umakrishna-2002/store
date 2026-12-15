/* Phase 1 (Marketplace): Role-based account screens
 * Retailer home • Shop Owner home • Pending / Rejected status • Main Owner dashboard.
 * Where a user lands is decided by the server (`route` from /api/auth and
 * /api/account/me); every account API re-checks role + status on the server.
 */
(function () {
  const esc = (v) => window.Utils.escapeHtml(v);
  const fmt = (iso) => window.Utils.formatDateTime(iso);
  const t = (key) => (window.I18N ? window.I18N.t(key) : key);

  const ROUTE_VIEWS = {
    retailer: 'retailer-home',
    seller: 'seller-home',
    pending: 'account-status',
    rejected: 'account-status',
    owner: 'owner'
  };
  const ACCOUNT_VIEWS = Object.values(ROUTE_VIEWS);

  let currentRoute = null;
  let justSignedUp = false;
  let application = null; // shop-owner application details from /api/account/me
  let applicationRequested = false; // fetched once each time the status screen is opened

  const owner = {
    tab: 'users',
    appFilter: 'pending',
    userFilter: '',
    resetFilter: 'active',
    summary: null,
    applications: [],
    users: [],
    requests: [],
    revenue: null,
    revenueMonth: 'all',
    loaded: { applications: false, users: false, resets: false, revenue: false },
    rejectingId: null,
    issuedCodes: {}, // requestId → { code, expires_at } — shown once, kept only in memory
    busy: false,
    error: ''
  };

  function getUser() {
    return window.Api && window.Api.getUser ? window.Api.getUser() : null;
  }

  function isRetailRole(user) {
    return Boolean(user && (user.role === 'retailer' || user.role === 'customer'));
  }

  /** Same rule as routeFor() in api/_lib/auth.js — used only to pick a screen; the server enforces access. */
  function routeForUser(user) {
    if (!user) return null;
    if (user.role === 'owner') return 'owner';
    if (user.role === 'shop_owner') {
      if (user.account_status === 'approved') return 'seller';
      if (user.account_status === 'rejected') return 'rejected';
      return 'pending';
    }
    return 'retailer';
  }

  function isAccountView(view) {
    return ACCOUNT_VIEWS.includes(view);
  }

  function goToRoute(route, opts = {}) {
    if (!route || !ROUTE_VIEWS[route]) route = 'retailer';
    if (opts.justSignedUp !== undefined) justSignedUp = Boolean(opts.justSignedUp);
    if (opts.application !== undefined) application = opts.application;
    currentRoute = route;
    if (opts.application === undefined) applicationRequested = false;
    if (window.App) {
      const targetView = route === 'owner' ? 'admin' : route === 'retailer' ? 'shop' : ROUTE_VIEWS[route];
      window.App.switchView(targetView);
    }
  }

  function goHome() {
    const user = getUser();
    if (!user) return;
    goToRoute(currentRoute || routeForUser(user));
  }

  /* ------------------------------------------------------------------ */
  /* Server sync & error handling                                       */
  /* ------------------------------------------------------------------ */

  async function refreshFromServer({ reroute = true } = {}) {
    try {
      const data = await window.Api.getMe();
      application = data.application || null;
      if (window.App && window.App.setAuthUser) window.App.setAuthUser(data.user);
      if (reroute) goToRoute(data.route, { justSignedUp: false });
      return data;
    } catch (err) {
      handleApiError(err);
      return null;
    }
  }

  /** Returns true when the error was handled (session expired / access changed). */
  function handleApiError(err) {
    if (!err) return false;
    if (err.status === 401) {
      if (window.App) {
        window.App.logout({ silent: true });
        window.App.showToast(t('session_expired'));
      }
      return true;
    }
    if (err.status === 403 && err.data && err.data.code === 'PASSWORD_CHANGE_REQUIRED') {
      owner.error = '';
      owner.tab = 'account';
      renderOwner();
      return true;
    }
    if (err.status === 403 && err.data && err.data.route) {
      // Role or status changed on the server (e.g. approval revoked) — follow it.
      if (err.data.route !== routeForUser(getUser())) refreshFromServer();
      else if (window.App) window.App.showToast(err.message);
      return true;
    }
    if (err.status === 403) {
      if (window.App) window.App.showToast(err.message);
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Shared building blocks                                             */
  /* ------------------------------------------------------------------ */

  function statusChip(status) {
    const map = {
      active: 'chip-acct-active',
      approved: 'chip-acct-approved',
      pending: 'chip-acct-pending',
      rejected: 'chip-acct-rejected',
      open: 'chip-acct-pending',
      code_issued: 'chip-acct-info',
      completed: 'chip-acct-approved',
      dismissed: 'chip-acct-muted'
    };
    const label = t(`acct_status_${status}`);
    return `<span class="status-chip ${map[status] || 'chip-acct-muted'}">${esc(label)}</span>`;
  }

  function roleLabel(role) {
    return t(`role_label_${role}`);
  }

  function contactLine(user) {
    if (user.phone) return `+91 ${esc(user.phone)}`;
    if (user.username) return `@${esc(user.username)}`;
    return '—';
  }

  function heroCard(icon, kicker, title, text) {
    return `
      <div class="account-hero">
        <div class="account-hero-icon" aria-hidden="true">${icon}</div>
        <div class="account-hero-body">
          <div class="account-hero-kicker">${esc(kicker)}</div>
          <h2 class="account-hero-title">${esc(title)}</h2>
          <p class="account-hero-text">${esc(text)}</p>
        </div>
      </div>
    `;
  }

  function accountDetailsCard(user) {
    return `
      <div class="admin-card account-details">
        <div class="account-details-head">
          <strong>👤 ${esc(t('account_details'))}</strong>
          ${statusChip(user.account_status || 'active')}
        </div>
        <dl class="detail-list">
          <div><dt>${esc(t('customer_name'))}</dt><dd>${esc(user.name)}</dd></div>
          <div><dt>${esc(user.phone ? t('customer_phone') : t('auth_username_label'))}</dt><dd>${contactLine(user)}</dd></div>
          <div><dt>${esc(t('auth_email_label'))}</dt><dd>${esc(user.email || '—')}</dd></div>
          <div><dt>${esc(t('account_type'))}</dt><dd>${esc(roleLabel(user.role))}</dd></div>
          <div><dt>${esc(t('member_since'))}</dt><dd>${esc(fmt(user.created_at))}</dd></div>
        </dl>
        <button type="button" class="btn btn-outline btn-sm" data-account-action="logout">${esc(t('auth_logout_btn'))}</button>
      </div>
    `;
  }

  function changePasswordCard(intro = '') {
    return `
      <form class="admin-card js-change-password-form" novalidate>
        <strong>🔑 ${esc(t('change_password_title'))}</strong>
        ${intro ? `<p class="card-hint">${esc(intro)}</p>` : ''}
        <p class="auth-error hidden js-form-error" role="alert"></p>
        <label class="sr-only" for="cp-current-${esc(currentRoute)}">${esc(t('current_password_label'))}</label>
        <input id="cp-current-${esc(currentRoute)}" class="input" name="current_password" type="password" required
          autocomplete="current-password" placeholder="${esc(t('current_password_label'))}" />
        <label class="sr-only" for="cp-new-${esc(currentRoute)}">${esc(t('auth_new_password_label'))}</label>
        <input id="cp-new-${esc(currentRoute)}" class="input" name="new_password" type="password" required
          autocomplete="new-password" placeholder="${esc(t('auth_new_password_placeholder'))}" />
        <label class="sr-only" for="cp-confirm-${esc(currentRoute)}">${esc(t('auth_confirm_password_label'))}</label>
        <input id="cp-confirm-${esc(currentRoute)}" class="input" name="confirm_password" type="password" required
          autocomplete="new-password" placeholder="${esc(t('auth_confirm_password_label'))}" />
        <button class="btn btn-primary btn-sm" type="submit">${esc(t('change_password_btn'))}</button>
      </form>
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Retailer home (shop + orders shortcuts)          */
  /* ------------------------------------------------------------------ */

  function renderRetailerHome() {
    const el = document.getElementById('retailer-home-content');
    const user = getUser();
    if (!el || !user) return;
    el.innerHTML = `
      ${heroCard('🛒', t('retailer_home_kicker'), `${t('home_welcome')} ${user.name || ''}`.trim(), t('retailer_home_text'))}
      <div class="admin-card phase-note">
        <strong>🛒 ${esc(t('retailer_shop_title'))}</strong>
        <p class="card-hint">${esc(t('retailer_phase_note'))}</p>
        <div class="admin-actions">
          <button type="button" class="btn btn-primary btn-sm" data-account-action="browse">${esc(t('retailer_browse_btn'))}</button>
          <button type="button" class="btn btn-outline btn-sm" data-account-action="orders">${esc(t('retailer_orders_btn'))}</button>
        </div>
      </div>
      ${accountDetailsCard(user)}
      ${changePasswordCard()}
    `;
    // Confirm access on the server (role + active status)
    if (isRetailRole(user) && window.Api && window.Api.getRetailerHome) {
      window.Api.getRetailerHome().catch(handleApiError);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Shop Owner home (approved only — product tools arrive in Phase 2)  */
  /* ------------------------------------------------------------------ */

  function renderSellerHome() {
    const el = document.getElementById('seller-home-content');
    const user = getUser();
    if (!el || !user) return;
    el.innerHTML = `
      ${heroCard('🏪', t('seller_home_kicker'), `${t('home_welcome')} ${user.name || ''}`.trim(), t('seller_home_text'))}
      <div class="admin-card phase-note">
        <strong>🌱 ${esc(t('coming_soon'))}</strong>
        <p class="card-hint">${esc(t('seller_phase_note'))}</p>
      </div>
      ${accountDetailsCard(user)}
      ${changePasswordCard()}
    `;
    // The server decides whether this account may see seller pages.
    if (window.Api && window.Api.getSellerHome) {
      window.Api.getSellerHome().catch(handleApiError);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Pending / Rejected Shop Owner status                               */
  /* ------------------------------------------------------------------ */

  function renderAccountStatus() {
    const el = document.getElementById('account-status-content');
    const user = getUser();
    if (!el || !user) return;
    const rejected = currentRoute === 'rejected';
    const submittedAt = application && application.submitted_at ? application.submitted_at : user.created_at;

    let hero;
    if (rejected) {
      hero = heroCard('🍂', t('seller_status_kicker'), t('status_rejected_title'), t('status_rejected_text'));
    } else if (justSignedUp) {
      hero = heroCard('✅', t('seller_status_kicker'), t('status_submitted_title'), t('status_submitted_text'));
    } else {
      hero = heroCard('⏳', t('seller_status_kicker'), t('status_pending_title'), t('status_pending_text'));
    }

    const reason = rejected && application && application.rejection_reason;
    if (!applicationRequested) {
      // Load submitted date / review details / rejection reason from the server.
      applicationRequested = true;
      refreshFromServer({ reroute: false }).then((data) => {
        if (!data) return;
        if (routeForUser(data.user) !== currentRoute) goToRoute(routeForUser(data.user), { application: data.application || null });
        else if (currentRoute === 'pending' || currentRoute === 'rejected') renderAccountStatus();
      });
    }
    el.innerHTML = `
      <div id="account-status-card" class="account-status ${rejected ? 'is-rejected' : 'is-pending'}" data-status="${rejected ? 'rejected' : 'pending'}">
        ${hero}
      </div>
      <div class="admin-card">
        <dl class="detail-list">
          <div><dt>${esc(t('customer_name'))}</dt><dd>${esc(user.name)}</dd></div>
          <div><dt>${esc(t('customer_phone'))}</dt><dd>${contactLine(user)}</dd></div>
          <div><dt>${esc(t('submitted_on'))}</dt><dd>${esc(fmt(submittedAt))}</dd></div>
          <div><dt>${esc(t('status_label'))}</dt><dd>${statusChip(rejected ? 'rejected' : 'pending')}</dd></div>
          ${rejected && application && application.reviewed_at ? `<div><dt>${esc(t('reviewed_on'))}</dt><dd>${esc(fmt(application.reviewed_at))}</dd></div>` : ''}
          ${reason ? `<div><dt>${esc(t('rejection_reason'))}</dt><dd>${esc(reason)}</dd></div>` : ''}
        </dl>
        ${rejected ? `<p class="card-hint next-step">👉 ${esc(t('status_rejected_next'))}</p>` : `<p class="card-hint">${esc(t('status_pending_next'))}</p>`}
        <div class="btn-row">
          <button type="button" class="btn btn-primary btn-sm" data-account-action="refresh-status">${esc(t('check_status_btn'))}</button>
          <button type="button" class="btn btn-outline btn-sm" data-account-action="logout">${esc(t('auth_logout_btn'))}</button>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Main Owner dashboard                                               */
  /* ------------------------------------------------------------------ */

  function renderOwner() {
    const user = getUser();
    if (!user) return;

    const banner = document.getElementById('owner-password-banner');
    if (banner) {
      if (user.must_change_password) {
        banner.className = 'owner-banner';
        banner.innerHTML = `
          <strong>⚠️ ${esc(t('owner_temp_password_title'))}</strong>
          <p>${esc(t('owner_temp_password_text'))}</p>
          <button type="button" class="btn btn-accent btn-sm" data-owner-goto="account">${esc(t('change_password_btn'))}</button>
        `;
      } else {
        banner.className = 'hidden';
        banner.innerHTML = '';
      }
    }

    renderOwnerKpis();
    document.querySelectorAll('[data-owner-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ownerTab === owner.tab);
    });
    document.querySelectorAll('.owner-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `owner-${owner.tab}-panel`);
    });

    if (owner.tab === 'applications') renderApplicationsPanel();
    if (owner.tab === 'users') renderUsersPanel();
    if (owner.tab === 'revenue') renderRevenuePanel();
    if (owner.tab === 'resets') renderResetsPanel();
    if (owner.tab === 'account') renderOwnerAccountPanel();
  }

  function renderOwnerKpis() {
    const strip = document.getElementById('owner-kpi-strip');
    const s = owner.summary;
    if (strip) {
      const val = (n) => (s ? esc(n) : '…');
      strip.innerHTML = `
        <div class="kpi-tile">
          <div class="kpi-value">${val(s && s.retailers)}</div>
          <div class="kpi-label">${esc(t('owner_kpi_retailers'))}</div>
        </div>
        <div class="kpi-tile ${s && s.activeResetRequests > 0 ? 'kpi-warn' : ''}">
          <div class="kpi-value" id="owner-kpi-resets">${val(s && s.activeResetRequests)}</div>
          <div class="kpi-label">${esc(t('owner_kpi_resets'))}</div>
        </div>
      `;
    }
    const setBadge = (id, n) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.textContent = String(n || 0);
      b.classList.toggle('hidden', !n);
    };
    setBadge('owner-applications-badge', s ? s.pendingApplications : 0);
    setBadge('owner-resets-badge', s ? s.activeResetRequests : 0);
  }

  function panelMessage(html) {
    return `<div class="empty-state">${html}</div>`;
  }

  function filterSelect(id, current, options) {
    return `
      <div class="owner-filter-row">
        <label for="${id}">${esc(t('owner_filter_show'))}</label>
        <select id="${id}" class="input owner-filter">
          ${options
            .map((o) => `<option value="${esc(o.value)}" ${o.value === current ? 'selected' : ''}>${esc(t(o.label))}</option>`)
            .join('')}
        </select>
      </div>
    `;
  }

  function renderApplicationsPanel() {
    const panel = document.getElementById('owner-applications-panel');
    if (!panel) return;
    const filter = filterSelect('owner-app-filter', owner.appFilter, [
      { value: 'pending', label: 'acct_status_pending' },
      { value: 'approved', label: 'acct_status_approved' },
      { value: 'rejected', label: 'acct_status_rejected' },
      { value: 'all', label: 'owner_filter_all' }
    ]);

    let body;
    if (owner.error) body = panelMessage(esc(owner.error));
    else if (!owner.loaded.applications) body = panelMessage(esc(t('loading')));
    else if (owner.applications.length === 0) body = panelMessage(`🌿 ${esc(t('owner_no_applications'))}`);
    else body = owner.applications.map(applicationCard).join('');

    panel.innerHTML = `${filter}<div class="card-stack">${body}</div>`;
  }

  function applicationCard(a) {
    const rejecting = owner.rejectingId === a.id;
    let actions = '';
    if (rejecting) {
      actions = `
        <div class="reject-box">
          <label for="reject-reason-${esc(a.id)}">${esc(t('owner_reject_reason_label'))}</label>
          <textarea id="reject-reason-${esc(a.id)}" class="textarea js-reject-reason" rows="2" maxlength="500"
            placeholder="${esc(t('owner_reject_reason_placeholder'))}"></textarea>
          <div class="btn-row">
            <button type="button" class="btn btn-danger btn-sm" data-app-action="confirm-reject" data-id="${esc(a.id)}">${esc(t('owner_confirm_reject'))}</button>
            <button type="button" class="btn btn-outline btn-sm" data-app-action="cancel-reject" data-id="${esc(a.id)}">${esc(t('cancel_btn'))}</button>
          </div>
        </div>
      `;
    } else if (a.status === 'pending') {
      actions = `
        <div class="btn-row">
          <button type="button" class="btn btn-primary btn-sm" data-app-action="approve" data-id="${esc(a.id)}">✓ ${esc(t('owner_approve'))}</button>
          <button type="button" class="btn btn-danger-outline btn-sm" data-app-action="reject" data-id="${esc(a.id)}">✕ ${esc(t('owner_reject'))}</button>
        </div>
      `;
    } else if (a.status === 'approved') {
      actions = `
        <div class="btn-row">
          <button type="button" class="btn btn-danger-outline btn-sm" data-app-action="reject" data-id="${esc(a.id)}">${esc(t('owner_revoke'))}</button>
        </div>
      `;
    } else if (a.status === 'rejected') {
      actions = `
        <div class="btn-row">
          <button type="button" class="btn btn-primary btn-sm" data-app-action="approve" data-id="${esc(a.id)}">✓ ${esc(t('owner_approve'))}</button>
        </div>
      `;
    }

    return `
      <div class="admin-card owner-card application-card" data-application-id="${esc(a.id)}">
        <div class="owner-card-head">
          <strong>${esc(a.name || '—')}</strong>
          ${statusChip(a.status)}
        </div>
        <dl class="detail-list">
          <div><dt>${esc(t('customer_phone'))}</dt><dd>${a.phone ? `+91 ${esc(a.phone)}` : '—'}</dd></div>
          <div><dt>${esc(t('auth_email_label'))}</dt><dd>${esc(a.email || '—')}</dd></div>
          <div><dt>${esc(t('submitted_on'))}</dt><dd>${esc(fmt(a.submitted_at))}</dd></div>
          ${a.reviewed_at ? `<div><dt>${esc(t('reviewed_on'))}</dt><dd>${esc(fmt(a.reviewed_at))}${a.reviewed_by_name ? ` · ${esc(a.reviewed_by_name)}` : ''}</dd></div>` : ''}
          ${a.rejection_reason ? `<div><dt>${esc(t('rejection_reason'))}</dt><dd>${esc(a.rejection_reason)}</dd></div>` : ''}
        </dl>
        ${actions}
      </div>
    `;
  }

  function renderUsersPanel() {
    const panel = document.getElementById('owner-users-panel');
    if (!panel) return;
    const filter = filterSelect('owner-user-filter', owner.userFilter, [
      { value: '', label: 'owner_filter_all' },
      { value: 'retailer', label: 'role_label_retailer' },
      { value: 'shop_owner', label: 'role_label_shop_owner' },
      { value: 'owner', label: 'role_label_owner' }
    ]);

    let body;
    if (owner.error) body = panelMessage(esc(owner.error));
    else if (!owner.loaded.users) body = panelMessage(esc(t('loading')));
    else if (owner.users.length === 0) body = panelMessage(`🌿 ${esc(t('owner_no_users'))}`);
    else {
      body = owner.users
        .map(
          (u) => `
          <div class="admin-card owner-card user-card">
            <div class="owner-card-head">
              <strong>${esc(u.name || '—')}</strong>
              ${statusChip(u.account_status)}
            </div>
            <dl class="detail-list">
              <div><dt>${esc(u.phone ? t('customer_phone') : t('auth_username_label'))}</dt><dd>${contactLine(u)}</dd></div>
              <div><dt>${esc(t('auth_email_label'))}</dt><dd>${esc(u.email || '—')}</dd></div>
              <div><dt>${esc(t('account_type'))}</dt><dd>${esc(roleLabel(u.role))}</dd></div>
              <div><dt>${esc(t('member_since'))}</dt><dd>${esc(fmt(u.created_at))}</dd></div>
              <div><dt>${esc(t('last_login'))}</dt><dd>${esc(fmt(u.last_login_at))}</dd></div>
            </dl>
          </div>
        `
        )
        .join('');
    }
    panel.innerHTML = `${filter}<div class="card-stack">${body}</div>`;
  }

  function renderResetsPanel() {
    const panel = document.getElementById('owner-resets-panel');
    if (!panel) return;
    const filter = filterSelect('owner-reset-filter', owner.resetFilter, [
      { value: 'active', label: 'owner_filter_active' },
      { value: 'completed', label: 'acct_status_completed' },
      { value: 'dismissed', label: 'acct_status_dismissed' },
      { value: 'all', label: 'owner_filter_all' }
    ]);

    let body;
    if (owner.error) body = panelMessage(esc(owner.error));
    else if (!owner.loaded.resets) body = panelMessage(esc(t('loading')));
    else if (owner.requests.length === 0) body = panelMessage(`🌿 ${esc(t('owner_no_resets'))}`);
    else body = owner.requests.map(resetCard).join('');

    panel.innerHTML = `
      ${filter}
      <p class="card-hint owner-reset-help">🔒 ${esc(t('owner_reset_help'))}</p>
      <div class="card-stack">${body}</div>
    `;
  }

  function resetCard(r) {
    const issued = owner.issuedCodes[r.id];
    const open = r.status === 'open' || r.status === 'code_issued';
    const codeBox =
      issued && r.status === 'code_issued'
        ? `
          <div class="reset-code-box" role="status">
            <div class="reset-code-label">${esc(t('owner_code_label'))}</div>
            <div class="reset-code" data-reset-code>${esc(issued.code)}</div>
            <div class="reset-code-hint">${esc(t('owner_code_hint'))} ${esc(fmt(issued.expires_at))}</div>
          </div>
        `
        : '';
    return `
      <div class="admin-card owner-card reset-card" data-reset-id="${esc(r.id)}">
        <div class="owner-card-head">
          <strong>${esc(r.name || '—')}</strong>
          ${statusChip(r.status)}
        </div>
        <dl class="detail-list">
          <div><dt>${esc(t('customer_phone'))}</dt><dd>${r.phone ? `+91 ${esc(r.phone)}` : '—'}</dd></div>
          <div><dt>${esc(t('auth_email_label'))}</dt><dd>${esc(r.email || '—')}</dd></div>
          <div><dt>${esc(t('account_type'))}</dt><dd>${esc(roleLabel(r.role))}</dd></div>
          <div><dt>${esc(t('requested_on'))}</dt><dd>${esc(fmt(r.requested_at))}</dd></div>
          ${r.handled_at ? `<div><dt>${esc(t('handled_on'))}</dt><dd>${esc(fmt(r.handled_at))}${r.handled_by_name ? ` · ${esc(r.handled_by_name)}` : ''}</dd></div>` : ''}
          ${r.status === 'code_issued' && r.reset_token_expires_at ? `<div><dt>${esc(t('code_expires'))}</dt><dd>${esc(fmt(r.reset_token_expires_at))}</dd></div>` : ''}
        </dl>
        ${codeBox}
        ${
          open
            ? `<div class="btn-row">
                <button type="button" class="btn btn-primary btn-sm" data-reset-action="code" data-id="${esc(r.id)}">🔑 ${esc(t(r.status === 'code_issued' ? 'owner_new_code' : 'owner_issue_code'))}</button>
                <button type="button" class="btn btn-outline btn-sm" data-reset-action="dismiss" data-id="${esc(r.id)}">${esc(t('owner_dismiss'))}</button>
              </div>`
            : ''
        }
      </div>
    `;
  }

  function renderRevenuePanel() {
    const panel = document.getElementById('owner-revenue-panel');
    if (!panel) return;
    if (!owner.loaded.revenue) {
      panel.innerHTML = `<div class="empty-state">${esc(t('loading'))}</div>`;
      window.Api.ownerGetRevenue(owner.revenueMonth)
        .then((data) => {
          owner.revenue = data;
          owner.loaded.revenue = true;
          renderRevenuePanel();
        })
        .catch((err) => {
          panel.innerHTML = `<div class="empty-state">${esc(err.message || t('error_generic'))}</div>`;
        });
      return;
    }

    const r = owner.revenue || {};
    const s = r.summary || {
      total_orders: 0,
      cancelled_orders: 0,
      total_packs_sold: 0,
      total_revenue: 0,
      collected_revenue: 0,
      pending_revenue: 0
    };
    const months = r.months || [];
    const monthOptions = [
      `<option value="all" ${owner.revenueMonth === 'all' ? 'selected' : ''}>All Time</option>`,
      ...months.map((m) => `<option value="${esc(m)}" ${owner.revenueMonth === m ? 'selected' : ''}>${esc(m)}</option>`)
    ].join('');

    const best = r.bestseller;
    const bestHtml = best
      ? `<div class="admin-card" style="background:var(--primary-soft);border-color:rgba(30,70,49,0.22);">
           <strong>🏆 Top Bestseller</strong>
           <div style="font-size:0.9rem;margin-top:2px;">
             <strong>${esc(best.product_name_en)} (${esc(best.weight)})</strong> — ${esc(best.packs_sold)} packs • <strong>₹${esc(best.revenue)}</strong>
           </div>
         </div>`
      : '';

    const catRows = (r.by_category || []).length === 0
      ? `<div class="empty-state" style="padding:10px 0;">No sales yet for this period.</div>`
      : (r.by_category || [])
          .map(
            (c) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px dashed var(--border);font-size:0.86rem;">
              <div>
                <strong style="text-transform:capitalize;">${esc(c.category)}</strong>
                <div style="font-size:0.76rem;color:var(--muted);">${esc(c.orders_count)} orders • ${esc(c.packs_sold)} packs sold</div>
              </div>
              <strong style="color:var(--primary);">₹${esc(c.revenue)}</strong>
            </div>`
          )
          .join('');

    const prodRows = (r.by_product || []).length === 0
      ? `<div class="empty-state" style="padding:10px 0;">No items sold yet.</div>`
      : (r.by_product || [])
          .map(
            (p) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px dashed var(--border);font-size:0.86rem;">
              <div>
                <strong>${esc(p.product_name_en)}</strong> <span class="status-chip chip-confirmed" style="font-size:0.7rem;">${esc(p.weight)}</span>
                <div style="font-size:0.76rem;color:var(--muted);text-transform:capitalize;">${esc(p.category)} • ${esc(p.packs_sold)} packs sold</div>
              </div>
              <strong style="color:var(--primary);">₹${esc(p.revenue)}</strong>
            </div>`
          )
          .join('');

    panel.innerHTML = `
      <div class="owner-filter-row" style="margin-bottom:10px;">
        <label for="owner-revenue-month">Month</label>
        <select id="owner-revenue-month" class="select">${monthOptions}</select>
      </div>

      <div class="kpi-strip" style="margin-bottom:10px;">
        <div class="kpi-tile">
          <div class="kpi-value">₹${esc(s.total_revenue)}</div>
          <div class="kpi-label">Total Revenue</div>
        </div>
        <div class="kpi-tile">
          <div class="kpi-value" style="color:var(--success);">₹${esc(s.collected_revenue)}</div>
          <div class="kpi-label">Collected</div>
        </div>
        <div class="kpi-tile">
          <div class="kpi-value" style="color:var(--warning);">₹${esc(s.pending_revenue)}</div>
          <div class="kpi-label">Pending</div>
        </div>
      </div>

      <div class="kpi-strip" style="margin-bottom:10px;">
        <div class="kpi-tile">
          <div class="kpi-value">${esc(s.total_orders)}</div>
          <div class="kpi-label">Orders</div>
        </div>
        <div class="kpi-tile">
          <div class="kpi-value">${esc(s.total_packs_sold)}</div>
          <div class="kpi-label">Packs Sold</div>
        </div>
        <div class="kpi-tile">
          <div class="kpi-value">${esc(s.cancelled_orders)}</div>
          <div class="kpi-label">Cancelled</div>
        </div>
      </div>

      ${bestHtml}

      <div class="admin-card" style="margin-top:10px;">
        <strong>📦 By Category</strong>
        <div>${catRows}</div>
      </div>

      <div class="admin-card" style="margin-top:10px;">
        <strong>🌾 By Product &amp; Weight</strong>
        <div>${prodRows}</div>
      </div>
    `;
  }

  function renderOwnerAccountPanel() {
    const panel = document.getElementById('owner-account-panel');
    const user = getUser();
    if (!panel || !user) return;
    panel.innerHTML = `
      <div class="card-stack">
        ${changePasswordCard(user.must_change_password ? t('owner_temp_password_text') : '')}
        ${accountDetailsCard(user)}
      </div>
    `;
  }

  async function loadOwnerData({ tab = owner.tab } = {}) {
    owner.error = '';
    try {
      const summaryPromise = window.Api.ownerGetSummary();
      if (tab === 'applications') {
        const data = await window.Api.ownerGetApplications(owner.appFilter);
        owner.applications = data.applications || [];
        owner.loaded.applications = true;
      } else if (tab === 'users') {
        const data = await window.Api.ownerGetUsers(owner.userFilter);
        owner.users = data.users || [];
        owner.loaded.users = true;
      } else if (tab === 'resets') {
        const data = await window.Api.ownerGetResetRequests(owner.resetFilter);
        owner.requests = data.requests || [];
        owner.loaded.resets = true;
      }
      const summary = await summaryPromise;
      owner.summary = summary.summary || null;
    } catch (err) {
      if (handleApiError(err)) return;
      owner.error = err.message || t('error_generic');
    }
    if (currentRoute === 'owner') renderOwner();
  }

  function setOwnerTab(tab) {
    owner.tab = tab;
    owner.rejectingId = null;
    renderOwner();
    if (tab !== 'account') loadOwnerData({ tab });
  }

  async function withBusy(button, fn) {
    if (owner.busy) return;
    owner.busy = true;
    if (button) button.disabled = true;
    try {
      await fn();
    } catch (err) {
      if (!handleApiError(err) && window.App) window.App.showToast(err.message || t('error_generic'));
    } finally {
      owner.busy = false;
      if (button && document.body.contains(button)) button.disabled = false;
    }
  }

  async function reviewApplication(id, decision, reason, button) {
    await withBusy(button, async () => {
      await window.Api.ownerReviewApplication(id, decision, reason);
      owner.rejectingId = null;
      if (window.App) window.App.showToast(t(decision === 'approved' ? 'owner_approved_toast' : 'owner_rejected_toast'));
      await loadOwnerData({ tab: 'applications' });
    });
  }

  async function issueResetCode(id, button) {
    await withBusy(button, async () => {
      const data = await window.Api.ownerIssueResetCode(id);
      owner.issuedCodes[id] = { code: data.code, expires_at: data.expires_at };
      await loadOwnerData({ tab: 'resets' });
    });
  }

  async function dismissResetRequest(id, button) {
    await withBusy(button, async () => {
      await window.Api.ownerDismissResetRequest(id);
      delete owner.issuedCodes[id];
      if (window.App) window.App.showToast(t('owner_dismissed_toast'));
      await loadOwnerData({ tab: 'resets' });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Render dispatcher (called by App.switchView)                       */
  /* ------------------------------------------------------------------ */

  function render(view) {
    // Only ever show the screen that matches this account's role + status.
    // (The server refuses the data anyway; this keeps the UI honest too.)
    const user = getUser();
    if (!user) {
      if (window.App) window.App.switchView('shop');
      return;
    }
    const route = routeForUser(user);
    if (ROUTE_VIEWS[route] !== view) {
      goToRoute(route);
      return;
    }
    currentRoute = route;

    if (view === 'retailer-home') renderRetailerHome();
    if (view === 'seller-home') renderSellerHome();
    if (view === 'account-status') renderAccountStatus();
    if (view === 'owner') {
      owner.loaded = { applications: false, users: false, resets: false };
      owner.rejectingId = null;
      renderOwner();
      if (owner.tab !== 'account') loadOwnerData();
      else loadOwnerData({ tab: 'none' });
    }
  }

  /** Re-render the visible account screen (language change, user update). */
  function rerender() {
    const active = document.querySelector('.view.active');
    if (!active) return;
    const view = active.id.replace(/^view-/, '');
    if (!isAccountView(view)) return;
    if (view === 'owner') renderOwner();
    else render(view);
  }

  function resetState() {
    currentRoute = null;
    applicationRequested = false;
    justSignedUp = false;
    application = null;
    owner.tab = 'applications';
    owner.summary = null;
    owner.applications = [];
    owner.users = [];
    owner.requests = [];
    owner.issuedCodes = {};
    owner.rejectingId = null;
    owner.error = '';
    // Don't leave the previous user's details in hidden screens after logout.
    [
      'retailer-home-content',
      'seller-home-content',
      'account-status-content',
      'owner-password-banner',
      'owner-kpi-strip',
      'owner-applications-panel',
      'owner-users-panel',
      'owner-resets-panel',
      'owner-account-panel'
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
  }

  function updateSidebar(user) {
    const authBtn = document.getElementById('sidebar-auth-btn');
    const accountBtn = document.getElementById('sidebar-account-btn');
    if (authBtn) authBtn.classList.toggle('hidden', Boolean(user));
    if (accountBtn) accountBtn.classList.toggle('hidden', !user);
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                             */
  /* ------------------------------------------------------------------ */

  function showFormError(form, message) {
    const el = form.querySelector('.js-form-error');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
  }

  async function onChangePassword(form) {
    const fd = new FormData(form);
    const current = String(fd.get('current_password') || '');
    const next = String(fd.get('new_password') || '');
    const confirm = String(fd.get('confirm_password') || '');
    if (!current) return showFormError(form, t('current_password_required'));
    const problem = window.Utils.passwordProblemKey(next);
    if (problem) return showFormError(form, t(problem));
    if (next !== confirm) return showFormError(form, t('auth_password_mismatch'));
    if (next === current) return showFormError(form, t('password_same_as_current'));
    showFormError(form, '');

    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const data = await window.Api.changePassword({
        current_password: current,
        new_password: next,
        confirm_password: confirm
      });
      if (data.user && window.App) window.App.setAuthUser(data.user);
      form.reset();
      if (window.App) window.App.showToast(t('password_changed_toast'));
      if (currentRoute === 'owner') {
        owner.tab = 'applications';
        render('owner');
      }
    } catch (err) {
      if (!handleApiError(err)) showFormError(form, err.message || t('error_generic'));
    } finally {
      if (button && document.body.contains(button)) button.disabled = false;
    }
  }

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('.js-change-password-form');
    if (!form) return;
    e.preventDefault();
    onChangePassword(form);
  });

  document.addEventListener('click', (e) => {
    const accountAction = e.target.closest('[data-account-action]');
    if (accountAction) {
      const action = accountAction.dataset.accountAction;
      if (action === 'logout' && window.App) window.App.logout();
      if (action === 'browse' && window.App) window.App.switchView('shop');
      if (action === 'orders' && window.App) window.App.switchView('orders');
      if (action === 'refresh-status') {
        accountAction.disabled = true;
        refreshFromServer().finally(() => {
          if (document.body.contains(accountAction)) accountAction.disabled = false;
        });
      }
      return;
    }

    const ownerTabBtn = e.target.closest('[data-owner-tab]');
    if (ownerTabBtn) return setOwnerTab(ownerTabBtn.dataset.ownerTab);

    const gotoBtn = e.target.closest('[data-owner-goto]');
    if (gotoBtn) return setOwnerTab(gotoBtn.dataset.ownerGoto);

    const appBtn = e.target.closest('[data-app-action]');
    if (appBtn) {
      const id = Number(appBtn.dataset.id);
      const action = appBtn.dataset.appAction;
      if (action === 'approve') reviewApplication(id, 'approved', '', appBtn);
      if (action === 'reject') {
        owner.rejectingId = id;
        renderApplicationsPanel();
        const box = document.getElementById(`reject-reason-${id}`);
        if (box) box.focus();
      }
      if (action === 'cancel-reject') {
        owner.rejectingId = null;
        renderApplicationsPanel();
      }
      if (action === 'confirm-reject') {
        const card = appBtn.closest('.application-card');
        const reasonEl = card ? card.querySelector('.js-reject-reason') : null;
        reviewApplication(id, 'rejected', reasonEl ? reasonEl.value.trim() : '', appBtn);
      }
      return;
    }

    const resetBtn = e.target.closest('[data-reset-action]');
    if (resetBtn) {
      const id = Number(resetBtn.dataset.id);
      if (resetBtn.dataset.resetAction === 'code') issueResetCode(id, resetBtn);
      if (resetBtn.dataset.resetAction === 'dismiss') dismissResetRequest(id, resetBtn);
      return;
    }

    if (e.target.closest('#owner-refresh-btn')) {
      loadOwnerData();
      return;
    }

    if (e.target.closest('#sidebar-account-btn')) {
      if (window.App) window.App.closeSidebar();
      goHome();
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'owner-revenue-month') {
      owner.revenueMonth = e.target.value;
      owner.loaded.revenue = false;
      renderRevenuePanel();
      return;
    }
    if (e.target.id === 'owner-app-filter') {
      owner.appFilter = e.target.value;
      owner.loaded.applications = false;
      owner.rejectingId = null;
      renderApplicationsPanel();
      loadOwnerData({ tab: 'applications' });
    }
    if (e.target.id === 'owner-user-filter') {
      owner.userFilter = e.target.value;
      owner.loaded.users = false;
      renderUsersPanel();
      loadOwnerData({ tab: 'users' });
    }
    if (e.target.id === 'owner-reset-filter') {
      owner.resetFilter = e.target.value;
      owner.loaded.resets = false;
      renderResetsPanel();
      loadOwnerData({ tab: 'resets' });
    }
  });

  window.addEventListener('langchange', rerender);
  window.addEventListener('authchange', (e) => updateSidebar(e.detail && e.detail.user));

  /**
   * Called once on page load: a signed-in visitor skips the welcome screen and
   * goes to the screen the server says they belong on.
   * Returns true when a signed-in session was found.
   */
  function init() {
    const session = window.Api && window.Api.getSession ? window.Api.getSession() : null;
    const user = getUser();
    updateSidebar(session && user ? user : null);
    if (!session || !user) {
      if (user && !session && window.Api) window.Api.clearAuth(); // stale demo user without a real session
      return false;
    }
    goToRoute(routeForUser(user));
    refreshFromServer({ reroute: false }).then((data) => {
      if (data && data.route !== currentRoute) goToRoute(data.route);
      else if (data) rerender();
    });
    return true;
  }

  window.AccountView = {
    init,
    render,
    rerender,
    goToRoute,
    goHome,
    resetState,
    isAccountView,
    isRetailRole,
    routeForUser,
    refreshFromServer
  };
})();
