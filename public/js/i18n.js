/* Phase 1: Client-side i18n dictionary (English & Telugu) */
(function () {
  const DICT = {
    en: {
      store_name: 'Prakriti Organics',
      store_tagline: 'Grains • Pulses • Millets',
      phase_badge: 'Phase 1 • Demo Mode',
      nav_customer: 'Customer',
      nav_shop: 'Shop',
      nav_orders: 'My Orders / Track',
      nav_store_ops: 'Store Operations',
      nav_admin: 'Seller / Admin',
      nav_delivery: 'Delivery View',
      delivery_rule_short: 'Free delivery above ₹500 • ₹40 below',
      free_delivery_banner: '🚚 Free door delivery on orders above ₹500 (₹40 below)',
      search_placeholder: 'Search millets, dal, rice...',
      cat_all: 'All',
      cat_grains: 'Grains',
      cat_pulses: 'Pulses',
      cat_millets: 'Millets',
      add_btn: 'Add',
      out_of_stock: 'Out of Stock',
      in_stock: 'In Stock',
      items_label: 'items',
      item_label: 'item',
      view_cart: 'View Cart →',
      cart_checkout_title: 'Your Cart & Checkout',
      cart_empty: 'Your cart is empty. Add some organic items!',
      subtotal: 'Subtotal',
      delivery_fee: 'Delivery Fee',
      free: 'FREE',
      total: 'Total',
      customer_name: 'Full Name',
      customer_phone: 'Phone Number',
      select_area: 'Select Local Area / Colony',
      address_label: 'House No., Street & Landmark',
      delivery_slot: 'Delivery Slot',
      slot_morning: 'Morning (7:00 AM – 10:00 AM)',
      slot_evening: 'Evening (5:00 PM – 8:00 PM)',
      payment_method: 'Payment Method',
      pay_online: 'Pay Online (UPI / Card)',
      pay_cod: 'Cash on Delivery (COD)',
      place_order: 'Place Order',
      orders_title: 'My Orders & Tracking',
      home_btn: 'Home',
      track_placeholder: 'Enter Order ID (e.g. ORG-1001)',
      track_btn: 'Track',
      no_orders: 'No orders yet. Place your first order from the Shop!',
      cancel_order: 'Cancel Order',
      status_placed: 'Placed',
      status_confirmed: 'Confirmed',
      status_out_for_delivery: 'Out for Delivery',
      status_delivered: 'Delivered',
      status_cancelled: 'Cancelled',
      admin_title: 'Seller / Admin Panel',
      admin_tab_orders: 'Orders',
      admin_tab_products: 'Products',
      admin_tab_areas: 'Areas',
      add_product: '+ Add Product',
      add_area: '+ Add Area',
      delivery_title: 'Out for Delivery',
      no_deliveries: 'No orders currently out for delivery.',
      call_customer: '📞 Call Customer',
      mark_delivered: '✓ Mark Delivered',
      collect_cash: 'Collect Cash',
      paid_online: 'Paid Online'
    },
    te: {
      store_name: 'ప్రకృతి ఆర్గానిక్స్',
      store_tagline: 'ధాన్యాలు • పప్పులు • చిరుధాన్యాలు',
      phase_badge: 'ఫేజ్ 1 • డెమో మోడ్',
      nav_customer: 'కస్టమర్',
      nav_shop: 'షాప్',
      nav_orders: 'నా ఆర్డర్లు / ట్రాక్',
      nav_store_ops: 'స్టోర్ నిర్వహణ',
      nav_admin: 'సెల్లర్ / అడ్మిన్',
      nav_delivery: 'డెలివరీ వ్యూ',
      delivery_rule_short: '₹500 పైన ఉచిత డెలివరీ • తక్కువైతే ₹40',
      free_delivery_banner: '🚚 ₹500 పైన ఆర్డర్లకు ఉచిత డోర్ డెలివరీ (తక్కువైతే ₹40)',
      search_placeholder: 'చిరుధాన్యాలు, పప్పులు, బియ్యం వెతకండి...',
      cat_all: 'అన్నీ',
      cat_grains: 'ధాన్యాలు',
      cat_pulses: 'పప్పులు',
      cat_millets: 'చిరుధాన్యాలు',
      add_btn: 'జోడించు',
      out_of_stock: 'స్టాక్ లేదు',
      in_stock: 'స్టాక్ ఉంది',
      items_label: 'వస్తువులు',
      item_label: 'వస్తువు',
      view_cart: 'కార్ట్ చూడండి →',
      cart_checkout_title: 'మీ కార్ట్ & చెక్అవుట్',
      cart_empty: 'మీ కార్ట్ ఖాళీగా ఉంది. ఆర్గానిక్ వస్తువులు జోడించండి!',
      subtotal: 'ఉప మొత్తం',
      delivery_fee: 'డెలివరీ చార్జ్',
      free: 'ఉచితం',
      total: 'మొత్తం',
      customer_name: 'పూర్తి పేరు',
      customer_phone: 'ఫోన్ నంబర్',
      select_area: 'మీ ఏరియా / కాలనీ ఎంచుకోండి',
      address_label: 'ఇంటి నంబర్, వీధి & ల్యాండ్‌మార్క్',
      delivery_slot: 'డెలివరీ సమయం',
      slot_morning: 'ఉదయం (7:00 AM – 10:00 AM)',
      slot_evening: 'సాయంత్రం (5:00 PM – 8:00 PM)',
      payment_method: 'చెల్లింపు విధానం',
      pay_online: 'ఆన్‌లైన్ చెల్లింపు (UPI / కార్డ్)',
      pay_cod: 'క్యాష్ ఆన్ డెలివరీ (COD)',
      place_order: 'ఆర్డర్ చేయండి',
      orders_title: 'నా ఆర్డర్లు & ట్రాకింగ్',
      home_btn: 'హోమ్',
      track_placeholder: 'ఆర్డర్ ID నమోదు చేయండి (ఉదా: ORG-1001)',
      track_btn: 'ట్రాక్',
      no_orders: 'ఇంకా ఆర్డర్లు లేవు. షాప్ నుండి మీ మొదటి ఆర్డర్ చేయండి!',
      cancel_order: 'ఆర్డర్ రద్దు చేయండి',
      status_placed: 'ఆర్డర్ అయింది',
      status_confirmed: 'నిర్ధారించబడింది',
      status_out_for_delivery: 'డెలివరీకి బయలుదేరింది',
      status_delivered: 'డెలివరీ అయింది',
      status_cancelled: 'రద్దు చేయబడింది',
      admin_title: 'సెల్లర్ / అడ్మిన్ ప్యానెల్',
      admin_tab_orders: 'ఆర్డర్లు',
      admin_tab_products: 'ఉత్పత్తులు',
      admin_tab_areas: 'ఏరియాలు',
      add_product: '+ కొత్త ఉత్పత్తి',
      add_area: '+ ఏరియా జోడించు',
      delivery_title: 'డెలివరీకి సిద్ధంగా ఉన్నవి',
      no_deliveries: 'ప్రస్తుతం డెలివరీకి ఆర్డర్లు లేవు.',
      call_customer: '📞 కస్టమర్‌కు కాల్',
      mark_delivered: '✓ డెలివరీ అయింది',
      collect_cash: 'నగదు వసూలు',
      paid_online: 'ఆన్‌లైన్ చెల్లించబడింది'
    }
  };

  let currentLang = localStorage.getItem('organic_lang') || 'en';

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || DICT.en[key] || key;
  }

  function pick(obj, baseKey) {
    if (!obj) return '';
    return obj[`${baseKey}_${currentLang}`] || obj[`${baseKey}_en`] || '';
  }

  function applyTranslations() {
    document.documentElement.lang = currentLang === 'te' ? 'te' : 'en';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      el.setAttribute('placeholder', t(key));
    });

    const toggleBtn = document.getElementById('lang-toggle');
    if (toggleBtn) {
      toggleBtn.textContent = currentLang === 'en' ? 'EN | తెలుగు' : 'తెలుగు | EN';
    }
  }

  function toggleLanguage() {
    currentLang = currentLang === 'en' ? 'te' : 'en';
    localStorage.setItem('organic_lang', currentLang);
    applyTranslations();
    window.dispatchEvent(new CustomEvent('langchange', { detail: { lang: currentLang } }));
  }

  window.I18N = {
    get lang() {
      return currentLang;
    },
    t,
    pick,
    applyTranslations,
    toggleLanguage
  };
})();
