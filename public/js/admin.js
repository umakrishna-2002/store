/* Phase 1: Seller / Admin View (Orders, Products & Stock, Delivery Areas) */
(function () {
  const esc = window.Utils.escapeHtml;
  const safeImg = window.Utils.safeImageUrl;
  const ordersPanel = document.getElementById('admin-orders-panel');
  const productsPanel = document.getElementById('admin-products-panel');
  const areasPanel = document.getElementById('admin-areas-panel');
  const kpiStrip = document.getElementById('admin-kpi-strip');
  const adminOrdersBadge = document.getElementById('admin-orders-badge');
  const sidebarAdminBadge = document.getElementById('sidebar-admin-badge');

  let activeOrderFilter = 'all';
  let showAddProductForm = false;
  let adminProductSearch = '';
  const selectedAdminWeights = {}; // { [productId]: weight }

  const STATUS_CHIP_CLASS = {
    placed: 'chip-placed',
    confirmed: 'chip-confirmed',
    out_for_delivery: 'chip-delivery',
    delivered: 'chip-delivered',
    cancelled: 'chip-cancelled'
  };

  function getAreaName(areaId) {
    const area = window.Store.areas.find((a) => a.id === Number(areaId));
    if (!area) return '—';
    return window.I18N.pick(area, 'name');
  }

  function renderKpiStrip() {
    if (!kpiStrip) return;
    const t = window.I18N.t;
    const pendingCount = window.Store.orders.filter(
      (o) => o.status === 'placed' || o.status === 'confirmed'
    ).length;
    const revenue = window.Store.orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);
    const lowStockCount = window.Store.products.reduce((count, p) => {
      const lowVariants = p.variants.filter((v) => Number(v.stock) <= 5).length;
      return count + lowVariants;
    }, 0);

    kpiStrip.innerHTML = `
      <div class="kpi-tile">
        <span class="kpi-value">${pendingCount}</span>
        <span class="kpi-label">${t('kpi_pending')}</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-value">₹${revenue}</span>
        <span class="kpi-label">${t('kpi_revenue')}</span>
      </div>
      <div class="kpi-tile ${lowStockCount > 0 ? 'kpi-warn' : ''}">
        <span class="kpi-value">${lowStockCount}</span>
        <span class="kpi-label">${t('kpi_low_stock')}</span>
      </div>
    `;
  }

  function updateBadges() {
    const activeCount = window.Store.orders.filter(
      (o) => o.status === 'placed' || o.status === 'confirmed'
    ).length;

    [adminOrdersBadge, sidebarAdminBadge].forEach((badge) => {
      if (!badge) return;
      badge.textContent = String(activeCount);
      badge.classList.toggle('hidden', activeCount === 0);
    });
  }

  function renderOrderActions(order) {
    const t = window.I18N.t;
    const buttons = [];

    if (order.status === 'placed') {
      buttons.push(
        `<button class="btn btn-primary btn-sm" data-order-action="confirmed" data-order-id="${esc(order.id)}" type="button">${t('admin_mark_packed')}</button>`
      );
      buttons.push(
        `<button class="btn btn-outline btn-sm" data-order-action="out_for_delivery" data-order-id="${esc(order.id)}" type="button">${t('admin_send_delivery')}</button>`
      );
      buttons.push(
        `<button class="btn btn-danger-outline btn-sm" data-order-action="cancelled" data-order-id="${esc(order.id)}" type="button">${t('cancel_order')}</button>`
      );
    } else if (order.status === 'confirmed') {
      buttons.push(
        `<button class="btn btn-primary btn-sm" data-order-action="out_for_delivery" data-order-id="${esc(order.id)}" type="button">${t('admin_send_delivery')}</button>`
      );
      buttons.push(
        `<button class="btn btn-danger-outline btn-sm" data-order-action="cancelled" data-order-id="${esc(order.id)}" type="button">${t('cancel_order')}</button>`
      );
    } else if (order.status === 'out_for_delivery') {
      buttons.push(
        `<button class="btn btn-primary btn-sm" data-order-action="delivered" data-order-id="${esc(order.id)}" type="button">${t('mark_delivered')}</button>`
      );
    }

    return buttons.join('');
  }

  function renderOrdersTab() {
    if (!ordersPanel) return;
    const t = window.I18N.t;
    const pick = window.I18N.pick;

    const filters = [
      { key: 'all', label: t('admin_filter_all') },
      { key: 'placed', label: t('status_placed') },
      { key: 'confirmed', label: t('status_confirmed') },
      { key: 'out_for_delivery', label: t('status_out_for_delivery') },
      { key: 'delivered', label: t('status_delivered') }
    ];

    const filteredOrders =
      activeOrderFilter === 'all'
        ? window.Store.orders
        : window.Store.orders.filter((o) => o.status === activeOrderFilter);

    const filterHtml = `
      <div class="pill-row" id="admin-order-filters">
        ${filters
          .map(
            (f) => `
          <button
            class="pill ${activeOrderFilter === f.key ? 'active' : ''}"
            data-order-filter="${esc(f.key)}"
            type="button"
          >${esc(f.label)}</button>`
          )
          .join('')}
      </div>
    `;

    const cardsHtml =
      filteredOrders.length === 0
        ? `<div class="empty-state">${t('admin_no_orders')}</div>`
        : `<div class="card-stack">${filteredOrders
            .map((order) => {
              const chipClass = STATUS_CHIP_CLASS[order.status] || 'chip-placed';
              const statusLabel = t(`status_${esc(order.status)}`);
              const areaName = getAreaName(order.areaId);
              const payLabel =
                order.paymentMethod === 'cod'
                  ? `${t('collect_cash')} (COD)`
                  : t('paid_online');

              const itemsHtml = order.items
                .map(
                  (item) => `
                  <li>
                    <span>${esc(pick(item, 'name'))} (${esc(item.weight)}) × ${esc(item.qty)}</span>
                    <strong>₹${item.price * item.qty}</strong>
                  </li>`
                )
                .join('');

              return `
                <article class="admin-card" data-admin-order-id="${esc(order.id)}">
                  <div class="admin-card-head">
                    <span class="admin-order-id">${esc(order.id)}</span>
                    <span class="status-chip ${chipClass}">${statusLabel}</span>
                  </div>
                  <div class="admin-meta">
                    <div><strong>${esc(order.customerName)}</strong> • ${esc(order.phone)}</div>
                    <div>📍 ${t('admin_area_label')}: <strong>${esc(areaName)}</strong></div>
                    <div>${esc(order.address)}</div>
                  </div>
                  <ul class="admin-items-list">${itemsHtml}</ul>
                  <div class="admin-card-footer">
                    <div>
                      <strong>${t('total')}: ₹${esc(order.total)}</strong>
                      <div style="font-size:0.75rem;color:var(--muted)">${payLabel}</div>
                    </div>
                  </div>
                  <div class="admin-actions">
                    ${renderOrderActions(order)}
                  </div>
                </article>
              `;
            })
            .join('')}</div>`;

    ordersPanel.innerHTML = filterHtml + cardsHtml;

    ordersPanel.querySelectorAll('[data-order-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeOrderFilter = btn.dataset.orderFilter;
        renderOrdersTab();
      });
    });

    ordersPanel.querySelectorAll('[data-order-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.orderId;
        const nextStatus = btn.dataset.orderAction;
        window.Store.updateOrderStatus(orderId, nextStatus);
        updateBadges();
        renderKpiStrip();
        renderOrdersTab();
        if (window.App && window.App.showToast) {
          window.App.showToast(`${orderId} → ${t(`status_${nextStatus}`)}`);
        }
      });
    });
  }

  function renderProductsTab() {
    if (!productsPanel) return;
    const t = window.I18N.t;
    const pick = window.I18N.pick;

    const defaultCategories = ['millets', 'pulses', 'grains', 'cooking oils', 'sweets', 'snacks', 'spices', 'honey'];
    const existingCategories = window.Store.products.map((p) => String(p.category || '').trim().toLowerCase()).filter(Boolean);
    const categorySuggestions = Array.from(new Set([...existingCategories, ...defaultCategories]));
    const categoryOptionsHtml = categorySuggestions
      .map((cat) => `<option value="${esc(cat)}"></option>`)
      .join('');

    const addFormHtml = showAddProductForm
      ? `
        <form id="admin-add-product-form" class="admin-form-card">
          <strong>${t('admin_new_product')}</strong>
          <input class="input" name="name_en" type="text" placeholder="${t('admin_prod_name_en')}" required />
          <input class="input" name="name_te" type="text" placeholder="${t('admin_prod_name_te')}" />
          <input class="input" name="category" type="text" list="admin-category-suggestions" placeholder="${t('admin_prod_category')} (e.g. millets, cooking oils, sweets, snacks)" required />
          <datalist id="admin-category-suggestions">${categoryOptionsHtml}</datalist>
          <div class="admin-form-row">
            <input class="input" name="weight" type="text" list="admin-weight-suggestions" placeholder="${t('admin_prod_weight')}" value="1kg" required />
            <datalist id="admin-weight-suggestions">
              <option value="250g"></option>
              <option value="500g"></option>
              <option value="1kg"></option>
              <option value="2kg"></option>
              <option value="5kg"></option>
              <option value="250ml"></option>
              <option value="500ml"></option>
              <option value="1L"></option>
              <option value="5L"></option>
              <option value="1 pack"></option>
            </datalist>
            <input class="input" name="price" type="number" min="1" placeholder="${t('admin_prod_price')}" required />
            <input class="input" name="stock" type="number" min="0" placeholder="${t('admin_prod_stock')}" value="20" required />
          </div>
          <label class="admin-file-label">
            <span>📷 ${t('admin_prod_image')}</span>
            <input class="input" name="imageFile" type="file" accept="image/*" />
          </label>
          <div class="admin-actions">
            <button class="btn btn-primary btn-sm" type="submit">${t('admin_save')}</button>
            <button class="btn btn-outline btn-sm" id="cancel-add-product-btn" type="button">✕</button>
          </div>
        </form>
      `
      : '';

    const q = adminProductSearch.trim().toLowerCase();
    const filteredProducts = window.Store.products.filter(
      (p) =>
        !q ||
        p.name_en.toLowerCase().includes(q) ||
        (p.name_te && p.name_te.toLowerCase().includes(q))
    );

    const productsHtml = filteredProducts
      .map((prod) => {
        if (!selectedAdminWeights[prod.id] && prod.variants.length > 0) {
          selectedAdminWeights[prod.id] = prod.variants[0].weight;
        }
        const activeWeight = selectedAdminWeights[prod.id];
        const vIdx = Math.max(
          0,
          prod.variants.findIndex((v) => v.weight === activeWeight)
        );
        const variant = prod.variants[vIdx] || prod.variants[0];

        const thumbHtml = prod.image
          ? `<img src="${safeImg(prod.image)}" alt="${esc(pick(prod, 'name'))}" />`
          : `<span>${esc(prod.emoji || '🌾')}</span>`;

        const weightPillsHtml = prod.variants
          .map(
            (v) => `
            <button
              type="button"
              class="variant-btn ${v.weight === variant.weight ? 'active' : ''}"
              data-admin-weight="${esc(v.weight)}"
              data-prod-id="${esc(prod.id)}"
            >${esc(v.weight)}</button>
          `
          )
          .join('');

        return `
          <article class="product-card admin-product-card" data-admin-product-id="${esc(prod.id)}">
            <label class="product-thumb admin-thumb-upload" title="${t('admin_prod_image')}">
              ${thumbHtml}
              <span class="thumb-cam-badge">📷</span>
              <input type="file" accept="image/*" class="prod-image-input sr-only" data-prod-id="${esc(prod.id)}" />
            </label>
            <div class="product-name" style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
              <span>${esc(pick(prod, 'name'))}</span>
              <button class="btn btn-danger-outline btn-xs delete-prod-btn" data-prod-id="${esc(prod.id)}" title="Delete product" type="button">🗑️</button>
            </div>
            <label class="stock-toggle">
              <input type="checkbox" class="prod-stock-toggle" data-prod-id="${esc(prod.id)}" ${prod.inStock ? 'checked' : ''} />
              <span>${prod.inStock ? t('in_stock') : t('out_of_stock')}</span>
            </label>
            <div class="variant-row">${weightPillsHtml}</div>
            <div class="admin-prod-edit" data-prod-id="${esc(prod.id)}" data-variant-idx="${vIdx}">
              <div class="admin-prod-inputs">
                <label>
                  <span>${t('admin_price_label')}</span>
                  <input type="number" min="1" class="variant-price-input" value="${esc(variant.price)}" />
                </label>
                <label>
                  <span>${t('admin_stock_label')}</span>
                  <input type="number" min="0" class="variant-stock-input" value="${esc(variant.stock)}" />
                </label>
              </div>
              <div class="stock-quick-row">
                <button class="btn btn-outline btn-xs quick-stock-btn" data-delta="-5" type="button">−5</button>
                <button class="btn btn-outline btn-xs quick-stock-btn" data-delta="5" type="button">+5</button>
                <button class="btn btn-primary btn-sm save-variant-btn" style="flex:1;" type="button">${t('admin_save')}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    productsPanel.innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;">
        <input
          id="admin-product-search"
          class="input"
          type="search"
          placeholder="${t('admin_search_products')}"
          value="${esc(adminProductSearch)}"
          style="flex:1;"
        />
        <button id="toggle-add-product-btn" class="btn btn-primary btn-sm" style="white-space:nowrap;" type="button">${t('add_product')}</button>
      </div>
      ${addFormHtml}
      <div class="product-list">${productsHtml}</div>
    `;

    const searchEl = document.getElementById('admin-product-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        adminProductSearch = searchEl.value;
        const pos = searchEl.selectionStart;
        renderProductsTab();
        const nextInput = document.getElementById('admin-product-search');
        if (nextInput) {
          nextInput.focus();
          if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    const toggleBtn = document.getElementById('toggle-add-product-btn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        showAddProductForm = !showAddProductForm;
        renderProductsTab();
      });
    }

    const cancelBtn = document.getElementById('cancel-add-product-btn');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        showAddProductForm = false;
        renderProductsTab();
      });
    }

    const addForm = document.getElementById('admin-add-product-form');
    if (addForm) {
      addForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addForm);
        const name_en = String(fd.get('name_en') || '').trim();
        const name_te = String(fd.get('name_te') || '').trim();
        const category = String(fd.get('category') || 'grains');
        const weight = String(fd.get('weight') || '1kg').trim();
        const price = Number(fd.get('price'));
        const stock = Number(fd.get('stock'));
        const imageFile = fd.get('imageFile');

        if (!name_en || !price) return;

        const finishAdd = (imageDataUrl) => {
          window.Store.addProduct({
            name_en,
            name_te: name_te || name_en,
            category,
            image: imageDataUrl || '',
            variants: [{ weight, price, stock }]
          });
          showAddProductForm = false;
          renderProductsTab();
          if (window.App && window.App.showToast) {
            window.App.showToast(`${name_en} saved`);
          }
        };

        if (imageFile && imageFile.size > 0) {
          const reader = new FileReader();
          reader.onload = () => finishAdd(String(reader.result || ''));
          reader.readAsDataURL(imageFile);
        } else {
          finishAdd('');
        }
      });
    }

    productsPanel.querySelectorAll('.prod-image-input').forEach((input) => {
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const prod = window.Store.products.find((p) => p.id === Number(input.dataset.prodId));
        if (!prod) return;
        const reader = new FileReader();
        reader.onload = () => {
          prod.image = String(reader.result || '');
          renderProductsTab();
          if (window.App && window.App.showToast) {
            window.App.showToast(`${pick(prod, 'name')} image updated`);
          }
        };
        reader.readAsDataURL(file);
      });
    });

    productsPanel.querySelectorAll('.delete-prod-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = window.Store.products.find((p) => p.id === Number(btn.dataset.prodId));
        if (!prod) return;
        if (!window.confirm(`Delete "${pick(prod, 'name')}"?`)) return;
        window.Store.removeProduct(prod.id);
        renderKpiStrip();
        renderProductsTab();
        if (window.ShopView && window.ShopView.render) window.ShopView.render();
        if (window.App && window.App.showToast) {
          window.App.showToast(`${pick(prod, 'name')} deleted`);
        }
      });
    });

    productsPanel.querySelectorAll('.prod-stock-toggle').forEach((cb) => {
      cb.addEventListener('change', () => {
        const prod = window.Store.products.find((p) => p.id === Number(cb.dataset.prodId));
        if (!prod) return;
        prod.inStock = cb.checked;
        renderProductsTab();
      });
    });

    productsPanel.querySelectorAll('[data-admin-weight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAdminWeights[Number(btn.dataset.prodId)] = btn.dataset.adminWeight;
        renderProductsTab();
      });
    });

    productsPanel.querySelectorAll('.quick-stock-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.admin-prod-edit');
        const stockInput = row && row.querySelector('.variant-stock-input');
        if (!stockInput) return;
        const delta = Number(btn.dataset.delta || 0);
        const nextVal = Math.max(0, Number(stockInput.value || 0) + delta);
        stockInput.value = String(nextVal);
      });
    });

    productsPanel.querySelectorAll('.save-variant-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.admin-prod-edit');
        const prod = window.Store.products.find((p) => p.id === Number(row.dataset.prodId));
        const variant = prod && prod.variants[Number(row.dataset.variantIdx)];
        if (!variant) return;

        const newPrice = Number(row.querySelector('.variant-price-input').value);
        const newStock = Number(row.querySelector('.variant-stock-input').value);
        if (newPrice > 0) variant.price = newPrice;
        if (newStock >= 0) variant.stock = newStock;

        renderKpiStrip();
        if (window.App && window.App.showToast) {
          window.App.showToast(`${pick(prod, 'name')} (${variant.weight}) updated`);
        }
      });
    });
  }

  function renderAreasTab() {
    if (!areasPanel) return;
    const t = window.I18N.t;
    const pick = window.I18N.pick;

    const addAreaFormHtml = `
      <form id="admin-add-area-form" class="admin-form-card">
        <input class="input" name="name_en" type="text" placeholder="${t('admin_area_en')}" required />
        <input class="input" name="name_te" type="text" placeholder="${t('admin_area_te')}" />
        <div>
          <button class="btn btn-primary btn-sm" type="submit">${t('add_area')}</button>
        </div>
      </form>
    `;

    const areasHtml =
      window.Store.areas.length === 0
        ? `<div class="empty-state">${t('admin_no_areas')}</div>`
        : `<div class="card-stack">${window.Store.areas
            .map(
              (area) => `
            <div class="admin-area-row" data-area-id="${esc(area.id)}">
              <div>
                <strong>📍 ${esc(pick(area, 'name'))}</strong>
              </div>
              <button class="btn btn-danger-outline btn-sm remove-area-btn" data-area-id="${esc(area.id)}" type="button">
                ${t('admin_remove')}
              </button>
            </div>
          `
            )
            .join('')}</div>`;

    areasPanel.innerHTML = addAreaFormHtml + areasHtml;

    const areaForm = document.getElementById('admin-add-area-form');
    if (areaForm) {
      areaForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(areaForm);
        const name_en = String(fd.get('name_en') || '').trim();
        const name_te = String(fd.get('name_te') || '').trim();
        if (!name_en) return;
        window.Store.addArea(name_en, name_te || name_en);
        renderAreasTab();
        if (window.App && window.App.showToast) {
          window.App.showToast(`${name_en} added`);
        }
      });
    }

    areasPanel.querySelectorAll('.remove-area-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.Store.removeArea(Number(btn.dataset.areaId));
        renderAreasTab();
      });
    });
  }

  function render() {
    updateBadges();
    renderKpiStrip();
    renderOrdersTab();
    renderProductsTab();
    renderAreasTab();
  }

  window.addEventListener('langchange', render);
  document.addEventListener('DOMContentLoaded', render);

  window.AdminView = {
    render,
    updateBadges
  };
})();
