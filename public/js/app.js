/* Phase 1: Core App Shell Controller (Sidebar, Views, Tabs, Language, Toast) */
(function () {
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('menu-btn');
  const closeSidebarBtn = document.getElementById('close-sidebar-btn');
  const langToggleBtn = document.getElementById('lang-toggle');

  const navItems = document.querySelectorAll('.nav-item[data-view]');
  const views = document.querySelectorAll('.view');
  const adminTabBtns = document.querySelectorAll('.tab-btn[data-admin-tab]');
  const adminPanels = document.querySelectorAll('.admin-panel');

  const checkoutModal = document.getElementById('checkout-modal');
  const modalBackdrop = document.getElementById('modal-backdrop');
  const openCartBtn = document.getElementById('open-cart-btn');
  const closeCartBtn = document.getElementById('close-cart-btn');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;

  function openSidebar() {
    sidebar.classList.add('open');
    sidebarBackdrop.classList.remove('hidden');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.add('hidden');
  }

  function switchView(viewName) {
    views.forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
    navItems.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
    closeSidebar();

    if (viewName === 'shop' && window.ShopView) window.ShopView.render();
    if (viewName === 'orders' && window.ShopView) window.ShopView.renderOrders();
    if (viewName === 'admin' && window.AdminView) window.AdminView.render();
    if (viewName === 'delivery' && window.DeliveryView) window.DeliveryView.render();
  }

  function switchAdminTab(tabName) {
    adminTabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.adminTab === tabName));
    adminPanels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === `admin-${tabName}-panel`);
    });
  }

  function openCheckoutModal() {
    checkoutModal.classList.remove('hidden');
    modalBackdrop.classList.remove('hidden');
    if (window.ShopView && window.ShopView.renderCheckout) {
      window.ShopView.renderCheckout();
    }
  }

  function closeCheckoutModal() {
    checkoutModal.classList.add('hidden');
    modalBackdrop.classList.add('hidden');
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2400);
  }

  // Event listeners
  menuBtn.addEventListener('click', openSidebar);
  closeSidebarBtn.addEventListener('click', closeSidebar);
  sidebarBackdrop.addEventListener('click', closeSidebar);

  navItems.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('[data-go-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goView));
  });

  adminTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  if (langToggleBtn && window.I18N) {
    langToggleBtn.addEventListener('click', () => {
      window.I18N.toggleLanguage();
    });
  }

  if (openCartBtn) openCartBtn.addEventListener('click', openCheckoutModal);
  if (closeCartBtn) closeCartBtn.addEventListener('click', closeCheckoutModal);
  if (modalBackdrop) modalBackdrop.addEventListener('click', closeCheckoutModal);

  // Initial translation on load
  document.addEventListener('DOMContentLoaded', () => {
    if (window.I18N) window.I18N.applyTranslations();
  });

  window.App = {
    openSidebar,
    closeSidebar,
    switchView,
    switchAdminTab,
    openCheckoutModal,
    closeCheckoutModal,
    showToast
  };
})();
