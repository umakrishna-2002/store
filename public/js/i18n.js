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
      free_delivery_more: '🚚 Add ₹{amt} more for FREE delivery!',
      free_delivery_unlocked: '🎉 You unlocked FREE door delivery!',
      cat_saved: '❤️ Saved',
      kpi_pending: 'Pending Orders',
      kpi_revenue: 'Revenue',
      kpi_low_stock: 'Low Stock',
      search_placeholder: 'Search millets, dal, rice...',
      sort_featured: 'Sort: Featured',
      sort_high_low: 'Price: High → Low',
      sort_low_high: 'Price: Low → High',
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
      bnav_categories: 'Categories',
      bnav_order_again: 'Order Again',
      settings_title: 'My Profile',
      profile_personal: 'Personal Details & Address',
      profile_wishlist: 'My Wishlist',
      profile_purchases: 'Previous Purchases',
      profile_empty_wishlist: 'No saved items yet. Tap 🤍 on any product to add it here.',
      track_placeholder: 'Enter Order ID (e.g. ORG-1001)',
      track_btn: 'Track',
      no_orders: 'No orders yet. Place your first order from the Shop!',
      cancel_order: 'Cancel Order',
      reorder_btn: '↻ Reorder',
      whatsapp_share: '💬 WhatsApp',
      admin_search_products: 'Search products...',
      delivery_map_btn: '🗺️ Map',
      delivery_cod_total: 'Cash to Collect (COD)',
      status_placed: 'Placed',
      status_packed: 'Packed',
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
      admin_filter_all: 'All',
      admin_mark_packed: '📦 Mark Packed',
      admin_send_delivery: '🛵 Out for Delivery',
      admin_no_orders: 'No orders in this category.',
      admin_area_label: 'Area',
      admin_items_label: 'Items',
      admin_stock_label: 'Stock',
      admin_price_label: 'Price (₹)',
      admin_save: 'Save',
      admin_remove: 'Remove',
      admin_new_product: 'Add New Product',
      admin_prod_name_en: 'Product Name (English)',
      admin_prod_name_te: 'Product Name (Telugu)',
      admin_prod_category: 'Category',
      admin_prod_weight: 'Weight (e.g. 1kg)',
      admin_prod_price: 'Price (₹)',
      admin_prod_stock: 'Initial Stock',
      admin_prod_image: 'Product Image (optional)',
      admin_area_en: 'Area Name (English)',
      admin_area_te: 'Area Name (Telugu - optional)',
      admin_no_areas: 'No delivery areas configured yet.',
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
      free_delivery_more: '🚚 ఉచిత డెలివరీకి మరో ₹{amt} జోడించండి!',
      free_delivery_unlocked: '🎉 మీకు ఉచిత డోర్ డెలివరీ లభించింది!',
      cat_saved: '❤️ ఇష్టమైనవి',
      kpi_pending: 'పెండింగ్ ఆర్డర్లు',
      kpi_revenue: 'ఆదాయం',
      kpi_low_stock: 'తక్కువ స్టాక్',
      search_placeholder: 'చిరుధాన్యాలు, పప్పులు, బియ్యం వెతకండి...',
      sort_featured: 'క్రమం: ముఖ్యమైనవి',
      sort_high_low: 'ధర: ఎక్కువ → తక్కువ',
      sort_low_high: 'ధర: తక్కువ → ఎక్కువ',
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
      bnav_categories: 'వర్గాలు',
      bnav_order_again: 'మళ్లీ ఆర్డర్',
      settings_title: 'నా ప్రొఫైల్',
      profile_personal: 'వ్యక్తిగత వివరాలు & చిరునామా',
      profile_wishlist: 'నా విష్‌లిస్ట్',
      profile_purchases: 'గత కొనుగోళ్లు',
      profile_empty_wishlist: 'ఇంకా ఇష్టమైనవి లేవు. ఏదైనా ఉత్పత్తిపై 🤍 నొక్కండి.',
      track_placeholder: 'ఆర్డర్ ID నమోదు చేయండి (ఉదా: ORG-1001)',
      track_btn: 'ట్రాక్',
      no_orders: 'ఇంకా ఆర్డర్లు లేవు. షాప్ నుండి మీ మొదటి ఆర్డర్ చేయండి!',
      cancel_order: 'ఆర్డర్ రద్దు చేయండి',
      reorder_btn: '↻ మళ్లీ ఆర్డర్',
      whatsapp_share: '💬 వాట్సాప్',
      admin_search_products: 'ఉత్పత్తులను వెతకండి...',
      delivery_map_btn: '🗺️ మ్యాప్',
      delivery_cod_total: 'వసూలు చేయాల్సిన నగదు (COD)',
      status_placed: 'ఆర్డర్ అయింది',
      status_packed: 'ప్యాక్ అయింది',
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
      admin_filter_all: 'అన్నీ',
      admin_mark_packed: '📦 ప్యాక్ అయింది',
      admin_send_delivery: '🛵 డెలివరీకి పంపు',
      admin_no_orders: 'ఈ విభాగంలో ఆర్డర్లు లేవు.',
      admin_area_label: 'ఏరియా',
      admin_items_label: 'వస్తువులు',
      admin_stock_label: 'స్టాక్',
      admin_price_label: 'ధర (₹)',
      admin_save: 'సేవ్',
      admin_remove: 'తొలగించు',
      admin_new_product: 'కొత్త ఉత్పత్తిని జోడించండి',
      admin_prod_name_en: 'ఉత్పత్తి పేరు (ఇంగ్లీష్)',
      admin_prod_name_te: 'ఉత్పత్తి పేరు (తెలుగు)',
      admin_prod_category: 'వర్గం',
      admin_prod_weight: 'బరువు (ఉదా: 1kg)',
      admin_prod_price: 'ధర (₹)',
      admin_prod_stock: 'స్టాక్ సంఖ్య',
      admin_prod_image: 'ఉత్పత్తి ఫోటో (ఐచ్ఛికం)',
      admin_area_en: 'ఏరియా పేరు (ఇంగ్లీష్)',
      admin_area_te: 'ఏరియా పేరు (తెలుగు - ఐచ్ఛికం)',
      admin_no_areas: 'ఇంకా డెలివరీ ఏరియాలు జోడించలేదు.',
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
