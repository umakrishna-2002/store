/* Frontend API client (/api/*): JWT auto-refresh, staff PIN headers, and loaders that fill window.Store */
(function () {
  const SESSION_KEY = 'organic_auth_session';
  const USER_KEY = 'organic_auth_user';
  const ADMIN_PIN_KEY = 'organic_admin_pin';
  const DELIVERY_PIN_KEY = 'organic_delivery_pin';

  function getSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function setSession(session) {
    try {
      if (session && session.access_token) {
        // Store only the short-lived access_token + expires_at; refresh_token stays in an HttpOnly cookie.
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ access_token: session.access_token, expires_at: session.expires_at || null })
        );
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (_) {}
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function setUser(user) {
    try {
      if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
      else localStorage.removeItem(USER_KEY);
    } catch (_) {}
  }

  function clearAuth() {
    setSession(null);
    setUser(null);
  }

  function getAdminPin() {
    try {
      return sessionStorage.getItem(ADMIN_PIN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setAdminPin(pin) {
    try {
      if (pin) sessionStorage.setItem(ADMIN_PIN_KEY, pin);
      else sessionStorage.removeItem(ADMIN_PIN_KEY);
    } catch (_) {}
  }

  function getDeliveryPin() {
    try {
      return sessionStorage.getItem(DELIVERY_PIN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setDeliveryPin(pin) {
    try {
      if (pin) sessionStorage.setItem(DELIVERY_PIN_KEY, pin);
      else sessionStorage.removeItem(DELIVERY_PIN_KEY);
    } catch (_) {}
  }

  const REFRESH_LEEWAY_SECONDS = 60;
  let refreshInFlight = null;

  function isSessionExpiringSoon(session) {
    if (!session || !session.expires_at) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return Number(session.expires_at) - REFRESH_LEEWAY_SECONDS <= nowSec;
  }

  /**
   * Single-flight JWT refresh: if multiple API calls need a refresh at the same
   * time (proactively within 60s of expires_at, or on 401), they all share one
   * in-flight Promise so the single-use refresh_token is never sent twice.
   */
  async function refreshAccessToken(failedToken = null) {
    if (refreshInFlight) return refreshInFlight;

    const session = getSession();
    if (!session) return null;

    // Skip network refresh if another request/tab already rotated the token
    if (failedToken && session.access_token && session.access_token !== failedToken) {
      return session.access_token;
    }
    if (!failedToken && session.access_token && !isSessionExpiringSoon(session)) {
      return session.access_token;
    }

    refreshInFlight = (async () => {
      let res;
      try {
        res = await fetch('/api/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refresh' })
        });
      } catch (_) {
        // Offline / network drop — keep local session intact
        return null;
      }

      if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
          clearAuth();
        }
        return null;
      }

      const data = await res.json().catch(() => ({}));
      if (data.session) {
        setSession(data.session);
        return data.session.access_token;
      }
      return null;
    })().finally(() => {
      refreshInFlight = null;
    });

    return refreshInFlight;
  }

  function logoutServer() {
    return fetch('/api/auth', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' })
    }).catch(() => {});
  }

  async function request(url, { method = 'GET', body, auth = false, pinType = null } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const isOwnerAdmin = pinType === 'admin' && getUser()?.role === 'owner' && Boolean(getSession());
    const useAuth = auth || isOwnerAdmin;

    if (useAuth) {
      let session = getSession();
      if (session && isSessionExpiringSoon(session)) {
        const refreshed = await refreshAccessToken().catch(() => null);
        if (refreshed) {
          headers.Authorization = `Bearer ${refreshed}`;
          session = getSession();
        }
      }
      if (!headers.Authorization && session && session.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    }
    if (pinType === 'admin' && !isOwnerAdmin) headers['x-admin-pin'] = getAdminPin();
    if (pinType === 'delivery') headers['x-delivery-pin'] = getDeliveryPin();

    const send = async () => {
      try {
        return await fetch(url, {
          method,
          credentials: 'same-origin',
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined
        });
      } catch (_) {
        const err = new Error(
          window.I18N ? window.I18N.t('error_offline') : "Can't reach the server. Please check your connection and try again."
        );
        err.status = 0;
        err.offline = true;
        throw err;
      }
    };

    let res = await send();

    // Silently refresh 1-hour JWT once if expired
    if (res.status === 401 && auth && getSession()) {
      const usedToken = headers.Authorization ? headers.Authorization.replace(/^Bearer\s+/i, '') : null;
      const newToken = await refreshAccessToken(usedToken).catch(() => null);
      if (newToken) {
        headers.Authorization = `Bearer ${newToken}`;
        res = await send();
      }
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /**
   * Load products + delivery areas from the database into window.Store.
   * `fresh` skips the 30-second CDN cache (used after the seller edits the catalogue).
   */
  async function loadCatalog({ fresh = false } = {}) {
    if (!window.Store) return false;
    const bust = fresh ? `?fresh=${Date.now()}` : '';
    try {
      const prodOpts = {
        auth: Boolean(getSession()),
        pinType: getAdminPin() ? 'admin' : null
      };
      const [prodData, areaData] = await Promise.all([
        request(`/api/products${bust}`, prodOpts),
        request(`/api/areas${bust}`)
      ]);
      window.Store.setCatalog(prodData.products, areaData.areas);
      return true;
    } catch (err) {
      window.Store.setCatalogError(err.message);
      return false;
    } finally {
      if (window.ShopView && window.ShopView.render) window.ShopView.render();
    }
  }

  /** True when the signed-in account may shop (retailer / customer, active). */
  function canShop() {
    const user = getUser();
    if (!user || !getSession()) return false;
    return window.AccountView ? window.AccountView.isRetailRole(user) : ['retailer', 'customer'].includes(user.role);
  }

  /** The signed-in retailer's own orders → window.Store.orders. */
  async function loadMyOrders() {
    if (!window.Store) return false;
    if (!canShop()) {
      window.Store.clearOrders();
      return false;
    }
    window.Store.setOrdersLoading();
    try {
      const data = await request('/api/orders', { auth: true });
      window.Store.setOrders(data.orders);
      return true;
    } catch (err) {
      window.Store.setOrdersError(err.message);
      return false;
    }
  }

  /** Saved products: the account's wishlist when signed in, else this browser's list. */
  async function loadFavorites() {
    if (!window.Store) return false;
    if (!canShop()) {
      window.Store.loadGuestFavorites();
      return false;
    }
    try {
      const data = await request('/api/wishlist', { auth: true });
      window.Store.useAccountFavorites(data.product_ids);
      return true;
    } catch (_) {
      window.Store.useAccountFavorites([]);
      return false;
    }
  }

  window.addEventListener('authchange', () => {
    loadCatalog({ fresh: true });
    loadFavorites();
  });

  document.addEventListener('DOMContentLoaded', () => {
    loadCatalog();
    loadFavorites().then(() => window.ShopView && window.ShopView.render && window.ShopView.render());
  });

  window.Api = {
    getSession,
    setSession,
    getUser,
    setUser,
    clearAuth,
    logoutServer,
    getAdminPin,
    setAdminPin,
    getDeliveryPin,
    setDeliveryPin,
    loadCatalog,
    loadMyOrders,
    loadFavorites,
    canShop,
    // Public
    getProducts: (params = '') => request(`/api/products${params}`),
    getAreas: () => request('/api/areas'),
    // Accounts: sign up / sign in (responses include the server-decided `route`)
    signup: async ({ name, phone, email, password, confirm_password, role, preferred_lang }) => {
      const data = await request('/api/auth', {
        method: 'POST',
        body: { action: 'signup', name, phone, email, password, confirm_password, role, preferred_lang }
      });
      if (data.session) setSession(data.session);
      if (data.user) setUser(data.user);
      return data;
    },
    login: async ({ phone, password }) => {
      const data = await request('/api/auth', {
        method: 'POST',
        body: { action: 'login', phone, password }
      });
      if (data.session) setSession(data.session);
      if (data.user) setUser(data.user);
      return data;
    },
    ownerLogin: async ({ username, password }) => {
      const data = await request('/api/auth', {
        method: 'POST',
        body: { action: 'owner_login', username, password }
      });
      if (data.session) setSession(data.session);
      if (data.user) setUser(data.user);
      return data;
    },
    forgotPassword: (phone) => request('/api/auth', { method: 'POST', body: { action: 'forgot_password', phone } }),
    resetPassword: ({ phone, code, new_password, confirm_password }) =>
      request('/api/auth', {
        method: 'POST',
        body: { action: 'reset_password', phone, code, new_password, confirm_password }
      }),
    // Signed-in account (role + status checked on the server for every call)
    getMe: async () => {
      const data = await request('/api/account/me', { auth: true });
      if (data.user) setUser(data.user);
      return data;
    },
    getRetailerHome: () => request('/api/account/retailer', { auth: true }),
    getSellerHome: () => request('/api/account/seller', { auth: true }),
    changePassword: ({ current_password, new_password, confirm_password }) =>
      request('/api/account/change-password', {
        method: 'POST',
        body: { current_password, new_password, confirm_password },
        auth: true
      }),
    // Main Owner
    ownerGetSummary: () => request('/api/account/owner/summary', { auth: true }),
    ownerGetRevenue: (month = 'all') =>
      request(`/api/account/owner/revenue?month=${encodeURIComponent(month)}`, { auth: true }),
    ownerGetApplications: (status = 'pending') =>
      request(`/api/account/owner/applications?status=${encodeURIComponent(status)}`, { auth: true }),
    ownerReviewApplication: (id, decision, reason) =>
      request(`/api/account/owner/applications/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { decision, reason },
        auth: true
      }),
    ownerGetUsers: (role = '') =>
      request(`/api/account/owner/users${role ? `?role=${encodeURIComponent(role)}` : ''}`, { auth: true }),
    ownerGetResetRequests: (status = 'active') =>
      request(`/api/account/owner/reset-requests?status=${encodeURIComponent(status)}`, { auth: true }),
    ownerIssueResetCode: (id) =>
      request(`/api/account/owner/reset-requests/${encodeURIComponent(id)}/code`, { method: 'POST', auth: true }),
    ownerDismissResetRequest: (id) =>
      request(`/api/account/owner/reset-requests/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status: 'dismissed' },
        auth: true
      }),
    // Customer Profile & Wishlist
    getProfile: () => request('/api/profile', { auth: true }),
    updateProfile: (payload) => request('/api/profile', { method: 'PUT', body: payload, auth: true }),
    getWishlist: () => request('/api/wishlist', { auth: true }),
    addWishlist: (product_id) => request('/api/wishlist', { method: 'POST', body: { product_id }, auth: true }),
    removeWishlist: (product_id) => request(`/api/wishlist?product_id=${product_id}`, { method: 'DELETE', auth: true }),
    // Customer Orders & Payments
    getOrders: () => request('/api/orders', { auth: true }),
    createOrder: (payload) => request('/api/orders/create', { method: 'POST', body: payload, auth: true }),
    verifyPayment: (payload) => request('/api/payments/verify', { method: 'POST', body: payload, auth: true }),
    cancelOrder: (order_id) => request('/api/orders/cancel', { method: 'POST', body: { order_id }, auth: true }),
    getCustomerPush: () => request('/api/account/push', { auth: true }),
    saveCustomerPush: (payload) => request('/api/account/push', { method: 'POST', body: payload, auth: true }),
    deleteCustomerPush: (payload = {}) => request('/api/account/push', { method: 'DELETE', body: payload, auth: true }),
    // Admin (PIN)
    adminGetOrders: (status = 'all') => request(`/api/admin/orders?status=${encodeURIComponent(status)}`, { pinType: 'admin' }),
    adminUpdateOrder: (id, payload) => request(`/api/admin/orders/${id}`, { method: 'PATCH', body: payload, pinType: 'admin' }),
    adminCreateProduct: (payload) => request('/api/admin/products', { method: 'POST', body: payload, pinType: 'admin' }),
    adminUpdateProduct: (id, payload) => request(`/api/admin/products/${id}`, { method: 'PATCH', body: payload, pinType: 'admin' }),
    adminDeleteProduct: (id) => request(`/api/admin/products/${id}`, { method: 'DELETE', pinType: 'admin' }),
    adminCreateArea: (payload) => request('/api/admin/areas', { method: 'POST', body: payload, pinType: 'admin' }),
    adminDeleteArea: (id) => request(`/api/admin/areas/${id}`, { method: 'DELETE', pinType: 'admin' }),
    adminGetRevenue: () => request('/api/admin/revenue', { pinType: 'admin' }),
    adminGetPush: () => request('/api/admin/push', { pinType: 'admin' }),
    adminSavePush: (payload) => request('/api/admin/push', { method: 'POST', body: payload, pinType: 'admin' }),
    adminDeletePush: (id) => request(`/api/admin/push/${id}`, { method: 'DELETE', pinType: 'admin' }),
    // Delivery (PIN)
    deliveryGetOrders: () => request('/api/delivery/orders', { pinType: 'delivery' }),
    deliveryMarkDelivered: (id) => request(`/api/delivery/orders/${id}/deliver`, { method: 'PATCH', pinType: 'delivery' })
  };
})();
