/* Phase 1: Customer Storefront, Cart, Checkout & Order Tracking */
(function () {
  const esc = window.Utils.escapeHtml;
  const safeImg = window.Utils.safeImageUrl;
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

  let activeCategory = 'all';
  let searchQuery = '';
  let activeSort = 'featured';
  let trackFilter = '';
  const selectedVariants = {}; // { [productId]: weight }

  function t(key) {
    return window.I18N ? window.I18N.t(key) : key;
  }

  function pick(obj, base) {
    return window.I18N ? window.I18N.pick(obj, base) : obj[`${base}_en`];
  }

  function getSelectedWeight(product) {
    if (!selectedVariants[product.id] && product.variants.length > 0) {
      selectedVariants[product.id] = product.variants[0].weight;
    }
    return selectedVariants[product.id];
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
        const remaining = threshold - subtotal;
        promoText.textContent = t('free_delivery_more').replace('{amt}', String(remaining));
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

  function renderProducts() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = window.Store.products.filter((p) => {
      const catOk =
        activeCategory === 'all' ||
        (activeCategory === 'saved'
          ? window.Store.isFavorite && window.Store.isFavorite(p.id)
          : p.category === activeCategory);
      const searchOk =
        !q ||
        p.name_en.toLowerCase().includes(q) ||
        p.name_te.toLowerCase().includes(q);
      return catOk && searchOk;
    });

    if (filtered.length === 0) {
      productGrid.innerHTML = `<div class="empty-state">No products found.</div>`;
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
        const outOfStock = !p.inStock || variant.stock <= 0;

        const thumbHtml = p.image
          ? `<img src="${safeImg(p.image)}" alt="${esc(pick(p, 'name'))}" />`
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

        let actionHtml = '';
        if (outOfStock) {
          actionHtml = `<span class="status-chip chip-cancelled">${t('out_of_stock')}</span>`;
        } else if (qty === 0) {
          actionHtml = `
            <button
              type="button"
              class="btn btn-primary btn-sm"
              data-action="add"
              data-id="${esc(p.id)}"
              data-weight="${esc(variant.weight)}"
            >+ ${t('add_btn')}</button>`;
        } else {
          actionHtml = `
            <div class="qty-stepper">
              <button type="button" data-action="dec" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">−</button>
              <span>${qty}</span>
              <button type="button" data-action="inc" data-id="${esc(p.id)}" data-weight="${esc(variant.weight)}">+</button>
            </div>`;
        }

        const isFav = window.Store.isFavorite && window.Store.isFavorite(p.id);
        const tagLabel = pick(p, 'tag');
        const tagHtml = tagLabel ? `<span class="prod-tag">${esc(tagLabel)}</span>` : '';

        return `
          <article class="card product-card">
            <div class="product-thumb-wrap">
              ${tagHtml}
              <button
                type="button"
                class="fav-btn ${isFav ? 'active' : ''}"
                data-action="toggle-fav"
                data-id="${esc(p.id)}"
                aria-label="Toggle favorite"
              >${isFav ? '❤️' : '🤍'}</button>
              <div class="product-thumb" data-action="open-detail" data-id="${esc(p.id)}">${thumbHtml}</div>
            </div>
            <div class="product-info">
              <div class="product-name" data-action="open-detail" data-id="${esc(p.id)}">${esc(pick(p, 'name'))}</div>
              <div class="product-meta">${esc(formatCategoryLabel(p.category))}</div>
              <div class="variant-row">${variantsHtml}</div>
              <div class="product-footer">
                <span class="price-tag">₹${esc(variant.price)}</span>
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
    const outOfStock = !p.inStock || variant.stock <= 0;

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
    if (outOfStock) {
      actionHtml = `<span class="status-chip chip-cancelled">${t('out_of_stock')}</span>`;
    } else if (qty === 0) {
      actionHtml = `
        <button
          type="button"
          class="btn btn-primary"
          data-detail-action="add"
          data-id="${esc(p.id)}"
          data-weight="${esc(variant.weight)}"
        >+ ${t('add_btn')}</button>`;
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
        <p style="font-size:0.9rem;color:var(--text);line-height:1.5;margin-bottom:12px;">
          ${pick(p, 'desc') || ''}
        </p>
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

  function renderCheckout() {
    const modalTitle = document.querySelector('#checkout-modal .sheet-header h3');
    if (modalTitle) modalTitle.textContent = t('cart_checkout_title');

    const cart = window.Store.cart;
    if (cart.length === 0) {
      checkoutBody.innerHTML = `<div class="empty-state">${t('cart_empty')}</div>`;
      return;
    }

    const { subtotal, deliveryFee, total } = window.Store.getCartSummary();
    let saved = {};
    try {
      saved = {
        ...JSON.parse(localStorage.getItem('organic_customer_profile') || '{}'),
        ...JSON.parse(localStorage.getItem('organic_customer') || '{}')
      };
    } catch (_) {
      saved = {};
    }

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
            <strong style="min-width:48px;text-align:right;">₹${item.price * item.qty}</strong>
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

    checkoutBody.innerHTML = `
      <div>${itemsHtml}</div>

      <div class="card" style="background:var(--bg);box-shadow:none;">
        <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:4px;">
          <span>${t('subtotal')}</span><span>₹${subtotal}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.88rem;margin-bottom:6px;">
          <span>${t('delivery_fee')}</span>
          <span>${deliveryFee === 0 ? `<strong style="color:var(--success);">${t('free')}</strong>` : `₹${deliveryFee}`}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:1rem;font-weight:700;border-top:1px solid var(--border);padding-top:6px;">
          <span>${t('total')}</span><span style="color:var(--primary);">₹${total}</span>
        </div>
      </div>

      <form id="checkout-form" style="display:flex;flex-direction:column;gap:10px;">
        <input class="input" name="customerName" required placeholder="${t('customer_name')}" value="${esc(saved.customerName || '')}" />
        <input class="input" name="phone" type="tel" required pattern="[0-9]{10}" placeholder="${t('customer_phone')} (10 digits)" value="${esc(saved.phone || '')}" />
        <select class="select" name="areaId" required>
          <option value="">${t('select_area')}</option>
          ${areaOptions}
        </select>
        <textarea class="textarea" name="address" rows="2" required placeholder="${t('address_label')}">${esc(saved.address || '')}</textarea>

        <select class="select" name="slot" required>
          <option value="morning">${t('slot_morning')}</option>
          <option value="evening">${t('slot_evening')}</option>
        </select>

        <select class="select" name="paymentMethod" required>
          <option value="online">${t('pay_online')}</option>
          <option value="cod">${t('pay_cod')}</option>
        </select>

        <button type="submit" class="btn btn-primary btn-block">
          ${t('place_order')} • ₹${total}
        </button>
      </form>
    `;
  }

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
                <span class="step-label">${t('status_' + step)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderOrders() {
    const q = trackFilter.trim().toLowerCase();
    const list = window.Store.orders.filter(
      (o) => !q || o.id.toLowerCase().includes(q) || o.phone.includes(q)
    );

    if (list.length === 0) {
      ordersList.innerHTML = `<div class="empty-state">${t('no_orders')}</div>`;
      return;
    }

    ordersList.innerHTML = list
      .map((o) => {
        const area = window.Store.areas.find((a) => a.id === o.areaId);
        const areaName = area ? pick(area, 'name') : '';
        const itemsText = o.items
          .map((it) => `${pick(it, 'name')} (${it.weight}) × ${it.qty}`)
          .join(', ');
        const payLabel =
          o.paymentMethod === 'online' ? t('paid_online') : `${t('collect_cash')}: ₹${esc(o.total)}`;

        return `
          <article class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>${esc(o.id)}</strong>
              <span class="status-chip ${statusChipClass(o.status)}">${t('status_' + o.status)}</span>
            </div>
            ${renderOrderStepper(o.status)}
            <div style="font-size:0.86rem;margin-bottom:6px;">${esc(itemsText)}</div>
            <div style="font-size:0.78rem;color:var(--muted);margin-bottom:8px;">
              ${esc(o.customerName)} • ${esc(o.phone)}<br/>
              ${esc(o.address)}${areaName ? ', ' + esc(areaName) : ''}
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="color:var(--primary);">₹${esc(o.total)} <small style="font-weight:500;color:var(--muted);">(${payLabel})</small></strong>
              <div class="admin-actions">
                <a
                  class="btn btn-outline btn-sm"
                  href="https://wa.me/?text=${encodeURIComponent(
                    `*Sri Sai Lakshmi Organic Store — Order ${o.id}*\nStatus: ${t('status_' + o.status)}\nItems: ${itemsText}\nTotal: ₹${o.total} (${payLabel})\nAddress: ${o.address}${areaName ? ', ' + areaName : ''}`
                  )}"
                  target="_blank"
                  rel="noopener noreferrer"
                  style="text-decoration:none;"
                >${t('whatsapp_share')}</a>
                ${
                  o.status === 'placed'
                    ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-order="${esc(o.id)}">${t('cancel_order')}</button>`
                    : o.status === 'delivered'
                    ? `<button type="button" class="btn btn-outline btn-sm" data-reorder-id="${esc(o.id)}">${t('reorder_btn')}</button>`
                    : ''
                }
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  // Event delegation: Product grid
  productGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const id = Number(btn.dataset.id);
    const weight = btn.dataset.weight;

    if (action === 'toggle-fav') {
      if (window.Store.toggleFavorite) {
        window.Store.toggleFavorite(id);
        renderProducts();
      }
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

  // Search & category pills
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderProducts();
  });

  // Checkout & Product Detail modal actions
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
    if (!btn) return;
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
    const fd = new FormData(e.target);
    const payload = {
      customerName: fd.get('customerName').trim(),
      phone: fd.get('phone').trim(),
      areaId: fd.get('areaId'),
      address: fd.get('address').trim(),
      slot: fd.get('slot'),
      paymentMethod: fd.get('paymentMethod')
    };

    localStorage.setItem('organic_customer', JSON.stringify(payload));
    const order = window.Store.placeOrder(payload);
    if (!order) return;

    window.App.closeCheckoutModal();
    renderProducts();
    renderCartBar();
    renderOrders();
    window.App.showToast(`Order ${order.id} placed!`);
    window.App.switchView('orders');
  });

  // Order tracking & cancel
  trackBtn.addEventListener('click', () => {
    trackFilter = trackInput.value;
    renderOrders();
  });

  trackInput.addEventListener('input', () => {
    trackFilter = trackInput.value;
    renderOrders();
  });

  ordersList.addEventListener('click', (e) => {
    const reorderBtn = e.target.closest('[data-reorder-id]');
    if (reorderBtn) {
      const order = window.Store.orders.find((o) => o.id === reorderBtn.dataset.reorderId);
      if (order) {
        order.items.forEach((it) => window.Store.updateCart(it.productId, it.weight, it.qty));
        renderProducts();
        renderCartBar();
        window.App.showToast(`${order.id} added to cart`);
        window.App.switchView('shop');
      }
      return;
    }

    const btn = e.target.closest('[data-cancel-order]');
    if (!btn) return;
    const orderId = btn.dataset.cancelOrder;
    window.Store.updateOrderStatus(orderId, 'cancelled');
    renderOrders();
    window.App.showToast(`Order ${orderId} cancelled`);
  });

  function renderProfile(roleArg) {
    if (!profileContent) return;
    const role = roleArg || (window.App && window.App.getRole ? window.App.getRole() : 'customer');
    const profileHeading = document.querySelector('#view-profile .section-head h2');
    const backBtn = document.querySelector('#view-profile [data-go-view]');

    if (role === 'admin') {
      if (profileHeading) profileHeading.textContent = '🏪 Seller / Store Profile';
      if (backBtn) backBtn.dataset.goView = 'admin';
      let seller = {};
      try {
        seller = JSON.parse(localStorage.getItem('organic_seller_profile') || '{}');
      } catch (_) {
        seller = {};
      }
      profileContent.innerHTML = `
        <form id="seller-profile-form" class="admin-card">
          <strong>🏪 Store &amp; Owner Details</strong>
          <input class="input" name="storeName" type="text" placeholder="Store Name" value="${esc(seller.storeName || 'Sri Sai Lakshmi Organic Store')}" />
          <input class="input" name="ownerName" type="text" placeholder="Owner Name" value="${esc(seller.ownerName || 'Srinivas Rao')}" />
          <input class="input" name="phone" type="tel" placeholder="Store Phone" value="${esc(seller.phone || '9848000001')}" />
          <input class="input" name="upiId" type="text" placeholder="Store UPI ID (e.g. prakriti@upi)" value="${esc(seller.upiId || 'prakriti.organics@upi')}" />
          <textarea class="textarea" name="storeAddress" rows="2" placeholder="Store Address">${esc(seller.storeAddress || 'Main Road, Organic Hub, Hyderabad')}</textarea>
          <button class="btn btn-primary btn-sm" type="submit">${t('admin_save')}</button>
        </form>
        <div class="admin-card">
          <strong>📊 Store Overview</strong>
          <div class="admin-meta">
            <div>Products Listed: <strong>${window.Store.products.length}</strong></div>
            <div>Delivery Areas: <strong>${window.Store.areas.length}</strong></div>
            <div>Total Orders: <strong>${window.Store.orders.length}</strong></div>
          </div>
        </div>
      `;
      const sellerForm = document.getElementById('seller-profile-form');
      if (sellerForm) {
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
          } catch (_) {}
          if (window.App && window.App.showToast) window.App.showToast('Seller profile saved');
        });
      }
      return;
    }

    if (role === 'delivery') {
      if (profileHeading) profileHeading.textContent = '🛵 Delivery Partner Profile';
      if (backBtn) backBtn.dataset.goView = 'delivery';
      let partner = {};
      try {
        partner = JSON.parse(localStorage.getItem('organic_delivery_profile') || '{}');
      } catch (_) {
        partner = {};
      }
      const activeDeliveries = window.Store.orders.filter((o) => o.status === 'out_for_delivery').length;
      const completedDeliveries = window.Store.orders.filter((o) => o.status === 'delivered').length;
      profileContent.innerHTML = `
        <form id="delivery-profile-form" class="admin-card">
          <strong>🛵 Partner Details</strong>
          <input class="input" name="partnerName" type="text" placeholder="Delivery Partner Name" value="${esc(partner.partnerName || 'Kiran Kumar')}" />
          <input class="input" name="phone" type="tel" placeholder="Mobile Number" value="${esc(partner.phone || '9848055555')}" />
          <input class="input" name="vehicleNo" type="text" placeholder="Vehicle Number (e.g. TS09 AB 1234)" value="${esc(partner.vehicleNo || 'TS09 EF 4821')}" />
          <label class="stock-toggle">
            <input type="checkbox" name="onDuty" ${partner.onDuty !== false ? 'checked' : ''} />
            <span>On Duty (Available for deliveries)</span>
          </label>
          <button class="btn btn-primary btn-sm" type="submit">${t('admin_save')}</button>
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
      if (deliveryForm) {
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
          } catch (_) {}
          if (window.App && window.App.showToast) window.App.showToast('Delivery profile saved');
        });
      }
      return;
    }

    if (profileHeading) profileHeading.textContent = t('settings_title');
    if (backBtn) backBtn.dataset.goView = 'shop';
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem('organic_customer_profile') || '{}');
    } catch (_) {
      saved = {};
    }

    const areaOptions = window.Store.areas
      .map(
        (a) =>
          `<option value="${esc(a.id)}" ${Number(saved.areaId) === a.id ? 'selected' : ''}>${esc(pick(a, 'name'))}</option>`
      )
      .join('');

    const wishlistProducts = window.Store.products.filter(
      (p) => window.Store.isFavorite && window.Store.isFavorite(p.id)
    );

    const wishlistHtml =
      wishlistProducts.length === 0
        ? `<div class="empty-state" style="padding:12px 0;">${t('profile_empty_wishlist')}</div>`
        : wishlistProducts
            .map((p) => {
              const firstVar = p.variants[0];
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px dashed var(--border);">
                  <div>
                    <strong>${esc(pick(p, 'name'))}</strong>
                    <div style="font-size:0.76rem;color:var(--muted);">${firstVar ? `${esc(firstVar.weight)} • ₹${esc(firstVar.price)}` : ''}</div>
                  </div>
                  <button type="button" class="btn btn-outline btn-sm" data-profile-remove-fav="${esc(p.id)}">✕</button>
                </div>
              `;
            })
            .join('');

    const purchasesHtml =
      window.Store.orders.length === 0
        ? `<div class="empty-state" style="padding:12px 0;">${t('no_orders')}</div>`
        : window.Store.orders
            .map((o) => {
              const itemsText = o.items
                .map((it) => `${pick(it, 'name')} (${it.weight}) × ${it.qty}`)
                .join(', ');
              return `
                <div style="padding:8px 0;border-top:1px dashed var(--border);font-size:0.84rem;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
                    <strong>${esc(o.id)}</strong>
                    <span class="status-chip ${statusChipClass(o.status)}">${t('status_' + o.status)}</span>
                  </div>
                  <div style="color:var(--muted);font-size:0.78rem;margin-bottom:4px;">${esc(itemsText)}</div>
                  <strong style="color:var(--primary);">₹${esc(o.total)}</strong>
                </div>
              `;
            })
            .join('');

    const authUser = window.App && window.App.getAuthUser ? window.App.getAuthUser() : null;
    const authCardHtml = authUser
      ? `
        <div class="admin-card auth-status-card">
          <div>
            <div style="font-size:0.76rem;color:var(--muted);">${t('auth_logged_in_as')}</div>
            <strong>${esc(authUser.name)}</strong>
            <div style="font-size:0.8rem;color:var(--muted);">+91 ${esc(authUser.phone)}</div>
          </div>
          <button id="profile-logout-btn" type="button" class="btn btn-outline btn-sm">${t('auth_logout_btn')}</button>
        </div>
      `
      : `
        <div class="admin-card">
          <strong>🔐 ${t('auth_login_signup')}</strong>
          <p style="font-size:0.8rem;color:var(--muted);">${t('auth_guest_hint')}</p>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <button id="profile-login-btn" type="button" class="btn btn-primary btn-sm" style="flex:1;">${t('auth_login_tab')}</button>
            <button id="profile-signup-btn" type="button" class="btn btn-outline btn-sm" style="flex:1;">${t('auth_signup_tab')}</button>
          </div>
        </div>
      `;

    profileContent.innerHTML = `
      ${authCardHtml}
      <form id="profile-form" class="admin-card">
        <strong>👤 ${t('profile_personal')}</strong>
        <input class="input" name="customerName" type="text" placeholder="${t('customer_name')}" value="${esc(saved.customerName || '')}" />
        <input class="input" name="phone" type="tel" placeholder="${t('customer_phone')}" value="${esc(saved.phone || '')}" />
        <select class="select" name="areaId">
          <option value="">${t('select_area')}</option>
          ${areaOptions}
        </select>
        <textarea class="textarea" name="address" rows="2" placeholder="${t('address_label')}">${esc(saved.address || '')}</textarea>
        <button class="btn btn-primary btn-sm" type="submit">${t('admin_save')}</button>
      </form>

      <div class="admin-card">
        <strong>❤️ ${t('profile_wishlist')} (${wishlistProducts.length})</strong>
        <div>${wishlistHtml}</div>
      </div>

      <div class="admin-card">
        <strong>🛍️ ${t('profile_purchases')} (${window.Store.orders.length})</strong>
        <div>${purchasesHtml}</div>
      </div>
    `;

    const profileLoginBtn = document.getElementById('profile-login-btn');
    const profileSignupBtn = document.getElementById('profile-signup-btn');
    const profileLogoutBtn = document.getElementById('profile-logout-btn');
    if (profileLoginBtn && window.App) {
      profileLoginBtn.addEventListener('click', () => window.App.openAuthModal('login'));
    }
    if (profileSignupBtn && window.App) {
      profileSignupBtn.addEventListener('click', () => window.App.openAuthModal('signup'));
    }
    if (profileLogoutBtn && window.App) {
      profileLogoutBtn.addEventListener('click', () => window.App.logout());
    }

    const profileForm = document.getElementById('profile-form');
    if (profileForm) {
      profileForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(profileForm);
        const data = {
          customerName: String(fd.get('customerName') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          areaId: String(fd.get('areaId') || ''),
          address: String(fd.get('address') || '').trim()
        };
        try {
          localStorage.setItem('organic_customer_profile', JSON.stringify(data));
        } catch (_) {
          // ignore storage errors
        }
        if (window.App && window.App.showToast) {
          window.App.showToast('Profile saved');
        }
      });
    }

    profileContent.querySelectorAll('[data-profile-remove-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.Store.toggleFavorite) {
          window.Store.toggleFavorite(Number(btn.dataset.profileRemoveFav));
          renderProducts();
          renderProfile();
        }
      });
    });
  }

  // Re-render on language change & initial load
  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      activeSort = sortSelect.value;
      renderProducts();
    });
  }

  function formatCategoryLabel(cat) {
    const key = `cat_${esc(cat)}`;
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
    renderProfile();
  });

  document.addEventListener('DOMContentLoaded', () => {
    renderCategoryPills();
    renderProducts();
    renderCartBar();
    renderOrders();
  });

  window.ShopView = {
    render: () => {
      renderCategoryPills();
      renderProducts();
      renderCartBar();
    },
    renderCheckout,
    renderOrders,
    renderProfile
  };
})();
