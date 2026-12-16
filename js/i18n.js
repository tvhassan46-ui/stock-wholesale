/* UI strings. Arabic is the default, French is the second language. */
const ar = {
  home: 'الرئيسية', offers: 'العروض', cart: 'السلة', orders: 'طلباتي', shop: 'المحل',
  search_ph: 'قلب على منتج، ماركة أو باركود…',
  voice: 'البحث بالصوت', scan: 'مسح الباركود', search: 'بحث',
  scan_hint: 'حط الباركود ولا رمز QR داخل الإطار.', scan_starting: 'جاري تشغيل الكاميرا…',
  scan_cam_denied: 'ما قدرناش نشعلو الكاميرا. تأكد من إذن الكاميرا فالمتصفح.',
  camera_missing: 'هاد المتصفح ما كيدعمش الكاميرا. دخل الرمز بيدك.',
  manual_entry: 'إدخال يدوي', use_camera: 'استعمل الكاميرا',
  scan_loading: 'جاري تحميل قارئ الرموز…', scan_failed: 'قارئ الرموز ما تحملش. دخل الرمز بيدك.',
  scan_found: 'تلقينا الرمز', scan_again: 'عاود المسح',
  brands_title: 'ماركات كتوجد عندنا',
  all: 'الكل', categories: 'الأقسام', products: 'المنتجات', offers_title: 'العروض والتخفيضات',
  offers_sub: 'أفضل الأثمان على الباكيات الكاملة',
  sort_default: 'الترتيب', sort_price_asc: 'الثمن: من الأرخص', sort_price_desc: 'الثمن: الأغلى',
  sort_new: 'وصلو جديد', sort_best: 'الأكثر مبيعا', sort_discount: 'أكبر تخفيض',
  filter_brand: 'الماركة', filter_all_brands: 'كل الماركات', reset: 'مسح الفلاتر',
  results: 'نتيجة', no_products: 'ما كاين حتى منتج', no_products_sub: 'بدل البحث أو القسم وشوف مرة أخرى.',
  available: 'متوفر', low: 'باقي قليل', out: 'نافد', new: 'جديد', best: 'الأكثر مبيعا', save: 'وفر',
  pack: 'باكية', unit: 'حبة', unit_price: 'ثمن الحبة', pack_qty: 'عدد الحبات في الباكية',
  add: 'أضف', add_cart: 'أضف للسلة', added: 'تزادت للسلة', details: 'تفاصيل المنتج',
  barcode: 'الباركود', brand: 'الماركة', category: 'القسم', stock: 'المخزون',
  description: 'الوصف', close: 'سد', favorite: 'المفضلة', favorites: 'المفضلة',
  cart_empty: 'السلة خاوية', cart_empty_sub: 'زيد منتجات من الرئيسية باش تفتح طلبية.',
  items: 'منتجات', subtotal: 'المجموع', promo: 'روميز', delivery: 'التوصيل', free: 'مجاني', total: 'المجموع الإجمالي',
  min_order_note: 'الحد الأدنى للطلبية', continue_shopping: 'كمل التسوق', checkout: 'تأكيد الطلبية',
  checkout_title: 'معلومات التوصيل', full_name: 'الاسم الكامل', phone: 'رقم الهاتف', shop_name: 'سمية الحانوت',
  address: 'عنوان التوصيل', notes: 'ملاحظات على الطلبية', notes_ph: 'مثال: التوصيل بعد الرابعة…',
  confirm_order: 'أكد الطلبية', sending: 'جاري الإرسال…', order_ok: 'تسجلت الطلبية بنجاح',
  order_ok_sub: 'غادي نتصلو بيك للتأكيد. رقم الطلبية:', track: 'تتبع الطلبية', back_home: 'رجع للرئيسية',
  required: 'هاد الخانة ضرورية', phone_bad: 'رقم الهاتف مغلط، مثال: 0612345678',
  address_bad: 'كتب عنوان واضح باش يوصل الموصّل',
  no_orders: 'مازال ما عندك حتى طلبية', no_orders_sub: 'الطلبيات اللي غادي تأكد غادي تبان هنا.',
  order_again: 'عاود الطلبية', order_details: 'تفاصيل الطلبية', invoice: 'الفاتورة',
  whatsapp: 'صيفط عبر واتساب', status_new: 'جديدة', status_confirming: 'قيد التأكيد',
  status_preparing: 'قيد التحضير', status_ready: 'جاهزة للتوصيل', status_delivered: 'تم التسليم',
  status_cancelled: 'ملغية',
  track_title: 'تتبع الطلبية', track_ph: 'رقم الطلبية مثل ORD-260113-1001',
  store_info: 'معلومات المحل', working_hours: 'أوقات العمل', min_order: 'الحد الأدنى', delivery_fee: 'ثمن التوصيل',
  lang: 'اللغة', lang_switch: 'Français', install_app: 'تثبيت التطبيق', installed: 'التطبيق مثبت',
  demo_banner: 'وضع تجريبي — البيانات محفوظة فهاد الجهاز فقط.',
  saved: 'تسجل', removed: 'تحيد', error: 'وقع خطأ، عاود المحاولة',
  empty_search: 'ما لقيناش شي حاجة', check_connection: 'تحقق من الاتصال بالإنترنت',
  notes_short: 'ملاحظة قصيرة', qty: 'الكمية', remove: 'حيد',
  favorites_empty: 'ما عندك حتى منتج فالمفضلة', tap_heart: 'دوس على القلب باش تحفظ المنتج.',
  order_number: 'رقم الطلبية', date: 'التاريخ', payment: 'الأداء', paid: 'مؤدى', unpaid: 'غير مؤدى',
  summary: 'ملخص الطلبية', delivery_to: 'التوصيل إلى', call: 'اتصل', open_menu: 'القائمة',
  sort_label: 'ترتيب', from: 'من', to: 'إلى',
  view_all: 'عرض الكل', related: 'منتجات مشابهة', not_found: 'المنتج غير موجود',
  filter_price: 'الثمن', filter_all_prices: 'كل الأثمان', price_lt100: 'أقل من 100',
  price_100_300: 'من 100 إلى 300', price_gt300: 'أكثر من 300',
  filter_avail: 'التوفر', filter_all_avail: 'كل الحالات', avail_in: 'متوفر', avail_low: 'باقي قليل', avail_out: 'نافد',
};

const fr = {
  home: 'Accueil', offers: 'Offres', cart: 'Panier', orders: 'Commandes', shop: 'Boutique',
  search_ph: 'Rechercher un produit, une marque ou un code-barres…',
  voice: 'Recherche vocale', scan: 'Scanner le code-barres', search: 'Rechercher',
  scan_hint: 'Placez le code-barres ou le QR dans le cadre.', scan_starting: 'Démarrage de la caméra…',
  scan_cam_denied: 'Impossible d’ouvrir la caméra. Vérifiez l’autorisation dans le navigateur.',
  camera_missing: 'Ce navigateur ne prend pas en charge la caméra. Saisissez le code à la main.',
  manual_entry: 'Saisie manuelle', use_camera: 'Utiliser la caméra',
  scan_loading: 'Chargement du lecteur…', scan_failed: 'Le lecteur n’a pas pu se charger. Saisissez le code à la main.',
  scan_found: 'Code détecté', scan_again: 'Scanner encore',
  brands_title: 'Marques disponibles',
  all: 'Tout', categories: 'Catégories', products: 'Produits', offers_title: 'Offres et promotions',
  offers_sub: 'Les meilleurs prix sur les packs complets',
  sort_default: 'Trier', sort_price_asc: 'Prix croissant', sort_price_desc: 'Prix décroissant',
  sort_new: 'Nouveautés', sort_best: 'Meilleures ventes', sort_discount: 'Plus forte remise',
  filter_brand: 'Marque', filter_all_brands: 'Toutes les marques', reset: 'Réinitialiser',
  results: 'résultat(s)', no_products: 'Aucun produit', no_products_sub: 'Changez la recherche ou la catégorie.',
  available: 'En stock', low: 'Stock faible', out: 'Épuisé', new: 'Nouveau', best: 'Best-seller', save: 'Économisez',
  pack: 'Pack', unit: 'Pièce', unit_price: 'Prix unitaire', pack_qty: 'Pièces par pack',
  add: 'Ajouter', add_cart: 'Ajouter au panier', added: 'Ajouté au panier', details: 'Détails du produit',
  barcode: 'Code-barres', brand: 'Marque', category: 'Catégorie', stock: 'Stock',
  description: 'Description', close: 'Fermer', favorite: 'Favoris', favorites: 'Favoris',
  cart_empty: 'Votre panier est vide', cart_empty_sub: 'Ajoutez des produits pour passer commande.',
  items: 'articles', subtotal: 'Sous-total', promo: 'Remise', delivery: 'Livraison', free: 'Offerte', total: 'Total',
  min_order_note: 'Commande minimum', continue_shopping: 'Continuer les achats', checkout: 'Passer la commande',
  checkout_title: 'Informations de livraison', full_name: 'Nom complet', phone: 'Téléphone', shop_name: 'Nom du magasin',
  address: 'Adresse de livraison', notes: 'Notes de commande', notes_ph: 'Ex: livrer après 16h…',
  confirm_order: 'Confirmer la commande', sending: 'Envoi…', order_ok: 'Commande enregistrée',
  order_ok_sub: 'Nous vous appellerons pour confirmer. Numéro :', track: 'Suivre la commande', back_home: 'Retour à l’accueil',
  required: 'Champ obligatoire', phone_bad: 'Numéro invalide, ex: 0612345678',
  address_bad: 'Indiquez une adresse précise',
  no_orders: 'Aucune commande', no_orders_sub: 'Vos commandes apparaîtront ici.',
  order_again: 'Commander à nouveau', order_details: 'Détails', invoice: 'Facture',
  whatsapp: 'Envoyer sur WhatsApp', status_new: 'Nouvelle', status_confirming: 'En confirmation',
  status_preparing: 'En préparation', status_ready: 'Prête', status_delivered: 'Livrée',
  status_cancelled: 'Annulée',
  track_title: 'Suivre la commande', track_ph: 'N° de commande ex: ORD-260113-1001',
  store_info: 'Informations', working_hours: 'Horaires', min_order: 'Commande minimum', delivery_fee: 'Frais de livraison',
  lang: 'Langue', lang_switch: 'العربية', install_app: 'Installer l’application', installed: 'Application installée',
  demo_banner: 'Mode démo — les données restent sur cet appareil.',
  saved: 'Enregistré', removed: 'Supprimé', error: 'Erreur, réessayez',
  empty_search: 'Aucun résultat', check_connection: 'Vérifiez votre connexion',
  notes_short: 'Note courte', qty: 'Quantité', remove: 'Retirer',
  favorites_empty: 'Aucun favori', tap_heart: 'Touchez le cœur pour enregistrer un produit.',
  order_number: 'N° de commande', date: 'Date', payment: 'Paiement', paid: 'Payée', unpaid: 'Non payée',
  summary: 'Récapitulatif', delivery_to: 'Livrer à', call: 'Appeler', open_menu: 'Menu',
  sort_label: 'Tri', from: 'Du', to: 'Au',
  view_all: 'Voir tout', related: 'Produits similaires', not_found: 'Produit introuvable',
  filter_price: 'Prix', filter_all_prices: 'Tous les prix', price_lt100: 'Moins de 100',
  price_100_300: 'De 100 à 300', price_gt300: 'Plus de 300',
  filter_avail: 'Disponibilité', filter_all_avail: 'Tous', avail_in: 'En stock', avail_low: 'Stock faible', avail_out: 'Épuisé',
};

let current = 'ar';
try { current = localStorage.getItem('stock.lang') === 'fr' ? 'fr' : 'ar'; } catch { /* ignore */ }
// apply the stored language direction as soon as the module loads
if (typeof document !== 'undefined') {
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'fr' ? 'ltr' : 'rtl';
}

export const lang = () => current;
export function setLang(next) {
  current = next === 'fr' ? 'fr' : 'ar';
  try { localStorage.setItem('stock.lang', current); } catch { /* ignore */ }
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'fr' ? 'ltr' : 'rtl';
}
export const t = (key) => (current === 'fr' ? fr[key] : ar[key]) ?? ar[key] ?? key;
export const isFr = () => current === 'fr';
export const productName = (p) => (current === 'fr' && p?.name_fr ? p.name_fr : p?.name_ar) || '';
export const productDesc = (p) => (current === 'fr' && p?.description_fr ? p.description_fr : p?.description_ar) || '';
export const categoryName = (c) => (current === 'fr' && c?.name_fr ? c.name_fr : c?.name_ar) || '';
