/* ============================================================================
   stock — customer application
   ========================================================================== */
import { icon, hydrateIcons } from './icons.js';
import * as D from './data.js';
import { t, setLang, lang, productName, productDesc, categoryName } from './i18n.js';
import {
  $, $$, esc, money, fmtDate, toast, openOverlay, closeOverlay, debounce,
  isValidPhone, normalizePhone, priceOf, unitOf, savingsOf, stockState,
  statusMeta, statusLabel, skeletonCards, emptyState, waLink, confirmDialog, download,
} from './ui.js';
import { openInvoice } from './invoice.js';

const CART_KEY = 'stock.cart.v1';
const FAV_KEY = 'stock.favs.v1';
const CUSTOMER_KEY = 'stock.customer.v1';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } };

const state = {
  tab: 'home',
  productId: null,
  mode: 'home',
  cat: 'all',
  q: '',
  sort: 'default',
  price: 'all',
  avail: 'all',
  brand: 'all',
  offersSort: 'discount',
  products: [],
  categories: [],
  brands: [],
  settings: {},
  cart: read(CART_KEY, []),          // [{ id, qty }]
  favs: read(FAV_KEY, []),           // [productId]
  qty: {},                            // stepper values per product
  orders: [],
  slide: 0,
  carouselTimer: null,
  deferredInstall: null,
};

/* ── boot ───────────────────────────────────────────────────────────────── */
async function boot() {
  const hashTab = (location.hash || '').replace('#', '');
  if (['home', 'offers', 'cart', 'orders', 'shop'].includes(hashTab)) state.tab = hashTab;
  if (D.DEMO_MODE) {
    const banner = $('#demoBanner');
    banner.classList.remove('hidden');
    banner.dir = lang() === 'fr' ? 'ltr' : 'rtl';
    banner.textContent = lang() === 'fr'
      ? 'Mode démo : les données restent sur cet appareil. Supabase se configure dans js/config.js.'
      : 'وضع تجريبي: البيانات محفوظة فهاد الجهاز فقط. ربط Supabase كاين فـ js/config.js.';
  }
  hydrateIcons();
  applyStaticText();
  bindEvents();
  showSkeletons();
  try {
    const catalogue = await D.init();
    state.products = catalogue.products;
    state.categories = catalogue.categories;
    state.brands = catalogue.brands;
    state.settings = catalogue.settings;
    applyStore();
    renderCarousel();
    renderStats();
    renderCategories();
    renderBrandStrip();
    renderFilters();
    renderHome();
    renderFeatured();
    renderNewArrivals();
    renderPromoBand();
    renderFooter();
    renderCart();
    await refreshOrders();
    renderShop();
    if (state.tab !== 'home') setTab(state.tab);
    startRealtime();
  } catch (err) {
    $('#grid').innerHTML = '';
    $('#gridEmpty').innerHTML = emptyState('alert', 'تعذر تحميل المنتجات', err.message || t('check_connection'),
      `<button class="btn btn-primary" onclick="location.reload()">${icon('refresh')} عاود التحميل</button>`);
  }
}

function applyStore() {
  const s = state.settings;
  const isFr = lang() === 'fr';
  const storeName = (s.store_name || 'stock').split(' ')[0];
  const promo = Number(s.promo_percent || 0);
  const free = money(Number(s.free_delivery_from || 0), '').trim();
  const phone = s.phone || '';
  const setText = (sel, val) => { const el = $(sel); if (el) el.textContent = val; };

  setText('#storeName', storeName);
  const promoLabel = isFr ? `Remise ${promo}%` : `روميز ${promo}%`;
  setText('#promoText', promoLabel);
  setText('#heroPromo', promoLabel);
  setText('#heroFree', free);
  setText('#promoFree', free);
  setText('#trustFree', free);
  setText('#headerPhone', phone || '—');

  const phoneLink = $('#headerPhoneLink');
  if (phoneLink) phoneLink.href = `tel:${phone.replace(/\s/g, '')}`;
  const call = $('#callBtn');
  if (call) call.href = `tel:${phone.replace(/\s/g, '')}`;
  const wa = $('#waBtn');
  if (wa) wa.href = waLink(s.whatsapp, isFr ? 'Bonjour, je souhaite commander.' : 'السلام، بغيت نسول على طلبية');

  document.title = `${s.store_name || 'stock'} — ${isFr ? 'Vente en gros en ligne' : 'الجملة أونلاين'}`;
}

function applyStaticText() {
  const map = {
    '#searchInput': ['placeholder', t('search_ph')],
    '#voiceBtn': ['aria-label', t('voice')],
    '#scanBtn': ['aria-label', t('scan')],
    '#offersTitle': ['text', t('offers_title')],
    '#offersSub': ['text', t('offers_sub')],
    '#ordersTitle': ['text', t('orders')],
    '#ordersSub': ['text', lang() === 'fr' ? 'Suivez vos commandes en direct' : 'تتبع الطلبيات فالحين'],
    '#cartTitle': ['text', t('cart')],
    '#trackTitle': ['text', t('track_title')],
    '#trackBtn': ['text', t('track')],
    '#clearCartText': ['text', lang() === 'fr' ? 'Vider' : 'تفريغ'],
    '#catTitle': ['text', t('categories')],
    '#homeProductsTitle': ['text', t('products')],
    '#floatHint': ['text', lang() === 'fr' ? 'Voir le panier' : 'دوس باش تكمل الطلبية'],
    '#langBtn': ['text', lang() === 'fr' ? 'AR' : 'FR'],
    '#trackNumber': ['placeholder', 'ORD-260113-1001'],
    '#trackPhone': ['placeholder', '0612345678'],
    '#clearCatText': ['text', t('all')],
    '#viewAllFeatured': ['text', t('view_all')],
  };
  Object.entries(map).forEach(([sel, [attr, val]]) => {
    const el = $(sel);
    if (!el) return;
    if (attr === 'text') el.textContent = val; else el.setAttribute(attr, val);
  });
  $$('.nav-item > span:not(.nbadge)').forEach((span, i) => {
    const keys = ['home', 'offers', 'cart', 'orders', 'shop'];
    if (keys[i]) span.textContent = t(keys[i]);
  });
  $$('.nav-link').forEach((btn) => {
    const label = t(btn.dataset.tab);
    if (label) btn.textContent = label;
  });
}

function showSkeletons() {
  $('#grid').innerHTML = skeletonCards(8);
  $('#cats').innerHTML = Array.from({ length: 6 }, () => `
    <div class="cat"><div class="skeleton" style="width:68px;height:68px;border-radius:50%"></div>
    <div class="skeleton" style="width:44px;height:9px"></div></div>`).join('');
}

/* ── carousel ───────────────────────────────────────────────────────────── */
function renderCarousel() {
  const track = $('#carouselTrack');
  if (!track) return;
  const banners = (state.settings.banners || []).filter((b) => b && b.url);
  const dots = $('#carouselDots');
  if (!banners.length) {
    $('#carousel').innerHTML = `<div style="padding:28px 20px;text-align:center">
      <div style="font-size:13px;color:#93a0b8">${icon('tag')} ${esc((state.settings.banner_messages || [])[0] || '')}</div></div>`;
    return;
  }
  track.innerHTML = banners.map((b, i) => `
    <div class="slide" role="group" aria-label="${i + 1} / ${banners.length}">
      ${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener">` : ''}
      <img src="${esc(b.url)}" alt="${esc((state.settings.banner_messages || [])[i] || 'عرض')}" ${i ? 'loading="lazy"' : ''} />
      ${b.link ? '</a>' : ''}
    </div>`).join('');
  dots.innerHTML = banners.map((_, i) => `<button data-slide="${i}" class="${i === 0 ? 'active' : ''}" aria-label="شريحة ${i + 1}"></button>`).join('');

  state.slide = 0;
  const go = (i) => {
    state.slide = (i + banners.length) % banners.length;
    track.style.transform = `translateX(${state.slide * 100 * (document.dir === 'ltr' ? -1 : 1)}%)`;
    $$('#carouselDots button').forEach((b, k) => b.classList.toggle('active', k === state.slide));
  };
  dots.onclick = (e) => {
    const b = e.target.closest('[data-slide]');
    if (b) { go(Number(b.dataset.slide)); restart(); }
  };

  // swipe
  let startX = null;
  const car = $('#carousel');
  car.addEventListener('pointerdown', (e) => { startX = e.clientX; });
  car.addEventListener('pointerup', (e) => {
    if (startX === null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 40) { go(state.slide + (dx < 0 ? 1 : -1) * (document.dir === 'ltr' ? -1 : 1)); restart(); }
  });

  const restart = () => {
    clearInterval(state.carouselTimer);
    if (banners.length > 1) state.carouselTimer = setInterval(() => go(state.slide + 1), 5200);
  };
  go(0);
  restart();
}

function renderStats() {
  const inStock = state.products.filter((p) => p.stock_qty > 0).length;
  const cats = state.categories.length;
  const free = Number(state.settings.free_delivery_from || 0);
  $('#quickStats').innerHTML = `
    <span>${icon('box', 'ico-sm')} <b class="num">${inStock}</b> ${lang() === 'fr' ? 'produits en stock' : 'منتج متوفر'}</span>
    <span>${icon('grid', 'ico-sm')} <b class="num">${cats}</b> ${lang() === 'fr' ? 'catégories' : 'قسم'}</span>
    <span>${icon('truck', 'ico-sm')} ${lang() === 'fr' ? 'Livraison offerte dès' : 'توصيل مجاني من'} <b class="num">${money(free, '').trim()}</b></span>`;
}

/* ── brand strip ───────────────────────────────────────────────────────── */
function renderBrandStrip() {
  const wrap = $('#brandStrip');
  if (!wrap) return;
  const used = new Set(state.products.filter((p) => p.is_active !== false).map((p) => p.brand_id));
  const names = state.brands.filter((b) => used.has(b.id)).map((b) => b.name);
  wrap.innerHTML = names.map((n) => `<span class="brand-chip">${esc(n)}</span>`).join('');
  const title = $('#brandsTitle');
  if (title) title.textContent = t('brands_title');
  wrap.closest('.brands-band')?.classList.toggle('hidden', !names.length);
}

/* ── categories ─────────────────────────────────────────────────────────── */
function renderCategories() {
  const wrap = $('#cats');
  const all = `
    <button class="cat ${state.cat === 'all' ? 'active' : ''}" data-cat="all" role="tab" aria-selected="${state.cat === 'all'}">
      <span class="img" style="display:grid;place-items:center;background:var(--card-2);color:var(--blue)">${icon('grid', 'ico-lg')}</span>
      <span>${t('all')}</span>
    </button>`;
  wrap.innerHTML = all + state.categories.map((c) => `
    <button class="cat ${state.cat === c.id ? 'active' : ''}" data-cat="${esc(c.id)}" role="tab" aria-selected="${state.cat === c.id}">
      <span class="img"><img src="${esc(c.image_url || '/assets/logo.svg')}" alt="${esc(categoryName(c))}" loading="lazy" /></span>
      <span>${esc(categoryName(c))}</span>
    </button>`).join('');

  wrap.onclick = (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.cat = btn.dataset.cat;
    $$('#cats .cat').forEach((b) => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
    renderHome();
  };
}

/* ── filters + grid ─────────────────────────────────────────────────────── */
const SORTS = [
  ['default', 'sort_default'], ['price_asc', 'sort_price_asc'], ['price_desc', 'sort_price_desc'],
  ['new', 'sort_new'], ['best', 'sort_best'], ['discount', 'sort_discount'],
];

function sortOptions(selected) {
  return SORTS.map(([id, key]) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${esc(t(key))}</option>`).join('');
}

function renderFilters() {
  const brandOptions = state.brands.map((b) => `<option value="${esc(b.id)}" ${state.brand === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
  const opts = (pairs, selected) => pairs.map(([v, l]) => `<option value="${v}" ${selected === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const priceOpts = [['all', t('filter_all_prices')], ['lt100', t('price_lt100')], ['100_300', t('price_100_300')], ['gt300', t('price_gt300')]];
  const availOpts = [['all', t('filter_all_avail')], ['in', t('avail_in')], ['low', t('avail_low')], ['out', t('avail_out')]];
  $('#filters').innerHTML = `
    <select class="select" id="sortFilter" aria-label="${esc(t('sort_label'))}">${sortOptions(state.sort)}</select>
    <select class="select" id="priceFilter" aria-label="${esc(t('filter_price'))}">${opts(priceOpts, state.price)}</select>
    <select class="select" id="availFilter" aria-label="${esc(t('filter_avail'))}">${opts(availOpts, state.avail)}</select>
    <select class="select" id="brandFilter" aria-label="${esc(t('filter_brand'))}">
      <option value="all">${esc(t('filter_all_brands'))}</option>${brandOptions}
    </select>
    <button class="chip ${state.favs.length ? '' : 'hidden'}" id="favFilterBtn">${icon('heart', 'ico-sm')} ${esc(t('favorites'))} (${state.favs.length})</button>
    <button class="chip hidden" id="resetFilters">${icon('close', 'ico-sm')} ${esc(t('reset'))}</button>`;

  $('#sortFilter').onchange = (e) => { state.sort = e.target.value; renderHome(); };
  $('#priceFilter').onchange = (e) => { state.price = e.target.value; renderHome(); };
  $('#availFilter').onchange = (e) => { state.avail = e.target.value; renderHome(); };
  $('#brandFilter').onchange = (e) => { state.brand = e.target.value; renderHome(); };
  $('#favFilterBtn')?.addEventListener('click', openFavorites);
  $('#resetFilters').onclick = () => {
    state.cat = 'all'; state.q = ''; state.sort = 'default'; state.brand = 'all'; state.price = 'all'; state.avail = 'all';
    $('#searchInput').value = '';
    $('#clearSearch').classList.add('hidden');
    renderCategories(); renderFilters(); renderHome();
  };

  const active = state.cat !== 'all' || state.q || state.brand !== 'all' || state.sort !== 'default'
    || state.price !== 'all' || state.avail !== 'all';
  $('#resetFilters').classList.toggle('hidden', !active);
  $('#favFilterBtn')?.classList.toggle('hidden', !state.favs.length);
  $('#clearCat').classList.toggle('hidden', state.cat === 'all');
}

function filteredProducts() {
  const q = state.q.trim().toLowerCase();
  const brandOf = (p) => state.brands.find((b) => b.id === p.brand_id)?.name || '';
  let list = state.products.filter((p) => p.is_active !== false);
  if (state.cat !== 'all') list = list.filter((p) => p.category_id === state.cat);
  if (state.brand !== 'all') list = list.filter((p) => p.brand_id === state.brand);
  if (state.price !== 'all') {
    list = list.filter((p) => {
      const v = priceOf(p);
      if (state.price === 'lt100') return v < 100;
      if (state.price === '100_300') return v >= 100 && v <= 300;
      if (state.price === 'gt300') return v > 300;
      return true;
    });
  }
  if (state.avail !== 'all') {
    list = list.filter((p) => {
      const st = stockState(p);
      if (state.avail === 'in') return st === 'in';
      if (state.avail === 'low') return st === 'low';
      if (state.avail === 'out') return st === 'out';
      return true;
    });
  }
  if (q) {
    list = list.filter((p) =>
      productName(p).toLowerCase().includes(q) ||
      (p.name_ar || '').toLowerCase().includes(q) ||
      (p.name_fr || '').toLowerCase().includes(q) ||
      (p.barcode || '').includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      brandOf(p).toLowerCase().includes(q));
  }
  const price = (p) => priceOf(p);
  switch (state.sort) {
    case 'price_asc': list.sort((a, b) => price(a) - price(b)); break;
    case 'price_desc': list.sort((a, b) => price(b) - price(a)); break;
    case 'new': list.sort((a, b) => Number(b.is_new) - Number(a.is_new) || new Date(b.created_at) - new Date(a.created_at)); break;
    case 'best': list.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller)); break;
    case 'discount': list.sort((a, b) => Number(b.discount) - Number(a.discount)); break;
    default: list.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller) || Number(b.stock_qty) - Number(a.stock_qty));
  }
  return list;
}

function badgeHtml(p) {
  const st = stockState(p);
  const out = [];
  if (st === 'out') out.push('<span class="badge badge-grey">نافد</span>');
  else if (st === 'low') out.push('<span class="badge badge-amber">باقي قليل</span>');
  if (p.is_new) out.push(`<span class="badge badge-blue">${t('new')}</span>`);
  if (p.is_bestseller) out.push(`<span class="badge badge-amber">${t('best')}</span>`);
  if (Number(p.discount) > 0) out.push(`<span class="badge badge-red">-${Number(p.discount)}%</span>`);
  return out.join('');
}

function productCard(p) {
  const st = stockState(p);
  const qty = state.qty[p.id] || 1;
  const unit = unitOf(p);
  const save = savingsOf(p);
  const cat = state.categories.find((c) => c.id === p.category_id);
  const brand = state.brands.find((b) => b.id === p.brand_id);
  const kicker = [brand?.name, cat ? categoryName(cat) : ''].filter(Boolean).join(' · ');
  const inCart = state.cart.find((c) => c.id === p.id);
  return `
    <article class="pcard ${st === 'out' ? 'out' : ''}" data-id="${esc(p.id)}">
      <div class="thumb" data-open="${esc(p.id)}">
        <img src="${esc(p.image_url || '/assets/logo.svg')}" alt="${esc(productName(p))}" loading="lazy" decoding="async" />
        <div class="badges">${badgeHtml(p)}</div>
        <button class="fav ${state.favs.includes(p.id) ? 'on' : ''}" data-fav="${esc(p.id)}" aria-label="${esc(t('favorite'))}" aria-pressed="${state.favs.includes(p.id)}">
          ${icon('heart', 'ico-sm')}
        </button>
      </div>
      <div class="body">
        ${kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}
        <h3 class="name" data-open="${esc(p.id)}">${esc(productName(p))}</h3>
        <div class="pack"><span>${t('pack')} (${Number(p.pack_qty)} ${lang() === 'fr' ? 'pcs' : 'حبة'})</span><span>${t('unit')}: ${unit.toFixed(2)}</span></div>
        <div class="price num">${priceOf(p).toFixed(2)} <span class="cur">${esc(state.settings.currency || 'د.م.')}</span>
          ${Number(p.discount) > 0 ? `<span class="old">${Number(p.pack_price).toFixed(2)}</span>` : ''}
        </div>
        ${save > 0 ? `<div class="save">${t('save')} ${save.toFixed(2)} ${esc(state.settings.currency || 'د.م.')}</div>` : ''}
        <div class="foot">
          ${st === 'out'
            ? `<button class="add" disabled style="opacity:.6">${t('out')}</button>`
            : `<div class="stepper">
                 <button data-q="-1" data-id="${esc(p.id)}" aria-label="نقص">${icon('minus', 'ico-sm')}</button>
                 <input type="number" min="1" max="${Number(p.stock_qty) || 1}" value="${qty}" data-qty="${esc(p.id)}" aria-label="الكمية" />
                 <button data-q="1" data-id="${esc(p.id)}" aria-label="زيد">${icon('plus', 'ico-sm')}</button>
               </div>
               <button class="add ${inCart ? 'done' : ''}" data-add="${esc(p.id)}">
                 ${icon(inCart ? 'check' : 'plus', 'ico-sm')} ${inCart ? esc(String(inCart.qty)) : t('add')}
               </button>`}
        </div>
      </div>
    </article>`;
}

function renderHome() {
  const list = filteredProducts();
  $('#grid').innerHTML = list.map(productCard).join('');
  $('#gridEmpty').innerHTML = list.length ? '' : state.q
    ? emptyState('search', t('empty_search'), t('no_products_sub'), `<button class="btn btn-ghost" onclick="document.getElementById('searchInput').focus()">${icon('search')} ${t('search')}</button>`)
    : emptyState('box', t('no_products'), t('no_products_sub'));
  $('#homeCount').textContent = `${list.length} ${t('results')}`;
  $('#homeProductsTitle').textContent = state.q ? `${t('products')} · ${state.q}` : t('products');
  renderFilters();
  renderFloatCart();
}

function renderFeatured() {
  const grid = $('#featuredGrid');
  if (!grid) return;
  const list = state.products
    .filter((p) => p.is_active !== false && p.stock_qty > 0)
    .sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller) || Number(b.discount || 0) - Number(a.discount || 0))
    .slice(0, 8);
  grid.innerHTML = list.map(productCard).join('');
  const band = grid.closest('.band');
  if (band) band.classList.toggle('hidden', !list.length);
}

function renderNewArrivals() {
  const grid = $('#newGrid');
  if (!grid) return;
  const isFr = lang() === 'fr';
  const list = state.products
    .filter((p) => p.is_active !== false)
    .sort((a, b) => Number(b.is_new) - Number(a.is_new) || new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 6);
  grid.innerHTML = list.map((p) => {
    const cat = state.categories.find((c) => c.id === p.category_id);
    return `<button class="ncard" type="button" data-open="${esc(p.id)}" aria-label="${esc(productName(p))}">
      <img src="${esc(p.image_url || '/assets/logo.svg')}" alt="" loading="lazy" decoding="async" />
      <span class="info">
        <span class="kicker">${esc(cat ? categoryName(cat) : t('new'))}</span>
        <b>${esc(productName(p))}</b>
        <span class="p num">${priceOf(p).toFixed(2)} <small>${esc(state.settings.currency || 'د.م.')}</small></span>
      </span>
    </button>`;
  }).join('');
  const band = grid.closest('.band');
  if (band) band.classList.toggle('hidden', !list.length);
}

function renderPromoBand() {
  const el = $('#promoBand');
  if (!el) return;
  const free = $('#promoFree');
  if (free) free.textContent = money(Number(state.settings.free_delivery_from || 0), '').trim();
}

function renderFooter() {
  const s = state.settings;
  const isFr = lang() === 'fr';
  const name = s.store_name || 'stock';
  const set = (sel, val) => { const el = $(sel); if (el) el.textContent = val; };
  set('#footerStore', name);
  set('#footerStore2', name);
  set('#footerInfo', s.business_info || (isFr ? 'Vente en gros de produits alimentaires et d’entretien.' : 'مواد غذائية ومنظفات بالجملة للحوانت والمقاهي.'));
  set('#footerAddress', s.address || '—');
  set('#footerYear', String(new Date().getFullYear()));

  const phone = s.phone || '';
  const phoneLink = $('#footerPhone');
  if (phoneLink) {
    phoneLink.textContent = phone || (isFr ? 'Appelez-nous' : 'اتصل بنا');
    phoneLink.href = `tel:${phone.replace(/\s/g, '')}`;
  }
  const wa = $('#footerWa');
  if (wa) wa.href = waLink(s.whatsapp, isFr ? 'Bonjour, je souhaite commander.' : 'السلام، بغيت نسول على طلبية');
  const mail = $('#footerEmail');
  if (mail) {
    mail.textContent = s.email || '—';
    if (s.email) mail.href = `mailto:${s.email}`;
  }
}

function renderOffers() {
  const by = state.offersSort;
  const price = (p) => priceOf(p);
  const list = state.products
    .filter((p) => p.is_active !== false && Number(p.discount) > 0 && p.stock_qty > 0)
    .sort((a, b) => ({
      discount: Number(b.discount) - Number(a.discount),
      price_asc: price(a) - price(b),
      price_desc: price(b) - price(a),
      new: Number(b.is_new) - Number(a.is_new),
      best: Number(b.is_bestseller) - Number(a.is_bestseller),
    }[by] ?? Number(b.discount) - Number(a.discount)));
  $('#offersGrid').innerHTML = list.map(productCard).join('');
  $('#offersEmpty').innerHTML = list.length ? '' : emptyState('tag', lang() === 'fr' ? 'Aucune offre active' : 'ما كاين حتى عرض دابا', t('no_products_sub'));
  $('#offersCount').textContent = `${list.length}`;
  $('#offersFilters').innerHTML = `
    <select class="chip" id="offersSort" aria-label="${esc(t('sort_label'))}" style="padding-inline:12px;color:#e6f7ec">
      ${sortOptions(state.offersSort)}
    </select>
    <span class="chip" style="cursor:default">${icon('tag', 'ico-sm')} ${lang() === 'fr' ? 'Remises actives' : 'تخفيضات نشطة'}</span>`;
  $('#offersSort').onchange = (e) => {
    state.offersSort = e.target.value;
    renderOffers();
  };
}

/* ── product detail sheet ───────────────────────────────────────────────── */
function openProductSheet(id) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  const st = stockState(p);
  const brand = state.brands.find((b) => b.id === p.brand_id)?.name || '—';
  const cat = state.categories.find((c) => c.id === p.category_id);
  const qty = state.qty[p.id] || 1;
  const save = savingsOf(p);

  const ov = openOverlay(`
    <div class="pd-hero">
      <img src="${esc(p.image_url || '/assets/logo.svg')}" alt="${esc(productName(p))}" />
      <button class="close" data-close aria-label="${esc(t('close'))}">${icon('close', 'ico-sm')}</button>
      <div class="badges">${badgeHtml(p)}</div>
    </div>
    <div class="pd-body">
      <div>
        <h2 class="pd-title">${esc(productName(p))}</h2>
        <div class="pd-sub">${esc(brand)} · ${esc(categoryName(cat))}</div>
      </div>
      <div class="pd-price">
        <div>
          <div class="big num">${priceOf(p).toFixed(2)} <span style="font-size:12px;font-weight:500;color:#93a0b8">${esc(state.settings.currency || 'د.م.')}</span></div>
          <div class="unit">${t('pack')} ${Number(p.pack_qty)} ${lang() === 'fr' ? 'pcs' : 'حبة'} · ${t('unit_price')} ${unitOf(p).toFixed(2)}</div>
          ${Number(p.discount) > 0 ? `<div class="was">${Number(p.pack_price).toFixed(2)}</div>` : ''}
        </div>
        ${save > 0 ? `<span class="badge badge-green">${t('save')} ${save.toFixed(2)}</span>` : ''}
      </div>
      <div class="pd-meta">
        <div><span>${t('stock')}</span><b style="color:${st === 'out' ? '#fca5a5' : st === 'low' ? '#fde047' : '#6ee7a0'}">${st === 'out' ? t('out') : `${Number(p.stock_qty)} ${t('pack')}`}</b></div>
        <div><span>${t('pack_qty')}</span><b>${Number(p.pack_qty)} ${lang() === 'fr' ? 'pcs' : 'حبة'}</b></div>
        <div><span>${t('barcode')}</span><b class="num">${esc(p.barcode || '—')}</b></div>
        <div><span>${t('brand')}</span><b>${esc(brand)}</b></div>
      </div>
      ${productDesc(p) ? `<p class="pd-desc">${esc(productDesc(p))}</p>` : ''}
      <div class="sheet-actions">
        <div class="stepper" style="padding:6px">
          <button data-pq="-1" aria-label="نقص">${icon('minus')}</button>
          <input type="number" min="1" max="${Number(p.stock_qty) || 1}" value="${qty}" data-pqty aria-label="${esc(t('qty'))}" style="width:44px" />
          <button data-pq="1" aria-label="زيد">${icon('plus')}</button>
        </div>
        <button class="btn btn-primary btn-lg" style="flex:1" data-padd ${st === 'out' ? 'disabled' : ''}>
          ${icon('cart')} ${st === 'out' ? t('out') : t('add_cart')}
        </button>
      </div>
    </div>`, { onClose: () => { renderHome(); } });

  const input = ov.querySelector('[data-pqty]');
  const setVal = (v) => {
    const next = Math.max(1, Math.min(Number(p.stock_qty) || 999, v));
    input.value = next;
    state.qty[p.id] = next;
  };
  ov.querySelectorAll('[data-pq]').forEach((b) => b.addEventListener('click', () => setVal(Number(input.value) + Number(b.dataset.pq))));
  input.addEventListener('change', () => setVal(Number(input.value) || 1));
  ov.querySelector('[data-padd]').addEventListener('click', () => {
    addToCart(p.id, Number(input.value) || 1);
    closeOverlay();
    toast(`${productName(p)} — ${t('added')}`, 'ok');
  });
}

/* ── product page ───────────────────────────────────────────────────────── */
function openProductPage(id) {
  const p = state.products.find((x) => x.id === id);
  if (!p) { toast(t('not_found'), 'err'); return; }
  state.productId = id;
  const wrap = $('#productPage');
  if (!wrap) { openProductSheet(id); return; }

  const isFr = lang() === 'fr';
  const st = stockState(p);
  const cat = state.categories.find((c) => c.id === p.category_id);
  const brand = state.brands.find((b) => b.id === p.brand_id)?.name || '—';
  const qty = state.qty[p.id] || 1;
  const cur = state.settings.currency || 'د.م.';
  const save = savingsOf(p);
  const inCart = state.cart.find((c) => c.id === p.id);
  const free = Number(state.settings.free_delivery_from || 0);
  const related = state.products
    .filter((x) => x.id !== p.id && x.is_active !== false && x.category_id === p.category_id)
    .slice(0, 4);
  const packWord = isFr ? 'pcs' : 'حبة';

  wrap.innerHTML = `
    <nav class="breadcrumb" aria-label="${isFr ? 'Fil d’Ariane' : 'مسار التنقل'}">
      <button type="button" data-goto="home">${t('home')}</button>
      ${cat ? `<span>/</span><button type="button" data-cat-go="${esc(cat.id)}">${esc(categoryName(cat))}</button>` : ''}
      <span>/</span><span>${esc(productName(p))}</span>
    </nav>
    <div class="pp-grid">
      <div class="pp-media">
        <img src="${esc(p.image_url || '/assets/logo.svg')}" alt="${esc(productName(p))}" />
        <div class="badges">${badgeHtml(p)}</div>
      </div>
      <div class="pp-info">
        <div>
          <div class="kicker">${esc(cat ? categoryName(cat) : '')}${cat ? ' · ' : ''}${esc(brand)}</div>
          <h1>${esc(productName(p))}</h1>
        </div>
        <div class="pp-price">
          <div>
            <div class="big num">${priceOf(p).toFixed(2)} <small>${esc(cur)}</small></div>
            <div class="unit">${t('pack')} ${Number(p.pack_qty)} ${packWord} · ${t('unit_price')} ${unitOf(p).toFixed(2)} ${esc(cur)}</div>
            ${Number(p.discount) > 0 ? `<div class="was">${Number(p.pack_price).toFixed(2)} ${esc(cur)}</div>` : ''}
          </div>
          ${save > 0 ? `<span class="badge badge-green">${t('save')} ${save.toFixed(2)}</span>` : ''}
        </div>
        <div class="pp-meta">
          <div><span>${t('stock')}</span><b>${st === 'out' ? t('out') : st === 'low' ? `${Number(p.stock_qty)} · ${t('low')}` : t('available')}</b></div>
          <div><span>${t('pack_qty')}</span><b>${Number(p.pack_qty)} ${packWord}</b></div>
          <div><span>${t('barcode')}</span><b class="num">${esc(p.barcode || '—')}</b></div>
          <div><span>${t('brand')}</span><b>${esc(brand)}</b></div>
        </div>
        ${productDesc(p) ? `<p class="pp-desc">${esc(productDesc(p))}</p>` : ''}
        <div class="pp-buy">
          <div class="stepper">
            <button type="button" data-pq="-1" aria-label="${isFr ? 'Moins' : 'نقص'}">${icon('minus', 'ico-sm')}</button>
            <input type="number" min="1" max="${Number(p.stock_qty) || 1}" value="${qty}" data-pqty aria-label="${esc(t('qty'))}" />
            <button type="button" data-pq="1" aria-label="${isFr ? 'Plus' : 'زيد'}">${icon('plus', 'ico-sm')}</button>
          </div>
          <button class="btn btn-primary btn-lg" data-padd ${st === 'out' ? 'disabled' : ''}>
            ${icon('cart')} ${st === 'out' ? t('out') : (inCart ? `${t('add_cart')} (${inCart.qty})` : t('add_cart'))}
          </button>
        </div>
        <div class="pp-note">${icon('truck', 'ico-sm')}<span>${isFr
          ? `Livraison gratuite dès ${money(free, cur)}. Livraison en 24–48 h.`
          : `توصيل مجاني من ${money(free, cur)}. التوصيل في 24–48 ساعة.`}</span></div>
      </div>
    </div>
    ${related.length ? `<div class="pp-related"><h2>${t('related')}</h2><div class="grid">${related.map(productCard).join('')}</div></div>` : ''}`;

  const input = wrap.querySelector('[data-pqty]');
  const setVal = (v) => {
    const next = Math.max(1, Math.min(Number(p.stock_qty) || 999, v));
    input.value = next;
    state.qty[p.id] = next;
  };
  wrap.querySelectorAll('[data-pq]').forEach((b) => b.addEventListener('click', () => setVal(Number(input.value) + Number(b.dataset.pq))));
  input.addEventListener('change', () => setVal(Number(input.value) || 1));
  wrap.querySelector('[data-padd]').addEventListener('click', () => {
    if (st === 'out') return;
    addToCart(p.id, Number(input.value) || 1);
    toast(`${productName(p)} — ${t('added')}`, 'ok');
    openProductPage(p.id);
  });
  wrap.querySelector('[data-cat-go]')?.addEventListener('click', (e) => {
    state.cat = e.currentTarget.dataset.catGo;
    renderCategories();
    setTab('home');
  });
}

/* ── cart ───────────────────────────────────────────────────────────────── */
function cartLines() {
  return state.cart.map((line) => {
    const p = state.products.find((x) => x.id === line.id);
    if (!p) return null;
    const unit = priceOf(p);
    return { product: p, qty: line.qty, unit, lineTotal: Math.round(unit * line.qty * 100) / 100 };
  }).filter(Boolean);
}

function cartTotals() {
  const lines = cartLines();
  const subtotal = Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
  const promoPct = Number(state.settings.promo_percent || 0);
  const discount = Math.round(subtotal * promoPct) / 100;
  const freeFrom = Number(state.settings.free_delivery_from || 0);
  const delivery = subtotal === 0 || subtotal >= freeFrom ? 0 : Number(state.settings.delivery_fee || 0);
  const total = Math.round((subtotal - discount + delivery) * 100) / 100;
  return { lines, subtotal, discount, delivery, total, count: lines.reduce((s, l) => s + l.qty, 0) };
}

function addToCart(id, qty = 1) {
  const p = state.products.find((x) => x.id === id);
  if (!p || p.stock_qty <= 0) { toast(t('out'), 'err'); return; }
  const line = state.cart.find((c) => c.id === id);
  const nextQty = (line?.qty || 0) + qty;
  if (nextQty > p.stock_qty) { toast(`المخزون المتوفر: ${p.stock_qty}`, 'err'); return; }
  if (line) line.qty = nextQty; else state.cart.push({ id, qty });
  persistCart();
  popBadge();
  renderHome();
  if (state.tab === 'offers') renderOffers();
  renderCart();
  renderFloatCart();
}

function setCartQty(id, qty) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  const line = state.cart.find((c) => c.id === id);
  if (!line) return;
  if (qty <= 0) { state.cart = state.cart.filter((c) => c.id !== id); }
  else { line.qty = Math.min(qty, p.stock_qty); }
  persistCart();
  renderCart(); renderHome(); renderFloatCart();
  if (state.tab === 'offers') renderOffers();
}

function removeFromCart(id) {
  state.cart = state.cart.filter((c) => c.id !== id);
  persistCart();
  renderCart(); renderHome(); renderFloatCart();
  toast(t('removed'), 'info');
}

function persistCart() { write(CART_KEY, state.cart); }

function popBadge() {
  const badge = $('#cartCount');
  badge.classList.remove('pop');
  void badge.offsetWidth;
  badge.classList.add('pop');
}

function renderCart() {
  const { lines, subtotal, discount, delivery, total, count } = cartTotals();
  const badge = $('#cartCount');
  badge.textContent = count;
  badge.classList.toggle('hidden', count === 0);
  const navBadge = $('#navCartBadge');
  navBadge.textContent = count;
  navBadge.classList.toggle('hidden', count === 0);
  $('#cartSub').textContent = `${count} ${t('items')}`;

  if (!lines.length) {
    $('#cartBody').innerHTML = emptyState('cart', t('cart_empty'), t('cart_empty_sub'),
      `<button class="btn btn-primary" data-goto="home">${icon('grid')} ${t('continue_shopping')}</button>`);
    bindGoto();
    return;
  }

  const min = Number(state.settings.min_order || 0);
  const belowMin = subtotal < min;
  $('#cartBody').innerHTML = `
    <div class="cart-list">
      ${lines.map((l) => `
        <div class="cart-item">
          <img src="${esc(l.product.image_url || '/assets/logo.svg')}" alt="${esc(productName(l.product))}" loading="lazy" />
          <div class="info">
            <h4>${esc(productName(l.product))}</h4>
            <div class="m">${t('pack')} ${Number(l.product.pack_qty)} · ${l.unit.toFixed(2)} ${esc(state.settings.currency || 'د.م.')} / ${t('unit')}</div>
            <div class="line">
              <div class="stepper">
                <button data-cq="-1" data-id="${esc(l.product.id)}" aria-label="نقص">${icon('minus', 'ico-sm')}</button>
                <input type="number" value="${l.qty}" min="1" max="${Number(l.product.stock_qty)}" data-cqty="${esc(l.product.id)}" aria-label="${esc(t('qty'))}" />
                <button data-cq="1" data-id="${esc(l.product.id)}" aria-label="زيد">${icon('plus', 'ico-sm')}</button>
              </div>
              <b class="num">${l.lineTotal.toFixed(2)} ${esc(state.settings.currency || 'د.م.')}</b>
              <button class="del" data-del="${esc(l.product.id)}" aria-label="${esc(t('remove'))}">${icon('trash', 'ico-sm')}</button>
            </div>
          </div>
        </div>`).join('')}
    </div>

    <div class="summary">
      <div class="line"><span>${t('subtotal')}</span><span class="num">${money(subtotal, state.settings.currency)}</span></div>
      <div class="line"><span>${t('promo')} (${Number(state.settings.promo_percent || 0)}%)</span><span class="num disc">-${money(discount, state.settings.currency)}</span></div>
      <div class="line"><span>${t('delivery')}${delivery === 0 ? ` (${t('free')})` : ''}</span><span class="num">${delivery === 0 ? '0.00' : money(delivery, state.settings.currency)}</span></div>
      <div class="line total"><span>${t('total')}</span><span class="num">${money(total, state.settings.currency)}</span></div>
      ${belowMin ? `<div class="min-warn">${icon('alert', 'ico-sm')}<span>${t('min_order_note')}: ${money(min, state.settings.currency)} — زيد ${money(min - subtotal, state.settings.currency)}</span></div>` : ''}
      ${!belowMin && delivery > 0 ? `<div class="min-warn" style="background:var(--blue-soft);color:#d9f99d">${icon('truck', 'ico-sm')}<span>${lang() === 'fr' ? 'Livraison offerte dès' : 'توصيل مجاني من'} ${money(Number(state.settings.free_delivery_from || 0), state.settings.currency)}</span></div>` : ''}
      <button class="btn btn-primary btn-lg btn-block" id="checkoutBtn" ${belowMin ? 'disabled' : ''} style="margin-top:6px">
        ${icon('check')} ${t('checkout')}
      </button>
      <button class="btn btn-ghost btn-block" data-goto="home">${icon('plus')} ${t('continue_shopping')}</button>
    </div>`;

  bindGoto();
  $('#checkoutBtn')?.addEventListener('click', openCheckout);
  $$('[data-cq]').forEach((b) => b.addEventListener('click', () => {
    const line = state.cart.find((c) => c.id === b.dataset.id);
    setCartQty(b.dataset.id, (line?.qty || 0) + Number(b.dataset.cq));
  }));
  $$('[data-cqty]').forEach((input) => input.addEventListener('change', () => setCartQty(input.dataset.cqty, Number(input.value) || 0)));
  $$('[data-del]').forEach((b) => b.addEventListener('click', () => removeFromCart(b.dataset.del)));
}

function renderFloatCart() {
  const { count, total } = cartTotals();
  const el = $('#floatCart');
  $('#floatCount').textContent = `${count} ${t('items')}`;
  $('#floatTotal').textContent = money(total, state.settings.currency);
  const show = count > 0 && ['home', 'offers', 'product'].includes(state.tab);
  el.classList.toggle('show', show);
}

/* ── checkout ───────────────────────────────────────────────────────────── */
async function openCheckout() {
  const { lines, subtotal, discount, delivery, total, count } = cartTotals();
  if (!lines.length) return;
  const saved = read(CUSTOMER_KEY, {});
  const min = Number(state.settings.min_order || 0);
  if (subtotal < min) { toast(`${t('min_order_note')}: ${money(min, state.settings.currency)}`, 'err'); return; }

  const ov = openOverlay(`
    <div class="sheet-head">
      <h3>${t('checkout_title')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px" aria-label="${esc(t('close'))}">${icon('close')}</button>
    </div>
    <form id="checkoutForm" novalidate>
      <div class="form-grid">
        <div class="field">
          <label for="coName">${t('full_name')} *</label>
          <input class="input" id="coName" name="name" autocomplete="name" value="${esc(saved.name || '')}" required />
        </div>
        <div class="field">
          <label for="coPhone">${t('phone')} *</label>
          <input class="input" id="coPhone" name="phone" inputmode="tel" autocomplete="tel" placeholder="06XXXXXXXX" value="${esc(saved.phone || '')}" required />
        </div>
        <div class="field full">
          <label for="coShop">${t('shop_name')}</label>
          <input class="input" id="coShop" name="shop" autocomplete="organization" value="${esc(saved.shop || '')}" />
        </div>
        <div class="field full">
          <label for="coAddress">${t('address')} *</label>
          <textarea class="textarea" id="coAddress" name="address" rows="2" required>${esc(saved.address || '')}</textarea>
        </div>
        <div class="field full">
          <label for="coNotes">${t('notes')}</label>
          <textarea class="textarea" id="coNotes" name="notes" rows="2" style="min-height:64px" placeholder="${esc(t('notes_ph'))}"></textarea>
        </div>
        <div class="full surface" style="padding:12px;display:grid;gap:7px">
          <div class="between" style="font-size:12.5px"><span class="muted">${count} ${t('items')} · ${t('subtotal')}</span><b class="num">${money(subtotal, state.settings.currency)}</b></div>
          <div class="between" style="font-size:12.5px"><span class="muted">${t('promo')} (${Number(state.settings.promo_percent || 0)}%)</span><b class="num" style="color:#6ee7a0">-${money(discount, state.settings.currency)}</b></div>
          <div class="between" style="font-size:12.5px"><span class="muted">${t('delivery')}${delivery === 0 ? ` (${t('free')})` : ''}</span><b class="num">${delivery === 0 ? '0.00' : money(delivery, state.settings.currency)}</b></div>
          <div class="divider"></div>
          <div class="between"><b>${t('total')}</b><b class="num" style="font-size:17px">${money(total, state.settings.currency)}</b></div>
        </div>
        <div class="full" id="coError" class="error"></div>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:14px" id="coSubmit">
        ${icon('check')} ${t('confirm_order')}
      </button>
      <p class="muted" style="font-size:11px;text-align:center;margin-top:8px">${lang() === 'fr' ? 'Prix calculés par le serveur. Stock vérifié à la confirmation.' : 'الأثمان والمخزون كيتأكدو فالسيرفر قبل تسجيل الطلبية.'}</p>
    </form>`);

  const form = ov.querySelector('#checkoutForm');
  const errorBox = ov.querySelector('#coError');

  const setError = (field, message) => {
    const input = form.querySelector(`[name="${field}"]`);
    input?.classList.add('invalid');
    errorBox.textContent = message;
    errorBox.style.color = 'var(--red)';
    errorBox.style.fontSize = '12px';
    input?.focus();
  };
  form.querySelectorAll('input, textarea').forEach((el) => el.addEventListener('input', () => {
    el.classList.remove('invalid');
    errorBox.textContent = '';
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.textContent = '';
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const phone = normalizePhone(data.get('phone'));
    const shop = String(data.get('shop') || '').trim();
    const address = String(data.get('address') || '').trim();
    const notes = String(data.get('notes') || '').trim();

    if (name.length < 2) return setError('name', t('required'));
    if (!isValidPhone(phone)) return setError('phone', t('phone_bad'));
    if (address.length < 5) return setError('address', t('address_bad'));

    write(CUSTOMER_KEY, { name, phone, shop, address });

    const btn = ov.querySelector('#coSubmit');
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> ${t('sending')}`;

    try {
      const payload = {
        customer_name: name,
        phone,
        shop_name: shop,
        address,
        notes,
        client_token: (crypto.randomUUID ? crypto.randomUUID() : `t-${Date.now()}-${Math.random().toString(36).slice(2)}`),
        items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
      };
      const res = await D.placeOrder(payload);
      D.saveMyOrder({ number: res.order_number, phone, total: res.total, at: new Date().toISOString() });
      state.cart = [];
      persistCart();
      closeOverlay();
      renderCart(); renderFloatCart();
      await D.loadCatalogue().then((c) => { state.products = c.products; });
      renderHome();
      showSuccess(res, { name, phone, shop, address, notes, lines, subtotal, discount, delivery, total });
      await refreshOrders();
    } catch (err) {
      errorBox.textContent = err.message || t('error');
      errorBox.style.color = 'var(--red)';
      errorBox.style.fontSize = '12.5px';
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} ${t('confirm_order')}`;
    }
  });
}

function showSuccess(res, info) {
  const summary = [
    `*${state.settings.store_name || 'stock'}*`,
    `${t('order_number')}: ${res.order_number}`,
    '',
    ...info.lines.map((l) => `• ${productName(l.product)} × ${l.qty} = ${l.lineTotal.toFixed(2)}`),
    '',
    `${t('subtotal')}: ${info.subtotal.toFixed(2)}`,
    `${t('promo')}: -${info.discount.toFixed(2)}`,
    `${t('delivery')}: ${info.delivery.toFixed(2)}`,
    `${t('total')}: ${Number(res.total).toFixed(2)} ${state.settings.currency || 'د.م.'}`,
    '',
    `${info.name}${info.shop ? ' — ' + info.shop : ''}`,
    `${info.phone}`,
    info.address,
  ].join('\n');

  const ov = openOverlay(`
    <div style="text-align:center;padding:10px 4px 0">
      <div style="width:76px;height:76px;margin:0 auto 14px;border-radius:26px;display:grid;place-items:center;background:var(--green-soft);color:var(--green);border:1px solid rgba(52,211,153,.3)">
        ${icon('check', 'ico-lg')}
      </div>
      <h2 style="font-size:19px">${t('order_ok')}</h2>
      <p class="muted" style="font-size:12.5px;margin-top:6px">${t('order_ok_sub')}</p>
      <div class="surface" style="margin:16px 0;padding:14px;display:grid;gap:6px">
        <div class="between"><span class="muted" style="font-size:12px">${t('order_number')}</span><b style="letter-spacing:.5px">${esc(res.order_number)}</b></div>
        <div class="between"><span class="muted" style="font-size:12px">${t('total')}</span><b class="num">${money(res.total, state.settings.currency)}</b></div>
      </div>
      <a class="btn btn-green btn-block" href="${waLink(state.settings.whatsapp, summary)}" target="_blank" rel="noopener">${icon('whatsapp')} ${t('whatsapp')}</a>
      <div class="row" style="gap:8px;margin-top:8px">
        <button class="btn btn-ghost" style="flex:1" data-track>${icon('truck')} ${t('track')}</button>
        <button class="btn btn-primary" style="flex:1" data-done>${t('back_home')}</button>
      </div>
    </div>`, {
    onClose: () => { setTab('home'); },
  });
  ov.querySelector('[data-done]').addEventListener('click', () => { closeOverlay(); setTab('home'); });
  ov.querySelector('[data-track]').addEventListener('click', async () => {
    closeOverlay();
    setTab('orders');
    const found = state.orders.find((o) => o.order_number === res.order_number);
    if (found) openTrackSheet(found);
  });
}

/* ── orders ─────────────────────────────────────────────────────────────── */
async function refreshOrders() {
  try {
    state.orders = await D.myOrders();
  } catch { state.orders = []; }
  renderOrders();
}

function orderCard(o) {
  const meta = statusMeta(o.status);
  const items = o.items || [];
  return `
    <article class="order-card" data-order="${esc(o.order_number)}">
      <div class="order-top">
        <div>
          <div class="ref num">${esc(o.order_number)}</div>
          <div class="date">${fmtDate(o.created_at, true)}</div>
        </div>
        <span class="badge ${meta.cls}">${esc(statusLabel(o.status))}</span>
      </div>
      <div class="order-items">
        ${items.slice(0, 4).map((i) => `<span>${esc(i.name_ar)} × ${Number(i.qty)}</span>`).join('')}
        ${items.length > 4 ? `<span>+${items.length - 4}</span>` : ''}
      </div>
      <div class="order-foot">
        <b class="num">${money(o.total, state.settings.currency)}</b>
        <div class="order-actions">
          <button class="btn btn-sm btn-ghost" data-track-order="${esc(o.order_number)}">${icon('truck', 'ico-sm')} ${t('track')}</button>
          <button class="btn btn-sm btn-ghost" data-reorder="${esc(o.order_number)}">${icon('refresh', 'ico-sm')} ${t('order_again')}</button>
        </div>
      </div>
    </article>`;
}

function renderOrders() {
  const list = state.orders;
  $('#ordersList').innerHTML = list.length
    ? list.map(orderCard).join('')
    : emptyState('orders', t('no_orders'), t('no_orders_sub'),
      `<button class="btn btn-primary" data-goto="home">${icon('shop')} ${t('continue_shopping')}</button>`);
  bindGoto();
  $$('[data-track-order]').forEach((b) => b.addEventListener('click', () => {
    const o = state.orders.find((x) => x.order_number === b.dataset.trackOrder);
    if (o) openTrackSheet(o);
  }));
  $$('[data-reorder]').forEach((b) => b.addEventListener('click', () => reorder(b.dataset.reorder)));
}

async function reorder(number) {
  const o = state.orders.find((x) => x.order_number === number);
  if (!o) return;
  let added = 0; let skipped = 0;
  for (const item of o.items || []) {
    const product = state.products.find((p) => p.id === item.product_id) ||
      state.products.find((p) => p.name_ar === item.name_ar);
    if (!product || product.stock_qty <= 0) { skipped++; continue; }
    const line = state.cart.find((c) => c.id === product.id);
    const qty = Math.min(Number(item.qty) || 1, product.stock_qty);
    if (line) line.qty = Math.min(line.qty + qty, product.stock_qty);
    else state.cart.push({ id: product.id, qty });
    added++;
  }
  persistCart(); renderCart(); renderHome(); renderFloatCart();
  if (added) {
    toast(lang() === 'fr' ? `${added} produit(s) ajouté(s) au panier` : `${added} منتج تزاد للسلة`, 'ok');
    setTab('cart');
  }
  if (skipped) toast(lang() === 'fr' ? `${skipped} produit(s) indisponible(s)` : `${skipped} منتج ما بقاش متوفر`, 'err');
}

function trackSteps(status) {
  const steps = ['new', 'confirming', 'preparing', 'ready', 'delivered'];
  const idx = status === 'cancelled' ? -1 : steps.indexOf(status);
  return steps.map((s, i) => {
    const meta = statusMeta(s);
    const done = idx >= 0 && i < idx;
    const current = idx >= 0 && i === idx;
    return `<div class="track-step ${done ? 'done' : ''} ${current ? 'current' : ''}">
      <div><div class="dot">${done ? icon('check', 'ico-sm') : i + 1}</div>${i < steps.length - 1 ? '<div class="bar"></div>' : ''}</div>
      <div class="txt"><b>${esc(t(meta.key))}</b><span>${current ? (lang() === 'fr' ? 'Étape actuelle' : 'المرحلة الحالية') : ''}</span></div>
    </div>`;
  }).join('');
}

function openTrackSheet(o) {
  const ov = openOverlay(`
    <div class="sheet-head">
      <h3>${t('track_title')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button>
    </div>
    <div class="surface" style="padding:14px;margin-bottom:12px">
      <div class="between"><div><div style="font-weight:700" class="num">${esc(o.order_number)}</div>
        <div class="muted" style="font-size:11px">${fmtDate(o.created_at, true)}</div></div>
        <span class="badge ${statusMeta(o.status).cls}">${esc(statusLabel(o.status))}</span></div>
    </div>
    ${o.status === 'cancelled'
      ? `<div class="min-warn" style="margin-bottom:12px">${icon('alert', 'ico-sm')}<span>${t('status_cancelled')}</span></div>`
      : `<div class="track">${trackSteps(o.status)}</div>`}
    ${o.address ? `<div class="pd-meta" style="margin-bottom:12px"><div><span>${t('address')}</span><b style="font-weight:500;font-size:12px">${esc(o.address)}</b></div>
      <div><span>${t('total')}</span><b class="num">${money(o.total, state.settings.currency)}</b></div></div>` : ''}
    <div class="divider"></div>
    <div style="display:grid;gap:6px;padding:8px 0">
      ${(o.items || []).map((i) => `<div class="between" style="font-size:12.5px"><span>${esc(i.name_ar)} × ${Number(i.qty)}</span><b class="num">${money(i.line_total, state.settings.currency)}</b></div>`).join('')}
    </div>
    <div class="row" style="gap:8px;margin-top:8px">
      <button class="btn btn-ghost" style="flex:1" data-inv>${icon('printer')} ${t('invoice')}</button>
      <a class="btn btn-green" style="flex:1" href="${waLink(state.settings.whatsapp, `${t('order_number')}: ${o.order_number} — ${t('track')}`)}" target="_blank" rel="noopener">${icon('whatsapp')} ${t('whatsapp')}</a>
    </div>`);

  ov.querySelector('[data-inv]')?.addEventListener('click', () => {
    openInvoice({ ...o, invoice_number: String(o.order_number).replace('ORD', 'INV'), paid: o.payment_status === 'paid' ? o.total : 0 }, state.settings);
  });
}

/* ── shop / favorites ───────────────────────────────────────────────────── */
function renderShop() {
  const s = state.settings;
  const isFr = lang() === 'fr';
  $('#shopBody').innerHTML = `
    <div class="shop-hero">
      <img src="${esc(s.logo_url || '/assets/logo.svg')}" alt="${esc(s.store_name || 'stock')}" />
      <div>
        <h2>${esc(s.store_name || 'stock')}</h2>
        <p>${esc(s.address || '')}</p>
      </div>
    </div>

    <div class="menu">
      <button data-act="orders">${icon('orders')}<span>${t('orders')}</span><span class="val">${state.orders.length}</span>${icon('chevronLeft', 'chev')}</button>
      <button data-act="favs">${icon('heart')}<span>${t('favorites')}</span><span class="val">${state.favs.length}</span>${icon('chevronLeft', 'chev')}</button>
      <button data-act="lang">${icon('settings')}<span>${t('lang')}</span><span class="val">${isFr ? 'Français' : 'العربية'}</span>${icon('chevronLeft', 'chev')}</button>
      <button data-act="install">${icon('download')}<span>${t('install_app')}</span>${icon('chevronLeft', 'chev')}</button>
      <a href="tel:${esc((s.phone || '').replace(/\s/g, ''))}">${icon('phone')}<span>${t('call')} ${esc(s.phone || '')}</span>${icon('chevronLeft', 'chev')}</a>
      <a href="${waLink(s.whatsapp, isFr ? 'Bonjour, je souhaite commander.' : 'السلام، بغيت نسول على طلبية')} " target="_blank" rel="noopener">${icon('whatsapp')}<span>WhatsApp</span>${icon('chevronLeft', 'chev')}</a>
      <a href="/admin.html">${icon('lock')}<span>${isFr ? 'Espace administration' : 'لوحة التحكم'}</span>${icon('chevronLeft', 'chev')}</a>
    </div>

    <div class="store-info">
      <div class="line"><span>${t('min_order')}</span><b class="num">${money(s.min_order, s.currency)}</b></div>
      <div class="line"><span>${t('delivery_fee')}</span><b class="num">${money(s.delivery_fee, s.currency)}</b></div>
      <div class="line"><span>${isFr ? 'Livraison offerte' : 'توصيل مجاني'}</span><b class="num">${money(s.free_delivery_from, s.currency)}+</b></div>
      <div class="line"><span>${t('promo')}</span><b>${Number(s.promo_percent || 0)}%</b></div>
      <div class="line"><span>${t('phone')}</span><b dir="ltr">${esc(s.phone || '—')}</b></div>
      <div class="line"><span>${t('email') || 'Email'}</span><b>${esc(s.email || '—')}</b></div>
      <div class="divider"></div>
      <p class="muted" style="font-size:12px;line-height:1.7">${esc(s.business_info || '')}</p>
    </div>
    <p class="muted" style="text-align:center;font-size:10.5px;padding:18px 16px 0">${esc(s.store_name || 'stock')} · ${new Date().getFullYear()}</p>
  `;

  $$('#shopBody [data-act]').forEach((btn) => btn.addEventListener('click', () => {
    const act = btn.dataset.act;
    if (act === 'orders') setTab('orders');
    if (act === 'favs') openFavorites();
    if (act === 'lang') {
      setLang(lang() === 'fr' ? 'ar' : 'fr');
      location.reload();
    }
    if (act === 'install') installApp();
  }));
}

function openFavorites() {
  const list = state.products.filter((p) => state.favs.includes(p.id));
  const ov = openOverlay(`
    <div class="sheet-head"><h3>${t('favorites')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${list.length ? list.map(productCard).join('') : emptyState('heart', t('favorites_empty'), t('tap_heart'))}
    </div>`, { onClose: () => renderHome() });
  // The sheet grid uses the same card markup; rebind add/fav/stepper clicks through delegation on document.
}

/* ── navigation ─────────────────────────────────────────────────────────── */
function setTab(tab) {
  state.tab = tab;
  ['home', 'offers', 'cart', 'orders', 'shop', 'product'].forEach((name) => {
    const view = $(`#view-${name}`);
    if (view) view.classList.toggle('hidden', name !== tab);
  });
  $$('.nav-item, .nav-link').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'offers') renderOffers();
  if (tab === 'cart') renderCart();
  if (tab === 'orders') refreshOrders();
  if (tab === 'shop') renderShop();
  if (tab === 'home') renderHome();
  renderFloatCart();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bindGoto() {
  $$('[data-goto]').forEach((b) => {
    b.onclick = () => { closeOverlay(); setTab(b.dataset.goto); };
  });
}

/* ── search, voice, barcode ─────────────────────────────────────────────── */
function bindEvents() {
  $$('.nav-item, .nav-link').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  $('#cartBtn').addEventListener('click', () => setTab('cart'));
  $('#floatCart').addEventListener('click', () => setTab('cart'));
  $('#langBtn').addEventListener('click', () => { setLang(lang() === 'fr' ? 'ar' : 'fr'); location.reload(); });
  $('#clearCat').addEventListener('click', () => { state.cat = 'all'; renderCategories(); renderHome(); });
  $('#clearCartBtn').addEventListener('click', async () => {
    if (!state.cart.length) return;
    if (await confirmDialog({ title: lang() === 'fr' ? 'Vider le panier ?' : 'تفريغ السلة؟', message: lang() === 'fr' ? 'Tous les produits seront retirés.' : 'غادي يتحيدو كل المنتجات من السلة.', confirmText: lang() === 'fr' ? 'Vider' : 'فرغ', danger: true })) {
      state.cart = []; persistCart(); renderCart(); renderHome(); renderFloatCart();
    }
  });
  $('#refreshOrders').addEventListener('click', async () => { await refreshOrders(); toast(lang() === 'fr' ? 'Actualisé' : 'تحدّث', 'ok'); });

  const input = $('#searchInput');
  const onSearch = debounce(() => {
    state.q = input.value;
    $('#clearSearch').classList.toggle('hidden', !input.value);
    renderHome();
  }, 240);
  input.addEventListener('input', onSearch);
  $('#clearSearch').addEventListener('click', () => {
    input.value = ''; state.q = ''; $('#clearSearch').classList.add('hidden'); renderHome(); input.focus();
  });

  // voice search
  $('#voiceBtn').addEventListener('click', () => {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) { toast(lang() === 'fr' ? 'La recherche vocale n’est pas disponible sur ce navigateur' : 'البحث بالصوت ما متوفرش فهاد المتصفح', 'err'); return; }
    const rec = new Rec();
    rec.lang = lang() === 'fr' ? 'fr-FR' : 'ar-MA';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    const btn = $('#voiceBtn');
    btn.classList.add('live');
    toast(lang() === 'fr' ? 'Parlez maintenant…' : 'هضر دابا…', 'info', 1600);
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      input.value = text;
      state.q = text;
      $('#clearSearch').classList.remove('hidden');
      renderHome();
      toast(`${lang() === 'fr' ? 'Recherche' : 'بحث'}: ${text}`, 'ok');
    };
    rec.onerror = () => toast(lang() === 'fr' ? 'Je n’ai pas entendu, réessayez' : 'ما سمعتش مزيان، عاود', 'err');
    rec.onend = () => btn.classList.remove('live');
    rec.start();
  });

  $('#scanBtn').addEventListener('click', openScanner);
  $('#trackForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = $('#trackNumber').value.trim();
    const phone = $('#trackPhone').value.trim();
    if (!num) { toast(lang() === 'fr' ? 'Entrez le numéro de commande' : 'أدخل رقم الطلبية', 'err'); return; }
    if (!isValidPhone(phone)) { toast(t('phone_bad'), 'err'); return; }
    try {
      const o = await D.trackOrder(num, phone);
      openTrackSheet(o);
    } catch (err) { toast(err.message || t('error'), 'err'); }
  });

  // one delegated handler for cards, steppers and favourites (works inside sheets too)
  document.addEventListener('click', (e) => {
    const goto = e.target.closest('[data-goto]');
    if (goto && !goto.onclick) {
      e.preventDefault();
      if (document.querySelector('.overlay')) closeOverlay();
      setTab(goto.dataset.goto);
      return;
    }
    const favBtn = e.target.closest('[data-fav]');
    if (favBtn) {
      e.stopPropagation();
      toggleFav(favBtn.dataset.fav);
      return;
    }
    const qBtn = e.target.closest('[data-q]');
    if (qBtn) {
      e.stopPropagation();
      const id = qBtn.dataset.id;
      const next = Math.max(1, (state.qty[id] || 1) + Number(qBtn.dataset.q));
      state.qty[id] = next;
      const inputEl = document.querySelector(`[data-qty="${CSS.escape(id)}"]`);
      if (inputEl) inputEl.value = next;
      return;
    }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      e.stopPropagation();
      addToCart(addBtn.dataset.add, state.qty[addBtn.dataset.add] || 1);
      toast(`${t('added')}`, 'ok', 1400);
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) {
      if (document.querySelector('.overlay')) closeOverlay();
      openProductPage(open.dataset.open);
      setTab('product');
      return;
    }
    const closer = e.target.closest('[data-close]');
    if (closer) { closeOverlay(); }
  });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-qty]');
    if (el) {
      const id = el.dataset.qty;
      const product = state.products.find((p) => p.id === id);
      const v = Math.max(1, Math.min(Number(el.value) || 1, product?.stock_qty || 999));
      el.value = v;
      state.qty[id] = v;
    }
  });

  // image fallback
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && !img.dataset.fallback) {
      img.dataset.fallback = '1';
      img.src = '/assets/logo.svg';
    }
  }, true);

  // hash deep links (manifest shortcuts, #cart, #orders…)
  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (['home', 'offers', 'cart', 'orders', 'shop'].includes(h)) setTab(h);
  });

  // install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstall = e;
  });
  window.addEventListener('appinstalled', () => toast(lang() === 'fr' ? 'Application installée' : 'التطبيق تثبت', 'ok'));

  // subtle scroll shadow
  window.addEventListener('scroll', () => {
    $('.topbar').style.boxShadow = window.scrollY > 6 ? '0 8px 24px rgba(30,50,36,.08)' : 'none';
  }, { passive: true });
}

function toggleFav(id) {
  if (state.favs.includes(id)) { state.favs = state.favs.filter((x) => x !== id); toast(t('removed'), 'info', 1400); }
  else { state.favs.push(id); toast(t('saved'), 'ok', 1400); }
  write(FAV_KEY, state.favs);
  $$(`[data-fav="${CSS.escape(id)}"]`).forEach((b) => {
    b.classList.toggle('on', state.favs.includes(id));
    b.setAttribute('aria-pressed', String(state.favs.includes(id)));
  });
  renderShop();
  renderFilters();
}

async function installApp() {
  if (state.deferredInstall) {
    state.deferredInstall.prompt();
    const { outcome } = await state.deferredInstall.userChoice;
    if (outcome === 'accepted') state.deferredInstall = null;
    return;
  }
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  openOverlay(`
    <div class="sheet-head"><h3>${t('install_app')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button></div>
    <div class="pd-desc" style="line-height:1.9">
      ${isIos
        ? 'فـ iPhone / iPad: دوس على زر المشاركة (Share) فـ Safari، من بعد «Add to Home Screen».'
        : 'فـ Chrome / Android: من القائمة ⋮ اختار «Install app» أو «إضافة إلى الشاشة الرئيسية».<br>إلا ما بانتش، تأكد أنك كتستعمل HTTPS أو localhost.'}
    </div>
    <button class="btn btn-primary btn-block" data-close style="margin-top:14px">${t('close')}</button>`);
}

/* ── barcode / QR camera scanner ────────────────────────────────────────── */
async function openScanner() {
  if (!navigator.mediaDevices?.getUserMedia) {
    openManualBarcode(t('camera_missing'));
    return;
  }
  const ov = openOverlay(`
    <div class="sheet-head"><h3>${t('scan')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button></div>
    <div class="scan-stage">
      <video id="scanVideo" playsinline muted></video>
      <div class="scan-frame" aria-hidden="true"></div>
    </div>
    <p class="scan-status" id="scanStatus" role="status" aria-live="polite">${esc(t('scan_starting'))}</p>
    <div class="scan-actions">
      <button class="btn btn-primary btn-block" type="button" id="scanRetry" hidden>${icon('refresh')} ${esc(t('scan_again'))}</button>
      <button class="btn btn-ghost btn-block" type="button" id="manualBarcode">${icon('barcode')} ${esc(t('manual_entry'))}</button>
    </div>`, {
    onClose: () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((tr) => tr.stop()); },
  });

  let stream = null; let stopped = false; let timer = null; let controls = null;
  const video = ov.querySelector('#scanVideo');
  const status = ov.querySelector('#scanStatus');
  const retryBtn = ov.querySelector('#scanRetry');

  const stopScan = () => {
    stopped = true;
    clearTimeout(timer);
    try { controls?.stop(); } catch { /* ignore */ }
    stream?.getTracks().forEach((tr) => tr.stop());
  };
  const fail = (msg) => {
    if (stopped) return;
    stopScan();
    status.textContent = msg;
    status.classList.add('err');
    retryBtn.hidden = false;
  };
  const onCode = (raw) => {
    const code = String(raw || '').trim();
    if (stopped || !code) return;
    stopScan();
    closeOverlay();
    handleBarcode(code);
  };
  retryBtn.addEventListener('click', () => { stopScan(); closeOverlay(); setTimeout(openScanner, 60); });
  ov.querySelector('#manualBarcode').addEventListener('click', () => { stopScan(); closeOverlay(); openManualBarcode(); });

  // 1) open the rear camera
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    video.srcObject = stream;
    await video.play();
  } catch (err) {
    const denied = ['NotAllowedError', 'SecurityError', 'NotFoundError', 'NotReadableError'].includes(err?.name);
    fail(denied ? t('scan_cam_denied') : t('camera_missing'));
    return;
  }

  // 2) decode: native BarcodeDetector when present, else ZXing loaded on demand
  let detector = null;
  if ('BarcodeDetector' in window) {
    try {
      const wanted = ['ean_13', 'ean_8', 'code_128', 'upc_a', 'upc_e', 'code_39', 'qr_code'];
      const supported = await window.BarcodeDetector.getSupportedFormats?.();
      const formats = wanted.filter((f) => !supported || supported.includes(f));
      detector = new window.BarcodeDetector(formats.length ? { formats } : undefined);
    } catch { detector = null; }
  }
  if (detector) {
    status.textContent = t('scan_hint');
    const tick = async () => {
      if (stopped) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) { onCode(codes[0].rawValue); return; }
      } catch { /* frame not ready */ }
      timer = setTimeout(tick, 300);
    };
    tick();
    return;
  }
  try {
    status.textContent = t('scan_loading');
    const { BrowserMultiFormatReader } = await import('https://esm.sh/@zxing/browser@0.1.5');
    if (stopped) return;
    const reader = new BrowserMultiFormatReader();
    controls = await reader.decodeFromVideoElement(video, (result) => { if (result) onCode(result.getText()); });
    if (stopped) { try { controls?.stop(); } catch { /* ignore */ } return; }
    status.textContent = t('scan_hint');
  } catch {
    fail(t('scan_failed'));
  }
}

function openManualBarcode(message = '', prefill = '') {
  const hasCam = !!navigator.mediaDevices?.getUserMedia;
  const ov = openOverlay(`
    <div class="sheet-head"><h3>${t('scan')}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button></div>
    ${message ? `<p class="scan-msg">${icon('info', 'ico-sm')} ${esc(message)}</p>` : ''}
    <form id="bcForm" style="display:grid;gap:10px">
      <div class="field"><label for="bcInput">${t('barcode')} / QR</label>
        <input class="input" id="bcInput" inputmode="text" autocomplete="off" placeholder="6111242100017" value="${esc(prefill)}" required /></div>
      <button class="btn btn-primary btn-block" type="submit">${icon('search')} ${esc(t('search'))}</button>
      ${hasCam ? `<button class="btn btn-ghost btn-block" type="button" id="bcCamera">${icon('camera')} ${esc(t('use_camera'))}</button>` : ''}
    </form>`);
  ov.querySelector('#bcCamera')?.addEventListener('click', () => { closeOverlay(); setTimeout(openScanner, 60); });
  ov.querySelector('#bcForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = ov.querySelector('#bcInput').value.trim();
    closeOverlay();
    handleBarcode(code);
  });
}

function handleBarcode(raw) {
  let code = String(raw || '').trim();
  if (!code) return;
  // a QR code can hold a link that carries the code, e.g. https://…/?barcode=6111242100017
  try {
    if (/^https?:\/\//i.test(code)) {
      const u = new URL(code);
      code = u.searchParams.get('barcode') || u.searchParams.get('code') || u.pathname.split('/').filter(Boolean).pop() || code;
    }
  } catch { /* keep the raw value */ }
  const needle = code.toLowerCase();
  const product = state.products.find((p) =>
    String(p.barcode || '') === code || String(p.sku || '').toLowerCase() === needle || String(p.id).toLowerCase() === needle);
  if (product) {
    toast(`${productName(product)}`, 'ok');
    openProductSheet(product.id);
    return;
  }
  state.q = code;
  $('#searchInput').value = code;
  $('#clearSearch').classList.remove('hidden');
  setTab('home');
  renderHome();
  toast(lang() === 'fr' ? `Aucun produit pour ${code}` : `ما لقيناش منتج بالرمز ${code}`, 'err');
}

/* ── realtime ───────────────────────────────────────────────────────────── */
function startRealtime() {
  D.subscribeOrders(async (payload) => {
    // refresh the customer's own orders when anything changes
    await refreshOrders();
    if (payload?.type === 'status') {
      const mine = state.orders.find((o) => o.order_number === payload.order.order_number);
      if (mine) toast(`${payload.order.order_number}: ${statusLabel(payload.order.status)}`, 'info');
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  }
}

boot();
