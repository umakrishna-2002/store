/**
 * Sample catalogue (products + delivery areas) used ONLY by local demo mode
 * (scripts/demo-mode.js) and the Playwright tests. The real store gets its
 * products from the Seller / Admin screen, saved in Supabase.
 *
 * Shapes match the admin API: POST /api/admin/products and POST /api/admin/areas.
 */

/** Simple illustrated product picture as an SVG data URL (no image files needed). */
function productArt(bg1, bg2, accent, label, emoji) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="320" height="240" fill="url(#g)"/>
  <circle cx="160" cy="112" r="64" fill="${accent}" opacity="0.18"/>
  <ellipse cx="160" cy="148" rx="76" ry="26" fill="${accent}" opacity="0.28"/>
  <text x="160" y="128" font-size="64" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
  <text x="160" y="212" font-family="Georgia, serif" font-size="16" font-weight="700" fill="#1e4631" opacity="0.72" text-anchor="middle">${label}</text>
</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const SAMPLE_PRODUCTS = [
  {
    category: 'millets',
    name_en: 'Foxtail Millet',
    name_te: 'కొర్రలు',
    desc_en:
      'Unpolished, farm-fresh organic foxtail millet rich in fiber, iron, and slow-release energy. Ideal for upma, pongal, and rice replacement.',
    desc_te: 'పాలిష్ చేయని సహజమైన ఆర్గానిక్ కొర్రలు. ఫైబర్ మరియు ఐరన్ సమృద్ధిగా ఉంటాయి. ఉప్మా, పొంగల్ మరియు అన్నానికి ఉత్తమం.',
    tag_en: 'Bestseller',
    tag_te: 'బెస్ట్ సెల్లర్',
    image_url: productArt('#f9f0dc', '#ecd8b1', '#c88a2b', 'ORGANIC MILLET', '🌾'),
    variants: [
      { weight: '500g', price: 65, stock_count: 25 },
      { weight: '1kg', price: 120, stock_count: 20 },
      { weight: '5kg', price: 560, stock_count: 8 }
    ]
  },
  {
    category: 'millets',
    name_en: 'Little Millet',
    name_te: 'సామలు',
    desc_en:
      'Naturally grown organic little millet, light on digestion and rich in antioxidants. Great for daily meals and dosa batter.',
    desc_te: 'సహజంగా పండించిన ఆర్గానిక్ సామలు. సులభంగా జీర్ణమవుతాయి, రోజువారీ భోజనం మరియు దోసె పిండికి ఎంతో మంచిది.',
    tag_en: 'Farm Fresh',
    tag_te: 'ఫామ్ ఫ్రెష్',
    image_url: productArt('#eaf4ec', '#cfe5d5', '#2e7d32', 'LITTLE MILLET', '🌿'),
    variants: [
      { weight: '500g', price: 75, stock_count: 18 },
      { weight: '1kg', price: 140, stock_count: 15 },
      { weight: '5kg', price: 660, stock_count: 5 }
    ]
  },
  {
    category: 'pulses',
    name_en: 'Organic Toor Dal',
    name_te: 'కందిపప్పు',
    desc_en:
      'Chemical-free, unpolished organic toor dal with rich aroma and quick cooking texture. High in plant protein for daily sambar and pappu.',
    desc_te: 'రసాయనాలు లేని, పాలిష్ చేయని ఆర్గానిక్ కందిపప్పు. మంచి సువాసనతో త్వరగా ఉడుకుతుంది, సాంబార్ మరియు పప్పుకు ఉత్తమం.',
    image_url: productArt('#fdf1df', '#f4d9b0', '#c86432', 'UNPOLISHED DAL', '🫘'),
    variants: [
      { weight: '500g', price: 95, stock_count: 30 },
      { weight: '1kg', price: 185, stock_count: 25 },
      { weight: '5kg', price: 890, stock_count: 6 }
    ]
  },
  {
    category: 'pulses',
    name_en: 'Organic Moong Dal',
    name_te: 'పెసరపప్పు',
    desc_en:
      'Pure organic yellow moong dal sourced directly from local farms. Easy to digest, protein-rich, perfect for khichdi and pesarattu.',
    desc_te: 'స్థానిక రైతుల నుండి నేరుగా తెచ్చిన స్వచ్ఛమైన ఆర్గానిక్ పెసరపప్పు. సులభంగా జీర్ణమవుతుంది, కిచిడీ మరియు పెసరట్టుకు బాగుంటుంది.',
    image_url: productArt('#faf5dc', '#eee3aa', '#b8941e', 'YELLOW MOONG', '🥣'),
    variants: [
      { weight: '500g', price: 85, stock_count: 22 },
      { weight: '1kg', price: 165, stock_count: 18 },
      { weight: '5kg', price: 790, stock_count: 4 }
    ]
  },
  {
    category: 'grains',
    name_en: 'Sona Masoori Brown Rice',
    name_te: 'సోనా మసూరి బ్రౌన్ రైస్',
    desc_en:
      'Single-polished organic Sona Masoori brown rice retaining natural bran and nutrients. Soft, aromatic, and diabetic-friendly.',
    desc_te: 'సహజ పోషకాలు నిండిన ఆర్గానిక్ సోనా మసూరి బ్రౌన్ రైస్. మృదువుగా, రుచిగా ఉండి ఆరోగ్యానికి ఎంతో మేలు చేస్తుంది.',
    tag_en: 'Diabetic Friendly',
    tag_te: 'డయాబెటిక్ ఫ్రెండ్లీ',
    image_url: productArt('#f4ece1', '#e2d0ba', '#8c6239', 'BROWN RICE', '🍚'),
    variants: [
      { weight: '1kg', price: 90, stock_count: 35 },
      { weight: '5kg', price: 430, stock_count: 12 }
    ]
  },
  {
    category: 'grains',
    name_en: 'Organic Red Rice',
    name_te: 'ఎర్ర బియ్యం',
    desc_en:
      'Traditional heirloom organic red rice packed with anthocyanins, iron, and dietary fiber. Nutty flavor and wholesome nutrition.',
    desc_te: 'సంప్రదాయ ఆర్గానిక్ ఎర్ర బియ్యం. ఐరన్ మరియు ఫైబర్ సమృద్ధిగా ఉండి, ఆరోగ్యకరమైన భోజనానికి ఎంతో శ్రేష్ఠం.',
    tag_en: 'Bestseller',
    tag_te: 'బెస్ట్ సెల్లర్',
    image_url: productArt('#f8e6e1', '#e8c4ba', '#9c3b2b', 'RED RICE', '🌾'),
    variants: [
      { weight: '500g', price: 65, stock_count: 20 },
      { weight: '1kg', price: 125, stock_count: 16 },
      { weight: '5kg', price: 590, stock_count: 5 }
    ]
  }
];

const SAMPLE_AREAS = [
  { name_en: 'Banjara Hills / Main Road', name_te: 'బంజారా హిల్స్ / మెయిన్ రోడ్' },
  { name_en: 'Gandhi Nagar Colony', name_te: 'గాంధీ నగర్ కాలనీ' },
  { name_en: 'Lakshmi Puram', name_te: 'లక్ష్మీ పురం' },
  { name_en: 'Sri Rama Colony', name_te: 'శ్రీ రామా కాలనీ' }
];

module.exports = { SAMPLE_PRODUCTS, SAMPLE_AREAS, productArt };
