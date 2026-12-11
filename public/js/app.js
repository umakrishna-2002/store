/* Phase 1: Core App Shell Controller (Sidebar, Views, Tabs, Language, Toast) */
(function () {
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('menu-btn');
  const settingsBtn = document.getElementById('settings-btn');
  const closeProfileBtn = document.getElementById('close-profile-btn');
  const closeSidebarBtn = document.getElementById('close-sidebar-btn');
  const langToggleBtn = document.getElementById('lang-toggle');
  const categoryTray = document.getElementById('category-tray');
  const customerBottomNav = document.getElementById('customer-bottom-nav');
  const adminBottomNav = document.getElementById('admin-bottom-nav');
  const adminBottomBtns = document.querySelectorAll('[data-admin-bottom-tab]');
  const bnavHome = document.getElementById('bnav-home');
  const bnavCategories = document.getElementById('bnav-categories');
  const bnavOrderAgain = document.getElementById('bnav-order-again');

  const navItems = document.querySelectorAll('.nav-item[data-view]');
  const views = document.querySelectorAll('.view');
  const adminTabBtns = document.querySelectorAll('.tab-btn[data-admin-tab]');
  const adminPanels = document.querySelectorAll('.admin-panel');

  const checkoutModal = document.getElementById('checkout-modal');
  const modalBackdrop = document.getElementById('modal-backdrop');
  const openCartBtn = document.getElementById('open-cart-btn');
  const closeCartBtn = document.getElementById('close-cart-btn');
  const authModal = document.getElementById('auth-modal');
  const authBackdrop = document.getElementById('auth-backdrop');
  const closeAuthBtn = document.getElementById('close-auth-btn');
  const sidebarAuthBtn = document.getElementById('sidebar-auth-btn');
  const authTabBtns = document.querySelectorAll('[data-auth-tab]');
  const authSwitchBtns = document.querySelectorAll('[data-auth-switch]');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');
  const authError = document.getElementById('auth-error');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  let currentRole = 'customer'; // 'customer' | 'admin' | 'delivery'
  let activeView = 'shop';
  let lastNonProfileView = 'shop';

  function openSidebar() {
    sidebar.classList.add('open');
    sidebarBackdrop.classList.remove('hidden');
  }

  function closeSidebar() {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.add('hidden');
  }

  function switchView(viewName) {
    if (viewName !== 'profile') lastNonProfileView = viewName;
    activeView = viewName;
    if (viewName === 'shop' || viewName === 'orders') currentRole = 'customer';
    if (viewName === 'admin') currentRole = 'admin';
    if (viewName === 'delivery') currentRole = 'delivery';

    views.forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
    navItems.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
    closeSidebar();

    if (viewName === 'shop' && window.ShopView) window.ShopView.render();
    if (viewName === 'orders' && window.ShopView) window.ShopView.renderOrders();
    if (viewName === 'profile' && window.ShopView && window.ShopView.renderProfile) {
      window.ShopView.renderProfile(currentRole);
    }
    if (viewName === 'admin' && window.AdminView) window.AdminView.render();
    if (viewName === 'delivery' && window.DeliveryView) window.DeliveryView.render();

    if (categoryTray) categoryTray.classList.add('hidden');
    const isCustomerView = currentRole === 'customer';
    if (customerBottomNav) customerBottomNav.classList.toggle('hidden', !isCustomerView);
    if (adminBottomNav) adminBottomNav.classList.toggle('hidden', currentRole !== 'admin');
    if (bnavHome) bnavHome.classList.toggle('active', viewName === 'shop');
    if (bnavOrderAgain) bnavOrderAgain.classList.toggle('active', viewName === 'orders');
    if (bnavCategories) bnavCategories.classList.remove('active');
  }

  function switchAdminTab(tabName) {
    adminTabBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.adminTab === tabName));
    adminBottomBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.adminBottomTab === tabName));
    adminPanels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === `admin-${tabName}-panel`);
    });
  }

  let pendingCheckoutAfterAuth = false;

  function openCheckoutModal() {
    if (!getAuthUser()) {
      pendingCheckoutAfterAuth = true;
      openAuthModal('login');
      showToast(window.I18N ? window.I18N.t('auth_login_signup') : 'Please log in or sign up to checkout');
      return;
    }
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

  function getAuthUser() {
    try {
      return JSON.parse(localStorage.getItem('organic_auth_user') || 'null');
    } catch (_) {
      return null;
    }
  }

  function setAuthUser(user) {
    try {
      if (user) {
        localStorage.setItem('organic_auth_user', JSON.stringify(user));
        const prev = JSON.parse(localStorage.getItem('organic_customer_profile') || '{}');
        localStorage.setItem(
          'organic_customer_profile',
          JSON.stringify({
            ...prev,
            customerName: user.name || prev.customerName || '',
            phone: user.phone || prev.phone || ''
          })
        );
      } else {
        localStorage.removeItem('organic_auth_user');
      }
    } catch (_) {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('authchange', { detail: { user } }));
    if (activeView === 'profile' && window.ShopView && window.ShopView.renderProfile) {
      window.ShopView.renderProfile(currentRole);
    }
  }

  function showAuthError(msg) {
    if (!authError) return;
    if (!msg) {
      authError.textContent = '';
      authError.classList.add('hidden');
    } else {
      authError.textContent = msg;
      authError.classList.remove('hidden');
    }
  }

  function switchAuthTab(tab) {
    const isSignup = tab === 'signup';
    authTabBtns.forEach((btn) => {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (loginForm) loginForm.classList.toggle('hidden', isSignup);
    if (signupForm) signupForm.classList.toggle('hidden', !isSignup);
    showAuthError('');
  }

  function openAuthModal(tab = 'login') {
    if (!authModal || !authBackdrop) return;
    closeSidebar();
    switchAuthTab(tab);
    authModal.classList.remove('hidden');
    authBackdrop.classList.remove('hidden');
  }

  function closeAuthModal() {
    if (!authModal || !authBackdrop) return;
    authModal.classList.add('hidden');
    authBackdrop.classList.add('hidden');
    showAuthError('');
  }

  function logout() {
    if (window.Api && window.Api.clearAuth) window.Api.clearAuth();
    setAuthUser(null);
    showToast(window.I18N ? window.I18N.t('auth_logout_btn') : 'Logged out');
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

  document.querySelectorAll('[data-quick-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const catPill = document.querySelector(`#category-pills .pill[data-category="${btn.dataset.quickCat}"]`);
      if (catPill) catPill.click();
      const grid = document.getElementById('product-grid');
      if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  document.querySelectorAll('[data-go-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.goView));
  });

  adminTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  adminBottomBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminBottomTab));
  });

  if (langToggleBtn && window.I18N) {
    langToggleBtn.addEventListener('click', () => {
      window.I18N.toggleLanguage();
    });
  }

  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      if (activeView === 'profile') {
        switchView(lastNonProfileView || 'shop');
      } else {
        switchView('profile');
      }
    });
  }

  if (closeProfileBtn) {
    closeProfileBtn.addEventListener('click', () => {
      switchView(lastNonProfileView || 'shop');
    });
  }

  if (bnavHome) {
    bnavHome.addEventListener('click', () => {
      switchView('shop');
      const allPill = document.querySelector('#category-pills .pill[data-category="all"]');
      if (allPill) allPill.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (bnavCategories && categoryTray) {
    bnavCategories.addEventListener('click', () => {
      const isHidden = categoryTray.classList.toggle('hidden');
      bnavCategories.classList.toggle('active', !isHidden);
    });
    categoryTray.addEventListener('click', (e) => {
      if (e.target.closest('.pill')) {
        switchView('shop');
        const grid = document.getElementById('product-grid');
        if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  if (bnavOrderAgain) {
    bnavOrderAgain.addEventListener('click', () => {
      switchView('orders');
    });
  }

  if (openCartBtn) openCartBtn.addEventListener('click', openCheckoutModal);
  if (closeCartBtn) closeCartBtn.addEventListener('click', closeCheckoutModal);
  if (modalBackdrop) modalBackdrop.addEventListener('click', closeCheckoutModal);

  if (sidebarAuthBtn) sidebarAuthBtn.addEventListener('click', () => openAuthModal('login'));
  if (closeAuthBtn) closeAuthBtn.addEventListener('click', closeAuthModal);
  if (authBackdrop) authBackdrop.addEventListener('click', closeAuthModal);

  authTabBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
  });
  authSwitchBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchAuthTab(btn.dataset.authSwitch));
  });

  document.querySelectorAll('[data-toggle-pwd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePwd);
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
      btn.textContent = input.type === 'password' ? '👁️' : '🙈';
    });
  });

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(loginForm);
      const phone = String(fd.get('phone') || '').replace(/\D/g, '');
      const password = String(fd.get('password') || '');
      if (phone.length !== 10) {
        showAuthError(window.I18N ? window.I18N.t('auth_invalid_phone') : 'Enter a valid 10-digit phone number.');
        return;
      }
      if (password.length < 6) {
        showAuthError(window.I18N ? window.I18N.t('auth_short_password') : 'Password must be at least 6 characters.');
        return;
      }

      try {
        let user;
        if (window.Api && window.Api.login) {
          const data = await window.Api.login({ phone, password });
          user = data.user;
        } else {
          const prev = getAuthUser();
          user = { name: (prev && prev.phone === phone && prev.name) || 'Customer', phone };
        }
        setAuthUser(user);
        loginForm.reset();
        closeAuthModal();
        showToast(`Welcome back, ${user.name || 'Customer'}!`);
        if (pendingCheckoutAfterAuth) {
          pendingCheckoutAfterAuth = false;
          openCheckoutModal();
        }
      } catch (err) {
        showAuthError(err.message || 'Login failed. Please try again.');
      }
    });
  }

  if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(signupForm);
      const name = String(fd.get('name') || '').trim();
      const phone = String(fd.get('phone') || '').replace(/\D/g, '');
      const password = String(fd.get('password') || '');
      if (!name) return;
      if (phone.length !== 10) {
        showAuthError(window.I18N ? window.I18N.t('auth_invalid_phone') : 'Enter a valid 10-digit phone number.');
        return;
      }
      if (password.length < 6) {
        showAuthError(window.I18N ? window.I18N.t('auth_short_password') : 'Password must be at least 6 characters.');
        return;
      }

      try {
        let user;
        if (window.Api && window.Api.signup) {
          const data = await window.Api.signup({
            name,
            phone,
            password,
            preferred_lang: window.I18N ? window.I18N.lang : 'en'
          });
          user = data.user;
        } else {
          user = { name, phone };
        }
        setAuthUser(user);
        signupForm.reset();
        closeAuthModal();
        showToast(`Account created for ${user.name || name}!`);
        if (pendingCheckoutAfterAuth) {
          pendingCheckoutAfterAuth = false;
          openCheckoutModal();
        }
      } catch (err) {
        showAuthError(err.message || 'Sign up failed. Please try again.');
      }
    });
  }

  // Initial translation on load
  document.addEventListener('DOMContentLoaded', () => {
    if (window.I18N) window.I18N.applyTranslations();
  });

  window.App = {
    getRole: () => currentRole,
    openSidebar,
    closeSidebar,
    switchView,
    switchAdminTab,
    openCheckoutModal,
    closeCheckoutModal,
    openAuthModal,
    closeAuthModal,
    getAuthUser,
    logout,
    showToast
  };
})();
