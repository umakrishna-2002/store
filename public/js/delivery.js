/* Delivery partner view (Out for Delivery & Delivered) — PIN-protected /api/delivery/* */
(function () {
  const esc = window.Utils.escapeHtml;
  const fill = window.Utils.fill;
  const deliveryList = document.getElementById('delivery-list');
  const deliveryCount = document.getElementById('delivery-count');

  let activeFilter = 'out_for_delivery';
  let orders = [];
  let codTotal = 0;
  let status = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
  let errorMessage = '';
  let pinError = '';

  function t(key) {
    return window.I18N.t(key);
  }

  function toast(message) {
    if (window.App && window.App.showToast) window.App.showToast(message);
  }

  function isUnlocked() {
    return Boolean(window.Api.getDeliveryPin());
  }

  function lock(message) {
    window.Api.setDeliveryPin('');
    orders = [];
    codTotal = 0;
    status = 'idle';
    pinError = message || '';
    render();
  }

  async function load() {
    status = 'loading';
    render();
    try {
      const data = await window.Api.deliveryGetOrders();
      orders = (data.orders || []).map(window.Store.mapOrder);
      codTotal = Number(data.cod_total_to_collect || 0);
      status = 'ready';
      errorMessage = '';
    } catch (err) {
      if (window.Utils.isPinError(err)) {
        lock(t('staff_pin_wrong'));
        return;
      }
      status = 'error';
      errorMessage = err.message || t('error_generic');
    }
    render();
  }

  /** Called when the Delivery view is opened. */
  function open() {
    if (!isUnlocked()) {
      render();
      return Promise.resolve();
    }
    return load();
  }

  function getAreaName(order) {
    const area = window.Store.areas.find((a) => a.id === order.areaId);
    return area ? window.I18N.pick(area, 'name') : order.areaName || '—';
  }

  function render() {
    if (!deliveryList) return;
    const pick = window.I18N.pick;

    if (!isUnlocked()) {
      if (deliveryCount) deliveryCount.textContent = '0';
      deliveryList.innerHTML = window.Utils.pinGateHtml({
        formId: 'delivery-pin-form',
        title: t('staff_pin_title_delivery'),
        hint: t('staff_pin_hint'),
        error: pinError
      });
      return;
    }

    const toolbarHtml = `
      <div class="admin-actions" style="justify-content:flex-end;">
        <button type="button" class="btn btn-outline btn-sm" data-delivery-refresh>↻ ${esc(t('retry_btn'))}</button>
        <button type="button" class="btn btn-outline btn-sm" data-delivery-lock>${esc(t('staff_lock_btn'))}</button>
      </div>`;

    if (status !== 'ready') {
      deliveryList.innerHTML =
        toolbarHtml +
        `<div class="empty-state" role="${status === 'error' ? 'alert' : 'status'}">${esc(
          status === 'error' ? errorMessage : t('staff_loading')
        )}</div>`;
      return;
    }

    const outOrders = orders.filter((o) => o.status === 'out_for_delivery');
    if (deliveryCount) deliveryCount.textContent = String(outOrders.length);

    const codBannerHtml = `
      <div class="cod-summary-banner">
        <span>💵 ${esc(t('delivery_cod_total'))}</span>
        <strong>₹${esc(codTotal)}</strong>
      </div>
    `;

    const filtered = orders.filter((o) => o.status === activeFilter);

    const filterHtml = `
      <div class="pill-row" id="delivery-filters">
        <button class="pill ${activeFilter === 'out_for_delivery' ? 'active' : ''}" data-delivery-filter="out_for_delivery" type="button">${esc(
          t('status_out_for_delivery')
        )} (${outOrders.length})</button>
        <button class="pill ${activeFilter === 'delivered' ? 'active' : ''}" data-delivery-filter="delivered" type="button">${esc(
          t('status_delivered')
        )}</button>
      </div>
    `;

    const cardsHtml =
      filtered.length === 0
        ? `<div class="empty-state">${esc(t('no_deliveries'))}</div>`
        : filtered
            .map((order) => {
              const areaName = getAreaName(order);
              const slotLabel = order.slot === 'evening' ? t('slot_evening') : t('slot_morning');
              const isCod = order.paymentMethod === 'cod';
              const payBadge =
                isCod && order.paymentStatus !== 'paid'
                  ? `<span class="status-chip chip-placed">${esc(t('collect_cash'))}: ₹${esc(order.total)}</span>`
                  : `<span class="status-chip chip-delivered">${esc(isCod ? t('pay_status_paid') : t('paid_online'))} (₹${esc(order.total)})</span>`;

              const itemsHtml = order.items
                .map(
                  (item) => `
                  <li>
                    <span>${esc(pick(item, 'name'))} (${esc(item.weight)}) × ${esc(item.qty)}</span>
                    <strong>₹${esc(item.price * item.qty)}</strong>
                  </li>`
                )
                .join('');

              const actionBtn =
                order.status === 'out_for_delivery'
                  ? `<button class="btn btn-primary btn-sm" data-deliver-id="${esc(order.id)}" data-deliver-code="${esc(order.code)}" type="button">${esc(t('mark_delivered'))}</button>`
                  : `<span class="status-chip chip-delivered">${esc(t('status_delivered'))}</span>`;

              return `
                <article class="admin-card" data-delivery-order-id="${esc(order.code)}">
                  <div class="admin-card-head">
                    <span class="admin-order-id">${esc(order.code)}</span>
                    ${payBadge}
                  </div>
                  <div class="admin-meta">
                    <div><strong>${esc(order.customerName)}</strong> • ${esc(order.phone)}</div>
                    <div>📍 <strong>${esc(areaName)}</strong></div>
                    <div>${esc(order.address)}</div>
                    <div>🕒 ${esc(slotLabel)}</div>
                  </div>
                  <ul class="admin-items-list">${itemsHtml}</ul>
                  <div class="admin-card-footer">
                    <div class="admin-actions">
                      <a class="btn btn-outline btn-sm" href="tel:+91${esc(order.phone)}" style="text-decoration:none;">${esc(t('call_customer'))}</a>
                      <a
                        class="btn btn-outline btn-sm"
                        href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${order.address}, ${areaName}`)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        style="text-decoration:none;"
                      >${esc(t('delivery_map_btn'))}</a>
                    </div>
                    ${actionBtn}
                  </div>
                </article>
              `;
            })
            .join('');

    deliveryList.innerHTML = toolbarHtml + codBannerHtml + filterHtml + cardsHtml;
  }

  deliveryList.addEventListener('submit', async (e) => {
    if (e.target.id !== 'delivery-pin-form') return;
    e.preventDefault();
    const pin = String(new FormData(e.target).get('pin') || '').trim();
    if (!pin) return;
    window.Api.setDeliveryPin(pin);
    pinError = '';
    await load();
  });

  deliveryList.addEventListener('click', async (e) => {
    if (e.target.closest('[data-delivery-lock]')) {
      lock('');
      return;
    }
    if (e.target.closest('[data-delivery-refresh]')) {
      load();
      return;
    }
    const filterBtn = e.target.closest('[data-delivery-filter]');
    if (filterBtn) {
      activeFilter = filterBtn.dataset.deliveryFilter;
      render();
      return;
    }
    const btn = e.target.closest('[data-deliver-id]');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    const code = btn.dataset.deliverCode;
    try {
      await window.Api.deliveryMarkDelivered(Number(btn.dataset.deliverId));
      toast(fill(t('delivered_toast'), { code }));
    } catch (err) {
      if (window.Utils.isPinError(err)) {
        lock(t('staff_pin_wrong'));
        return;
      }
      toast(err.message || t('error_generic'));
    }
    await load();
  });

  window.addEventListener('langchange', render);
  document.addEventListener('DOMContentLoaded', render);

  window.DeliveryView = {
    open,
    render,
    getOrders: () => orders.slice()
  };
})();
