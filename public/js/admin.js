/* Seller / Admin view (Orders, Products & Stock, Delivery Areas) — PIN-protected /api/admin/* */
(function () {
  const esc = window.Utils.escapeHtml;
  const safeImg = window.Utils.safeImageUrl;
  const fill = window.Utils.fill;
  const view = document.getElementById('view-admin');
  const ordersPanel = document.getElementById('admin-orders-panel');
  const productsPanel = document.getElementById('admin-products-panel');
  const areasPanel = document.getElementById('admin-areas-panel');
  const kpiStrip = document.getElementById('admin-kpi-strip');
  const tabBar = view ? view.querySelector('.tab-bar') : null;
  const adminOrdersBadge = document.getElementById('admin-orders-badge');
  const sidebarAdminBadge = document.getElementById('sidebar-admin-badge');

  let activeOrderFilter = 'all';
  let showAddProductForm = false;
  let adminProductSearch = '';
  const selectedAdminWeights = {}; // { [productId]: weight }

  let orders = [];
  let kpis = null;
  let ordersStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
  let ordersError = '';
  let pinError = '';
  let busy = false;

  const STATUS_CHIP_CLASS = {
    placed: 'chip-placed',
    confirmed: 'chip-confirmed',
    out_for_delivery: 'chip-delivery',
    delivered: 'chip-delivered',
    cancelled: 'chip-cancelled'
  };

  function t(key) {
    return window.I18N.t(key);
  }

  function pick(obj, base) {
    return window.I18N.pick(obj, base);
  }

  function toast(message) {
    if (window.App && window.App.showToast) window.App.showToast(message);
  }

  function isOwnerLoggedIn() {
    const u = window.App && window.App.getAuthUser ? window.App.getAuthUser() : null;
    return Boolean(u && u.role === 'owner' && window.Api && window.Api.getSession && window.Api.getSession());
  }

  function isUnlocked() {
    return Boolean(window.Api.getAdminPin() || isOwnerLoggedIn());
  }

  /* ---------- PIN gate & toolbar ---------- */

  const gate = document.createElement('div');
  gate.id = 'admin-pin-gate';
  const toolbar = document.createElement('div');
  toolbar.id = 'admin-toolbar';
  toolbar.className = 'admin-actions';
  toolbar.style.cssText = 'justify-content:flex-end;margin-bottom:10px;';
  if (kpiStrip) {
    kpiStrip.parentNode.insertBefore(gate, kpiStrip);
    kpiStrip.parentNode.insertBefore(toolbar, kpiStrip);
  }

  function lock(message) {
    window.Api.setAdminPin('');
    orders = [];
    kpis = null;
    ordersStatus = 'idle';
    pinError = message || '';
    render();
  }

  /** Any staff call: a wrong/missing PIN locks the screen again; other errors are shown. */
  async function run(fn, { success } = {}) {
    if (busy) return false;
    busy = true;
    try {
      const out = await fn();
      if (success) toast(typeof success === 'function' ? success(out) : success);
      return true;
    } catch (err) {
      if (window.Utils.isPinError(err)) lock(t('staff_pin_wrong'));
      else toast(err.message || t('error_generic'));
      return false;
    } finally {
      busy = false;
    }
  }

  function renderLockState() {
    const unlocked = isUnlocked();
    gate.classList.toggle('hidden', unlocked);
    toolbar.classList.toggle('hidden', !unlocked);
    [kpiStrip, tabBar, ordersPanel, productsPanel, areasPanel].forEach((el) => {
      if (el) el.style.display = unlocked ? '' : 'none';
    });
    if (unlocked) {
      toolbar.innerHTML = `
        <button type="button" class="btn btn-outline btn-sm" data-admin-refresh>↻ ${esc(t('retry_btn'))}</button>
        <button type="button" class="btn btn-outline btn-sm" data-admin-lock>${esc(t('staff_lock_btn'))}</button>`;
      return;
    }
    gate.innerHTML = window.Utils.pinGateHtml({
      formId: 'admin-pin-form',
      title: t('staff_pin_title_admin'),
      hint: t('staff_pin_hint'),
      error: pinError
    });
  }

  gate.addEventListener('submit', async (e) => {
    if (e.target.id !== 'admin-pin-form') return;
    e.preventDefault();
    const pin = String(new FormData(e.target).get('pin') || '').trim();
    if (!pin) return;
    window.Api.setAdminPin(pin);
    pinError = '';
    await open();
  });

  toolbar.addEventListener('click', (e) => {
    if (e.target.closest('[data-admin-lock]')) lock('');
    else if (e.target.closest('[data-admin-refresh]')) open();
  });

  /* ---------- Data ---------- */

  async function loadOrders() {
    ordersStatus = 'loading';
    renderOrdersTab();
    try {
      const data = await window.Api.adminGetOrders('all');
      orders = (data.orders || []).map(window.Store.mapOrder);
      kpis = data.kpis || null;
      ordersStatus = 'ready';
      ordersError = '';
      await loadPushDevices();
    } catch (err) {
      if (window.Utils.isPinError(err)) {
        lock(t('staff_pin_wrong'));
        return false;
      }
      ordersStatus = 'error';
      ordersError = err.message || t('error_generic');
    }
    return true;
  }

  let pushState = { loaded: false, configured: false, vapidKey: null, max: 3, list: [] };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
  }

  async function loadPushDevices() {
    if (!window.Api || !window.Api.adminGetPush) return;
    try {
      const data = await window.Api.adminGetPush();
      pushState = {
        loaded: true,
        configured: Boolean(data.configured),
        vapidKey: data.vapid_public_key || null,
        max: data.max_devices || 3,
        list: data.subscriptions || []
      };
    } catch (_) {
      pushState.loaded = true;
    }
  }

  function renderPushCard() {
    if (!pushState.loaded) return '';
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const listHtml =
      pushState.list.length === 0
        ? `<div style="font-size:0.8rem;color:var(--muted);">No alert phones added yet.</div>`
        : pushState.list
            .map(
              (sub) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px dashed var(--border);font-size:0.84rem;">
                <span>📱 <strong>${esc(sub.label)}</strong></span>
                <button class="btn btn-danger-outline btn-xs" data-remove-push="${esc(sub.id)}" type="button">Remove</button>
              </div>`
            )
            .join('');

    const canAdd = supported && pushState.configured && pushState.list.length < pushState.max;
    const addHtml = !supported
      ? `<div style="font-size:0.78rem;color:var(--muted);">Push notifications are not supported in this browser.</div>`
      : !pushState.configured
        ? `<div style="font-size:0.78rem;color:var(--muted);">Add VAPID keys in Vercel to enable phone alerts.</div>`
        : canAdd
          ? `
            <form id="admin-push-form" style="display:flex;gap:6px;margin-top:6px;">
              <input class="input" name="label" type="text" maxlength="60" placeholder="Name / Phone (e.g. Owner - 98480...)" required style="flex:1;" />
              <button class="btn btn-primary btn-sm" type="submit">🔔 Enable</button>
            </form>`
          : `<div style="font-size:0.78rem;color:var(--muted);">All ${pushState.max} slots used. Remove a device to replace it.</div>`;

    return `
      <div class="admin-card" style="margin-bottom:10px;">
        <strong>🔔 Order Alert Phones (${pushState.list.length}/${pushState.max})</strong>
        <div>${listHtml}</div>
        ${addHtml}
      </div>
    `;
  }

  async function refreshCatalog() {
    await window.Api.loadCatalog({ fresh: true });
    renderKpiStrip();
    renderProductsTab();
    renderAreasTab();
  }

  /** Called when the Seller / Admin view is opened: fetch the latest orders and catalogue. */
  async function open() {
    render();
    if (!isUnlocked()) return;
    const ok = await loadOrders();
    if (!ok) return;
    await loadPushDevices();
    render();
    await refreshCatalog();
  }

  /* ---------- KPIs & badges ---------- */

  function renderKpiStrip() {
    if (!kpiStrip) return;
    const pendingCount = kpis ? kpis.pending_orders : 0;
    const revenue = kpis ? kpis.total_revenue : 0;
    const lowStockCount = kpis ? kpis.low_stock_variants : 0;
    const totalUsers = kpis && typeof kpis.total_users === 'number' ? kpis.total_users : 0;

    kpiStrip.innerHTML = `
      <div class="kpi-tile">
        <span class="kpi-value">${esc(totalUsers)}</span>
        <span class="kpi-label">${esc(t('kpi_users'))}</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-value">${esc(pendingCount)}</span>
        <span class="kpi-label">${esc(t('kpi_pending'))}</span>
      </div>
      <div class="kpi-tile">
        <span class="kpi-value">₹${esc(revenue)}</span>
        <span class="kpi-label">${esc(t('kpi_revenue'))}</span>
      </div>
      <div class="kpi-tile ${lowStockCount > 0 ? 'kpi-warn' : ''}">
        <span class="kpi-value">${esc(lowStockCount)}</span>
        <span class="kpi-label">${esc(t('kpi_low_stock'))}</span>
      </div>
    `;
  }

  function updateBadges() {
    const activeCount = orders.filter((o) => o.status === 'placed' || o.status === 'confirmed').length;
    [adminOrdersBadge, sidebarAdminBadge].forEach((badge) => {
      if (!badge) return;
      badge.textContent = String(activeCount);
      badge.classList.toggle('hidden', activeCount === 0);
    });
  }

  /* ---------- Orders tab ---------- */

  function paymentNote(order) {
    if (order.paymentStatus === 'refund_needed') return t('admin_payment_refund');
    if (order.paymentMethod === 'cod') return `${t('collect_cash')} (COD)`;
    return order.paymentStatus === 'paid' ? t('paid_online') : t('admin_upi_unpaid');
  }

  function renderOrderActions(order) {
    const btn = (status, label, cls) =>
      `<button class="btn ${cls} btn-sm" data-order-action="${status}" data-order-id="${esc(order.id)}" data-order-code="${esc(order.code)}" type="button">${esc(label)}</button>`;
    const upiUnpaid = order.paymentMethod === 'upi' && order.paymentStatus !== 'paid';
    const buttons = [];

    if (order.status === 'placed') {
      buttons.push(btn('confirmed', t('admin_mark_packed'), 'btn-primary'));
      if (!upiUnpaid) buttons.push(btn('out_for_delivery', t('admin_send_delivery'), 'btn-outline'));
      buttons.push(btn('cancelled', t('cancel_order'), 'btn-danger-outline'));
    } else if (order.status === 'confirmed') {
      if (!upiUnpaid) buttons.push(btn('out_for_delivery', t('admin_send_delivery'), 'btn-primary'));
      buttons.push(btn('cancelled', t('cancel_order'), 'btn-danger-outline'));
    } else if (order.status === 'out_for_delivery') {
      buttons.push(btn('delivered', t('mark_delivered'), 'btn-primary'));
      buttons.push(btn('cancelled', t('cancel_order'), 'btn-danger-outline'));
    }
    return buttons.join('');
  }

  function renderOrdersTab() {
    if (!ordersPanel) return;

    if (ordersStatus === 'loading' && orders.length === 0) {
      ordersPanel.innerHTML = `<div class="empty-state" role="status">${esc(t('staff_loading'))}</div>`;
      return;
    }
    if (ordersStatus === 'error') {
      ordersPanel.innerHTML = `<div class="empty-state" role="alert">${esc(ordersError)}</div>`;
      return;
    }

    const filters = [
      { key: 'all', label: t('admin_filter_all') },
      { key: 'placed', label: t('status_placed') },
      { key: 'confirmed', label: t('status_confirmed') },
      { key: 'out_for_delivery', label: t('status_out_for_delivery') },
      { key: 'delivered', label: t('status_delivered') },
      { key: 'cancelled', label: t('status_cancelled') }
    ];

    const filteredOrders =
      activeOrderFilter === 'all' ? orders : orders.filter((o) => o.status === activeOrderFilter);

    const filterHtml = `
      <div class="pill-row" id="admin-order-filters">
        ${filters
          .map(
            (f) => `
          <button class="pill ${activeOrderFilter === f.key ? 'active' : ''}" data-order-filter="${esc(f.key)}" type="button">${esc(f.label)}</button>`
          )
          .join('')}
      </div>
    `;

    const cardsHtml =
      filteredOrders.length === 0
        ? `<div class="empty-state">${esc(t('admin_no_orders'))}</div>`
        : `<div class="card-stack">${filteredOrders
            .map((order) => {
              const chipClass = STATUS_CHIP_CLASS[order.status] || 'chip-placed';
              const area = window.Store.areas.find((a) => a.id === order.areaId);
              const areaName = area ? pick(area, 'name') : order.areaName || '—';
              const slotLabel = order.slot === 'evening' ? t('slot_evening') : t('slot_morning');

              const itemsHtml = order.items
                .map(
                  (item) => `
                  <li>
                    <span>${esc(pick(item, 'name'))} (${esc(item.weight)}) × ${esc(item.qty)}</span>
                    <strong>₹${esc(item.price * item.qty)}</strong>
                  </li>`
                )
                .join('');

              return `
                <article class="admin-card" data-admin-order-id="${esc(order.code)}">
                  <div class="admin-card-head">
                    <span class="admin-order-id">${esc(order.code)}</span>
                    <span class="status-chip ${chipClass}">${esc(t(`status_${order.status}`))}</span>
                  </div>
                  <div class="admin-meta">
                    <div><strong>${esc(order.customerName)}</strong> • ${esc(order.phone)}</div>
                    <div>📍 ${esc(t('admin_area_label'))}: <strong>${esc(areaName)}</strong></div>
                    <div>${esc(order.address)}</div>
                    <div>🕒 ${esc(slotLabel)} • ${esc(window.Utils.formatDateTime(order.createdAt))}</div>
                  </div>
                  <ul class="admin-items-list">${itemsHtml}</ul>
                  <div class="admin-card-footer">
                    <div>
                      <strong>${esc(t('total'))}: ₹${esc(order.total)}</strong>
                      <div style="font-size:0.75rem;color:var(--muted)">${esc(paymentNote(order))}</div>
                    </div>
                  </div>
                  <div class="admin-actions">
                    ${renderOrderActions(order)}
                  </div>
                </article>
              `;
            })
            .join('')}</div>`;

    ordersPanel.innerHTML = renderPushCard() + filterHtml + cardsHtml;

    const pushForm = document.getElementById('admin-push-form');
    if (pushForm) {
      pushForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const label = String(new FormData(pushForm).get('label') || '').trim();
        if (!label || !pushState.vapidKey) return;
        const btn = pushForm.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') {
            if (window.App) window.App.showToast('Please allow notifications in browser settings');
            return;
          }
          const reg = await navigator.serviceWorker.register('/sw.js');
          await navigator.serviceWorker.ready;
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(pushState.vapidKey)
            });
          }
          await window.Api.adminSavePush({ label, subscription: sub.toJSON() });
          await loadPushDevices();
          renderOrdersTab();
          if (window.App) window.App.showToast(`Order alerts enabled for ${label}!`);
        } catch (err) {
          if (window.App) window.App.showToast(err.message || 'Could not enable notifications');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    ordersPanel.querySelectorAll('[data-remove-push]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await window.Api.adminDeletePush(Number(btn.dataset.removePush));
          await loadPushDevices();
          renderOrdersTab();
          if (window.App) window.App.showToast('Alert device removed');
        } catch (err) {
          if (window.App) window.App.showToast(err.message || 'Could not remove device');
          btn.disabled = false;
        }
      });
    });
  }

  ordersPanel.addEventListener('click', async (e) => {
    const filterBtn = e.target.closest('[data-order-filter]');
    if (filterBtn) {
      activeOrderFilter = filterBtn.dataset.orderFilter;
      renderOrdersTab();
      return;
    }
    const btn = e.target.closest('[data-order-action]');
    if (!btn || btn.disabled) return;
    const nextStatus = btn.dataset.orderAction;
    const code = btn.dataset.orderCode;
    if (nextStatus === 'cancelled' && !window.confirm(fill(t('order_cancel_confirm'), { code }))) return;
    btn.disabled = true;
    const ok = await run(() => window.Api.adminUpdateOrder(Number(btn.dataset.orderId), { status: nextStatus }), {
      success: fill(t('admin_status_changed'), { code, status: t(`status_${nextStatus}`) })
    });
    if (!isUnlocked()) return;
    await loadOrders();
    render();
    if (ok && nextStatus === 'cancelled') refreshCatalog(); // stock went back on the shelf
  });

  /* ---------- Products tab ---------- */

  function renderProductsTab() {
    if (!productsPanel) return;

    const defaultCategories = ['millets', 'pulses', 'grains', 'cooking oils', 'sweets', 'snacks', 'spices', 'honey'];
    const existingCategories = window.Store.products
      .map((p) => String(p.category || '').trim().toLowerCase())
      .filter(Boolean);
    const categorySuggestions = Array.from(new Set([...existingCategories, ...defaultCategories]));
    const categoryOptionsHtml = categorySuggestions.map((cat) => `<option value="${esc(cat)}"></option>`).join('');

    const addFormHtml = showAddProductForm
      ? `
        <form id="admin-add-product-form" class="admin-form-card">
          <strong>${esc(t('admin_new_product'))}</strong>
          <input class="input" name="name_en" type="text" maxlength="120" placeholder="${esc(t('admin_prod_name_en'))}" required />
          <input class="input" name="name_te" type="text" maxlength="120" placeholder="${esc(t('admin_prod_name_te'))}" />
          <input class="input" name="category" type="text" maxlength="40" list="admin-category-suggestions" placeholder="${esc(t('admin_prod_category'))} (e.g. millets, cooking oils, sweets, snacks)" required />
          <datalist id="admin-category-suggestions">${categoryOptionsHtml}</datalist>
          <div class="admin-form-row">
            <input class="input" name="weight" type="text" maxlength="20" list="admin-weight-suggestions" placeholder="${esc(t('admin_prod_weight'))}" value="1kg" required />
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
            <input class="input" name="price" type="number" min="1" step="0.01" placeholder="${esc(t('admin_prod_price'))}" required />
            <input class="input" name="stock" type="number" min="0" step="1" placeholder="${esc(t('admin_prod_stock'))}" value="20" />
          </div>
          <label class="admin-file-label">
            <span>📷 ${esc(t('admin_prod_image'))}</span>
            <input class="input" name="imageFile" type="file" accept="image/*" />
          </label>
          <div class="admin-actions">
            <button class="btn btn-primary btn-sm" type="submit">${esc(t('admin_save'))}</button>
            <button class="btn btn-outline btn-sm" id="cancel-add-product-btn" type="button">✕</button>
          </div>
        </form>
      `
      : '';

    const q = adminProductSearch.trim().toLowerCase();
    const filteredProducts = window.Store.products.filter(
      (p) => !q || p.name_en.toLowerCase().includes(q) || (p.name_te && p.name_te.toLowerCase().includes(q))
    );

    const productsHtml = filteredProducts
      .map((prod) => {
        if (!prod.variants.some((v) => v.weight === selectedAdminWeights[prod.id])) {
          selectedAdminWeights[prod.id] = prod.variants[0].weight;
        }
        const variant = prod.variants.find((v) => v.weight === selectedAdminWeights[prod.id]) || prod.variants[0];

        const thumbHtml = prod.image
          ? `<img src="${safeImg(prod.image)}" alt="${esc(pick(prod, 'name'))}" loading="lazy" />`
          : `<span>${esc(prod.emoji || '🌾')}</span>`;

        const weightPillsHtml = prod.variants
          .map(
            (v) => `
            <button type="button" class="variant-btn ${v.weight === variant.weight ? 'active' : ''}" data-admin-weight="${esc(v.weight)}" data-prod-id="${esc(prod.id)}">${esc(v.weight)}</button>`
          )
          .join('');

        return `
          <article class="product-card admin-product-card" data-admin-product-id="${esc(prod.id)}">
            <label class="product-thumb admin-thumb-upload" title="${esc(t('admin_prod_image'))}">
              ${thumbHtml}
              <span class="thumb-cam-badge">📷</span>
              <input type="file" accept="image/*" class="prod-image-input sr-only" data-prod-id="${esc(prod.id)}" />
            </label>
            <div class="product-name" style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
              <span>${esc(pick(prod, 'name'))}</span>
              <button class="btn btn-danger-outline btn-xs delete-prod-btn" data-prod-id="${esc(prod.id)}" title="Delete product" aria-label="Delete product" type="button">🗑️</button>
            </div>
            <label class="stock-toggle">
              <input type="checkbox" class="prod-stock-toggle" data-prod-id="${esc(prod.id)}" ${prod.inStock ? 'checked' : ''} />
              <span>${esc(prod.inStock ? t('in_stock') : t('out_of_stock'))}</span>
            </label>
            <div class="variant-row">${weightPillsHtml}</div>
            <div class="admin-prod-edit" data-prod-id="${esc(prod.id)}" data-variant-id="${esc(variant.id)}">
              <div class="admin-prod-inputs">
                <label>
                  <span>${esc(t('admin_price_label'))}</span>
                  <input type="number" min="1" step="0.01" class="variant-price-input" value="${esc(variant.price)}" />
                </label>
                <label>
                  <span>${esc(t('admin_stock_label'))}</span>
                  <input type="number" min="0" step="1" class="variant-stock-input" value="${variant.stock === null ? '' : esc(variant.stock)}" placeholder="${esc(t('admin_stock_untracked'))}" />
                </label>
              </div>
              <div class="stock-quick-row">
                <button class="btn btn-outline btn-xs quick-stock-btn" data-delta="-5" type="button">−5</button>
                <button class="btn btn-outline btn-xs quick-stock-btn" data-delta="5" type="button">+5</button>
                <button class="btn btn-primary btn-sm save-variant-btn" style="flex:1;" type="button">${esc(t('admin_save'))}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    const listHtml =
      window.Store.products.length === 0 && window.Store.catalogStatus !== 'ready'
        ? `<div class="empty-state">${esc(window.Store.catalogStatus === 'error' ? window.Store.catalogError : t('staff_loading'))}</div>`
        : `<div class="product-list">${productsHtml}</div>`;

    productsPanel.innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;">
        <input id="admin-product-search" class="input" type="search" placeholder="${esc(t('admin_search_products'))}" value="${esc(adminProductSearch)}" style="flex:1;" />
        <button id="toggle-add-product-btn" class="btn btn-primary btn-sm" style="white-space:nowrap;" type="button">${esc(t('add_product'))}</button>
      </div>
      ${addFormHtml}
      ${listHtml}
    `;

    const searchEl = document.getElementById('admin-product-search');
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

  function findProduct(id) {
    return window.Store.products.find((p) => p.id === Number(id));
  }

  productsPanel.addEventListener('click', async (e) => {
    if (e.target.closest('#toggle-add-product-btn')) {
      showAddProductForm = !showAddProductForm;
      renderProductsTab();
      return;
    }
    if (e.target.closest('#cancel-add-product-btn')) {
      showAddProductForm = false;
      renderProductsTab();
      return;
    }

    const weightBtn = e.target.closest('[data-admin-weight]');
    if (weightBtn) {
      selectedAdminWeights[Number(weightBtn.dataset.prodId)] = weightBtn.dataset.adminWeight;
      renderProductsTab();
      return;
    }

    const quickBtn = e.target.closest('.quick-stock-btn');
    if (quickBtn) {
      const stockInput = quickBtn.closest('.admin-prod-edit').querySelector('.variant-stock-input');
      const nextVal = Math.max(0, Number(stockInput.value || 0) + Number(quickBtn.dataset.delta || 0));
      stockInput.value = String(nextVal);
      return;
    }

    const deleteBtn = e.target.closest('.delete-prod-btn');
    if (deleteBtn) {
      const prod = findProduct(deleteBtn.dataset.prodId);
      if (!prod) return;
      const name = pick(prod, 'name');
      if (!window.confirm(fill(t('admin_delete_confirm'), { name }))) return;
      const ok = await run(() => window.Api.adminDeleteProduct(prod.id), {
        success: fill(t('admin_product_deleted'), { name })
      });
      if (ok) await refreshCatalog();
      return;
    }

    const saveBtn = e.target.closest('.save-variant-btn');
    if (saveBtn) {
      const row = saveBtn.closest('.admin-prod-edit');
      const prod = findProduct(row.dataset.prodId);
      const variant = prod && prod.variants.find((v) => v.id === Number(row.dataset.variantId));
      if (!variant) return;
      const price = Number(row.querySelector('.variant-price-input').value);
      const stockRaw = row.querySelector('.variant-stock-input').value.trim();
      const stock = stockRaw === '' ? null : Number(stockRaw);
      saveBtn.disabled = true;
      const ok = await run(
        () => window.Api.adminUpdateProduct(prod.id, { variant: { id: variant.id, price, stock_count: stock } }),
        { success: fill(t('admin_stock_updated'), { name: pick(prod, 'name'), weight: variant.weight }) }
      );
      saveBtn.disabled = false;
      if (ok) {
        await refreshCatalog();
        if (isUnlocked()) {
          await loadOrders(); // low-stock KPI
          renderKpiStrip();
        }
      }
    }
  });

  productsPanel.addEventListener('change', async (e) => {
    const stockToggle = e.target.closest('.prod-stock-toggle');
    if (stockToggle) {
      const prod = findProduct(stockToggle.dataset.prodId);
      if (!prod) return;
      const ok = await run(() => window.Api.adminUpdateProduct(prod.id, { in_stock: stockToggle.checked }));
      if (!ok) stockToggle.checked = !stockToggle.checked;
      await refreshCatalog();
      return;
    }

    const imageInput = e.target.closest('.prod-image-input');
    if (imageInput) {
      const file = imageInput.files && imageInput.files[0];
      const prod = findProduct(imageInput.dataset.prodId);
      if (!file || !prod) return;
      let dataUrl;
      try {
        dataUrl = await window.Utils.resizeImageFile(file);
      } catch (_) {
        toast(t('admin_image_failed'));
        return;
      }
      const ok = await run(() => window.Api.adminUpdateProduct(prod.id, { image_url: dataUrl }), {
        success: fill(t('admin_image_updated'), { name: pick(prod, 'name') })
      });
      if (ok) await refreshCatalog();
    }
  });

  productsPanel.addEventListener('submit', async (e) => {
    if (e.target.id !== 'admin-add-product-form') return;
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    const name_en = String(fd.get('name_en') || '').trim();
    const name_te = String(fd.get('name_te') || '').trim();
    const category = String(fd.get('category') || '').trim().toLowerCase();
    const weight = String(fd.get('weight') || '').trim();
    const price = Number(fd.get('price'));
    const stockRaw = String(fd.get('stock') || '').trim();
    const imageFile = fd.get('imageFile');
    if (!name_en || !category || !weight || !(price > 0)) return;

    let image_url = '';
    if (imageFile && imageFile.size > 0) {
      try {
        image_url = await window.Utils.resizeImageFile(imageFile);
      } catch (_) {
        toast(t('admin_image_failed'));
        return;
      }
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const ok = await run(
      () =>
        window.Api.adminCreateProduct({
          name_en,
          name_te: name_te || name_en,
          category,
          image_url: image_url || undefined,
          variants: [{ weight, price, stock_count: stockRaw === '' ? null : Number(stockRaw) }]
        }),
      { success: fill(t('admin_product_saved'), { name: name_en }) }
    );
    submitBtn.disabled = false;
    if (ok) {
      showAddProductForm = false;
      await refreshCatalog();
    }
  });

  /* ---------- Areas tab ---------- */

  function renderAreasTab() {
    if (!areasPanel) return;

    const addAreaFormHtml = `
      <form id="admin-add-area-form" class="admin-form-card">
        <input class="input" name="name_en" type="text" maxlength="120" placeholder="${esc(t('admin_area_en'))}" required />
        <input class="input" name="name_te" type="text" maxlength="120" placeholder="${esc(t('admin_area_te'))}" />
        <div>
          <button class="btn btn-primary btn-sm" type="submit">${esc(t('add_area'))}</button>
        </div>
      </form>
    `;

    const areasHtml =
      window.Store.areas.length === 0
        ? `<div class="empty-state">${esc(t('admin_no_areas'))}</div>`
        : `<div class="card-stack">${window.Store.areas
            .map(
              (area) => `
            <div class="admin-area-row" data-area-id="${esc(area.id)}">
              <div>
                <strong>📍 ${esc(pick(area, 'name'))}</strong>
              </div>
              <button class="btn btn-danger-outline btn-sm remove-area-btn" data-area-id="${esc(area.id)}" type="button">
                ${esc(t('admin_remove'))}
              </button>
            </div>
          `
            )
            .join('')}</div>`;

    areasPanel.innerHTML = addAreaFormHtml + areasHtml;
  }

  areasPanel.addEventListener('submit', async (e) => {
    if (e.target.id !== 'admin-add-area-form') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    const name_en = String(fd.get('name_en') || '').trim();
    const name_te = String(fd.get('name_te') || '').trim();
    if (!name_en) return;
    const ok = await run(() => window.Api.adminCreateArea({ name_en, name_te: name_te || name_en }), {
      success: fill(t('admin_area_added'), { name: name_en })
    });
    if (ok) await refreshCatalog();
  });

  areasPanel.addEventListener('click', async (e) => {
    const btn = e.target.closest('.remove-area-btn');
    if (!btn) return;
    const area = window.Store.areas.find((a) => a.id === Number(btn.dataset.areaId));
    if (!area) return;
    const name = pick(area, 'name');
    if (!window.confirm(fill(t('admin_area_remove_confirm'), { name }))) return;
    const ok = await run(() => window.Api.adminDeleteArea(area.id), {
      success: fill(t('admin_area_removed'), { name })
    });
    if (ok) await refreshCatalog();
  });

  function render() {
    renderLockState();
    if (!isUnlocked()) return;
    updateBadges();
    renderKpiStrip();
    renderOrdersTab();
    renderProductsTab();
    renderAreasTab();
  }

  window.addEventListener('langchange', render);
  document.addEventListener('DOMContentLoaded', render);

  window.AdminView = {
    open,
    render,
    updateBadges,
    getOrders: () => orders.slice()
  };
})();
