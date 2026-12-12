/* Phase 2: Frontend API Client (/api/*) with JWT auto-refresh & PIN headers */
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
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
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

  async function refreshAccessToken() {
    const session = getSession();
    if (!session || !session.refresh_token) return null;
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'refresh', refresh_token: session.refresh_token })
    });
    if (!res.ok) {
      clearAuth();
      return null;
    }
    const data = await res.json();
    if (data.session) {
      setSession(data.session);
      return data.session.access_token;
    }
    return null;
  }

  async function request(url, { method = 'GET', body, auth = false, pinType = null } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    if (auth) {
      const session = getSession();
      if (session && session.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    }
    if (pinType === 'admin') headers['x-admin-pin'] = getAdminPin();
    if (pinType === 'delivery') headers['x-delivery-pin'] = getDeliveryPin();

    let res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    // Silently refresh 1-hour JWT once if expired
    if (res.status === 401 && auth) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        headers.Authorization = `Bearer ${newToken}`;
        res = await fetch(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined
        });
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
   * Hydrate window.Store with live Supabase products & areas when /api is reachable.
   * Gracefully falls back to Phase 1 mock data when opened statically without /api.
   */
  async function syncPublicCatalog() {
    if (!window.Store) return false;
    try {
      const [prodData, areaData] = await Promise.all([
        request('/api/products'),
        request('/api/areas')
      ]);

      if (Array.isArray(prodData.products) && prodData.products.length > 0) {
        // A product without any pack size can't be priced or added to cart
        const sellable = prodData.products.filter((p) => Array.isArray(p.variants) && p.variants.length > 0);
        const mapped = sellable.map((p) => ({
          id: p.id,
          category: p.category,
          name_en: p.name_en,
          name_te: p.name_te || p.name_en,
          desc_en: p.desc_en || '',
          desc_te: p.desc_te || '',
          tag_en: p.tag_en || '',
          tag_te: p.tag_te || '',
          image: p.image_url || '',
          emoji: '🌾',
          inStock: p.in_stock !== false,
          variants: (p.variants || []).map((v) => ({
            id: v.id,
            weight: v.weight,
            price: Number(v.price),
            stock: v.stock_count === null ? 999 : Number(v.stock_count)
          }))
        }));
        window.Store.products.splice(0, window.Store.products.length, ...mapped);
        if (window.Store.pruneCart) window.Store.pruneCart();
      }

      if (Array.isArray(areaData.areas) && areaData.areas.length > 0) {
        window.Store.areas.splice(0, window.Store.areas.length, ...areaData.areas);
      }

      if (window.ShopView && window.ShopView.render) window.ShopView.render();
      return true;
    } catch (_) {
      // Static local preview without /api — keep Phase 1 mock data seamlessly
      return false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    syncPublicCatalog();
  });

  window.Api = {
    getSession,
    setSession,
    getUser,
    setUser,
    clearAuth,
    getAdminPin,
    setAdminPin,
    getDeliveryPin,
    setDeliveryPin,
    syncPublicCatalog,
    // Public
    getProducts: (params = '') => request(`/api/products${params}`),
    getAreas: () => request('/api/areas'),
    // Customer Auth
    signup: async ({ name, phone, password, preferred_lang }) => {
      const data = await request('/api/auth', {
        method: 'POST',
        body: { action: 'signup', name, phone, password, preferred_lang }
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
    // Admin (PIN)
    adminGetOrders: (status = 'all') => request(`/api/admin/orders?status=${encodeURIComponent(status)}`, { pinType: 'admin' }),
    adminUpdateOrder: (id, payload) => request(`/api/admin/orders/${id}`, { method: 'PATCH', body: payload, pinType: 'admin' }),
    adminCreateProduct: (payload) => request('/api/admin/products', { method: 'POST', body: payload, pinType: 'admin' }),
    adminUpdateProduct: (id, payload) => request(`/api/admin/products/${id}`, { method: 'PATCH', body: payload, pinType: 'admin' }),
    adminDeleteProduct: (id) => request(`/api/admin/products/${id}`, { method: 'DELETE', pinType: 'admin' }),
    adminCreateArea: (payload) => request('/api/admin/areas', { method: 'POST', body: payload, pinType: 'admin' }),
    adminDeleteArea: (id) => request(`/api/admin/areas/${id}`, { method: 'DELETE', pinType: 'admin' }),
    adminGetRevenue: () => request('/api/admin/revenue', { pinType: 'admin' }),
    // Delivery (PIN)
    deliveryGetOrders: () => request('/api/delivery/orders', { pinType: 'delivery' }),
    deliveryMarkDelivered: (id) => request(`/api/delivery/orders/${id}/deliver`, { method: 'PATCH', pinType: 'delivery' })
  };
})();
