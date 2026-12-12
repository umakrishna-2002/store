/* Phase 1: Delivery Partner View (Out for Delivery & Delivered cards) */
(function () {
  const esc = window.Utils.escapeHtml;
  const safeImg = window.Utils.safeImageUrl;
  const deliveryList = document.getElementById('delivery-list');
  const deliveryCount = document.getElementById('delivery-count');

  let activeFilter = 'out_for_delivery';

  function getAreaName(areaId) {
    const area = window.Store.areas.find((a) => a.id === Number(areaId));
    if (!area) return '—';
    return window.I18N.pick(area, 'name');
  }

  function render() {
    if (!deliveryList) return;
    const t = window.I18N.t;
    const pick = window.I18N.pick;

    const outOrders = window.Store.orders.filter((o) => o.status === 'out_for_delivery');
    const outCount = outOrders.length;
    const codTotal = outOrders
      .filter((o) => o.paymentMethod === 'cod')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);

    if (deliveryCount) {
      deliveryCount.textContent = String(outCount);
    }

    const codBannerHtml = `
      <div class="cod-summary-banner">
        <span>💵 ${t('delivery_cod_total')}</span>
        <strong>₹${codTotal}</strong>
      </div>
    `;

    const filtered = window.Store.orders.filter((o) => o.status === activeFilter);

    const filterHtml = `
      <div class="pill-row" id="delivery-filters">
        <button
          class="pill ${activeFilter === 'out_for_delivery' ? 'active' : ''}"
          data-delivery-filter="out_for_delivery"
          type="button"
        >${t('status_out_for_delivery')} (${outCount})</button>
        <button
          class="pill ${activeFilter === 'delivered' ? 'active' : ''}"
          data-delivery-filter="delivered"
          type="button"
        >${t('status_delivered')}</button>
      </div>
    `;

    const cardsHtml =
      filtered.length === 0
        ? `<div class="empty-state">${t('no_deliveries')}</div>`
        : filtered
            .map((order) => {
              const areaName = getAreaName(order.areaId);
              const slotLabel = order.slot === 'evening' ? t('slot_evening') : t('slot_morning');
              const isCod = order.paymentMethod === 'cod';
              const payBadge = isCod
                ? `<span class="status-chip chip-placed">${t('collect_cash')}: ₹${esc(order.total)}</span>`
                : `<span class="status-chip chip-delivered">${t('paid_online')} (₹${esc(order.total)})</span>`;

              const itemsHtml = order.items
                .map(
                  (item) => `
                  <li>
                    <span>${esc(pick(item, 'name'))} (${esc(item.weight)}) × ${esc(item.qty)}</span>
                    <strong>₹${item.price * item.qty}</strong>
                  </li>`
                )
                .join('');

              const actionBtn =
                order.status === 'out_for_delivery'
                  ? `<button class="btn btn-primary btn-sm" data-deliver-id="${esc(order.id)}" type="button">${t('mark_delivered')}</button>`
                  : `<span class="status-chip chip-delivered">${t('status_delivered')}</span>`;

              return `
                <article class="admin-card" data-delivery-order-id="${esc(order.id)}">
                  <div class="admin-card-head">
                    <span class="admin-order-id">${esc(order.id)}</span>
                    ${payBadge}
                  </div>
                  <div class="admin-meta">
                    <div><strong>${esc(order.customerName)}</strong> • ${esc(order.phone)}</div>
                    <div>📍 <strong>${esc(areaName)}</strong></div>
                    <div>${esc(order.address)}</div>
                    <div>🕒 ${slotLabel}</div>
                  </div>
                  <ul class="admin-items-list">${itemsHtml}</ul>
                  <div class="admin-card-footer">
                    <div class="admin-actions">
                      <a class="btn btn-outline btn-sm" href="tel:${esc(order.phone)}" style="text-decoration:none;">
                        ${t('call_customer')}
                      </a>
                      <a
                        class="btn btn-outline btn-sm"
                        href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${order.address}, ${areaName}`)}"
                        target="_blank"
                        rel="noopener noreferrer"
                        style="text-decoration:none;"
                      >${t('delivery_map_btn')}</a>
                    </div>
                    ${actionBtn}
                  </div>
                </article>
              `;
            })
            .join('');

    deliveryList.innerHTML = codBannerHtml + filterHtml + cardsHtml;

    deliveryList.querySelectorAll('[data-delivery-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.deliveryFilter;
        render();
      });
    });

    deliveryList.querySelectorAll('[data-deliver-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const orderId = btn.dataset.deliverId;
        window.Store.updateOrderStatus(orderId, 'delivered');
        if (window.AdminView && window.AdminView.updateBadges) {
          window.AdminView.updateBadges();
        }
        render();
        if (window.App && window.App.showToast) {
          window.App.showToast(`${orderId} → ${t('status_delivered')}`);
        }
      });
    });
  }

  window.addEventListener('langchange', render);
  document.addEventListener('DOMContentLoaded', render);

  window.DeliveryView = {
    render
  };
})();
