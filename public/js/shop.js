/* Phase 1: Customer Storefront, Cart, Checkout & Order Tracking */
(function () {
  const productGrid = document.getElementById('product-grid');
  const searchInput = document.getElementById('search-input');
  const categoryPills = document.querySelectorAll('#category-pills .pill');
  const cartBar = document.getElementById('cart-bar');
  const cartBarItems = document.getElementById('cart-bar-items');
  const cartBarTotal = document.getElementById('cart-bar-total');
  const checkoutBody = document.getElementById('checkout-modal-body');
  const ordersList = document.getElementById('orders-list');
  const trackInput = document.getElementById('track-order-input');
  const trackBtn = document.getElementById('track-order-btn');

  let activeCategory = 'all';
  let searchQuery = '';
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
    const { itemCount, total } = window.Store.getCartSummary();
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
      const catOk = activeCategory === 'all' || p.category === activeCategory;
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

    productGrid.innerHTML = filtered
      .map((p) => {
        const activeWeight = getSelectedWeight(p);
        const variant = p.variants.find((v) => v.weight === activeWeight) || p.variants[0];
        const qty = window.Store.getCartQty(p.id, variant.weight);
        const outOfStock = !p.inStock || variant.stock <= 0;

        const thumbHtml = p.image
          ? `<img src="${p.image}" alt="${pick(p, 'name')}" />`
          : `<span>${p.emoji || '🌾'}</span>`;

        const variantsHtml = p.variants
          .map(
            (v) => `
            <button
              type="button"
              class="variant-btn ${v.weight === variant.weight ? 'active' : ''}"
              data-action="select-variant"
              data-id="${p.id}"
              data-weight="${v.weight}"
            >${v.weight}</button>`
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
              data-id="${p.id}"
              data-weight="${variant.weight}"
            >+ ${t('add_btn')}</button>`;
        } else {
          actionHtml = `
            <div class="qty-stepper">
              <button type="button" data-action="dec" data-id="${p.id}" data-weight="${variant.weight}">−</button>
              <span>${qty}</span>
              <button type="button" data-action="inc" data-id="${p.id}" data-weight="${variant.weight}">+</button>
            </div>`;
        }

        return `
          <article class="card product-card">
            <div class="product-thumb" data-action="open-detail" data-id="${p.id}">${thumbHtml}</div>
            <div class="product-info">
              <div class="product-name" data-action="open-detail" data-id="${p.id}">${pick(p, 'name')}</div>
              <div class="product-meta">${t('cat_' + p.category)}</div>
              <div class="variant-row">${variantsHtml}</div>
              <div class="product-footer">
                <span class="price-tag">₹${variant.price}</span>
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
      ? `<img src="${p.image}" alt="${pick(p, 'name')}" />`
      : `<span>${p.emoji || '🌾'}</span>`;

    const variantsHtml = p.variants
      .map(
        (v) => `
        <button
          type="button"
          class="variant-btn ${v.weight === variant.weight ? 'active' : ''}"
          data-detail-action="select-variant"
          data-id="${p.id}"
          data-weight="${v.weight}"
        >${v.weight}</button>`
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
          data-id="${p.id}"
          data-weight="${variant.weight}"
        >+ ${t('add_btn')}</button>`;
    } else {
      actionHtml = `
        <div class="qty-stepper">
          <button type="button" data-detail-action="dec" data-id="${p.id}" data-weight="${variant.weight}">−</button>
          <span>${qty}</span>
          <button type="button" data-detail-action="inc" data-id="${p.id}" data-weight="${variant.weight}">+</button>
        </div>`;
    }

    checkoutBody.innerHTML = `
      <div class="product-detail-hero">${heroHtml}</div>
      <div>
        <div style="font-size:1.1rem;font-weight:700;margin-bottom:4px;">${pick(p, 'name')}</div>
        <div style="font-size:0.8rem;color:var(--muted);margin-bottom:10px;">${t('cat_' + p.category)}</div>
        <p style="font-size:0.9rem;color:var(--text);line-height:1.5;margin-bottom:12px;">
          ${pick(p, 'desc') || ''}
        </p>
        <div class="variant-row">${variantsHtml}</div>
      </div>
      <div class="product-footer" style="border-top:1px solid var(--border);padding-top:12px;">
        <span class="price-tag" style="font-size:1.25rem;">₹${variant.price}</span>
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
    const saved = JSON.parse(localStorage.getItem('organic_customer') || '{}');

    const itemsHtml = cart
      .map(
        (item) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
          <div>
            <div style="font-weight:600;font-size:0.9rem;">${pick(item, 'name')}</div>
            <div style="font-size:0.78rem;color:var(--muted);">${item.weight} • ₹${item.price}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="qty-stepper">
              <button type="button" data-checkout-action="dec" data-id="${item.productId}" data-weight="${item.weight}">−</button>
              <span>${item.qty}</span>
              <button type="button" data-checkout-action="inc" data-id="${item.productId}" data-weight="${item.weight}">+</button>
            </div>
            <strong style="min-width:48px;text-align:right;">₹${item.price * item.qty}</strong>
          </div>
        </div>`
      )
      .join('');

    const areaOptions = window.Store.areas
      .map(
        (a) =>
          `<option value="${a.id}" ${Number(saved.areaId) === a.id ? 'selected' : ''}>${pick(a, 'name')}</option>`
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
        <input class="input" name="customerName" required placeholder="${t('customer_name')}" value="${saved.customerName || ''}" />
        <input class="input" name="phone" type="tel" required pattern="[0-9]{10}" placeholder="${t('customer_phone')} (10 digits)" value="${saved.phone || ''}" />
        <select class="select" name="areaId" required>
          <option value="">${t('select_area')}</option>
          ${areaOptions}
        </select>
        <textarea class="textarea" name="address" rows="2" required placeholder="${t('address_label')}">${saved.address || ''}</textarea>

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
    if (status === 'confirmed') return 'chip-confirmed';
    if (status === 'out_for_delivery') return 'chip-delivery';
    if (status === 'delivered') return 'chip-delivered';
    return 'chip-cancelled';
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
          o.paymentMethod === 'online' ? t('paid_online') : `${t('collect_cash')}: ₹${o.total}`;

        return `
          <article class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>${o.id}</strong>
              <span class="status-chip ${statusChipClass(o.status)}">${t('status_' + o.status)}</span>
            </div>
            <div style="font-size:0.86rem;margin-bottom:6px;">${itemsText}</div>
            <div style="font-size:0.78rem;color:var(--muted);margin-bottom:8px;">
              ${o.customerName} • ${o.phone}<br/>
              ${o.address}${areaName ? ', ' + areaName : ''}
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="color:var(--primary);">₹${o.total} <small style="font-weight:500;color:var(--muted);">(${payLabel})</small></strong>
              ${
                o.status === 'placed'
                  ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-order="${o.id}">${t('cancel_order')}</button>`
                  : ''
              }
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

  categoryPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      activeCategory = pill.dataset.category;
      categoryPills.forEach((p) => p.classList.toggle('active', p === pill));
      renderProducts();
    });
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
    const btn = e.target.closest('[data-cancel-order]');
    if (!btn) return;
    const orderId = btn.dataset.cancelOrder;
    window.Store.updateOrderStatus(orderId, 'cancelled');
    renderOrders();
    window.App.showToast(`Order ${orderId} cancelled`);
  });

  // Re-render on language change & initial load
  window.addEventListener('langchange', () => {
    renderProducts();
    renderCartBar();
    renderOrders();
  });

  document.addEventListener('DOMContentLoaded', () => {
    renderProducts();
    renderCartBar();
    renderOrders();
  });

  window.ShopView = {
    render: () => {
      renderProducts();
      renderCartBar();
    },
    renderCheckout,
    renderOrders
  };
})();
