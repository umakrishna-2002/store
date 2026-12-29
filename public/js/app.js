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
  const ownerLoginForm = document.getElementById('owner-login-form');
  const forgotForm = document.getElementById('forgot-form');
  const resetForm = document.getElementById('reset-form');
  const forgotSuccess = document.getElementById('forgot-success');
  const authTabsEl = document.getElementById('auth-tabs');
  const signupRole = document.getElementById('signup-role');
  const signupRoleHint = document.getElementById('signup-role-hint');
  const authError = document.getElementById('auth-error');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  let currentRole = 'customer'; // 'customer' | 'admin' | 'delivery' | 'account'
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
    const isAccount = Boolean(window.AccountView && window.AccountView.isAccountView(viewName));
    if (isAccount) currentRole = 'account';

    views.forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
    navItems.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
    closeSidebar();

    if (viewName === 'shop' && window.ShopView) window.ShopView.render();
    if (viewName === 'orders' && window.ShopView) window.ShopView.refreshOrders();
    if (viewName === 'profile' && window.ShopView && window.ShopView.renderProfile) {
      window.ShopView.renderProfile(currentRole);
    }
    if (viewName === 'admin' && window.AdminView) window.AdminView.open();
    if (viewName === 'delivery' && window.DeliveryView) window.DeliveryView.open();
    if (isAccount) window.AccountView.render(viewName);

    if (categoryTray) categoryTray.classList.add('hidden');
    const isCustomerView = currentRole === 'customer';
    // The cart bar belongs to the customer screens only (never over Seller / Delivery / account pages)
    document.body.dataset.role = currentRole;
    if (customerBottomNav) customerBottomNav.classList.toggle('hidden', !isCustomerView);
    if (adminBottomNav) adminBottomNav.classList.toggle('hidden', currentRole !== 'admin');
    if (bnavHome) bnavHome.classList.toggle('active', viewName === 'shop');
    if (bnavOrderAgain) bnavOrderAgain.classList.toggle('active', viewName === 'orders');
    if (bnavCategories) bnavCategories.classList.remove('active');

    // Isolate roles: customers never see Admin/Delivery; Delivery agents never see Admin/Customer/Owner
    const sidebarCustomer = document.getElementById('sidebar-customer-section');
    const sidebarOps = document.getElementById('sidebar-ops-section');
    const sidebarAdminBtn = document.getElementById('sidebar-admin-btn');
    const sidebarDeliveryBtn = document.getElementById('sidebar-delivery-btn');
    if (sidebarCustomer) sidebarCustomer.classList.toggle('hidden', currentRole === 'admin' || currentRole === 'delivery');
    if (sidebarOps) sidebarOps.classList.toggle('hidden', currentRole !== 'admin' && currentRole !== 'delivery');
    if (sidebarAdminBtn) sidebarAdminBtn.classList.toggle('hidden', currentRole !== 'admin');
    if (sidebarDeliveryBtn) sidebarDeliveryBtn.classList.toggle('hidden', currentRole !== 'delivery');
    if (settingsBtn) settingsBtn.classList.toggle('hidden', currentRole !== 'customer');
    const adminOwnerBtn = document.getElementById('admin-owner-btn');
    if (adminOwnerBtn) {
      const u = getAuthUser();
      adminOwnerBtn.classList.toggle('hidden', !(currentRole === 'admin' && u && u.role === 'owner'));
    }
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
    const authUser = getAuthUser();
    if (!authUser) {
      pendingCheckoutAfterAuth = true;
      openAuthModal('login');
      showToast(window.I18N ? window.I18N.t('auth_login_signup') : 'Please log in or sign up to checkout');
      return;
    }
    if (window.AccountView && !window.AccountView.isRetailRole(authUser)) {
      showToast(t('checkout_retailers_only'));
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

  function t(key) {
    return window.I18N ? window.I18N.t(key) : key;
  }

  /** Auth sheet modes: 'login' | 'signup' | 'owner' | 'forgot' | 'reset'. */
  function switchAuthTab(tab) {
    const forms = { login: loginForm, signup: signupForm, owner: ownerLoginForm, forgot: forgotForm, reset: resetForm };
    const mode = forms[tab] ? tab : 'login';
    authTabBtns.forEach((btn) => {
      const active = btn.dataset.authTab === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(forms).forEach(([name, form]) => {
      if (form) form.classList.toggle('hidden', name !== mode);
    });
    if (authTabsEl) authTabsEl.classList.toggle('hidden', mode !== 'login' && mode !== 'signup');
    if (forgotSuccess) forgotSuccess.classList.add('hidden');
    showAuthError('');
    const form = forms[mode];
    const first = form ? form.querySelector('input:not([type="hidden"]), select') : null;
    if (first && authModal && !authModal.classList.contains('hidden')) first.focus();
  }

  function openAuthModal(tab = 'login') {
    if (!authModal || !authBackdrop) return;
    closeSidebar();
    authModal.classList.remove('hidden');
    authBackdrop.classList.remove('hidden');
    switchAuthTab(tab);
  }

  function closeAuthModal() {
    if (!authModal || !authBackdrop) return;
    authModal.classList.add('hidden');
    authBackdrop.classList.add('hidden');
    showAuthError('');
  }

  function logout({ silent = false } = {}) {
    if (window.Api && window.Api.logoutServer) window.Api.logoutServer();
    if (window.Api && window.Api.clearAuth) window.Api.clearAuth();
    pendingCheckoutAfterAuth = false;
    setAuthUser(null);
    if (window.AccountView) window.AccountView.resetState();
    switchView('shop');
    if (window.Welcome) window.Welcome.show();
    if (!silent) showToast(t('logged_out_toast'));
  }

  /**
   * After any successful sign-in / sign-up: store the user and go where the
   * SERVER said this role + status belongs (data.route).
   */
  function handleAuthSuccess(data, { justSignedUp = false } = {}) {
    const user = data.user;
    setAuthUser(user);
    closeAuthModal();
    if (window.Welcome) window.Welcome.hide();

    const route = data.route || (window.AccountView ? window.AccountView.routeForUser(user) : 'retailer');
    if (pendingCheckoutAfterAuth && route === 'retailer') {
      pendingCheckoutAfterAuth = false;
      switchView('shop');
      openCheckoutModal();
      return;
    }
    pendingCheckoutAfterAuth = false;
    if (window.AccountView) window.AccountView.goToRoute(route, { justSignedUp });
  }

  function setFormBusy(form, busy) {
    if (!form) return;
    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = busy;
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

  if (signupRole && signupRoleHint) {
    signupRole.addEventListener('change', () => {
      signupRoleHint.classList.toggle('hidden', signupRole.value !== 'shop_owner');
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(loginForm);
      const phone = window.Utils.normalizePhone(fd.get('phone'));
      const password = String(fd.get('password') || '');
      if (!window.Utils.isValidPhone(phone)) {
        showAuthError(t('auth_invalid_phone'));
        return;
      }
      if (!password) {
        showAuthError(t('auth_enter_password'));
        return;
      }

      setFormBusy(loginForm, true);
      try {
        const data = await window.Api.login({ phone, password });
        loginForm.reset();
        showToast(`${t('welcome_back')}, ${(data.user && data.user.name) || ''}!`);
        handleAuthSuccess(data);
      } catch (err) {
        showAuthError(err.message || t('error_generic'));
      } finally {
        setFormBusy(loginForm, false);
      }
    });
  }

  if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(signupForm);
      const name = String(fd.get('name') || '').replace(/\s+/g, ' ').trim();
      const phone = window.Utils.normalizePhone(fd.get('phone'));
      const email = String(fd.get('email') || '').trim();
      const password = String(fd.get('password') || '');
      const confirmPassword = String(fd.get('confirm_password') || '');
      const role = String(fd.get('role') || '');

      if (!name) return showAuthError(t('auth_name_required'));
      if (!window.Utils.isValidPhone(phone)) return showAuthError(t('auth_invalid_phone'));
      if (email && !window.Utils.isValidEmail(email)) return showAuthError(t('auth_invalid_email'));
      const pwdProblem = window.Utils.passwordProblemKey(password);
      if (pwdProblem) return showAuthError(t(pwdProblem));
      if (password !== confirmPassword) return showAuthError(t('auth_password_mismatch'));
      if (role !== 'retailer' && role !== 'shop_owner') return showAuthError(t('auth_choose_role'));

      setFormBusy(signupForm, true);
      try {
        const data = await window.Api.signup({
          name,
          phone,
          email,
          password,
          confirm_password: confirmPassword,
          role,
          preferred_lang: window.I18N ? window.I18N.lang : 'en'
        });
        signupForm.reset();
        if (signupRoleHint) signupRoleHint.classList.add('hidden');
        if (!data.session) {
          // Account exists but auto sign-in failed: ask the user to sign in.
          switchAuthTab('login');
          showAuthError(t('signup_then_login'));
          return;
        }
        showToast(role === 'shop_owner' ? t('signup_shop_owner_toast') : `${t('signup_done_toast')}, ${name}!`);
        handleAuthSuccess(data, { justSignedUp: true });
      } catch (err) {
        showAuthError(err.message || t('error_generic'));
      } finally {
        setFormBusy(signupForm, false);
      }
    });
  }

  if (ownerLoginForm) {
    ownerLoginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(ownerLoginForm);
      const username = String(fd.get('username') || '').trim();
      const password = String(fd.get('password') || '');
      if (!username || !password) {
        showAuthError(t('auth_enter_username'));
        return;
      }

      setFormBusy(ownerLoginForm, true);
      try {
        const data = await window.Api.ownerLogin({ username, password });
        ownerLoginForm.reset();
        showToast(`${t('welcome_back')}, ${(data.user && data.user.name) || ''}!`);
        handleAuthSuccess(data);
      } catch (err) {
        showAuthError(err.message || t('error_generic'));
      } finally {
        setFormBusy(ownerLoginForm, false);
      }
    });
  }

  if (forgotForm) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = window.Utils.normalizePhone(new FormData(forgotForm).get('phone'));
      if (!window.Utils.isValidPhone(phone)) {
        showAuthError(t('auth_invalid_phone'));
        return;
      }
      showAuthError('');
      setFormBusy(forgotForm, true);
      try {
        const data = await window.Api.forgotPassword(phone);
        if (forgotSuccess) {
          forgotSuccess.textContent = data.message || t('forgot_sent');
          forgotSuccess.classList.remove('hidden');
        }
        const resetPhone = document.getElementById('reset-phone');
        if (resetPhone) resetPhone.value = phone;
      } catch (err) {
        showAuthError(err.message || t('error_generic'));
      } finally {
        setFormBusy(forgotForm, false);
      }
    });
  }

  if (resetForm) {
    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(resetForm);
      const phone = window.Utils.normalizePhone(fd.get('phone'));
      const code = String(fd.get('code') || '').trim();
      const newPassword = String(fd.get('new_password') || '');
      const confirmPassword = String(fd.get('confirm_password') || '');
      if (!window.Utils.isValidPhone(phone)) return showAuthError(t('auth_invalid_phone'));
      if (!code) return showAuthError(t('auth_enter_code_required'));
      const pwdProblem = window.Utils.passwordProblemKey(newPassword);
      if (pwdProblem) return showAuthError(t(pwdProblem));
      if (newPassword !== confirmPassword) return showAuthError(t('auth_password_mismatch'));

      setFormBusy(resetForm, true);
      try {
        await window.Api.resetPassword({
          phone,
          code,
          new_password: newPassword,
          confirm_password: confirmPassword
        });
        resetForm.reset();
        switchAuthTab('login');
        const loginPhone = document.getElementById('login-phone');
        if (loginPhone) loginPhone.value = phone;
        showToast(t('reset_done_toast'));
      } catch (err) {
        showAuthError(err.message || t('error_generic'));
      } finally {
        setFormBusy(resetForm, false);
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
    setAuthUser,
    logout,
    showToast
  };

  // Direct staff/guest URLs: /#admin (Seller/Admin), /#delivery (Delivery Partner), /#shop
  const DEEP_LINK_VIEWS = ['shop', 'admin', 'delivery'];
  function deepLinkView() {
    const view = String(window.location.hash || '').replace(/^#/, '');
    if (view === 'admin' || view === 'delivery') return view;
    return !getAuthUser() && DEEP_LINK_VIEWS.includes(view) ? view : null;
  }
  function openDeepLink() {
    const view = deepLinkView();
    if (!view) return false;
    if (window.Welcome) window.Welcome.hide();
    switchView(view);
    return true;
  }
  window.addEventListener('hashchange', openDeepLink);

  // If opening /#admin or /#delivery directly, skip AccountView.init() so an async
  // /api/account/me response never overrides the staff screen.
  const initialStaffLink = deepLinkView();
  const isStaffLink = initialStaffLink === 'admin' || initialStaffLink === 'delivery';
  const signedIn = !isStaffLink && Boolean(window.AccountView && window.AccountView.init());
  const openedDeepLink = openDeepLink();
  if (window.Welcome && !openedDeepLink) {
    // Land visitors directly on the Shopping page so they see products & prices immediately.
    window.Welcome.hide();
  }
})();
