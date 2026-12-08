/* Phase 1: In-memory Mock Store (Products, Areas, Cart, Orders) */
(function () {
  const FREE_DELIVERY_THRESHOLD = 500;
  const FLAT_DELIVERY_FEE = 40;

  let nextOrderSeq = 1003;
  let nextProductId = 7;
  let nextAreaId = 5;

  const products = [
    {
      id: 1,
      category: 'millets',
      name_en: 'Foxtail Millet',
      name_te: 'కొర్రలు',
      desc_en: 'Unpolished, farm-fresh organic foxtail millet rich in fiber, iron, and slow-release energy. Ideal for upma, pongal, and rice replacement.',
      desc_te: 'పాలిష్ చేయని సహజమైన ఆర్గానిక్ కొర్రలు. ఫైబర్ మరియు ఐరన్ సమృద్ధిగా ఉంటాయి. ఉప్మా, పొంగల్ మరియు అన్నానికి ఉత్తమం.',
      emoji: '🌾',
      image: '',
      inStock: true,
      variants: [
        { weight: '500g', price: 65, stock: 25 },
        { weight: '1kg', price: 120, stock: 20 },
        { weight: '5kg', price: 560, stock: 8 }
      ]
    },
    {
      id: 2,
      category: 'millets',
      name_en: 'Little Millet',
      name_te: 'సామలు',
      desc_en: 'Naturally grown organic little millet, light on digestion and rich in antioxidants. Great for daily meals and dosa batter.',
      desc_te: 'సహజంగా పండించిన ఆర్గానిక్ సామలు. సులభంగా జీర్ణమవుతాయి, రోజువారీ భోజనం మరియు దోసె పిండికి ఎంతో మంచిది.',
      emoji: '🌿',
      image: '',
      inStock: true,
      variants: [
        { weight: '500g', price: 75, stock: 18 },
        { weight: '1kg', price: 140, stock: 15 },
        { weight: '5kg', price: 660, stock: 5 }
      ]
    },
    {
      id: 3,
      category: 'pulses',
      name_en: 'Organic Toor Dal',
      name_te: 'కందిపప్పు',
      desc_en: 'Chemical-free, unpolished organic toor dal with rich aroma and quick cooking texture. High in plant protein for daily sambar and pappu.',
      desc_te: 'రసాయనాలు లేని, పాలిష్ చేయని ఆర్గానిక్ కందిపప్పు. మంచి సువాసనతో త్వరగా ఉడుకుతుంది, సాంబార్ మరియు పప్పుకు ఉత్తమం.',
      emoji: '🫘',
      image: '',
      inStock: true,
      variants: [
        { weight: '500g', price: 95, stock: 30 },
        { weight: '1kg', price: 185, stock: 25 },
        { weight: '5kg', price: 890, stock: 6 }
      ]
    },
    {
      id: 4,
      category: 'pulses',
      name_en: 'Organic Moong Dal',
      name_te: 'పెసరపప్పు',
      desc_en: 'Pure organic yellow moong dal sourced directly from local farms. Easy to digest, protein-rich, perfect for khichdi and pesarattu.',
      desc_te: 'స్థానిక రైతుల నుండి నేరుగా తెచ్చిన స్వచ్ఛమైన ఆర్గానిక్ పెసరపప్పు. సులభంగా జీర్ణమవుతుంది, కిచిడీ మరియు పెసరట్టుకు బాగుంటుంది.',
      emoji: '🥣',
      image: '',
      inStock: true,
      variants: [
        { weight: '500g', price: 85, stock: 22 },
        { weight: '1kg', price: 165, stock: 18 },
        { weight: '5kg', price: 790, stock: 4 }
      ]
    },
    {
      id: 5,
      category: 'grains',
      name_en: 'Sona Masoori Brown Rice',
      name_te: 'సోనా మసూరి బ్రౌన్ రైస్',
      desc_en: 'Single-polished organic Sona Masoori brown rice retaining natural bran and nutrients. Soft, aromatic, and diabetic-friendly.',
      desc_te: 'సహజ పోషకాలు నిండిన ఆర్గానిక్ సోనా మసూరి బ్రౌన్ రైస్. మృదువుగా, రుచిగా ఉండి ఆరోగ్యానికి ఎంతో మేలు చేస్తుంది.',
      emoji: '🍚',
      image: '',
      inStock: true,
      variants: [
        { weight: '1kg', price: 90, stock: 35 },
        { weight: '5kg', price: 430, stock: 12 }
      ]
    },
    {
      id: 6,
      category: 'grains',
      name_en: 'Organic Red Rice',
      name_te: 'ఎర్ర బియ్యం',
      desc_en: 'Traditional heirloom organic red rice packed with anthocyanins, iron, and dietary fiber. Nutty flavor and wholesome nutrition.',
      desc_te: 'సంప్రదాయ ఆర్గానిక్ ఎర్ర బియ్యం. ఐరన్ మరియు ఫైబర్ సమృద్ధిగా ఉండి, ఆరోగ్యకరమైన భోజనానికి ఎంతో శ్రేష్ఠం.',
      emoji: '🌾',
      image: '',
      inStock: true,
      variants: [
        { weight: '500g', price: 65, stock: 20 },
        { weight: '1kg', price: 125, stock: 16 },
        { weight: '5kg', price: 590, stock: 5 }
      ]
    }
  ];

  const areas = [
    { id: 1, name_en: 'Banjara Hills / Main Road', name_te: 'బంజారా హిల్స్ / మెయిన్ రోడ్' },
    { id: 2, name_en: 'Gandhi Nagar Colony', name_te: 'గాంధీ నగర్ కాలనీ' },
    { id: 3, name_en: 'Lakshmi Puram', name_te: 'లక్ష్మీ పురం' },
    { id: 4, name_en: 'Sri Rama Colony', name_te: 'శ్రీ రామా కాలనీ' }
  ];

  const orders = [
    {
      id: 'ORG-1001',
      customerName: 'Ramesh Rao',
      phone: '9848012345',
      areaId: 2,
      address: 'H.No 4-2-18, Near Water Tank',
      slot: 'morning',
      paymentMethod: 'online',
      paymentStatus: 'paid',
      status: 'placed',
      items: [
        { productId: 1, name_en: 'Foxtail Millet', name_te: 'కొర్రలు', weight: '1kg', price: 120, qty: 2 },
        { productId: 3, name_en: 'Organic Toor Dal', name_te: 'కందిపప్పు', weight: '1kg', price: 185, qty: 1 }
      ],
      subtotal: 425,
      deliveryFee: 40,
      total: 465,
      createdAt: new Date(Date.now() - 25 * 60 * 1000).toISOString()
    },
    {
      id: 'ORG-1002',
      customerName: 'Lakshmi Devi',
      phone: '9848098765',
      areaId: 3,
      address: 'Flat 204, Sai Krupa Apts',
      slot: 'evening',
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      status: 'out_for_delivery',
      items: [
        { productId: 5, name_en: 'Sona Masoori Brown Rice', name_te: 'సోనా మసూరి బ్రౌన్ రైస్', weight: '5kg', price: 430, qty: 1 },
        { productId: 4, name_en: 'Organic Moong Dal', name_te: 'పెసరపప్పు', weight: '1kg', price: 165, qty: 1 }
      ],
      subtotal: 595,
      deliveryFee: 0,
      total: 595,
      createdAt: new Date(Date.now() - 90 * 60 * 1000).toISOString()
    }
  ];

  // Cart items: [{ productId, weight, price, qty }]
  let cart = [];

  function getCartSummary() {
    const itemCount = cart.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const deliveryFee = subtotal === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : FLAT_DELIVERY_FEE;
    const total = subtotal + deliveryFee;
    return { itemCount, subtotal, deliveryFee, total };
  }

  function updateCart(productId, weight, delta) {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const variant = product.variants.find((v) => v.weight === weight);
    if (!variant) return;

    const existing = cart.find((c) => c.productId === productId && c.weight === weight);
    if (existing) {
      existing.qty += delta;
      if (existing.qty <= 0) {
        cart = cart.filter((c) => !(c.productId === productId && c.weight === weight));
      }
    } else if (delta > 0) {
      cart.push({
        productId,
        name_en: product.name_en,
        name_te: product.name_te,
        weight: variant.weight,
        price: variant.price,
        qty: delta
      });
    }
  }

  function getCartQty(productId, weight) {
    const found = cart.find((c) => c.productId === productId && c.weight === weight);
    return found ? found.qty : 0;
  }

  function clearCart() {
    cart = [];
  }

  function placeOrder({ customerName, phone, areaId, address, slot, paymentMethod }) {
    const summary = getCartSummary();
    if (cart.length === 0) return null;

    // Deduct pack stock if tracked
    cart.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      const variant = prod && prod.variants.find((v) => v.weight === item.weight);
      if (variant && typeof variant.stock === 'number') {
        variant.stock = Math.max(0, variant.stock - item.qty);
      }
    });

    const newOrder = {
      id: `ORG-${nextOrderSeq++}`,
      customerName,
      phone,
      areaId: Number(areaId),
      address,
      slot,
      paymentMethod,
      paymentStatus: paymentMethod === 'online' ? 'paid' : 'pending',
      status: 'placed',
      items: cart.map((c) => ({ ...c })),
      subtotal: summary.subtotal,
      deliveryFee: summary.deliveryFee,
      total: summary.total,
      createdAt: new Date().toISOString()
    };

    orders.unshift(newOrder);
    clearCart();
    return newOrder;
  }

  function updateOrderStatus(orderId, newStatus) {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return null;
    order.status = newStatus;
    if (newStatus === 'delivered' && order.paymentMethod === 'cod') {
      order.paymentStatus = 'paid';
    }
    if (newStatus === 'cancelled' && order.paymentMethod === 'online' && order.paymentStatus === 'paid') {
      order.paymentStatus = 'refund_needed';
    }
    return order;
  }

  function addProduct(productData) {
    const newProd = {
      id: nextProductId++,
      category: productData.category || 'grains',
      name_en: productData.name_en,
      name_te: productData.name_te || productData.name_en,
      emoji: productData.emoji || '🌾',
      image: productData.image || '',
      inStock: true,
      variants: productData.variants
    };
    products.unshift(newProd);
    return newProd;
  }

  function addArea(name_en, name_te) {
    const newArea = {
      id: nextAreaId++,
      name_en,
      name_te: name_te || name_en
    };
    areas.push(newArea);
    return newArea;
  }

  function removeArea(areaId) {
    const idx = areas.findIndex((a) => a.id === areaId);
    if (idx !== -1) areas.splice(idx, 1);
  }

  window.Store = {
    FREE_DELIVERY_THRESHOLD,
    FLAT_DELIVERY_FEE,
    products,
    areas,
    orders,
    get cart() {
      return cart;
    },
    getCartSummary,
    updateCart,
    getCartQty,
    clearCart,
    placeOrder,
    updateOrderStatus,
    addProduct,
    addArea,
    removeArea
  };
})();
