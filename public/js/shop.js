/* Customer storefront, cart, checkout, order tracking and profile — all data from /api */
(function () {
  const esc = window.Utils.escapeHtml;
  const safeImg = window.Utils.safeImageUrl;
  const fill = window.Utils.fill;
  const productGrid = document.getElementById('product-grid');
  const searchInput = document.getElementById('search-input');
  const sortSelect = document.getElementById('sort-select');
  const categoryPillsContainer = document.getElementById('category-pills');
  const cartBar = document.getElementById('cart-bar');
  const cartBarItems = document.getElementById('cart-bar-items');
  const cartBarTotal = document.getElementById('cart-bar-total');
  const promoText = document.getElementById('promo-text');
  const promoBar = document.getElementById('promo-progress-bar');
  const promoStrip = document.getElementById('promo-strip');
  const checkoutBody = document.getElementById('checkout-modal-body');
  const ordersList = document.getElementById('orders-list');
  const profileContent = document.getElementById('profile-content');
  const trackInput = document.getElementById('track-order-input');
  const trackBtn = document.getElementById('track-order-btn');

  const RAZORPAY_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

  let activeCategory = 'all';
  let searchQuery = '';
  let activeSort = 'featured';
  let trackFilter = '';
  let placingOrder = false;
  let profileCache = null; // GET /api/profile result for the signed-in retailer
  let profileStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
  let profileError = '';
  const selectedVariants = {}; // { [productId]: weight }

  function t(key) {
    return window.I18N ? window.I18N.t(key) : key;
  }

  function pick(obj, base) {
    return window.I18N ? window.I18N.pick(obj, base) : obj[`${base}_en`];
  }

  function toast(message) {
    if (window.App && window.App.showToast) window.App.showToast(message);
  }

  function canShop() {
    return Boolean(window.Api && window.Api.canShop && window.Api.canShop());
  }

  function getSelectedWeight(product) {
    const current = selectedVariants[product.id];
    if (!current || !product.variants.some((v) => v.weight === current)) {
      selectedVariants[product.id] = product.variants.length > 0 ? product.variants[0].weight : '';
    }
    return selectedVariants[product.id];
  }

  function isPackAvailable(product, variant) {
    return window.Store.availableStock(product, variant) > 0;
  }

  function renderCartBar() {
    const { itemCount, subtotal, total } = window.Store.getCartSummary();
    const threshold = window.Store.FREE_DELIVERY_THRESHOLD || 500;

    if (promoText && promoBar && promoStrip) {
      const pct = Math.min(100, Math.round((subtotal / threshold) * 100));
      promoBar.style.width = `${pct}%`;
      if (subtotal === 0) {
        promoText.textContent = t('free_delivery_banner');
        promoStrip.classList.remove('unlocked');
      } else if (subtotal < threshold) {
        promoText.textContent = t('free_delivery_more').replace('{amt}', String(threshold - subtotal));
        promoStrip.classList.remove('unlocked');
      } else {
        promoText.textContent = t('free_delivery_unlocked');
        promoStrip.classList.add('unlocked');
      }
    }

    if (itemCount === 0) {
      cartBar.classList.add('hidden');
      return;
    }
    cartBar.classList.remove('hidden');
    const unit = itemCount === 1 ? t('item_label') : t('items_label');
    cartBarItems.textContent = `${itemCount} ${unit}`;
    cartBarTotal.textContent = `₹${total}`;
  }

  function catalogStateHtml() {
    const status = window.Store.catalogStatus;
    if (status === 'loading') {
      return `<div class="empty-state" role="status">${esc(t('catalog_loading'))}</div>`;
    }
    if (status === 'error') {
      return `
        <div class="empty-state" role="alert">
          <p style="margin:0 0 4px;font-weight:600;">${esc(t('catalog_error'))}</p>
          <p style="margin:0 0 10px;font-size:0.85rem;">${esc(window.Store.catalogError || '')}</p>
          <button type="button" class="btn btn-primary btn-sm" data-action="retry-catalog">${esc(t('retry_btn'))}</button>
        </div>`;
    }
    return '';
  }

  function renderProducts() {
    if (window.Store.products.length === 0) {
      productGrid.innerHTML = catalogStateHtml() || `<div class="empty-state">${esc(t('catalog_empty'))}</div>`;
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    const filtered = window.Store.products.filter((p) => {
      const catOk =
        activeCategory === 'all' ||
        (activeCategory === 'saved' ? window.Store.isFavorite(p.id) : p.category === activeCategory);
      const searchOk = !q || p.name_en.toLowerCase().includes(q) || p.name_te.toLowerCase().includes(q);
      return catOk && searchOk;
    });

    if (filtered.length === 0) {
      productGrid.innerHTML = `<div class="empty-state">${esc(t('no_products_found'))}</div>`;
      return;
    }

    const getDisplayPrice = (p) => {
      const w = getSelectedWeight(p);
      const v = p.variants.find((item) => item.weight === w) || p.variants[0];
      return v ? v.price : 0;
    };

    if (activeSort === 'price-desc') {
      filtered.sort((a, b) => getDisplayPrice(b) - getDisplayPrice(a));
    } else if (activeSort === 'price-asc') {
      filtered.sort((a, b) => getDisplayPrice(a) - getDisplayPrice(b));
    }

    productGrid.innerHTML = filtered
      .map((p) => {
        const activeWeight = getSelectedWeight(p);
        const variant = p.variants.find((v) => v.weight === activeWeight) || p.variants[0];
        const qty = window.Store.getCartQty(p.id, variant.weight);
        const outOfStock = !isPackAvailable(p, variant);

        const thumbHtml = p.image
          ? `<img src="${safeImg(p.image)}" alt="${esc(pick(p, 'name'))}" loading="lazy" />`
          : `<span>${esc(p.emoji || '🌾')}</span>`;

        const variantsHtml = p.variants
          .map(
            (v) => `
            <button
              type="button"
              class="variant-btn ${v.weight === variant.weight ? 'active' : ''}"
              data-action="select-variant"
              data-id="${esc(p.id)}"
              data-weight="${esc(v.weight)}"
            >${esc(v.weight)}</button>`
          )
          .join('');

        const priceHidden = variant.price === null || variant.price === undefined;
        let actionHtml = '';
        if (priceHidden) {
          actionHtml = `
            <button
              type="button"
              class="btn btn-outline btn-sm"
              data-action="login-for-price"
            >${esc(t('login_for_price'))}</button>`;
        } else if (outOfStock && qty === 0) {
          actionHtml = `<span class="status-chip chip-cancelled">${esc(t('out_of_stock'))}</span>`;
        } else if (qty === 0) {
          actionHtml = `
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-action="add"
              data-id="${esc(p.id)}"
              data-weight="${esc(variant.weight)}"
            >+ ${esc(t('add_btn'))}</button>`;
        } else {
          actionHtml = `
            <div class="qty-stepper">
              <button type="button" data-action="dec" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">−</button>
              <span>${qty}</span>
              <button type="button" data-action="inc" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">+</button>
            </div>`;
        }

        const isFav = window.Store.isFavorite(p.id);
        const tagLabel = pick(p, 'tag');
        const tagHtml = tagLabel ? `<span class="prod-tag">${esc(tagLabel)}</span>` : '';
        const lowStockHtml =
          !outOfStock && typeof variant.stock === 'number' && variant.stock > 0 && variant.stock <= 5
            ? `<span class="low-stock-note">${esc(t('low_stock_only').replace('{n}', String(variant.stock)))}</span>`
            : '';

        return `
          <article class="card product-card" data-product-id="${esc(p.id)}">
            <div class="product-thumb-wrap">
              ${tagHtml}
              <button
                type="button"
                class="fav-btn ${isFav ? 'active' : ''}"
                data-action="toggle-fav"
                data-id="${esc(p.id)}"
                aria-label="Toggle favorite"
                aria-pressed="${isFav ? 'true' : 'false'}"
              >${isFav ? '❤️' : '🤍'}</button>
              <div class="product-thumb" data-action="open-detail" data-id="${esc(p.id)}">${thumbHtml}</div>
            </div>
            <div class="product-info">
              <div class="product-name" data-action="open-detail" data-id="${esc(p.id)}">${esc(pick(p, 'name'))}</div>
              <div class="product-meta">${esc(formatCategoryLabel(p.category))}</div>
              <div class="variant-row">${variantsHtml}</div>
              ${lowStockHtml}
              <div class="product-footer">
                ${priceHidden ? '' : `<span class="price-tag">₹${esc(variant.price)}</span>`}
                ${actionHtml}
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  function renderProductDetail(productId) {
    const p = window.Store.products.find((item) => item.id === productId);
    if (!p) return;

    const modalTitle = document.querySelector('#checkout-modal .sheet-header h3');
    if (modalTitle) modalTitle.textContent = pick(p, 'name');

    const activeWeight = getSelectedWeight(p);
    const variant = p.variants.find((v) => v.weight === activeWeight) || p.variants[0];
    const qty = window.Store.getCartQty(p.id, variant.weight);
    const outOfStock = !isPackAvailable(p, variant);

    const heroHtml = p.image
      ? `<img src="${safeImg(p.image)}" alt="${esc(pick(p, 'name'))}" />`
      : `<span>${esc(p.emoji || '🌾')}</span>`;

    const variantsHtml = p.variants
      .map(
        (v) => `
        <button
          type="button"
          class="variant-btn ${v.weight === variant.weight ? 'active' : ''}"
          data-detail-action="select-variant"
          data-id="${esc(p.id)}"
          data-weight="${esc(v.weight)}"
        >${esc(v.weight)}</button>`
      )
      .join('');

    let actionHtml = '';
    if (outOfStock && qty === 0) {
      actionHtml = `<span class="status-chip chip-cancelled">${esc(t('out_of_stock'))}</span>`;
    } else if (qty === 0) {
      actionHtml = `
        <button
          type="button"
          class="btn btn-primary"
          data-detail-action="add"
          data-id="${esc(p.id)}"
          data-weight="${esc(variant.weight)}"
        >+ ${esc(t('add_btn'))}</button>`;
    } else {
      actionHtml = `
        <div class="qty-stepper">
          <button type="button" data-detail-action="dec" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">−</button>
          <span>${qty}</span>
          <button type="button" data-detail-action="inc" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">+</button>
        </div>`;
    }

    checkoutBody.innerHTML = `
      <div class="product-detail-hero">${heroHtml}</div>
      <div>
        <div style="font-size:1.1rem;font-weight:700;margin-bottom:4px;">${esc(pick(p, 'name'))}</div>
        <div style="font-size:0.8rem;color:var(--muted);margin-bottom:10px;">${esc(formatCategoryLabel(p.category))}</div>
        <p style="font-size:0.9rem;color:var(--text);line-height:1.5;margin-bottom:12px;">${esc(pick(p, 'desc') || '')}</p>
        <div class="variant-row">${variantsHtml}</div>
      </div>
      <div class="product-footer" style="border-top:1px solid var(--border);padding-top:12px;">
        <span class="price-tag" style="font-size:1.25rem;">₹${esc(variant.price)}</span>
        ${actionHtml}
      </div>
    `;

    document.getElementById('checkout-modal').classList.remove('hidden');
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }

  /* ---------------- Checkout ---------------- */

  function savedCheckoutDetails() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem('organic_customer') || '{}') || {};
    } catch (_) {
      saved = {};
    }
    const user = window.App && window.App.getAuthUser ? window.App.getAuthUser() : null;
    const profile = profileCache || {};
    return {
      customerName: saved.customerName || profile.name || (user && user.name) || '',
      phone: saved.phone || profile.phone || (user && user.phone) || '',
      areaId: saved.areaId || profile.area_id || '',
      address: saved.address || profile.address || '',
      slot: saved.slot || 'morning',
      paymentMethod: saved.paymentMethod || 'cod'
    };
  }

  function renderCheckout() {
    const modalTitle = document.querySelector('#checkout-modal .sheet-header h3');
    if (modalTitle) modalTitle.textContent = t('cart_checkout_title');

    const cart = window.Store.cart;
    if (cart.length === 0) {
      checkoutBody.innerHTML = `<div class="empty-state">${esc(t('cart_empty'))}</div>`;
      return;
    }

    const { subtotal, deliveryFee, total } = window.Store.getCartSummary();
    const saved = savedCheckoutDetails();

    const itemsHtml = cart
      .map(
        (item) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
          <div>
            <div style="font-weight:600;font-size:0.9rem;">${esc(pick(item, 'name'))}</div>
            <div style="font-size:0.78rem;color:var(--muted);">${esc(item.weight)} • ₹${esc(item.price)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="qty-stepper">
              <button type="button" data-checkout-action="dec" data-id="${esc(item.productId)}" data-weight="${esc(item.weight)}">−</button>
              <span>${esc(item.qty)}</span>
              <button type="button" data-checkout-action="inc" data-id="${esc(item.productId)}" data-weight="${esc(item.weight)}">+</button>
            </div>
            <strong style="min-width:48px;text-align:right;">₹${esc(item.price * item.qty)}</strong>
          </div>
        </div>`
      )
      .join('');

    const areaOptions = window.Store.areas
      .map(
        (a) =>
          `<option value="${esc(a.id)}" ${Number(saved.areaId) === a.id ? 'selected' : ''}>${esc(pick(a, 'name'))}</option>`
      )
      .join('');
    const noAreasHtml =
      window.Store.areas.length === 0
        ? `<p class="auth-error" role="alert">${esc(t('checkout_no_areas'))}</p>`
        : '';

    checkoutBody.innerHTML = `
      <div>${itemsHtml}</div>

      <div class="card" style="background:var(--bg);box-shadow:none;">
        <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:4px;">
          <span>${esc(t('subtotal'))}</span><span>₹${esc(subtotal)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:6px;">
          <span>${esc(t('delivery_fee'))}</span>
          <span>${deliveryFee === 0 ? `<strong style="color:var(--success);">${esc(t('free'))}</strong>` : `₹${esc(deliveryFee)}`}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:1rem;font-weight:700;border-top:1px solid var(--border);padding-top:6px;">
          <span>${esc(t('total'))}</span><span style="color:var(--primary);">₹${esc(total)}</span>
        </div>
      </div>

      <form id="checkout-form" style="display:flex;flex-direction:column;gap:10px;" novalidate>
        <input class="input" name="customerName" required maxlength="100" autocomplete="name" placeholder="${esc(t('customer_name'))}" value="${esc(saved.customerName)}" />
        <input class="input" name="phone" type="tel" inputmode="numeric" required autocomplete="tel" placeholder="${esc(t('customer_phone'))} (10 digits)" value="${esc(saved.phone)}" />
        <select class="select" name="areaId" required>
          <option value="">${esc(t('select_area'))}</option>
          ${areaOptions}
        </select>
        ${noAreasHtml}
        <textarea class="textarea" name="address" rows="2" required maxlength="300" autocomplete="street-address" placeholder="${esc(t('address_label'))}">${esc(saved.address)}</textarea>

        <select class="select" name="slot" required>
          <option value="morning" ${saved.slot === 'morning' ? 'selected' : ''}>${esc(t('slot_morning'))}</option>
          <option value="evening" ${saved.slot === 'evening' ? 'selected' : ''}>${esc(t('slot_evening'))}</option>
        </select>

        <input type="hidden" name="paymentMethod" value="cod" />
        <div class="card" data-testid="pay-on-delivery-box" style="background:var(--bg);box-shadow:none;padding:10px 12px;font-size:0.86rem;">
          <strong>💵 ${esc(t('pay_cod'))}</strong>
          <div style="color:var(--muted);font-size:0.8rem;margin-top:2px;">${esc(t('pay_cod_hint'))}</div>
        </div>

        <p id="checkout-error" class="auth-error hidden" role="alert"></p>

        <button type="submit" class="btn btn-primary btn-block" ${placingOrder ? 'disabled' : ''}>
          ${placingOrder ? esc(t('placing_order')) : `${esc(t('place_order'))} • ₹${esc(total)}`}
        </button>
      </form>
    `;

    // Fill empty fields from the saved account profile once it arrives
    if (!profileCache && canShop()) {
      loadProfile().then(() => {
        const form = document.getElementById('checkout-form');
        if (!form || !profileCache) return;
        const setIfEmpty = (name, value) => {
          const el = form.elements[name];
          if (el && !el.value && value) el.value = String(value);
        };
        setIfEmpty('customerName', profileCache.name);
        setIfEmpty('phone', profileCache.phone);
        setIfEmpty('areaId', profileCache.area_id);
        setIfEmpty('address', profileCache.address);
      });
    }
  }

  function showCheckoutError(message) {
    const el = document.getElementById('checkout-error');
    if (!el) {
      toast(message);
      return;
    }
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
    if (message) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  let razorpayLoading = null;
  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    if (!razorpayLoading) {
      razorpayLoading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = RAZORPAY_SCRIPT;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => {
          razorpayLoading = null;
          reject(new Error('Razorpay checkout could not be loaded'));
        };
        document.head.appendChild(s);
      });
    }
    return razorpayLoading;
  }

  /**
   * Opens Razorpay (UPI only: GPay / PhonePe) for an order the server already created.
   * Resolves 'paid' | 'dismissed' | 'unverified' | 'unavailable'.
   */
  async function collectUpiPayment(order, rz, customer) {
    try {
      await loadRazorpay();
    } catch (_) {
      return 'unavailable';
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (result) => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      const rzp = new window.Razorpay({
        key: rz.key_id,
        order_id: rz.order_id,
        amount: rz.amount,
        currency: rz.currency || 'INR',
        name: (window.AppConfig && window.AppConfig.shopName) || 'Sri Sai Lakshmi Organic Store',
        description: `Order ${order.order_code}`,
        prefill: { name: customer.name, contact: `+91${customer.phone}`, method: 'upi' },
        config: {
          display: {
            blocks: { upi: { name: 'GPay / PhonePe (UPI)', instruments: [{ method: 'upi' }] } },
            sequence: ['block.upi'],
            preferences: { show_default_blocks: false }
          }
        },
        theme: { color: '#1e4631' },
        handler: async (resp) => {
          try {
            await window.Api.verifyPayment({
              order_id: order.id,
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature
            });
            done('paid');
          } catch (_) {
            done('unverified');
          }
        },
        modal: { ondismiss: () => done('dismissed') }
      });
      rzp.on('payment.failed', () => {
        // Razorpay keeps its sheet open so the customer can retry; dismiss resolves.
      });
      rzp.open();
    });
  }

  async function submitCheckout(form) {
    if (placingOrder) return;
    const fd = new FormData(form);
    const details = {
      customerName: String(fd.get('customerName') || '').replace(/\s+/g, ' ').trim(),
      phone: window.Utils.normalizePhone(fd.get('phone')),
      areaId: String(fd.get('areaId') || ''),
      address: String(fd.get('address') || '').trim(),
      slot: fd.get('slot') === 'evening' ? 'evening' : 'morning',
      paymentMethod: 'cod'
    };

    if (!details.customerName) return showCheckoutError(t('auth_name_required'));
    if (!window.Utils.isValidPhone(details.phone)) return showCheckoutError(t('auth_invalid_phone'));
    if (!details.areaId) return showCheckoutError(t('select_area'));
    if (!details.address) return showCheckoutError(t('address_label'));

    const items = window.Store.cart.map((c) => ({ variant_id: c.variantId, qty: c.qty }));
    if (items.length === 0) return renderCheckout();

    try {
      localStorage.setItem('organic_customer', JSON.stringify(details));
    } catch (_) {
      // ignore storage errors
    }

    placingOrder = true;
    showCheckoutError('');
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = t('placing_order');
    }

    let result;
    try {
      result = await window.Api.createOrder({
        items,
        area_id: Number(details.areaId),
        address: details.address,
        customer_name: details.customerName,
        customer_phone: details.phone,
        slot: details.slot,
        payment_method: 'cod',
        payment_channel: 'cod'
      });
    } catch (err) {
      placingOrder = false;
      if (err.status === 409 || err.status === 400) {
        // Prices or stock changed: show the latest catalogue in the cart
        await window.Api.loadCatalog({ fresh: true });
        renderCartBar();
        renderCheckout();
      } else if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = `${t('place_order')} • ₹${window.Store.getCartSummary().total}`;
      }
      showCheckoutError(err.message || t('error_generic'));
      return;
    }

    // The order exists and its stock is reserved: the cart is done.
    const order = result.order;
    window.Store.clearCart();
    placingOrder = false;
    window.App.closeCheckoutModal();
    renderCartBar();

    if (result.razorpay) {
      const outcome = await collectUpiPayment(order, result.razorpay, {
        name: details.customerName,
        phone: details.phone
      });
      if (outcome === 'paid') toast(fill(t('payment_done_toast'), { code: order.order_code }));
      else if (outcome === 'unverified') toast(fill(t('payment_verify_failed'), { code: order.order_code }));
      else if (outcome === 'unavailable') toast(t('payment_unavailable'));
      else toast(fill(t('payment_not_done'), { code: order.order_code }));
    } else {
      toast(fill(t('order_placed_toast'), { code: order.order_code }));
    }

    window.Api.loadCatalog({ fresh: true });
    window.App.switchView('orders');
  }

  /* ---------------- Orders ---------------- */

  function statusChipClass(status) {
    if (status === 'placed') return 'chip-placed';
    if (status === 'confirmed') return 'chip-packed';
    if (status === 'out_for_delivery') return 'chip-delivery';
    if (status === 'delivered') return 'chip-delivered';
    return 'chip-cancelled';
  }

  function renderOrderStepper(status) {
    if (status === 'cancelled') return '';
    const steps = ['placed', 'confirmed', 'out_for_delivery', 'delivered'];
    const currentIdx = Math.max(0, steps.indexOf(status));
    return `
      <div class="order-stepper" aria-label="Order progress">
        ${steps
          .map((step, idx) => {
            const state = idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : '';
            return `
              <div class="step-node ${state}">
                <span class="step-dot"></span>
                <span class="step-label">${esc(t('status_' + step))}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  /** Customer-facing payment line for an order. */
  function paymentLabel(o) {
    if (o.paymentStatus === 'refund_needed') return t('pay_status_refund');
    if (o.paymentMethod === 'cod') {
      return o.paymentStatus === 'paid' ? t('pay_status_paid') : `${t('pay_cod')}: ₹${o.total}`;
    }
    return o.paymentStatus === 'paid' ? t('paid_online') : t('pay_status_pending');
  }

  function orderAreaName(o) {
    const area = window.Store.areas.find((a) => a.id === o.areaId);
    return area ? pick(area, 'name') : o.areaName;
  }

  const customerPushState = {
    loaded: false,
    configured: false,
    vapidKey: null,
    subscribed: false,
    busy: false
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) out[i] = rawData.charCodeAt(i);
    return out;
  }

  async function loadCustomerPush() {
    if (!canShop() || !window.Api || !window.Api.getCustomerPush) return;
    try {
      const data = await window.Api.getCustomerPush();
      customerPushState.loaded = true;
      customerPushState.configured = Boolean(data.configured);
      customerPushState.vapidKey = data.vapid_public_key || null;
      customerPushState.subscribed = Boolean(data.subscribed);
    } catch (_) {
      customerPushState.loaded = true;
      customerPushState.configured = false;
    }
  }

  function renderCustomerPushCard() {
    if (!customerPushState.loaded || !customerPushState.configured) return '';
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return '';

    if (customerPushState.subscribed) {
      return `
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 14px;background:var(--surface-alt, #f4f8f4);">
          <div style="font-size:0.86rem;">
            <strong>🔔 Order updates ON</strong>
            <div style="font-size:0.76rem;color:var(--muted);">You'll be notified when your order is Packed, Out for Delivery, or Delivered.</div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-customer-push-disable ${customerPushState.busy ? 'disabled' : ''}>Turn Off</button>
        </div>`;
    }
    return `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 14px;">
        <div style="font-size:0.86rem;">
          <strong>🔔 Get Order Updates</strong>
          <div style="font-size:0.76rem;color:var(--muted);">Get instant alerts on your phone when your order status changes.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-customer-push-enable ${customerPushState.busy ? 'disabled' : ''}>Enable</button>
      </div>`;
  }

  async function enableCustomerPush() {
    if (customerPushState.busy || !customerPushState.vapidKey) return;
    customerPushState.busy = true;
    renderOrders();
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast('Please allow notifications in your browser settings.');
        return;
      }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(customerPushState.vapidKey)
        });
      }
      await window.Api.saveCustomerPush({ subscription: sub.toJSON() });
      customerPushState.subscribed = true;
      toast('🔔 Order updates enabled!');
    } catch (err) {
      toast(err.message || 'Could not enable notifications.');
    } finally {
      customerPushState.busy = false;
      renderOrders();
    }
  }

  async function disableCustomerPush() {
    if (customerPushState.busy) return;
    customerPushState.busy = true;
    renderOrders();
    try {
      let endpoint = '';
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
        }
      }
      await window.Api.deleteCustomerPush(endpoint ? { endpoint } : {});
      customerPushState.subscribed = false;
      toast('Order updates turned off.');
    } catch (err) {
      toast(err.message || 'Could not turn off notifications.');
    } finally {
      customerPushState.busy = false;
      renderOrders();
    }
  }

  function renderActiveOrderBanner() {
    const banner = document.getElementById('active-order-banner');
    if (!banner) return;
    if (!canShop()) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    const activeStatuses = ['placed', 'confirmed', 'out_for_delivery'];
    const activeOrders = (window.Store.orders || []).filter((o) => activeStatuses.includes(o.status));
    if (activeOrders.length === 0) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    const latest = activeOrders[0];
    const icon = latest.status === 'out_for_delivery' ? '🚚' : latest.status === 'confirmed' ? '📦' : '🛒';
    const extra = activeOrders.length > 1 ? ` (+${activeOrders.length - 1} more)` : '';
    const statusLabel = t('status_' + latest.status);
    banner.classList.remove('hidden');
    banner.innerHTML = `
      <span class="aob-left">
        <span class="aob-dot" aria-hidden="true"></span>
        <span class="aob-text">
          <span class="aob-title">${icon} ${esc(latest.code)} • ${esc(statusLabel)}${esc(extra)}</span>
          <span class="aob-sub">₹${esc(latest.total)} • Tap to track order</span>
        </span>
      </span>
      <span class="aob-cta">Track →</span>`;
  }

  function renderOrders() {
    renderActiveOrderBanner();
    if (!ordersList) return;

    if (!canShop()) {
      ordersList.innerHTML = `
        <div class="empty-state">
          <p style="margin:0 0 10px;">${esc(t('orders_login_hint'))}</p>
          <button type="button" class="btn btn-primary btn-sm" data-orders-login>${esc(t('auth_login_signup'))}</button>
        </div>`;
      return;
    }

    const status = window.Store.ordersStatus;
    if (status === 'loading' || status === 'idle') {
      ordersList.innerHTML = `<div class="empty-state" role="status">${esc(t('orders_loading'))}</div>`;
      return;
    }
    if (status === 'error') {
      ordersList.innerHTML = `
        <div class="empty-state" role="alert">
          <p style="margin:0 0 4px;font-weight:600;">${esc(t('orders_error'))}</p>
          <p style="margin:0 0 10px;font-size:0.85rem;">${esc(window.Store.ordersError)}</p>
          <button type="button" class="btn btn-primary btn-sm" data-orders-retry>${esc(t('retry_btn'))}</button>
        </div>`;
      return;
    }

    const q = trackFilter.trim().toLowerCase();
    const list = window.Store.orders.filter(
      (o) => !q || o.code.toLowerCase().includes(q) || o.phone.includes(q)
    );

    const pushBanner = renderCustomerPushCard();

    if (list.length === 0) {
      ordersList.innerHTML = `${pushBanner}<div class="empty-state">${esc(t('no_orders'))}</div>`;
      return;
    }

    ordersList.innerHTML =
      pushBanner +
      list
        .map((o) => {
        const areaName = orderAreaName(o);
        const itemsText = o.items.map((it) => `${pick(it, 'name')} (${it.weight}) × ${it.qty}`).join(', ');
        const payLabel = paymentLabel(o);
        const shareText = `*${(window.AppConfig && window.AppConfig.shopName) || 'Sri Sai Lakshmi Organic Store'} — Order ${o.code}*\nStatus: ${t(
          'status_' + o.status
        )}\nItems: ${itemsText}\nTotal: ₹${o.total} (${payLabel})\nAddress: ${o.address}${areaName ? ', ' + areaName : ''}`;

        return `
          <article class="card" data-order-code="${esc(o.code)}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>${esc(o.code)}</strong>
              <span class="status-chip ${statusChipClass(o.status)}">${esc(t('status_' + o.status))}</span>
            </div>
            ${renderOrderStepper(o.status)}
            <div style="font-size:0.86rem;margin-bottom:6px;">${esc(itemsText)}</div>
            <div style="font-size:0.78rem;color:var(--muted);margin-bottom:8px;">
              ${esc(o.customerName)} • ${esc(o.phone)}<br/>
              ${esc(o.address)}${areaName ? ', ' + esc(areaName) : ''}<br/>
              ${esc(window.Utils.formatDateTime(o.createdAt))}
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="color:var(--primary);">₹${esc(o.total)} <small style="font-weight:500;color:var(--muted);">(${esc(payLabel)})</small></strong>
              <div class="admin-actions">
                <a
                  class="btn btn-outline btn-sm"
                  href="https://wa.me/?text=${encodeURIComponent(shareText)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  style="text-decoration:none;"
                >${esc(t('whatsapp_share'))}</a>
                ${
                  o.status === 'placed'
                    ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-order="${esc(o.id)}" data-code="${esc(o.code)}">${esc(t('cancel_order'))}</button>`
                    : o.status === 'delivered' || o.status === 'cancelled'
                      ? `<button type="button" class="btn btn-outline btn-sm" data-reorder-id="${esc(o.id)}">${esc(t('reorder_btn'))}</button>`
                      : ''
                }
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  /** Show the orders screen now and fetch the latest from the server. */
  async function refreshOrders() {
    renderOrders();
    if (!canShop()) return;
    await Promise.all([window.Api.loadMyOrders(), loadCustomerPush()]);
    renderOrders();
    if (window.App && window.App.getRole && document.getElementById('view-profile')?.classList.contains('active')) {
      renderProfile();
    }
  }

  /* ---------------- Saved products ---------------- */

  async function toggleFavorite(productId) {
    const next = !window.Store.isFavorite(productId);
    window.Store.setFavorite(productId, next);
    renderProducts();
    if (window.Store.favoritesSource !== 'account') return next;
    try {
      if (next) await window.Api.addWishlist(productId);
      else await window.Api.removeWishlist(productId);
    } catch (err) {
      window.Store.setFavorite(productId, !next);
      renderProducts();
      toast(err.message || t('fav_failed'));
    }
    return window.Store.isFavorite(productId);
  }

  /* ---------------- Event wiring ---------------- */

  productGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = Number(btn.dataset.id);
    const weight = btn.dataset.weight;

    if (action === 'login-for-price') {
      if (window.App && window.App.openAuthModal) window.App.openAuthModal('login');
      return;
    }
    if (action === 'retry-catalog') {
      window.Api.loadCatalog({ fresh: true });
      return;
    }
    if (action === 'toggle-fav') {
      toggleFavorite(id);
      return;
    }
    if (action === 'open-detail') {
      renderProductDetail(id);
      return;
    }
    if (action === 'select-variant') {
      selectedVariants[id] = weight;
      renderProducts();
      return;
    }
    if (action === 'add' || action === 'inc') {
      window.Store.updateCart(id, weight, 1);
    } else if (action === 'dec') {
      window.Store.updateCart(id, weight, -1);
    }
    renderProducts();
    renderCartBar();
  });

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderProducts();
  });

  checkoutBody.addEventListener('click', (e) => {
    const detailBtn = e.target.closest('[data-detail-action]');
    if (detailBtn) {
      const action = detailBtn.dataset.detailAction;
      const id = Number(detailBtn.dataset.id);
      const weight = detailBtn.dataset.weight;
      if (action === 'select-variant') {
        selectedVariants[id] = weight;
      } else if (action === 'add' || action === 'inc') {
        window.Store.updateCart(id, weight, 1);
      } else if (action === 'dec') {
        window.Store.updateCart(id, weight, -1);
      }
      renderProducts();
      renderCartBar();
      renderProductDetail(id);
      return;
    }

    const btn = e.target.closest('[data-checkout-action]');
    if (!btn || placingOrder) return;
    const id = Number(btn.dataset.id);
    const weight = btn.dataset.weight;
    const delta = btn.dataset.checkoutAction === 'inc' ? 1 : -1;
    window.Store.updateCart(id, weight, delta);
    renderProducts();
    renderCartBar();
    renderCheckout();
  });

  checkoutBody.addEventListener('submit', (e) => {
    if (e.target.id !== 'checkout-form') return;
    e.preventDefault();
    submitCheckout(e.target);
  });

  trackBtn.addEventListener('click', () => {
    trackFilter = trackInput.value;
    renderOrders();
  });

  trackInput.addEventListener('input', () => {
    trackFilter = trackInput.value;
    renderOrders();
  });

  ordersList.addEventListener('click', async (e) => {
    if (e.target.closest('[data-customer-push-enable]')) {
      enableCustomerPush();
      return;
    }
    if (e.target.closest('[data-customer-push-disable]')) {
      disableCustomerPush();
      return;
    }
    if (e.target.closest('[data-orders-login]')) {
      if (window.App) window.App.openAuthModal('login');
      return;
    }
    if (e.target.closest('[data-orders-retry]')) {
      refreshOrders();
      return;
    }

    const reorderBtn = e.target.closest('[data-reorder-id]');
    if (reorderBtn) {
      const order = window.Store.orders.find((o) => o.id === Number(reorderBtn.dataset.reorderId));
      if (!order) return;
      let missing = false;
      order.items.forEach((it) => {
        const { product, variant } = window.Store.findVariant(it.productId, it.weight);
        if (!product || !variant || !isPackAvailable(product, variant)) {
          missing = true;
          return;
        }
        window.Store.updateCart(product.id, variant.weight, it.qty);
      });
      renderProducts();
      renderCartBar();
      toast(fill(t(missing ? 'reorder_some_missing' : 'reorder_added'), { code: order.code }));
      window.App.switchView('shop');
      return;
    }

    const btn = e.target.closest('[data-cancel-order]');
    if (!btn || btn.disabled) return;
    const code = btn.dataset.code;
    if (!window.confirm(fill(t('order_cancel_confirm'), { code }))) return;
    btn.disabled = true;
    try {
      await window.Api.cancelOrder(Number(btn.dataset.cancelOrder));
      toast(fill(t('order_cancelled_toast'), { code }));
      window.Api.loadCatalog({ fresh: true }); // stock went back on the shelf
    } catch (err) {
      toast(err.message || t('error_generic'));
    }
    refreshOrders();
  });

  /* ---------------- Profile ---------------- */

  async function loadProfile() {
    if (!canShop()) {
      profileCache = null;
      profileStatus = 'idle';
      return null;
    }
    profileStatus = 'loading';
    try {
      const data = await window.Api.getProfile();
      profileCache = data.profile || null;
      profileStatus = 'ready';
    } catch (err) {
      profileStatus = 'error';
      profileError = err.message || t('error_generic');
    }
    return profileCache;
  }

  function renderStaffProfile(role, profileHeading, backBtn) {
    if (role === 'admin') {
      if (profileHeading) profileHeading.textContent = '🏪 Seller / Store Profile';
      if (backBtn) backBtn.dataset.goView = 'admin';
      let seller = {};
      try {
        seller = JSON.parse(localStorage.getItem('organic_seller_profile') || '{}');
      } catch (_) {
        seller = {};
      }
      const adminOrders = window.AdminView && window.AdminView.getOrders ? window.AdminView.getOrders() : [];
      profileContent.innerHTML = `
        <form id="seller-profile-form" class="admin-card">
          <strong>🏪 Store &amp; Owner Details</strong>
          <input class="input" name="storeName" type="text" placeholder="Store Name" value="${esc(seller.storeName || 'Sri Sai Lakshmi Organic Store')}" />
          <input class="input" name="ownerName" type="text" placeholder="Owner Name" value="${esc(seller.ownerName || '')}" />
          <input class="input" name="phone" type="tel" placeholder="Store Phone" value="${esc(seller.phone || '')}" />
          <input class="input" name="upiId" type="text" placeholder="Store UPI ID (e.g. store@upi)" value="${esc(seller.upiId || '')}" />
          <textarea class="textarea" name="storeAddress" rows="2" placeholder="Store Address">${esc(seller.storeAddress || '')}</textarea>
          <button class="btn btn-primary btn-sm" type="submit">${esc(t('admin_save'))}</button>
        </form>
        <div class="admin-card">
          <strong>📊 Store Overview</strong>
          <div class="admin-meta">
            <div>Products Listed: <strong>${window.Store.products.length}</strong></div>
            <div>Delivery Areas: <strong>${window.Store.areas.length}</strong></div>
            <div>Total Orders: <strong>${adminOrders.length}</strong></div>
          </div>
        </div>
      `;
      const sellerForm = document.getElementById('seller-profile-form');
      sellerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(sellerForm);
        const data = {
          storeName: String(fd.get('storeName') || '').trim(),
          ownerName: String(fd.get('ownerName') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          upiId: String(fd.get('upiId') || '').trim(),
          storeAddress: String(fd.get('storeAddress') || '').trim()
        };
        try {
          localStorage.setItem('organic_seller_profile', JSON.stringify(data));
        } catch (_) {
          // ignore storage errors
        }
        toast('Seller profile saved');
      });
      return;
    }

    if (profileHeading) profileHeading.textContent = '🛵 Delivery Partner Profile';
    if (backBtn) backBtn.dataset.goView = 'delivery';
    let partner = {};
    try {
      partner = JSON.parse(localStorage.getItem('organic_delivery_profile') || '{}');
    } catch (_) {
      partner = {};
    }
    const deliveryOrders = window.DeliveryView && window.DeliveryView.getOrders ? window.DeliveryView.getOrders() : [];
    const activeDeliveries = deliveryOrders.filter((o) => o.status === 'out_for_delivery').length;
    const completedDeliveries = deliveryOrders.filter((o) => o.status === 'delivered').length;
    profileContent.innerHTML = `
      <form id="delivery-profile-form" class="admin-card">
        <strong>🛵 Partner Details</strong>
        <input class="input" name="partnerName" type="text" placeholder="Delivery Partner Name" value="${esc(partner.partnerName || '')}" />
        <input class="input" name="phone" type="tel" placeholder="Mobile Number" value="${esc(partner.phone || '')}" />
        <input class="input" name="vehicleNo" type="text" placeholder="Vehicle Number (e.g. TS09 AB 1234)" value="${esc(partner.vehicleNo || '')}" />
        <label class="stock-toggle">
          <input type="checkbox" name="onDuty" ${partner.onDuty !== false ? 'checked' : ''} />
          <span>On Duty (Available for deliveries)</span>
        </label>
        <button class="btn btn-primary btn-sm" type="submit">${esc(t('admin_save'))}</button>
      </form>
      <div class="admin-card">
        <strong>📦 Delivery Summary</strong>
        <div class="admin-meta">
          <div>Out for Delivery: <strong>${activeDeliveries}</strong></div>
          <div>Completed Deliveries: <strong>${completedDeliveries}</strong></div>
        </div>
      </div>
    `;
    const deliveryForm = document.getElementById('delivery-profile-form');
    deliveryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(deliveryForm);
      const data = {
        partnerName: String(fd.get('partnerName') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        vehicleNo: String(fd.get('vehicleNo') || '').trim(),
        onDuty: fd.get('onDuty') === 'on'
      };
      try {
        localStorage.setItem('organic_delivery_profile', JSON.stringify(data));
      } catch (_) {
        // ignore storage errors
      }
      toast('Delivery profile saved');
    });
  }

  function wishlistHtml() {
    const saved = window.Store.products.filter((p) => window.Store.isFavorite(p.id));
    const html =
      saved.length === 0
        ? `<div class="empty-state" style="padding:12px 0;">${esc(t('profile_empty_wishlist'))}</div>`
        : saved
            .map((p) => {
              const firstVar = p.variants[0];
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px dashed var(--border);">
                  <div>
                    <strong>${esc(pick(p, 'name'))}</strong>
                    <div style="font-size:0.76rem;color:var(--muted);">${firstVar ? `${esc(firstVar.weight)} • ₹${esc(firstVar.price)}` : ''}</div>
                  </div>
                  <button type="button" class="btn btn-outline btn-sm" data-profile-remove-fav="${esc(p.id)}" aria-label="Remove">✕</button>
                </div>
              `;
            })
            .join('');
    return `
      <div class="admin-card">
        <strong>❤️ ${esc(t('profile_wishlist'))} (${saved.length})</strong>
        <div>${html}</div>
      </div>`;
  }

  function renderProfile(roleArg) {
    if (!profileContent) return;
    const role = roleArg || (window.App && window.App.getRole ? window.App.getRole() : 'customer');
    const profileHeading = document.querySelector('#view-profile .section-head h2');
    const backBtn = document.querySelector('#view-profile [data-go-view]');

    if (role === 'admin' || role === 'delivery') {
      renderStaffProfile(role, profileHeading, backBtn);
      return;
    }

    if (profileHeading) profileHeading.textContent = t('settings_title');
    if (backBtn) backBtn.dataset.goView = 'shop';

    const authUser = window.App && window.App.getAuthUser ? window.App.getAuthUser() : null;

    if (!canShop()) {
      profileContent.innerHTML = `
        <div class="admin-card">
          <strong>🔐 ${esc(t('auth_login_signup'))}</strong>
          <p style="font-size:0.8rem;color:var(--muted);">${esc(t('profile_guest_hint'))}</p>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <button id="profile-login-btn" type="button" class="btn btn-primary btn-sm" style="flex:1;">${esc(t('auth_login_tab'))}</button>
            <button id="profile-signup-btn" type="button" class="btn btn-outline btn-sm" style="flex:1;">${esc(t('auth_signup_tab'))}</button>
          </div>
        </div>
        ${wishlistHtml()}
      `;
      document.getElementById('profile-login-btn').addEventListener('click', () => window.App.openAuthModal('login'));
      document.getElementById('profile-signup-btn').addEventListener('click', () => window.App.openAuthModal('signup'));
      bindWishlistRemove();
      return;
    }

    if (profileStatus === 'idle' || (profileStatus === 'loading' && !profileCache)) {
      profileContent.innerHTML = `<div class="empty-state" role="status">${esc(t('staff_loading'))}</div>`;
      if (profileStatus === 'idle') {
        loadProfile().then(() => {
          if (document.getElementById('view-profile')?.classList.contains('active')) renderProfile(roleArg);
        });
      }
      return;
    }

    const profile = profileCache || { name: authUser && authUser.name, phone: authUser && authUser.phone };
    const areaOptions = window.Store.areas
      .map(
        (a) =>
          `<option value="${esc(a.id)}" ${Number(profile.area_id) === a.id ? 'selected' : ''}>${esc(pick(a, 'name'))}</option>`
      )
      .join('');

    const ordersReady = window.Store.ordersStatus === 'ready';
    const purchasesHtml = !ordersReady
      ? `<div class="empty-state" style="padding:12px 0;">${esc(t('orders_loading'))}</div>`
      : window.Store.orders.length === 0
        ? `<div class="empty-state" style="padding:12px 0;">${esc(t('no_orders'))}</div>`
        : window.Store.orders
            .map((o) => {
              const itemsText = o.items.map((it) => `${pick(it, 'name')} (${it.weight}) × ${it.qty}`).join(', ');
              return `
                <div style="padding:8px 0;border-top:1px dashed var(--border);font-size:0.84rem;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
                    <strong>${esc(o.code)}</strong>
                    <span class="status-chip ${statusChipClass(o.status)}">${esc(t('status_' + o.status))}</span>
                  </div>
                  <div style="color:var(--muted);font-size:0.78rem;margin-bottom:4px;">${esc(itemsText)}</div>
                  <strong style="color:var(--primary);">₹${esc(o.total)}</strong>
                </div>
              `;
            })
            .join('');

    profileContent.innerHTML = `
      <div class="admin-card auth-status-card">
        <div>
          <div style="font-size:0.76rem;color:var(--muted);">${esc(t('auth_logged_in_as'))}</div>
          <strong>${esc(profile.name || (authUser && authUser.name) || '')}</strong>
          <div style="font-size:0.8rem;color:var(--muted);">+91 ${esc(profile.phone || (authUser && authUser.phone) || '')}</div>
        </div>
        <button id="profile-logout-btn" type="button" class="btn btn-outline btn-sm">${esc(t('auth_logout_btn'))}</button>
      </div>
      ${profileStatus === 'error' ? `<p class="auth-error" role="alert">${esc(profileError)}</p>` : ''}
      <form id="profile-form" class="admin-card" novalidate>
        <strong>👤 ${esc(t('profile_personal'))}</strong>
        <input class="input" name="name" type="text" maxlength="100" autocomplete="name" placeholder="${esc(t('customer_name'))}" value="${esc(profile.name || '')}" />
        <label style="font-size:0.76rem;color:var(--muted);">${esc(t('profile_phone_locked'))}
          <input class="input" type="tel" value="${esc(profile.phone || '')}" readonly aria-readonly="true" />
        </label>
        <select class="select" name="areaId">
          <option value="">${esc(t('select_area'))}</option>
          ${areaOptions}
        </select>
        <textarea class="textarea" name="address" rows="2" maxlength="300" placeholder="${esc(t('address_label'))}">${esc(profile.address || '')}</textarea>
        <p id="profile-error" class="auth-error hidden" role="alert"></p>
        <button class="btn btn-primary btn-sm" type="submit">${esc(t('admin_save'))}</button>
      </form>

      ${wishlistHtml()}

      <div class="admin-card">
        <strong>🛍️ ${esc(t('profile_purchases'))} (${ordersReady ? window.Store.orders.length : '…'})</strong>
        <div>${purchasesHtml}</div>
      </div>
    `;

    document.getElementById('profile-logout-btn').addEventListener('click', () => window.App.logout());

    const profileForm = document.getElementById('profile-form');
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(profileForm);
      const name = String(fd.get('name') || '').replace(/\s+/g, ' ').trim();
      const errEl = document.getElementById('profile-error');
      const showErr = (msg) => {
        errEl.textContent = msg || '';
        errEl.classList.toggle('hidden', !msg);
      };
      if (!name) return showErr(t('auth_name_required'));
      const submitBtn = profileForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      showErr('');
      try {
        const data = await window.Api.updateProfile({
          name,
          area_id: fd.get('areaId') ? Number(fd.get('areaId')) : null,
          address: String(fd.get('address') || '').trim()
        });
        profileCache = { ...(profileCache || {}), ...(data.profile || {}) };
        const user = window.App.getAuthUser();
        if (user && profileCache.name && user.name !== profileCache.name) {
          window.App.setAuthUser({ ...user, name: profileCache.name });
        }
        toast(t('profile_saved_toast'));
      } catch (err) {
        showErr(err.message || t('error_generic'));
      } finally {
        submitBtn.disabled = false;
      }
    });

    bindWishlistRemove();
    if (!ordersReady && window.Store.ordersStatus !== 'loading') refreshOrders();
  }

  function bindWishlistRemove() {
    profileContent.querySelectorAll('[data-profile-remove-fav]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await toggleFavorite(Number(btn.dataset.profileRemoveFav));
        renderProfile();
      });
    });
  }

  /* ---------------- Categories & sorting ---------------- */

  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      activeSort = sortSelect.value;
      renderProducts();
    });
  }

  function formatCategoryLabel(cat) {
    const key = `cat_${cat}`;
    const translated = t(key);
    if (translated && translated !== key) return translated;
    return String(cat || '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function renderCategoryPills() {
    if (!categoryPillsContainer) return;
    const uniqueCats = Array.from(
      new Set(
        window.Store.products
          .map((p) => String(p.category || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    if (activeCategory !== 'all' && activeCategory !== 'saved' && !uniqueCats.includes(activeCategory)) {
      activeCategory = 'all';
    }
    const pills = [
      { key: 'all', label: t('cat_all') },
      ...uniqueCats.map((cat) => ({ key: cat, label: formatCategoryLabel(cat) })),
      { key: 'saved', label: t('cat_saved') }
    ];
    categoryPillsContainer.innerHTML = pills
      .map(
        (item) => `
        <button class="pill ${activeCategory === item.key ? 'active' : ''}" data-category="${esc(item.key)}" type="button">
          ${esc(item.label)}
        </button>`
      )
      .join('');
  }

  if (categoryPillsContainer) {
    categoryPillsContainer.addEventListener('click', (e) => {
      const pill = e.target.closest('.pill[data-category]');
      if (!pill) return;
      activeCategory = pill.dataset.category;
      renderCategoryPills();
      renderProducts();
    });
  }

  window.addEventListener('langchange', () => {
    renderCategoryPills();
    renderProducts();
    renderCartBar();
    renderOrders();
    if (document.getElementById('view-profile')?.classList.contains('active')) renderProfile();
  });

  // Sign in / sign out: switch saved products and orders to the new account
  // (a name change on the same account keeps everything loaded).
  let lastAuthUserId = (window.Api && window.Api.getUser && (window.Api.getUser() || {}).id) || null;
  window.addEventListener('authchange', (e) => {
    const userId = (e.detail && e.detail.user && e.detail.user.id) || null;
    if (userId === lastAuthUserId) return;
    // Logging out empties the cart, so the next person on this phone starts fresh
    // (a guest who logs in to check out keeps their cart).
    if (lastAuthUserId && !userId) {
      window.Store.clearCart();
      renderCartBar();
    }
    lastAuthUserId = userId;
    profileCache = null;
    profileStatus = 'idle';
    window.Store.clearOrders();
    window.Api.loadFavorites().then(() => {
      renderProducts();
      if (canShop()) {
        window.Api.loadMyOrders().then(() => {
          renderActiveOrderBanner();
          if (document.getElementById('view-orders')?.classList.contains('active')) renderOrders();
        });
      } else {
        renderActiveOrderBanner();
      }
    });
  });

  document.addEventListener('DOMContentLoaded', () => {
    const activeBanner = document.getElementById('active-order-banner');
    if (activeBanner) {
      activeBanner.addEventListener('click', () => {
        if (window.App && window.App.switchView) window.App.switchView('orders');
      });
    }
    renderCategoryPills();
    renderProducts();
    renderCartBar();
    renderActiveOrderBanner();
    if (canShop() && window.Api && window.Api.loadMyOrders) {
      window.Api.loadMyOrders().then(() => renderActiveOrderBanner());
    }
  });

  window.ShopView = {
    render: () => {
      renderCategoryPills();
      renderProducts();
      renderCartBar();
      renderActiveOrderBanner();
    },
    renderCheckout,
    renderOrders,
    refreshOrders,
    renderProfile
  };
})();
