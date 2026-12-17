/* ============================================================================
   Data layer.
   Two backends behind one API:
     • supabase — real project, anon key only, all totals computed by RPC
     • demo     — localStorage, used when config.js has no credentials
   ========================================================================== */
import { CATEGORIES as DCATS, BRANDS as DBRANDS, PRODUCTS as DPRODUCTS, SETTINGS as DSETTINGS, PHOTO as DPHOTO, seedOrders } from './demo.js';
import { normalizePhone, isValidPhone } from './ui.js';

const CFG = window.STOCK_CONFIG || {};
const SB_URL = (CFG.SUPABASE_URL || '').trim();
const SB_KEY = (CFG.SUPABASE_ANON_KEY || '').trim();
const DEMO_KEY = 'stock.demo.v2';
const MINE_KEY = 'stock.myorders.v1';
const AUTH_KEY = 'stock.demo.admin.v1';

export const DEMO_MODE = !(SB_URL && SB_KEY);

let sb = null;
let sbInit = null;
const cache = { settings: null, categories: [], brands: [], products: [] };

/* Create the Supabase client once, before any auth or data call. */
async function ensureClient() {
  if (DEMO_MODE) return null;
  if (sb) return sb;
  if (!sbInit) {
    sbInit = import('https://esm.sh/@supabase/supabase-js@2.45.4').then(({ createClient }) => {
      sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
      return sb;
    });
  }
  return sbInit;
}

/* ── local helpers ──────────────────────────────────────────────────────── */
function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}

function demoState() {
  let s = readJson(DEMO_KEY, null);
  if (!s || !Array.isArray(s.products) || !s.products.length) {
    s = {
      settings: structuredClone(DSETTINGS),
      categories: structuredClone(DCATS),
      brands: structuredClone(DBRANDS),
      products: structuredClone(DPRODUCTS),
      orders: seedOrders(),
      seq: 1100,
      ver: 4,
    };
    saveDemo(s);
  } else {
    // older demo data: swap placeholder art for real product photos and refresh seed fields
    let changed = false;
    if ((s.ver || 1) < 3) {
      if (!s.settings) s.settings = structuredClone(DSETTINGS);
      if (!s.settings.whatsapp || s.settings.whatsapp === '212612345678') { s.settings.whatsapp = DSETTINGS.whatsapp; changed = true; }
      if (s.settings.email === 'contact@novixa.ma') { s.settings.email = DSETTINGS.email; changed = true; }
      const legacy = new Set([
        '/assets/products/energy-can.jpg', '/assets/products/cola-pack.jpg', '/assets/products/orange-soda.jpg',
        '/assets/products/lemon-soda.jpg', '/assets/products/amber-soda.jpg', '/assets/products/water-6pack.jpg',
        '/assets/products/sugar-5kg.jpg', '/assets/products/coffee.jpg', '/assets/products/butter-biscuits.jpg',
        '/assets/products/chocolate-cookies.jpg', '/assets/products/rice.jpg', '/assets/products/pasta.jpg',
        '/assets/products/tomato-paste.jpg', '/assets/products/bleach.jpg', '/assets/products/detergent.jpg',
        '/assets/products/dish-soap.jpg', '/assets/products/olive-oil.jpg', '/assets/products/milk.jpg',
        '/assets/products/yoghurt.jpg', '/assets/products/butter.jpg', '/assets/products/green-tea.jpg',
      ]);
      for (const c of s.categories || []) {
        if (!c.image_url || String(c.image_url).startsWith('/assets/categories/') && String(c.image_url).endsWith('.svg')) {
          c.image_url = `/assets/categories/${c.slug}.jpg`;
          changed = true;
        }
      }
      for (const p of s.products) {
        const old = String(p.image_url || '');
        const isLegacy = !old || legacy.has(old) || old.startsWith('/assets/categories/') || old === '/assets/logo.svg';
        if (!isLegacy || !DPHOTO[p.id]) continue;
        p.image_url = DPHOTO[p.id];
        changed = true;
        const seed = DPRODUCTS.find((d) => d.id === p.id);
        if (seed && ['p21', 'p32', 'p34', 'p5'].includes(p.id)) {
          p.name_ar = seed.name_ar; p.name_fr = seed.name_fr; p.sku = seed.sku;
          p.brand_id = seed.brand_id; p.description_ar = seed.description_ar;
          p.pack_qty = seed.pack_qty; p.pack_price = seed.pack_price;
          p.retail_unit_price = seed.retail_unit_price; p.stock_qty = seed.stock_qty;
        }
      }
      s.ver = 3;
      changed = true;
    }
    // v4: real web photos + extra branded products (demo only)
    if ((s.ver || 1) < 4) {
      for (const p of s.products) {
        const old = String(p.image_url || '');
        if (!DPHOTO[p.id]) continue;
        const localAsset = !old || old.startsWith('/assets/products/') || old.startsWith('/assets/categories/') || old === '/assets/logo.svg';
        if (localAsset && p.image_url !== DPHOTO[p.id]) { p.image_url = DPHOTO[p.id]; changed = true; }
        const seed = DPRODUCTS.find((d) => d.id === p.id);
        if (seed && localAsset && ['p5', 'p12', 'p19', 'p21', 'p29', 'p30', 'p32', 'p34', 'p36'].includes(p.id)) {
          p.name_ar = seed.name_ar; p.name_fr = seed.name_fr; p.sku = seed.sku;
          p.brand_id = seed.brand_id; p.description_ar = seed.description_ar;
          p.pack_qty = seed.pack_qty; p.pack_price = seed.pack_price;
          p.retail_unit_price = seed.retail_unit_price; p.stock_qty = seed.stock_qty;
          changed = true;
        }
      }
      s.ver = 4;
      changed = true;
    }
    // keep the demo brand list in sync with the seed (new brands, renamed brands)
    if (!Array.isArray(s.brands)) s.brands = [];
    for (const b of DBRANDS) {
      const cur = s.brands.find((x) => x.id === b.id);
      if (!cur) { s.brands.push({ ...b }); changed = true; }
      else if (cur.name !== b.name) { cur.name = b.name; changed = true; }
    }
    if (changed) saveDemo(s);
  }
  return s;
}
const saveDemo = (s) => writeJson(DEMO_KEY, s);

export function resetDemo() {
  localStorage.removeItem(DEMO_KEY);
  localStorage.removeItem(MINE_KEY);
  return demoState();
}

const round2 = (n) => Math.round(n * 100) / 100;
const priceWithDiscount = (p) => round2(Number(p.pack_price) * (1 - Number(p.discount || 0) / 100));

/* ── init ───────────────────────────────────────────────────────────────── */
export async function init() {
  await ensureClient();
  return loadCatalogue();
}

export async function loadCatalogue() {
  if (DEMO_MODE) {
    const s = demoState();
    cache.settings = s.settings;
    cache.categories = s.categories.filter((c) => c.is_active !== false).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    cache.brands = s.brands;
    cache.products = s.products.filter((p) => p.is_active !== false);
    return cache;
  }

  await ensureClient();
  const [cats, brands, products, settings] = await Promise.all([
    sb.from('categories').select('*').eq('is_active', true).order('sort_order'),
    sb.from('brands').select('*').order('name'),
    sb.from('products').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(1000),
    sb.from('settings').select('*').eq('id', true).maybeSingle(),
  ]);
  const err = cats.error || brands.error || products.error || settings.error;
  if (err) throw new Error(err.message || 'تعذر تحميل البيانات');

  cache.settings = settings.data || structuredClone(DSETTINGS);
  cache.categories = cats.data || [];
  cache.brands = brands.data || [];
  cache.products = products.data || [];
  return cache;
}

export const data = () => cache;
export const getSettings = () => cache.settings || structuredClone(DSETTINGS);
export const getProducts = () => cache.products;
export const getCategories = () => cache.categories;
export const getBrands = () => cache.brands;

/* ── orders: customer ───────────────────────────────────────────────────── */
function demoPlaceOrder(payload) {
  const s = demoState();
  const settings = s.settings;
  const name = (payload.customer_name || '').trim();
  const phone = normalizePhone(payload.phone);
  const address = (payload.address || '').trim();
  if (name.length < 2) throw new Error('المرجو إدخال الاسم الكامل');
  if (!isValidPhone(phone)) throw new Error('رقم الهاتف غير صحيح، مثال: 0612345678');
  if (address.length < 5) throw new Error('المرجو إدخال عنوان التوصيل');
  if (!payload.items?.length) throw new Error('السلة فارغة');

  if (payload.client_token) {
    const dup = s.orders.find((o) => o.client_token === payload.client_token);
    if (dup) return { order_number: dup.order_number, total: dup.total, status: dup.status, duplicate: true };
  }

  const lines = [];
  let subtotal = 0;
  for (const line of payload.items) {
    const product = s.products.find((p) => p.id === line.product_id && p.is_active !== false);
    if (!product) throw new Error('منتج غير متوفر أو تم حذفه');
    const qty = Math.max(1, Math.min(999, Number(line.qty) || 1));
    if (product.stock_qty < qty) throw new Error(`الكمية المتوفرة من «${product.name_ar}» هي ${product.stock_qty} فقط`);
    const unit = priceWithDiscount(product);
    lines.push({
      product_id: product.id, name_ar: product.name_ar, image_url: product.image_url,
      pack_qty: product.pack_qty, qty, pack_price: unit,
      unit_price: round2(unit / product.pack_qty), line_total: round2(unit * qty),
    });
    subtotal += unit * qty;
  }
  subtotal = round2(subtotal);
  if (subtotal < Number(settings.min_order)) {
    throw new Error(`الحد الأدنى للطلبية هو ${Number(settings.min_order).toFixed(2)} ${settings.currency}`);
  }
  const discount = round2(subtotal * (Number(settings.promo_percent) / 100));
  const delivery = subtotal >= Number(settings.free_delivery_from) ? 0 : Number(settings.delivery_fee);
  const total = round2(subtotal - discount + delivery);
  const seq = ++s.seq;
  const number = `ORD-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${seq}`;

  const order = {
    id: 'o' + seq, order_number: number, client_token: payload.client_token || null,
    customer_name: name, phone, shop_name: (payload.shop_name || '').trim(), address,
    notes: (payload.notes || '').trim(), subtotal, discount, delivery_fee: delivery, total,
    status: 'new', payment_status: 'unpaid',
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    items: lines, invoice_number: number.replace('ORD', 'INV'), paid: 0,
  };
  s.orders.unshift(order);
  for (const line of lines) {
    const p = s.products.find((x) => x.id === line.product_id);
    p.stock_qty -= line.qty;
  }
  saveDemo(s);
  window.dispatchEvent(new CustomEvent('stock:orders', { detail: { type: 'new', order } }));
  return { order_number: number, total, subtotal, discount, delivery_fee: delivery, status: 'new' };
}

export async function placeOrder(payload) {
  if (DEMO_MODE) return demoPlaceOrder(payload);
  const { data: res, error } = await sb.rpc('place_order', { p_payload: payload });
  if (error) throw new Error(error.message || 'تعذر تسجيل الطلبية');
  return res;
}

export function saveMyOrder(entry) {
  const list = readJson(MINE_KEY, []);
  if (!list.some((o) => o.number === entry.number)) list.unshift(entry);
  writeJson(MINE_KEY, list.slice(0, 50));
}
const myRefs = () => readJson(MINE_KEY, []);

export async function trackOrder(number, phone) {
  const clean = String(number || '').trim().toUpperCase();
  const ph = normalizePhone(phone);
  if (!clean) throw new Error('أدخل رقم الطلبية');

  if (DEMO_MODE) {
    const s = demoState();
    const o = s.orders.find((x) => x.order_number.toUpperCase() === clean && x.phone === ph);
    if (!o) throw new Error('لم نجد طلبية بهذا الرقم والهاتف');
    return {
      order_number: o.order_number, status: o.status, total: o.total, subtotal: o.subtotal,
      discount: o.discount, delivery_fee: o.delivery_fee, address: o.address,
      created_at: o.created_at, payment_status: o.payment_status, items: o.items,
      customer_name: o.customer_name, shop_name: o.shop_name, notes: o.notes,
    };
  }
  const { data: res, error } = await sb.rpc('track_order', { p_order_number: clean, p_phone: ph });
  if (error) throw new Error(error.message || 'لم نجد الطلبية');
  return res;
}

/** Orders this device placed (works with RLS: each one is fetched by its RPC). */
export async function myOrders() {
  const refs = myRefs();
  const out = await Promise.all(refs.map(async (ref) => {
    try { return await trackOrder(ref.number, ref.phone); } catch { return null; }
  }));
  return out.filter(Boolean).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/* ── admin: orders ──────────────────────────────────────────────────────── */
export async function listOrders() {
  if (DEMO_MODE) {
    const s = demoState();
    return [...s.orders].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  const { data: orders, error } = await sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return (orders || []).map((o) => ({
    ...o, items: (o.order_items || []).map((i) => ({ ...i, name_ar: i.name_ar })), invoice_number: null,
  }));
}

export async function getOrder(id) {
  const list = await listOrders();
  return list.find((o) => o.id === id) || null;
}

export async function setOrderStatus(id, status) {
  if (DEMO_MODE) {
    const s = demoState();
    const order = s.orders.find((o) => o.id === id);
    if (!order) throw new Error('طلبية غير موجودة');
    if (order.status !== status) {
      if (status === 'cancelled' && order.status !== 'cancelled') {
        order.items.forEach((i) => { const p = s.products.find((x) => x.id === i.product_id); if (p) p.stock_qty += i.qty; });
      } else if (order.status === 'cancelled' && status !== 'cancelled') {
        for (const i of order.items) {
          const p = s.products.find((x) => x.id === i.product_id);
          if (p && p.stock_qty < i.qty) throw new Error('لا يمكن إعادة تنشيط الطلبية: المخزون غير كاف');
        }
        order.items.forEach((i) => { const p = s.products.find((x) => x.id === i.product_id); if (p) p.stock_qty -= i.qty; });
      }
      order.status = status;
      order.updated_at = new Date().toISOString();
      saveDemo(s);
      window.dispatchEvent(new CustomEvent('stock:orders', { detail: { type: 'status', order } }));
    }
    return { status };
  }
  const { data: res, error } = await sb.rpc('set_order_status', { p_order_id: id, p_status: status });
  if (error) throw new Error(error.message);
  return res;
}

export async function setPaymentStatus(id, payment_status) {
  if (DEMO_MODE) {
    const s = demoState();
    const o = s.orders.find((x) => x.id === id);
    if (!o) throw new Error('طلبية غير موجودة');
    o.payment_status = payment_status;
    o.paid = payment_status === 'paid' ? o.total : payment_status === 'unpaid' ? 0 : o.paid;
    saveDemo(s);
    return { ok: true };
  }
  const { error } = await sb.from('orders').update({ payment_status }).eq('id', id);
  if (error) throw new Error(error.message);
  return { ok: true };
}

export function invoiceFor(order) {
  const total = Number(order.total) || 0;
  const paid = Number(order.paid ?? (order.payment_status === 'paid' ? total : 0));
  const number = order.invoice_number || String(order.order_number || '').replace('ORD', 'INV') || 'INV-000';
  return { number, total, paid, balance: round2(total - paid) };
}

/* ── admin: products ────────────────────────────────────────────────────── */
export async function saveProduct(product) {
  if (DEMO_MODE) {
    const s = demoState();
    const payload = { ...product };
    if (!payload.id) { payload.id = 'p' + Date.now().toString(36); payload.created_at = new Date().toISOString(); s.products.unshift(payload); }
    else {
      const idx = s.products.findIndex((p) => p.id === payload.id);
      if (idx === -1) s.products.unshift(payload); else s.products[idx] = { ...s.products[idx], ...payload };
    }
    saveDemo(s);
    await loadCatalogue();
    return payload;
  }
  const payload = { ...product };
  delete payload.unit_price;
  if (payload.id) {
    const { data: saved, error } = await sb.from('products').update(payload).eq('id', payload.id).select().single();
    if (error) throw new Error(error.message);
    await loadCatalogue();
    return saved;
  }
  delete payload.id;
  const { data: saved, error } = await sb.from('products').insert(payload).select().single();
  if (error) throw new Error(error.message);
  await loadCatalogue();
  return saved;
}

export async function deleteProduct(id) {
  if (DEMO_MODE) {
    const s = demoState();
    s.products = s.products.filter((p) => p.id !== id);
    saveDemo(s);
    await loadCatalogue();
    return true;
  }
  const { error } = await sb.from('products').delete().eq('id', id);
  if (error) throw new Error(error.message);
  await loadCatalogue();
  return true;
}

export async function duplicateProduct(id) {
  const p = getProducts().find((x) => x.id === id);
  if (!p) throw new Error('منتج غير موجود');
  const copy = { ...p, id: undefined, name_ar: p.name_ar + ' (نسخة)', sku: (p.sku || 'SKU') + '-COPY', barcode: '', created_at: undefined };
  delete copy.id; delete copy.created_at; delete copy.unit_price;
  return saveProduct(copy);
}

/* ── admin: settings ────────────────────────────────────────────────────── */
export async function updateSettings(patch) {
  if (DEMO_MODE) {
    const s = demoState();
    s.settings = { ...s.settings, ...patch };
    saveDemo(s);
    cache.settings = s.settings;
    return s.settings;
  }
  const { data: saved, error } = await sb.from('settings').update(patch).eq('id', true).select().single();
  if (error) throw new Error(error.message);
  cache.settings = saved;
  return saved;
}

/* ── admin: analytics ───────────────────────────────────────────────────── */
export async function getStats() {
  if (DEMO_MODE) {
    const s = demoState();
    const orders = s.orders;
    const live = orders.filter((o) => o.status !== 'cancelled');
    const today = new Date().toISOString().slice(0, 10);
    const month = new Date().toISOString().slice(0, 7);
    return {
      total_sales: round2(orders.filter((o) => o.status === 'delivered').reduce((a, o) => a + o.total, 0)),
      today_revenue: round2(live.filter((o) => o.created_at.slice(0, 10) === today).reduce((a, o) => a + o.total, 0)),
      month_revenue: round2(live.filter((o) => o.created_at.slice(0, 7) === month).reduce((a, o) => a + o.total, 0)),
      total_orders: orders.length,
      pending_orders: orders.filter((o) => ['new', 'confirming'].includes(o.status)).length,
      delivered_orders: orders.filter((o) => o.status === 'delivered').length,
      cancelled_orders: orders.filter((o) => o.status === 'cancelled').length,
      customers: new Set(orders.map((o) => o.phone)).size,
      avg_basket: round2(live.reduce((a, o) => a + o.total, 0) / (live.length || 1)),
      products: s.products.length,
      active_products: s.products.filter((p) => p.is_active !== false).length,
      low_stock: s.products.filter((p) => p.stock_qty <= p.min_stock).length,
    };
  }
  const { data: res, error } = await sb.rpc('get_dashboard_stats');
  if (error) throw new Error(error.message);
  return res;
}

export async function getCustomers() {
  if (DEMO_MODE) {
    const s = demoState();
    const map = new Map();
    for (const o of s.orders) {
      const row = map.get(o.phone) || {
        phone: o.phone, customer_name: o.customer_name, shop_name: o.shop_name, address: o.address,
        orders_count: 0, total_spent: 0, last_order: o.created_at, outstanding: 0,
      };
      row.orders_count += 1;
      if (o.status !== 'cancelled') row.total_spent += o.total;
      if (o.payment_status !== 'paid' && o.status !== 'cancelled') row.outstanding += o.total;
      if (new Date(o.created_at) > new Date(row.last_order)) {
        row.last_order = o.created_at; row.customer_name = o.customer_name; row.shop_name = o.shop_name; row.address = o.address;
      }
      map.set(o.phone, row);
    }
    return [...map.values()].map((r) => ({ ...r, total_spent: round2(r.total_spent), outstanding: round2(r.outstanding) }))
      .sort((a, b) => new Date(b.last_order) - new Date(a.last_order));
  }
  const { data: rows, error } = await sb.rpc('get_customers');
  if (error) throw new Error(error.message);
  return rows || [];
}

/** Best sellers and daily revenue series derived from orders. */
export function deriveInsights(orders, products) {
  const best = new Map();
  orders.filter((o) => o.status !== 'cancelled').forEach((o) => {
    (o.items || []).forEach((i) => {
      const row = best.get(i.name_ar) || { name: i.name_ar, qty: 0, revenue: 0 };
      row.qty += Number(i.qty) || 0;
      row.revenue += Number(i.line_total) || 0;
      best.set(i.name_ar, row);
    });
  });
  const bestSellers = [...best.values()].sort((a, b) => b.qty - a.qty).slice(0, 6);

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const dayOrders = orders.filter((o) => o.created_at.slice(0, 10) === key && o.status !== 'cancelled');
    days.push({ day: key.slice(5), revenue: round2(dayOrders.reduce((a, o) => a + o.total, 0)), orders: dayOrders.length });
  }

  const byShop = new Map();
  orders.forEach((o) => {
    if (o.status === 'cancelled') return;
    const key = o.shop_name || o.customer_name;
    byShop.set(key, (byShop.get(key) || 0) + o.total);
  });
  const bestCustomers = [...byShop.entries()].map(([name, total]) => ({ name, total: round2(total) }))
    .sort((a, b) => b.total - a.total).slice(0, 5);

  return { bestSellers, days, bestCustomers };
}

/* ── images ─────────────────────────────────────────────────────────────── */
export async function uploadImage(file) {
  if (!file) throw new Error('اختر صورة');
  if (file.size > 5 * 1024 * 1024) throw new Error('الصورة كبيرة جدا (الحد 5 ميغا)');
  if (DEMO_MODE) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      reader.readAsDataURL(file);
    });
  }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from('products').upload(path, file, { cacheControl: '3600', upsert: false });
  if (error) throw new Error(error.message);
  const { data: pub } = sb.storage.from('products').getPublicUrl(path);
  return pub.publicUrl;
}

/* ── auth (admin) ───────────────────────────────────────────────────────── */
export async function signIn(email, password) {
  if (DEMO_MODE) {
    const cfg = { email: CFG.DEMO_ADMIN_EMAIL || 'admin@stock.ma', password: CFG.DEMO_ADMIN_PASSWORD || 'admin123' };
    if (email.trim().toLowerCase() !== cfg.email.toLowerCase() || password !== cfg.password) {
      throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    }
    writeJson(AUTH_KEY, { email: cfg.email, role: 'admin', at: new Date().toISOString() });
    return { email: cfg.email, role: 'admin' };
  }
  await ensureClient();
  const { data: res, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
  const { data: profile } = await sb.from('profiles').select('role, full_name').eq('id', res.user.id).maybeSingle();
  if (!profile || !['admin', 'staff'].includes(profile.role)) {
    await sb.auth.signOut();
    throw new Error('هاد الحساب ما عندوش صلاحية الدخول للوحة التحكم');
  }
  return { email: res.user.email, role: profile.role, name: profile.full_name };
}

export async function signOut() {
  if (DEMO_MODE) { localStorage.removeItem(AUTH_KEY); return; }
  await sb.auth.signOut();
}

export async function session() {
  if (DEMO_MODE) return readJson(AUTH_KEY, null);
  await ensureClient();
  const { data: res } = await sb.auth.getSession();
  if (!res.session) return null;
  const { data: profile } = await sb.from('profiles').select('role, full_name').eq('id', res.session.user.id).maybeSingle();
  if (!profile || !['admin', 'staff'].includes(profile.role)) return null;
  return { email: res.session.user.email, role: profile.role, name: profile.full_name };
}

/* ── realtime ───────────────────────────────────────────────────────────── */
export function subscribeOrders(cb) {
  if (DEMO_MODE) {
    const handler = (e) => cb(e.detail);
    window.addEventListener('stock:orders', handler);
    return () => window.removeEventListener('stock:orders', handler);
  }
  const channel = sb.channel('stock-orders')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => cb(payload))
    .subscribe();
  return () => sb.removeChannel(channel);
}

export { sb };
