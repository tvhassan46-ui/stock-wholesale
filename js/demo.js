/* ============================================================================
   Demo dataset — used only when Supabase credentials are empty.
   Allows the whole flow (catalogue, cart, order, admin, invoice) to be tried
   with no backend. Data is stored in localStorage under stock.demo.v2.
   ========================================================================== */

export const CATEGORIES = [
  { id: 'c1', slug: 'softdrinks', name_ar: 'مشروبات غازية', name_fr: 'Boissons gazeuses', image_url: '/assets/categories/softdrinks.jpg', sort_order: 1, is_active: true },
  { id: 'c2', slug: 'water', name_ar: 'ماء', name_fr: 'Eau', image_url: '/assets/categories/water.jpg', sort_order: 2, is_active: true },
  { id: 'c3', slug: 'sugar-coffee-tea', name_ar: 'سكر وقهوة وأتاي', name_fr: 'Sucre, café et thé', image_url: '/assets/categories/sugar-coffee-tea.jpg', sort_order: 3, is_active: true },
  { id: 'c4', slug: 'biscuits', name_ar: 'بسكويت', name_fr: 'Biscuits', image_url: '/assets/categories/biscuits.jpg', sort_order: 4, is_active: true },
  { id: 'c5', slug: 'food', name_ar: 'مواد غذائية', name_fr: 'Épicerie', image_url: '/assets/categories/food.jpg', sort_order: 5, is_active: true },
  { id: 'c6', slug: 'cleaning', name_ar: 'مواد تنظيف المنزل', name_fr: 'Produits ménagers', image_url: '/assets/categories/cleaning.jpg', sort_order: 6, is_active: true },
  { id: 'c7', slug: 'oils', name_ar: 'زيوت', name_fr: 'Huiles', image_url: '/assets/categories/oils.jpg', sort_order: 7, is_active: true },
  { id: 'c8', slug: 'dairy', name_ar: 'حليب ومشتقاته', name_fr: 'Produits laitiers', image_url: '/assets/categories/dairy.jpg', sort_order: 8, is_active: true },
  { id: 'c9', slug: 'cans', name_ar: 'معلبات', name_fr: 'Conserves', image_url: '/assets/categories/cans.jpg', sort_order: 9, is_active: true },
  { id: 'c10', slug: 'sweets', name_ar: 'حلويات', name_fr: 'Confiseries', image_url: '/assets/categories/sweets.jpg', sort_order: 10, is_active: true },
];

export const BRANDS = [
  { id: 'b1', name: 'Red Bull' }, { id: 'b2', name: 'Coca-Cola' }, { id: 'b3', name: 'Sidi Ali' },
  { id: 'b4', name: 'Aïcha' }, { id: 'b5', name: 'Nestlé' }, { id: 'b6', name: 'Centrale Danone' },
  { id: 'b7', name: 'Lesieur' }, { id: 'b8', name: 'Carrefour' }, { id: 'b9', name: 'Tuc' },
  { id: 'b10', name: 'Tide' }, { id: 'b11', name: 'Mondelez' }, { id: 'b12', name: 'Oulmès' },
  { id: 'b13', name: 'Tamtad' }, { id: 'b14', name: 'Zvijezda' },
  { id: 'b15', name: 'La Vache qui rit' }, { id: 'b16', name: "M&M's" },
  { id: 'b17', name: 'Président' }, { id: 'b18', name: 'Danone' }, { id: 'b19', name: 'Sultan' },
];

export const PHOTO = {
  p1: '/assets/products/red-bull.jpg', p2: '/assets/products/coca-cola.jpg',
  p3: '/assets/products/fanta.jpg', p4: '/assets/products/sprite.jpg',
  p5: '/assets/products/oulmes.jpg', p6: '/assets/products/sidi-ali.jpg',
  p7: '/assets/products/ain-saiss.jpg', p8: '/assets/products/sidi-ali-05.jpg',
  p9: '/assets/products/cosumar-sugar.jpg', p10: '/assets/products/cosumar-sugar.jpg',
  p11: '/assets/products/aicha-coffee.jpg', p12: '/assets/products/sultan-green-tea.jpg',
  p13: '/assets/products/tuc-original.jpg', p14: '/assets/products/oreo.jpg',
  p15: '/assets/products/butter-biscuits.jpg', p16: '/assets/products/basmati-rice.jpg',
  p17: '/assets/products/barilla-spaghetti.jpg', p18: '/assets/products/lentilles-vertes.jpg',
  p19: '/assets/products/aicha-tomato-paste.jpg', p20: '/assets/products/bleach.jpg',
  p21: '/assets/products/tide.jpg', p22: '/assets/products/liquid-soap.jpg',
  p23: '/assets/products/sponges.jpg', p24: '/assets/products/lesieur-oil.jpg',
  p25: '/assets/products/lesieur-oil.jpg', p26: '/assets/products/lesieur-olive-oil.jpg',
  p27: '/assets/products/centrale-milk.jpg', p28: '/assets/products/danone-yaourt.jpg',
  p29: '/assets/products/vache-qui-rit.jpg', p30: '/assets/products/president-butter.jpg',
  p31: '/assets/products/tomates-concassees.jpg', p32: '/assets/products/tuna.jpg',
  p33: '/assets/products/sardines.jpg', p34: '/assets/products/tamtad-chickpeas.jpg',
  p35: '/assets/products/nestle-chocolat.jpg', p36: '/assets/products/mms-peanut.jpg',
  p37: '/assets/products/mentos-gum.jpg', p38: '/assets/products/milka-wafers.jpg',
  p39: '/assets/products/energy-can.jpg', p40: '/assets/products/green-tea.jpg',
};

const p = (id, sku, name_ar, name_fr, cat, brand, pack_qty, pack_price, retail, stock, opts = {}) => ({
  id, sku, name_ar, name_fr,
  description_ar: opts.descr || `${name_ar} — ثمن الجملة، ${pack_qty} ${pack_qty > 1 ? 'حبات' : 'كيس'} في الباكية. جودة مضمونة وتوصيل سريع داخل المدينة.`,
  description_fr: `${name_fr} — prix de gros, ${pack_qty} pièces par pack.`,
  category_id: cat, brand_id: brand,
  image_url: opts.image || PHOTO[id] || `/assets/categories/${CATEGORIES.find((c) => c.id === cat).slug}.jpg`,
  barcode: opts.barcode || String(6111000000000 + Number(id.replace(/\D/g, '')) * 37),
  pack_qty, pack_price, retail_unit_price: retail,
  purchase_price: Math.round(pack_price * 0.82 * 100) / 100,
  stock_qty: stock, min_stock: opts.min ?? 10,
  discount: opts.discount ?? 0,
  is_active: opts.active !== false,
  is_new: !!opts.isNew, is_bestseller: !!opts.best,
  created_at: new Date(Date.now() - Number(id.replace(/\D/g, '')) * 86400000).toISOString(),
});

export const PRODUCTS = [
  p('p1', 'RB-250', 'ريد بول 25 cl', 'Red Bull 25 cl', 'c1', 'b1', 24, 410.0, 19.0, 120, { best: true, barcode: '9002490100070', descr: 'باكية كاملة 24 حبة من ريد بول، مشروب الطاقة الأكثر طلبا عند التجار. مناسب للمقاهي والمحلات.' }),
  p('p2', 'CC-33', 'كوكا كولا 33 cl', 'Coca-Cola 33 cl', 'c1', 'b2', 24, 168.0, 8.0, 240, { best: true, discount: 5 }),
  p('p3', 'FA-33', 'فانطا 33 cl', 'Fanta 33 cl', 'c1', 'b2', 24, 156.0, 7.5, 180, {}),
  p('p4', 'SP-33', 'سبرايت 33 cl', 'Sprite 33 cl', 'c1', 'b2', 24, 156.0, 7.5, 90, {}),
  p('p5', 'OUL-100', 'ماء أولماس غازي 1 L', 'Oulmès gazeuse 1 L', 'c1', 'b12', 6, 42.0, 8.0, 60, { min: 6 }),
  p('p6', 'HAW-150', 'ماء سيدي علي 1.5 L', 'Sidi Ali 1.5 L', 'c2', 'b3', 6, 33.0, 6.0, 400, { best: true, barcode: '6111242100017' }),
  p('p7', 'AIN-050', 'ماء عين سايس 0.5 L', 'Aïn Saïss 0.5 L', 'c2', 'b4', 12, 26.4, 2.5, 300, { isNew: true }),
  p('p8', 'HAW-050', 'ماء سيدي علي 0.5 L', 'Sidi Ali 0.5 L', 'c2', 'b3', 12, 29.4, 2.8, 250, {}),
  p('p9', 'SUG-5', 'سكر 5 Kg', 'Sucre 5 kg', 'c3', 'b4', 1, 52.0, 56.0, 180, { best: true, min: 20 }),
  p('p10', 'SUG-2', 'سكر 2 Kg', 'Sucre 2 kg', 'c3', 'b4', 1, 24.0, 26.0, 90, {}),
  p('p11', 'CAF-250', 'قهوة محمصة 250 g', 'Café moulu 250 g', 'c3', 'b4', 12, 252.0, 23.0, 90, { discount: 3 }),
  p('p12', 'TEA-100', 'أتاي أخضر سلطان 100 g', 'Thé vert Sultan 100 g', 'c3', 'b19', 24, 336.0, 15.0, 8, { min: 10 }),
  p('p13', 'TUC-100', 'بسكويت توك 100 g', 'TUC 100 g', 'c4', 'b9', 24, 168.0, 8.0, 150, { best: true }),
  p('p14', 'ORE-154', 'بسكويت أوريو', 'Oreo', 'c4', 'b5', 24, 216.0, 10.0, 110, { discount: 8 }),
  p('p15', 'BN-80', 'بسكويت بيمو 80 g', 'Bimo 80 g', 'c4', 'b11', 36, 129.6, 4.5, 200, {}),
  p('p16', 'RIC-1', 'أرز 1 Kg', 'Riz 1 kg', 'c5', 'b8', 10, 130.0, 14.0, 130, {}),
  p('p17', 'PAS-500', 'معكرونة 500 g', 'Pâtes 500 g', 'c5', 'b8', 20, 96.0, 5.5, 200, { isNew: true }),
  p('p18', 'LEN-500', 'عدس 500 g', 'Lentilles 500 g', 'c5', 'b8', 20, 118.0, 6.5, 75, {}),
  p('p19', 'TOMAT-400', 'مركز طماطم عائشة 400 g', 'Concentré de tomate Aïcha 400 g', 'c5', 'b4', 12, 144.0, 13.0, 120, {}),
  p('p20', 'JAV-1', 'جافيل 1 L', 'Javel 1 L', 'c6', 'b10', 12, 72.0, 7.0, 160, {}),
  p('p21', 'TID-6', 'مسحوق غسيل تايد 6 Kg', 'Tide 6 kg', 'c6', 'b10', 1, 112.0, 135.0, 120, { best: true, discount: 5, descr: 'كيس مسحوق غسيل تايد 6 كلغ، تنظيف قوي للثياب البيضاء والملونة. مناسب للحوانت.' }),
  p('p22', 'SAV-100', 'صابون سائل 500 ml', 'Savon liquide 500 ml', 'c6', 'b10', 12, 132.0, 13.0, 100, { isNew: true }),
  p('p23', 'EPG-4', 'إسفنج 4 قطع', 'Éponges ×4', 'c6', 'b10', 12, 60.0, 6.0, 140, {}),
  p('p24', 'OIL-5', 'زيت المائدة ليزيور 5 L', 'Huile de table Lesieur 5 L', 'c7', 'b7', 4, 372.0, 100.0, 80, { best: true }),
  p('p25', 'OIL-1', 'زيت المائدة ليزيور 1 L', 'Huile de table Lesieur 1 L', 'c7', 'b7', 12, 228.0, 20.5, 110, {}),
  p('p26', 'OLV-1', 'زيت الزيتون 1 L', 'Huile d’olive 1 L', 'c7', 'b7', 6, 450.0, 82.0, 45, { isNew: true }),
  p('p27', 'MIL-1', 'حليب سنطرال 1 L', 'Lait Centrale 1 L', 'c8', 'b6', 12, 90.0, 8.5, 140, { best: true }),
  p('p28', 'YOG-4', 'ياغورت دانون طبيعي ×4', 'Yaourt Danone nature ×4', 'c8', 'b18', 6, 84.0, 15.0, 90, {}),
  p('p29', 'LVR-12', 'جبن مثلثات لافاش كيري 12 قطعة', 'La Vache qui rit 12 portions', 'c8', 'b15', 12, 138.0, 13.0, 70, { discount: 4 }),
  p('p30', 'BTR-250', 'زبدة بريزيدون 250 g', 'Beurre Président 250 g', 'c8', 'b17', 12, 216.0, 20.0, 55, {}),
  p('p31', 'TOM-400', 'معلبات طماطم 400 g', 'Tomate en conserve 400 g', 'c9', 'b8', 12, 144.0, 13.5, 120, {}),
  p('p32', 'TUN-185', 'تونة بالطماطم 185 g', 'Thon à la tomate 185 g', 'c9', 'b14', 24, 288.0, 14.0, 100, { best: true, discount: 2, descr: 'باكية 24 علبة تونة بالطماطم 185 غ، مكون أساسي فالحوانت والمقاهي.' }),
  p('p33', 'SARD-125', 'سردين 125 g', 'Sardines 125 g', 'c9', 'b8', 24, 216.0, 10.0, 85, {}),
  p('p34', 'TAM-800', 'حمص مطبوخ 800 g', 'Pois chiches cuits 800 g', 'c9', 'b13', 6, 78.0, 16.0, 65, { descr: 'باكية 6 علب حمص مطبوخ 800 غ، جاهز للاستعمال.' }),
  p('p35', 'CHO-100', 'شوكولاتة 100 g', 'Chocolat 100 g', 'c10', 'b5', 24, 336.0, 15.0, 95, { isNew: true, discount: 10 }),
  p('p36', 'MMS-330', "حلويات M&M's بالفول السوداني 330 g", "Bonbons M&M's cacahuète 330 g", 'c10', 'b16', 12, 180.0, 17.0, 6, { min: 8 }),
  p('p37', 'CHW-30', 'علكة 30 قطعة', 'Chewing-gum ×30', 'c10', 'b11', 20, 100.0, 6.0, 130, {}),
  p('p38', 'WAF-60', 'ويفر شوكولاتة', 'Gaufrettes chocolat', 'c10', 'b11', 24, 132.0, 6.5, 110, {}),
  p('p39', 'NRG-250', 'مشروب طاقة 250 ml', 'Boisson énergisante 250 ml', 'c1', 'b1', 24, 264.0, 12.0, 70, { active: false }),
  p('p40', 'ICE-2', 'شاي مثلج 2 L', 'Thé glacé 2 L', 'c1', 'b2', 6, 78.0, 15.0, 0, {}),
];

export const SETTINGS = {
  store_name: 'stock',
  logo_url: '/assets/logo.svg',
  phone: '0522 33 44 55',
  whatsapp: '212610591514',
  email: 'contact@stock.ma',
  address: 'زنقة 12، حي الصناعي، الدار البيضاء',
  min_order: 300,
  delivery_fee: 25,
  free_delivery_from: 1500,
  promo_percent: 1,
  currency: 'د.م.',
  banners: [
    { url: '/assets/banners/banner-1.svg', link: '' },
    { url: '/assets/banners/banner-2.svg', link: '' },
    { url: '/assets/banners/banner-3.svg', link: '' },
  ],
  banner_messages: ['روميز 1% على كل طلبية', 'توصيل مجاني فوق 1500 د.م.', 'منتجات جديدة كل أسبوع'],
  business_info: 'توزيع مواد غذائية بالجملة — الدار البيضاء. أوقات العمل: الاثنين إلى السبت، 8:00 – 19:00.',
};

const iso = (daysAgo, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
};

const item = (product, qty) => {
  const line = Math.round(product.pack_price * (1 - product.discount / 100) * qty * 100) / 100;
  return {
    product_id: product.id, name_ar: product.name_ar, image_url: product.image_url,
    pack_qty: product.pack_qty, qty,
    pack_price: Math.round(product.pack_price * (1 - product.discount / 100) * 100) / 100,
    unit_price: Math.round((product.pack_price * (1 - product.discount / 100) / product.pack_qty) * 100) / 100,
    line_total: line,
  };
};

export function seedOrders() {
  const build = (n, days, status, name, shop, phone, address, picks) => {
    const items = picks.map(([id, qty]) => item(PRODUCTS.find((x) => x.id === id), qty));
    const subtotal = Math.round(items.reduce((s, i) => s + i.line_total, 0) * 100) / 100;
    const discount = Math.round(subtotal * 0.01 * 100) / 100;
    const delivery = subtotal >= SETTINGS.free_delivery_from ? 0 : SETTINGS.delivery_fee;
    const total = Math.round((subtotal - discount + delivery) * 100) / 100;
    return {
      id: 'o' + n, order_number: `ORD-2601${String(10 + n)}-${1000 + n}`,
      customer_name: name, shop_name: shop, phone, address,
      notes: '', subtotal, discount, delivery_fee: delivery, total, status,
      payment_status: status === 'delivered' ? 'paid' : 'unpaid',
      created_at: iso(days, 9 + n), updated_at: iso(days, 11 + n),
      items, invoice_number: `INV-2601${String(10 + n)}-${1000 + n}`, paid: status === 'delivered' ? total : 0,
    };
  };
  return [
    build(1, 0, 'new', 'يوسف العلمي', 'حانوت العلمي', '0612345678', 'شارع الحسن الثاني، رقم 45، الدار البيضاء', [['p1', 3], ['p6', 4]]),
    build(2, 0, 'confirming', 'فاطمة الزهراء', 'بقالة النور', '0661112233', 'زنقة 8، حي السلام، الرباط', [['p13', 2], ['p27', 3], ['p2', 2]]),
    build(3, 1, 'preparing', 'عبد الرحيم بناني', 'مارشي بناني', '0677889900', 'طريق الجديدة، عمارة 12، الدار البيضاء', [['p24', 2], ['p16', 3]]),
    build(4, 2, 'ready', 'سعاد الإدريسي', 'إيبريت سعاد', '0655223311', 'حي المسيرة، شارع 3، مراكش', [['p21', 2], ['p20', 3], ['p31', 2]]),
    build(5, 4, 'delivered', 'محمد أزرقي', 'حانوت أزرقي', '0622334455', 'حي الصناعي، زنقة 4، أكادير', [['p32', 5], ['p6', 8]]),
    build(6, 6, 'delivered', 'خديجة بلقاسم', 'بقالة بلقاسم', '0644556677', 'شارع محمد الخامس، فاس', [['p9', 4], ['p11', 1], ['p13', 3]]),
    build(7, 8, 'cancelled', 'رشيد العلمي', 'سوبر ماركت العلمي', '0611001122', 'حي الأمل، تطوان', [['p2', 4]]),
    build(8, 10, 'delivered', 'يوسف العلمي', 'حانوت العلمي', '0612345678', 'شارع الحسن الثاني، رقم 45، الدار البيضاء', [['p1', 2], ['p24', 1], ['p27', 2]]),
  ];
}

export const DEMO_CREDENTIALS = { email: 'admin@stock.ma', password: 'admin123' };
