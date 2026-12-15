/* Client-side store: catalogue, areas and orders loaded from /api, plus the cart and saved products */
(function () {
  // Display only: the server recalculates prices and the delivery fee for every order.
  const FREE_DELIVERY_THRESHOLD = 500;
  const FLAT_DELIVERY_FEE = 40;
  const CART_KEY = 'organic_cart';
  const GUEST_FAVORITES_KEY = 'organic_favorites';

  const products = [];
  const areas = [];
  const orders = []; // the signed-in retailer's own orders

  // 'loading' until the first /api/products answer, then 'ready' or 'error'
  let catalogStatus = 'loading';
  let catalogError = '';
  let ordersStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
  let ordersError = '';

  /* ---------- Catalogue ---------- */

  /** API product → screen product. */
  function mapProduct(p) {
    return {
      id: Number(p.id),
      category: String(p.category || ''),
      name_en: p.name_en || '',
      name_te: p.name_te || p.name_en || '',
      desc_en: p.desc_en || '',
      desc_te: p.desc_te || '',
      tag_en: p.tag_en || '',
      tag_te: p.tag_te || '',
      image: p.image_url || '',
      emoji: '🌾',
      inStock: p.in_stock !== false,
      variants: (p.variants || []).map((v) => ({
        id: Number(v.id),
        weight: v.weight,
        price: v.price === null || v.price === undefined ? null : Number(v.price),
        // null in the database means "stock not tracked"
        stock: v.stock_count === null || v.stock_count === undefined ? null : Number(v.stock_count)
      }))
    };
  }

  function setCatalog(apiProducts, apiAreas) {
    // A product without any pack size can't be priced or added to the cart
    const mapped = (apiProducts || []).map(mapProduct).filter((p) => p.variants.length > 0);
    products.splice(0, products.length, ...mapped);
    areas.splice(
      0,
      areas.length,
      ...(apiAreas || []).map((a) => ({ id: Number(a.id), name_en: a.name_en, name_te: a.name_te || a.name_en, pincode: a.pincode || null }))
    );
    catalogStatus = 'ready';
    catalogError = '';
    pruneCart();
  }

  function setCatalogError(message) {
    catalogStatus = 'error';
    catalogError = message || '';
  }

  function findVariant(productId, weight) {
    const product = products.find((p) => p.id === Number(productId));
    const variant = product && product.variants.find((v) => v.weight === weight);
    return { product, variant };
  }

  /** Packs the customer may still add (Infinity when stock is not tracked). */
  function availableStock(product, variant) {
    if (!product || !variant || product.inStock === false) return 0;
    return variant.stock === null ? Infinity : Math.max(0, variant.stock);
  }

  /* ---------- Orders ---------- */

  /** API order (orders + order_items) → screen order. */
  function mapOrder(o) {
    return {
      id: Number(o.id),
      code: o.order_code || `#${o.id}`,
      customerName: o.customer_name || '',
      phone: o.customer_phone || '',
      areaId: o.area_id === null || o.area_id === undefined ? null : Number(o.area_id),
      areaName: o.area_name_snapshot || '',
      address: o.address || '',
      slot: o.slot || 'morning',
      paymentMethod: o.payment_method || 'cod', // 'cod' | 'upi'
      paymentChannel: o.payment_channel || '',
      paymentStatus: o.payment_status || 'pending', // 'pending' | 'paid' | 'refund_needed' | ...
      status: o.status || 'placed',
      subtotal: Number(o.subtotal || 0),
      deliveryFee: Number(o.delivery_fee || 0),
      total: Number(o.total || 0),
      deliveryAgentName: o.delivery_agent_name || '',
      createdAt: o.created_at || null,
      items: (o.items || o.order_items || []).map((it) => ({
        productId: it.product_id === null || it.product_id === undefined ? null : Number(it.product_id),
        variantId: it.variant_id === null || it.variant_id === undefined ? null : Number(it.variant_id),
        name_en: it.product_name_en || '',
        name_te: it.product_name_te || it.product_name_en || '',
        weight: it.weight || '',
        price: Number(it.unit_price || 0),
        qty: Number(it.qty || 0)
      }))
    };
  }

  function setOrders(apiOrders) {
    orders.splice(0, orders.length, ...(apiOrders || []).map(mapOrder));
    ordersStatus = 'ready';
    ordersError = '';
  }

  function setOrdersLoading() {
    ordersStatus = 'loading';
  }

  function setOrdersError(message) {
    ordersStatus = 'error';
    ordersError = message || '';
  }

  function clearOrders() {
    orders.splice(0, orders.length);
    ordersStatus = 'idle';
    ordersError = '';
  }

  /* ---------- Cart (kept in this browser until the order is placed) ---------- */

  // Cart lines: [{ productId, variantId, name_en, name_te, weight, price, qty }]
  let cart = [];
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (Array.isArray(saved)) cart = saved.filter((c) => c && c.productId && c.weight && c.qty > 0);
  } catch (_) {
    cart = [];
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (_) {
      // ignore storage errors
    }
  }

  function getCartSummary() {
    const itemCount = cart.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const deliveryFee = subtotal === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : FLAT_DELIVERY_FEE;
    return { itemCount, subtotal, deliveryFee, total: subtotal + deliveryFee };
  }

  /** Returns false when nothing could be added because the pack is out of stock. */
  function updateCart(productId, weight, delta) {
    const { product, variant } = findVariant(productId, weight);
    if (!product || !variant) return false;
    const maxQty = availableStock(product, variant);

    const existing = cart.find((c) => c.productId === product.id && c.weight === weight);
    let changed = true;
    if (existing) {
      const next = Math.min(existing.qty + delta, maxQty);
      changed = next !== existing.qty;
      existing.qty = next;
      if (existing.qty <= 0) cart = cart.filter((c) => c !== existing);
    } else if (delta > 0 && maxQty > 0) {
      cart.push({
        productId: product.id,
        variantId: variant.id,
        name_en: product.name_en,
        name_te: product.name_te,
        weight: variant.weight,
        price: variant.price,
        qty: Math.min(delta, maxQty)
      });
    } else {
      changed = false;
    }
    saveCart();
    return changed;
  }

  /**
   * After a catalogue refresh: drop lines whose pack no longer exists, take the
   * latest price/name, and never keep more packs than are in stock.
   */
  function pruneCart() {
    if (catalogStatus !== 'ready') return;
    cart = cart
      .map((c) => {
        const { product, variant } = findVariant(c.productId, c.weight);
        if (!product || !variant) return null;
        const qty = Math.min(c.qty, availableStock(product, variant));
        if (qty <= 0) return null;
        return { ...c, variantId: variant.id, name_en: product.name_en, name_te: product.name_te, price: variant.price, qty };
      })
      .filter(Boolean);
    saveCart();
  }

  function getCartQty(productId, weight) {
    const found = cart.find((c) => c.productId === Number(productId) && c.weight === weight);
    return found ? found.qty : 0;
  }

  function clearCart() {
    cart = [];
    saveCart();
  }

  /* ---------- Saved products (server wishlist when signed in, this browser for guests) ---------- */

  let favorites = [];
  let favoritesSource = 'guest'; // 'guest' | 'account'

  function loadGuestFavorites() {
    try {
      const saved = JSON.parse(localStorage.getItem(GUEST_FAVORITES_KEY) || '[]');
      favorites = Array.isArray(saved) ? saved.map(Number).filter(Boolean) : [];
    } catch (_) {
      favorites = [];
    }
    favoritesSource = 'guest';
  }
  loadGuestFavorites();

  function useAccountFavorites(productIds) {
    favorites = (productIds || []).map(Number).filter(Boolean);
    favoritesSource = 'account';
  }

  function isFavorite(productId) {
    return favorites.includes(Number(productId));
  }

  /** Changes the saved state on screen; returns the new state. Server sync is done by the caller. */
  function setFavorite(productId, saved) {
    const id = Number(productId);
    favorites = favorites.filter((f) => f !== id);
    if (saved) favorites.push(id);
    if (favoritesSource === 'guest') {
      try {
        localStorage.setItem(GUEST_FAVORITES_KEY, JSON.stringify(favorites));
      } catch (_) {
        // ignore storage quota errors
      }
    }
    return saved;
  }

  function toggleFavorite(productId) {
    return setFavorite(productId, !isFavorite(productId));
  }

  window.Store = {
    FREE_DELIVERY_THRESHOLD,
    FLAT_DELIVERY_FEE,
    products,
    areas,
    orders,
    get catalogStatus() {
      return catalogStatus;
    },
    get catalogError() {
      return catalogError;
    },
    get ordersStatus() {
      return ordersStatus;
    },
    get ordersError() {
      return ordersError;
    },
    get cart() {
      return cart;
    },
    get favoritesSource() {
      return favoritesSource;
    },
    mapOrder,
    setCatalog,
    setCatalogError,
    setOrders,
    setOrdersLoading,
    setOrdersError,
    clearOrders,
    findVariant,
    availableStock,
    getCartSummary,
    updateCart,
    getCartQty,
    clearCart,
    pruneCart,
    isFavorite,
    setFavorite,
    toggleFavorite,
    useAccountFavorites,
    loadGuestFavorites
  };
})();
