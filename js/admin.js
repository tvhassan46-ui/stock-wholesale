/* ============================================================================
   stock — administration dashboard
   ========================================================================== */
import { icon, hydrateIcons } from './icons.js';
import * as D from './data.js';
import { t } from './i18n.js';
import {
  $, $$, esc, money, fmtDate, toast, openOverlay, closeOverlay, confirmDialog, download,
  statusMeta, statusLabel, STATUSES, priceOf,
} from './ui.js';
import { openInvoice, printInvoice } from './invoice.js';

const A = {
  page: 'dashboard',
  me: null,
  products: [],
  orders: [],
  customers: [],
  settings: {},
  stats: {},
  filters: { productSearch: '', productCat: 'all', productStatus: 'all', page: 1, orderStatus: 'all', orderSearch: '', customerSearch: '', invoiceSearch: '', inventorySearch: '', inventoryCat: 'all', inventoryStatus: 'all' },
  expanded: new Set(),
  charts: [],
  notifications: 0,
};

const PAGE_META = {
  dashboard: ['لوحة القيادة', 'نظرة عامة على الأداء والمخزون'],
  products: ['المنتجات', 'إدارة المنتجات، الأثمان والمخزون'],
  orders: ['الطلبيات', 'تأكيد، تحضير وتوصيل الطلبيات'],
  customers: ['العملاء', 'الحوانت والمقاهي اللي كيطلبو'],
  invoices: ['الفواتير', 'الطباعة A4 والفواتير الحرارية 80mm'],
  inventory: ['المخزون', 'متابعة الكميات، النواقص وقيمة المخزون'],
  analytics: ['التحليلات والتقارير', 'أرقام حقيقية محسوبة من الطلبيات والمنتجات'],
  settings: ['الإعدادات', 'معلومات المتجر، التوصيل والبانرات'],
};

const cur = () => A.settings.currency || 'د.م.';
const fmt = (n) => money(n, cur());

/* ── boot ───────────────────────────────────────────────────────────────── */
async function boot() {
  hydrateIcons();
  if (D.DEMO_MODE) $('#demoHint').classList.remove('hidden');
  bindLogin();
  bindShell();
  const me = await D.session().catch(() => null);
  if (me) await enter(me);
}

function bindLogin() {
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim();
    const pass = $('#loginPassword').value;
    const err = $('#loginError');
    const btn = $('#loginBtn');
    err.textContent = '';
    if (!email || !pass) { err.textContent = 'المرجو إدخال البريد وكلمة المرور'; return; }
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> جاري الدخول…';
    try {
      const me = await D.signIn(email, pass);
      await enter(me);
    } catch (ex) {
      err.textContent = ex.message || 'تعذر الدخول';
      btn.disabled = false;
      btn.textContent = 'دخول';
    }
  });
}

async function enter(me) {
  A.me = me;
  $('#loginView').classList.add('hidden');
  $('#adminApp').classList.remove('hidden');
  $('#userEmail').textContent = me.email || 'admin';
  $('#userRole').textContent = me.role === 'admin' ? 'مدير' : 'موظف';
  $('#userAv').textContent = (me.email || 'A')[0].toUpperCase();

  const isAdmin = me.role === 'admin';
  $$('[data-admin-only]').forEach((el) => el.classList.toggle('hidden', !isAdmin));

  await loadAll();
  startRealtime();
  setPage('dashboard');
}

async function loadAll() {
  try {
    const cat = await D.loadCatalogue();
    A.products = cat.products;
    A.settings = cat.settings;
    $('#sbStore').textContent = (A.settings.store_name || 'stock').split(' ')[0];
  } catch (err) {
    toast(err.message || 'تعذر تحميل المنتجات', 'err');
  }
  try { A.orders = await D.listOrders(); } catch (err) { toast(err.message || 'تعذر تحميل الطلبيات', 'err'); }
  try { A.stats = await D.getStats(); } catch { A.stats = {}; }
  if (A.me?.role === 'admin') {
    try { A.customers = await D.getCustomers(); } catch { A.customers = []; }
  }
  updateBadges();
}

function updateBadges() {
  const pending = (A.stats.pending_orders ?? A.orders.filter((o) => ['new', 'confirming'].includes(o.status)).length);
  const pill = $('#sbOrdersPill');
  pill.textContent = pending;
  pill.classList.toggle('hidden', !pending);
  $('#notifBtn').setAttribute('aria-label', `تنبيهات (${pending})`);
}

function bindShell() {
  $$('[data-page]').forEach((btn) => btn.addEventListener('click', () => {
    setPage(btn.dataset.page);
    $('#sidebar').classList.remove('open');
    $('#sbBackdrop').classList.add('hidden');
  }));
  $('#menuBtn').addEventListener('click', () => {
    $('#sidebar').classList.add('open');
    $('#sbBackdrop').classList.remove('hidden');
  });
  $('#sbBackdrop').addEventListener('click', () => {
    $('#sidebar').classList.remove('open');
    $('#sbBackdrop').classList.add('hidden');
  });
  $('#logoutBtn').addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'خروج', message: 'بغيت تخرج من لوحة التحكم؟', confirmText: 'خرج' }))) return;
    await D.signOut();
    location.reload();
  });
  $('#notifBtn').addEventListener('click', () => {
    A.notifications = 0;
    setPage('orders');
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => {
    $('#menuBtn').style.display = e.matches ? 'none' : '';
  });
  if (window.matchMedia('(max-width: 1023px)').matches) $('#menuBtn').style.display = '';
}

function setPage(page) {
  if (!PAGE_META[page]) return;
  A.page = page;
  $$('#sidebar .sb-link').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $$('.admin-nav button').forEach((b) => b.classList.toggle('active', b.dataset.page === page));
  $('#pageTitle').textContent = PAGE_META[page][0];
  $('#pageSub').textContent = PAGE_META[page][1];
  $('#page').innerHTML = '<div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:220px;margin-top:14px"></div>';
  destroyCharts();
  const render = {
    dashboard: renderDashboard, products: renderProducts, orders: renderOrders,
    customers: renderCustomers, invoices: renderInvoices, settings: renderSettings,
    inventory: renderInventory, analytics: renderAnalytics,
  }[page];
  Promise.resolve(render()).catch((err) => {
    $('#page').innerHTML = `<div class="empty"><h3>وقع خطأ</h3><p>${esc(err.message || '')}</p></div>`;
  });
}

/* ── charts ─────────────────────────────────────────────────────────────── */
function destroyCharts() {
  A.charts.forEach((c) => { try { c.destroy(); } catch { /* ignore */ } });
  A.charts = [];
}

async function ensureChart() {
  if (window.Chart) return true;
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

function chartOptions(withY = true) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0f1b15', borderColor: '#2a4436', borderWidth: 1,
        titleFont: { family: CHART_FONT }, bodyFont: { family: CHART_FONT }, padding: 10,
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#7d8ca6', font: { family: CHART_FONT, size: 10 } } },
      y: { display: withY, grid: { color: 'rgba(42,68,54,.8)' }, ticks: { color: '#8ba295', font: { family: CHART_FONT, size: 10 } }, beginAtZero: true },
    },
  };
}

/* ── dashboard ──────────────────────────────────────────────────────────── */
async function renderDashboard() {
  const s = A.stats || {};
  const isAdmin = A.me?.role === 'admin';
  const { bestSellers, days, bestCustomers } = D.deriveInsights(A.orders, A.products);
  const low = A.products.filter((p) => p.stock_qty <= p.min_stock).sort((a, b) => a.stock_qty - b.stock_qty).slice(0, 6);

  const kpis = [
    isAdmin && { label: 'مبيعات اليوم', value: fmt(s.today_revenue), iconName: 'wallet', cls: 'green' },
    isAdmin && { label: 'مبيعات الشهر', value: fmt(s.month_revenue), iconName: 'chart', cls: '' },
    { label: 'الطلبيات', value: s.total_orders ?? A.orders.length, iconName: 'orders', cls: '' },
    { label: 'في الانتظار', value: s.pending_orders ?? 0, iconName: 'clock', cls: 'amber' },
    { label: 'العملاء', value: s.customers ?? new Set(A.orders.map((o) => o.phone)).size, iconName: 'users', cls: '' },
    { label: 'المخزون الناقص', value: s.low_stock ?? low.length, iconName: 'alert', cls: 'red' },
  ].filter(Boolean);

  $('#page').innerHTML = `
    <div class="kpis">
      ${kpis.map((k) => `<div class="kpi ${k.cls}">${icon(k.iconName)}<b class="num">${esc(k.value)}</b><span>${esc(k.label)}</span></div>`).join('')}
    </div>

    <div class="panels two">
      <div class="panel">
        <div class="panel-head"><h3>المبيعات — آخر 14 يوم</h3>${isAdmin ? `<span class="muted num">${fmt(days.reduce((a, d) => a + d.revenue, 0))}</span>` : ''}</div>
        <div class="chart-box"><canvas id="revChart" aria-label="مبيعات آخر 14 يوم"></canvas></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>عدد الطلبيات</h3><span class="muted">${A.orders.length} طلبية</span></div>
        <div class="chart-box"><canvas id="ordChart" aria-label="عدد الطلبيات"></canvas></div>
      </div>
    </div>

    <div class="panels half">
      <div class="panel">
        <div class="panel-head"><h3>الأكثر مبيعا</h3><span class="muted">حسب عدد الباكيات</span></div>
        ${bestSellers.length ? bestSellers.map((b, i) => `
          <div class="list-row"><span class="rank">${i + 1}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.name)}</span><b class="num">${b.qty}</b></div>`).join('')
        : '<div class="empty-admin">مازال ما كاين حتى بيع</div>'}
      </div>
      <div class="panel">
        <div class="panel-head"><h3>${isAdmin ? 'أفضل العملاء' : 'آخر الطلبيات'}</h3><span class="muted">${isAdmin ? 'حسب المبيعات' : ''}</span></div>
        ${isAdmin
          ? (bestCustomers.length ? bestCustomers.map((c, i) => `
              <div class="list-row"><span class="rank">${i + 1}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span><b class="num">${fmt(c.total)}</b></div>`).join('') : '<div class="empty-admin">مازال ما كاين حتى عميل</div>')
          : (A.orders.slice(0, 5).map((o) => `
              <div class="list-row"><span class="rank">${icon('orders', 'ico-sm')}</span><span>${esc(o.order_number)}</span><b class="num">${fmt(o.total)}</b></div>`).join('') || '<div class="empty-admin">لا توجد طلبيات</div>')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>مخزون ناقص</h3><button class="btn btn-sm btn-ghost" data-goto-products>إدارة المنتجات</button></div>
      ${low.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>المنتج</th><th>المخزون</th><th>الحد الأدنى</th><th>الحالة</th></tr></thead><tbody>
        ${low.map((p) => `<tr><td>${esc(p.name_ar)}</td><td class="${p.stock_qty <= 0 ? 'stock-out' : 'stock-low'}">${Number(p.stock_qty)}</td><td>${Number(p.min_stock)}</td>
          <td><span class="badge ${p.stock_qty <= 0 ? 'badge-red' : 'badge-amber'}">${p.stock_qty <= 0 ? 'نافد' : 'باقي قليل'}</span></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty-admin">المخزون كامل مزيان ✓</div>'}
    </div>`;

  $$('[data-goto-products]').forEach((b) => b.addEventListener('click', () => setPage('products')));

  const ok = await ensureChart();
  if (!ok) return;
  const labels = days.map((d) => d.day);
  const grid = { grid: { display: false }, ticks: { color: '#7d8ca6', font: { family: CHART_FONT, size: 10 } } };
  A.charts.push(new window.Chart($('#revChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: days.map((d) => d.revenue),
        borderColor: '#a3e635', borderWidth: 2.5, tension: 0.38, fill: true,
        pointRadius: 0, pointHoverRadius: 4, pointBackgroundColor: '#a3e635',
        backgroundColor: (ctx) => {
          const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 250);
          g.addColorStop(0, 'rgba(163,230,53,.32)');
          g.addColorStop(1, 'rgba(163,230,53,0)');
          return g;
        },
      }],
    },
    options: chartOptions(),
  }));
  A.charts.push(new window.Chart($('#ordChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{ data: days.map((d) => d.orders), backgroundColor: 'rgba(45,212,191,.55)', hoverBackgroundColor: '#2dd4bf', borderRadius: 7, barThickness: 12 }],
    },
    options: { ...chartOptions(), scales: { x: grid, y: { ...chartOptions().scales.y, precision: 0 } } },
  }));
}

/* ── products ───────────────────────────────────────────────────────────── */
function filteredProducts() {
  const q = A.filters.productSearch.trim().toLowerCase();
  return A.products.filter((p) => {
    if (A.filters.productCat !== 'all' && p.category_id !== A.filters.productCat) return false;
    if (A.filters.productStatus === 'active' && p.is_active === false) return false;
    if (A.filters.productStatus === 'inactive' && p.is_active !== false) return false;
    if (A.filters.productStatus === 'low' && !(p.stock_qty <= p.min_stock)) return false;
    if (q && !(`${p.name_ar} ${p.name_fr || ''} ${p.sku || ''} ${p.barcode || ''}`.toLowerCase().includes(q))) return false;
    return true;
  });
}

function renderProducts() {
  const cats = D.getCategories();
  const list = filteredProducts();
  const perPage = 12;
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  A.filters.page = Math.min(A.filters.page, pages);
  const slice = list.slice((A.filters.page - 1) * perPage, A.filters.page * perPage);
  const brands = D.getBrands();

  $('#page').innerHTML = `
    <div class="toolbar">
      <input class="input grow" id="pSearch" placeholder="قلب على منتج، SKU أو باركود…" value="${esc(A.filters.productSearch)}" />
      <select class="select" id="pCat" style="min-width:150px">
        <option value="all">كل الأقسام</option>
        ${cats.map((c) => `<option value="${esc(c.id)}" ${A.filters.productCat === c.id ? 'selected' : ''}>${esc(c.name_ar)}</option>`).join('')}
      </select>
      <select class="select" id="pStatus" style="min-width:140px">
        <option value="all" ${A.filters.productStatus === 'all' ? 'selected' : ''}>كل الحالات</option>
        <option value="active" ${A.filters.productStatus === 'active' ? 'selected' : ''}>نشط</option>
        <option value="inactive" ${A.filters.productStatus === 'inactive' ? 'selected' : ''}>موقوف</option>
        <option value="low" ${A.filters.productStatus === 'low' ? 'selected' : ''}>مخزون ناقص</option>
      </select>
      <button class="btn btn-primary" id="addProduct">${icon('plus', 'ico-sm')} منتج جديد</button>
      <button class="btn btn-ghost" id="importCsv">${icon('upload', 'ico-sm')} CSV</button>
      <button class="btn btn-ghost" id="exportCsv">${icon('download', 'ico-sm')} تصدير</button>
    </div>

    <div class="table-wrap">
      <table class="data">
        <thead><tr>
          <th>المنتج</th><th>القسم</th><th>الباكية</th><th>الثمن</th><th>المخزون</th><th>الحالة</th><th style="text-align:end">إجراءات</th>
        </tr></thead>
        <tbody>
          ${slice.length ? slice.map((p) => {
            const cat = cats.find((c) => c.id === p.category_id);
            const low = p.stock_qty <= p.min_stock;
            return `<tr data-id="${esc(p.id)}">
              <td><div class="prod-cell"><img src="${esc(p.image_url || '/assets/logo.svg')}" alt="" loading="lazy" />
                <div><b>${esc(p.name_ar)}</b><span>${esc(p.sku || '—')} · ${esc(p.barcode || '')}</span></div></div></td>
              <td>${esc(cat?.name_ar || '—')}</td>
              <td class="num">${Number(p.pack_qty)}</td>
              <td><b class="num">${fmt(priceOf(p))}</b>${Number(p.discount) > 0 ? `<div style="font-size:10px;color:#6ee7a0">-${Number(p.discount)}%</div>` : ''}</td>
              <td class="num ${p.stock_qty <= 0 ? 'stock-out' : low ? 'stock-low' : ''}">${Number(p.stock_qty)}</td>
              <td>${p.is_active === false ? '<span class="badge badge-grey">موقوف</span>' : low ? '<span class="badge badge-amber">ناقص</span>' : '<span class="badge badge-green">نشط</span>'}</td>
              <td><div class="actions">
                <button class="icon-btn" data-edit="${esc(p.id)}" title="تعديل">${icon('edit', 'ico-sm')}</button>
                <button class="icon-btn" data-dup="${esc(p.id)}" title="نسخة">${icon('copy', 'ico-sm')}</button>
                <button class="icon-btn" data-toggle="${esc(p.id)}" title="${p.is_active === false ? 'تنشيط' : 'إيقاف'}">${icon(p.is_active === false ? 'eye' : 'lock', 'ico-sm')}</button>
                ${A.me?.role === 'admin' ? `<button class="icon-btn" data-del="${esc(p.id)}" title="حذف" style="color:#f87171">${icon('trash', 'ico-sm')}</button>` : ''}
              </div></td>
            </tr>`;
          }).join('') : `<tr><td colspan="7"><div class="empty-admin">ما كاين حتى منتج بهاد الفلاتر.</div></td></tr>`}
        </tbody>
      </table>
    </div>
    <div class="pagination">
      <button class="btn btn-sm btn-ghost" data-page-prev ${A.filters.page <= 1 ? 'disabled' : ''}>السابق</button>
      <span>${A.filters.page} / ${pages} · ${list.length} منتج</span>
      <button class="btn btn-sm btn-ghost" data-page-next ${A.filters.page >= pages ? 'disabled' : ''}>التالي</button>
    </div>`;

  $('#pSearch').addEventListener('input', debounceInput((v) => { A.filters.productSearch = v; A.filters.page = 1; renderProducts(); }));
  $('#pCat').addEventListener('change', (e) => { A.filters.productCat = e.target.value; A.filters.page = 1; renderProducts(); });
  $('#pStatus').addEventListener('change', (e) => { A.filters.productStatus = e.target.value; A.filters.page = 1; renderProducts(); });
  $('#addProduct').addEventListener('click', () => openProductForm(null));
  $('#importCsv').addEventListener('click', importCsv);
  $('#exportCsv').addEventListener('click', exportCsv);
  $('[data-page-prev]')?.addEventListener('click', () => { A.filters.page--; renderProducts(); });
  $('[data-page-next]')?.addEventListener('click', () => { A.filters.page++; renderProducts(); });

  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => openProductForm(b.dataset.edit)));
  $$('[data-dup]').forEach((b) => b.addEventListener('click', () => duplicate(b.dataset.dup)));
  $$('[data-toggle]').forEach((b) => b.addEventListener('click', () => toggleActive(b.dataset.toggle)));
  $$('[data-del]').forEach((b) => b.addEventListener('click', () => removeProduct(b.dataset.del)));
}

function debounceInput(fn) {
  let id;
  return (e) => { clearTimeout(id); const v = e.target.value; id = setTimeout(() => fn(v), 260); };
}

const numeric = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

async function openProductForm(id) {
  const p = id ? A.products.find((x) => x.id === id) : null;
  const cats = D.getCategories();
  const brands = D.getBrands();
  const v = (key, fallback = '') => esc(p?.[key] ?? fallback);

  const ov = openOverlay(`
    <div class="modal-head"><h3>${p ? 'تعديل المنتج' : 'منتج جديد'}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px">${icon('close')}</button></div>
    <form id="prodForm">
      <div class="form-2">
        <div class="field full"><label>اسم المنتج (عربي) *</label><input class="input" name="name_ar" value="${v('name_ar')}" required /></div>
        <div class="field"><label>الاسم بالفرنسية</label><input class="input" name="name_fr" value="${v('name_fr')}" dir="ltr" /></div>
        <div class="field"><label>SKU</label><input class="input" name="sku" value="${v('sku')}" dir="ltr" /></div>
        <div class="field"><label>القسم</label><select class="select" name="category_id">
          <option value="">—</option>
          ${cats.map((c) => `<option value="${esc(c.id)}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.name_ar)}</option>`).join('')}
        </select></div>
        <div class="field"><label>الماركة</label><select class="select" name="brand_id">
          <option value="">—</option>
          ${brands.map((b) => `<option value="${esc(b.id)}" ${p?.brand_id === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
        </select></div>
        <div class="field"><label>الباركود</label><input class="input" name="barcode" value="${v('barcode')}" dir="ltr" /></div>
        <div class="field"><label>عدد الحبات في الباكية *</label><input class="input" name="pack_qty" type="number" min="1" value="${v('pack_qty', 1)}" required /></div>
        <div class="field"><label>ثمن الباكية (جملة) *</label><input class="input" name="pack_price" type="number" step="0.01" min="0" value="${v('pack_price', 0)}" required /></div>
        <div class="field"><label>ثمن الحبة للتجزئة (اختياري)</label><input class="input" name="retail_unit_price" type="number" step="0.01" min="0" value="${v('retail_unit_price', 0)}" /></div>
        <div class="field"><label>ثمن الشراء</label><input class="input" name="purchase_price" type="number" step="0.01" min="0" value="${v('purchase_price', 0)}" /></div>
        <div class="field"><label>المخزون (باكيات) *</label><input class="input" name="stock_qty" type="number" min="0" value="${v('stock_qty', 0)}" required /></div>
        <div class="field"><label>الحد الأدنى للمخزون</label><input class="input" name="min_stock" type="number" min="0" value="${v('min_stock', 5)}" /></div>
        <div class="field"><label>التخفيض %</label><input class="input" name="discount" type="number" step="0.5" min="0" max="100" value="${v('discount', 0)}" /></div>
        <div class="field full"><label>الوصف</label><textarea class="textarea" name="description_ar" rows="3">${v('description_ar')}</textarea></div>
        <div class="field full">
          <label>صورة المنتج</label>
          <div class="img-picker">
            <img class="prev" id="imgPrev" src="${v('image_url', '/assets/logo.svg')}" alt="" />
            <input class="input" name="image_url" id="imgUrl" value="${v('image_url', '')}" placeholder="/assets/categories/water.svg" dir="ltr" />
            <label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon('upload', 'ico-sm')} رفع
              <input type="file" id="imgFile" accept="image/*" class="hidden" />
            </label>
          </div>
        </div>
        <div class="full row" style="gap:16px;flex-wrap:wrap">
          <label class="row" style="font-size:12.5px;gap:6px"><input type="checkbox" name="is_active" ${p?.is_active !== false ? 'checked' : ''} /> نشط</label>
          <label class="row" style="font-size:12.5px;gap:6px"><input type="checkbox" name="is_new" ${p?.is_new ? 'checked' : ''} /> جديد</label>
          <label class="row" style="font-size:12.5px;gap:6px"><input type="checkbox" name="is_bestseller" ${p?.is_bestseller ? 'checked' : ''} /> الأكثر مبيعا</label>
        </div>
        <div class="full" id="prodError" style="color:#f87171;font-size:12px"></div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary" id="saveProd">${icon('check', 'ico-sm')} حفظ</button>
      </div>
    </form>`, { center: true, sheet: false });

  ov.querySelector('.modal').classList.add('wide');
  const form = ov.querySelector('#prodForm');

  ov.querySelector('#imgFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await D.uploadImage(file);
      form.image_url.value = url;
      $('#imgPrev').src = url;
      toast('تحملات الصورة', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });
  ov.querySelector('#imgUrl').addEventListener('input', (e) => { $('#imgPrev').src = e.target.value || '/assets/logo.svg'; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const errBox = $('#prodError');
    errBox.textContent = '';
    const name = String(fd.get('name_ar') || '').trim();
    if (!name) { errBox.textContent = 'اسم المنتج ضروري'; return; }
    const payload = {
      id: p?.id,
      name_ar: name,
      name_fr: String(fd.get('name_fr') || '').trim(),
      sku: String(fd.get('sku') || '').trim() || null,
      barcode: String(fd.get('barcode') || '').trim() || null,
      category_id: fd.get('category_id') || null,
      brand_id: fd.get('brand_id') || null,
      image_url: String(fd.get('image_url') || '').trim() || '/assets/logo.svg',
      description_ar: String(fd.get('description_ar') || '').trim(),
      pack_qty: Math.max(1, Math.round(numeric(fd.get('pack_qty')))),
      pack_price: Math.max(0, numeric(fd.get('pack_price'))),
      retail_unit_price: Math.max(0, numeric(fd.get('retail_unit_price'))),
      purchase_price: Math.max(0, numeric(fd.get('purchase_price'))),
      stock_qty: Math.max(0, Math.round(numeric(fd.get('stock_qty')))),
      min_stock: Math.max(0, Math.round(numeric(fd.get('min_stock')))),
      discount: Math.min(100, Math.max(0, numeric(fd.get('discount')))),
      is_active: fd.get('is_active') === 'on',
      is_new: fd.get('is_new') === 'on',
      is_bestseller: fd.get('is_bestseller') === 'on',
    };
    const btn = $('#saveProd');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>';
    try {
      await D.saveProduct(payload);
      closeOverlay();
      toast('تسجل المنتج', 'ok');
      await loadAll();
      renderCurrent();
    } catch (err) {
      errBox.textContent = err.message || 'تعذر الحفظ';
      btn.disabled = false;
      btn.innerHTML = `${icon('check', 'ico-sm')} حفظ`;
    }
  });
}

async function duplicate(id) {
  try { await D.duplicateProduct(id); toast('تنسخت المنتج', 'ok'); await loadAll(); renderCurrent(); }
  catch (err) { toast(err.message, 'err'); }
}

async function toggleActive(id) {
  const p = A.products.find((x) => x.id === id);
  if (!p) return;
  try {
    await D.saveProduct({ ...p, is_active: p.is_active === false });
    await loadAll();
    renderCurrent();
    toast(p.is_active === false ? 'تنشط المنتج' : 'توقف المنتج', 'ok');
  } catch (err) { toast(err.message, 'err'); }
}

async function removeProduct(id) {
  const p = A.products.find((x) => x.id === id);
  if (!p) return;
  if (!(await confirmDialog({ title: 'حذف المنتج', message: `غادي يتحيد «${p.name_ar}» نهائيا.`, confirmText: 'حذف', danger: true }))) return;
  try { await D.deleteProduct(id); toast('تحيد المنتج', 'ok'); await loadAll(); renderCurrent(); }
  catch (err) { toast(err.message, 'err'); }
}

/* CSV */
const CSV_HEADERS = ['sku', 'name_ar', 'name_fr', 'category', 'brand', 'barcode', 'pack_qty', 'pack_price', 'retail_unit_price', 'purchase_price', 'stock_qty', 'min_stock', 'discount', 'is_active', 'description_ar'];

function exportCsv() {
  const rows = [CSV_HEADERS.join(',')];
  const cats = D.getCategories(); const brands = D.getBrands();
  for (const p of A.products) {
    const cat = cats.find((c) => c.id === p.category_id)?.slug || '';
    const brand = brands.find((b) => b.id === p.brand_id)?.name || '';
    const line = [p.sku, p.name_ar, p.name_fr, cat, brand, p.barcode, p.pack_qty, p.pack_price,
      p.retail_unit_price, p.purchase_price, p.stock_qty, p.min_stock, p.discount, p.is_active !== false ? 1 : 0, p.description_ar]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',');
    rows.push(line);
  }
  download(`stock-products-${new Date().toISOString().slice(0, 10)}.csv`, rows.join('\n'));
  toast('تصدرت المنتجات', 'ok');
}

function parseCsv(text) {
  const rows = [];
  let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function importCsv() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv,text/csv';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const text = (await file.text()).replace(/^\ufeff/, '');
      const rows = parseCsv(text);
      if (rows.length < 2) throw new Error('الملف خاوي');
      const head = rows[0].map((h) => h.trim().toLowerCase());
      const cats = D.getCategories(); const brands = D.getBrands();
      if (!head.includes('name_ar')) throw new Error('الملف خاصو يكون فيه عمود name_ar');
      let ok = 0; let fail = 0;
      for (const r of rows.slice(1)) {
        const get = (key) => { const i = head.indexOf(key); return i === -1 ? '' : (r[i] || '').trim(); };
        const catSlug = get('category');
        const brandName = get('brand');
        try {
          await D.saveProduct({
            name_ar: get('name_ar'), name_fr: get('name_fr'), sku: get('sku') || null,
            barcode: get('barcode') || null,
            category_id: cats.find((c) => c.slug === catSlug)?.id || null,
            brand_id: brands.find((b) => b.name.toLowerCase() === brandName.toLowerCase())?.id || null,
            image_url: cats.find((c) => c.slug === catSlug)?.image_url || '/assets/logo.svg',
            description_ar: get('description_ar'),
            pack_qty: Math.max(1, numeric(get('pack_qty') || 1)),
            pack_price: Math.max(0, numeric(get('pack_price'))),
            retail_unit_price: numeric(get('retail_unit_price')),
            purchase_price: numeric(get('purchase_price')),
            stock_qty: Math.max(0, Math.round(numeric(get('stock_qty')))),
            min_stock: Math.max(0, Math.round(numeric(get('min_stock') || 5))),
            discount: numeric(get('discount')),
            is_active: get('is_active') !== '0',
            is_new: false, is_bestseller: false,
          });
          ok++;
        } catch { fail++; }
      }
      await loadAll();
      renderProducts();
      toast(`تحملو ${ok} منتج${fail ? ` · فشل ${fail}` : ''}`, fail ? 'err' : 'ok', 4000);
    } catch (err) { toast(err.message || 'تعذر قراءة الملف', 'err'); }
  });
  input.click();
}

/* ── orders ─────────────────────────────────────────────────────────────── */
function orderMatches(o) {
  if (A.filters.orderStatus !== 'all' && o.status !== A.filters.orderStatus) return false;
  const q = A.filters.orderSearch.trim().toLowerCase();
  if (!q) return true;
  return `${o.order_number} ${o.customer_name} ${o.phone} ${o.shop_name || ''}`.toLowerCase().includes(q);
}

function renderOrders() {
  const list = A.orders.filter(orderMatches);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, A.orders.filter((o) => o.status === s).length]));

  $('#page').innerHTML = `
    <div class="toolbar">
      <input class="input grow" id="oSearch" placeholder="قلب على رقم الطلبية، العميل أو الهاتف…" value="${esc(A.filters.orderSearch)}" />
      <button class="btn btn-ghost" id="refreshOrders">${icon('refresh', 'ico-sm')} تحديث</button>
    </div>
    <div class="filters" style="padding:0;overflow-x:auto">
      <button class="chip ${A.filters.orderStatus === 'all' ? 'active' : ''}" data-status="all">الكل (${A.orders.length})</button>
      ${STATUSES.map((s) => `<button class="chip ${A.filters.orderStatus === s ? 'active' : ''}" data-status="${s}">${esc(statusLabel(s))} (${counts[s] || 0})</button>`).join('')}
    </div>
    <div id="ordersWrap">
      ${list.length ? list.map(orderRow).join('') : '<div class="empty-admin">ما كاين حتى طلبية بهاد الفلتر.</div>'}
    </div>`;

  $('#oSearch').addEventListener('input', debounceInput((v) => { A.filters.orderSearch = v; renderOrders(); }));
  $('#refreshOrders').addEventListener('click', async () => { await loadAll(); renderOrders(); toast('تحدّث', 'ok'); });
  $$('[data-status]').forEach((b) => b.addEventListener('click', () => { A.filters.orderStatus = b.dataset.status; renderOrders(); }));
  bindOrderRows();
}

function orderRow(o) {
  const meta = statusMeta(o.status);
  const open = A.expanded.has(o.id);
  return `
    <div class="order-row" data-order="${esc(o.id)}">
      <div class="order-summary" data-expand="${esc(o.id)}">
        <div>
          <div class="order-no num">${esc(o.order_number)}</div>
          <div class="order-date">${fmtDate(o.created_at, true)}</div>
        </div>
        <div class="cust">
          <b>${esc(o.customer_name)}</b>
          <span>${esc(o.shop_name || '—')} · <span dir="ltr">${esc(o.phone)}</span></span>
        </div>
        <div><span class="badge ${meta.cls}">${esc(statusLabel(o.status))}</span></div>
        <div class="order-total num">${fmt(o.total)}</div>
        <div class="actions">
          <button class="icon-btn" data-invoice="${esc(o.id)}" title="فاتورة">${icon('invoice', 'ico-sm')}</button>
          <a class="icon-btn" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, '').replace(/^0/, '212'))}" target="_blank" rel="noopener" title="واتساب">${icon('whatsapp', 'ico-sm')}</a>
          <button class="icon-btn" data-print="${esc(o.id)}" title="طباعة سريعة">${icon('printer', 'ico-sm')}</button>
        </div>
      </div>
      <div class="order-detail ${open ? '' : 'hidden'}" data-detail="${esc(o.id)}">
        <div class="form-3">
          <div class="field"><label>حالة الطلبية</label>
            <select class="select" data-set-status="${esc(o.id)}">
              ${STATUSES.map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${esc(statusLabel(s))}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>حالة الأداء</label>
            <select class="select" data-set-pay="${esc(o.id)}">
              <option value="unpaid" ${o.payment_status === 'unpaid' ? 'selected' : ''}>غير مؤدى</option>
              <option value="partial" ${o.payment_status === 'partial' ? 'selected' : ''}>جزئي</option>
              <option value="paid" ${o.payment_status === 'paid' ? 'selected' : ''}>مؤدى</option>
            </select>
          </div>
          <div class="field"><label>الهاتف / العنوان</label>
            <div style="font-size:12px;line-height:1.7"><b dir="ltr">${esc(o.phone)}</b><br><span class="muted">${esc(o.address)}</span></div>
          </div>
        </div>
        ${o.notes ? `<div class="min-warn" style="background:rgba(249,115,22,.12);color:#d9f99d">${icon('info', 'ico-sm')}<span>${esc(o.notes)}</span></div>` : ''}
        <div class="items">
          ${(o.items || []).map((i) => `<div><span class="n">${esc(i.name_ar)} × ${Number(i.qty)} <span class="muted">(${Number(i.pack_qty) || 1}/باكية)</span></span><b class="num">${fmt(i.line_total)}</b></div>`).join('')}
        </div>
        <div class="divider"></div>
        <div style="display:grid;gap:4px;font-size:12px">
          <div class="between"><span class="muted">المجموع الفرعي</span><span class="num">${fmt(o.subtotal)}</span></div>
          <div class="between"><span class="muted">الروميز</span><span class="num">-${fmt(o.discount)}</span></div>
          <div class="between"><span class="muted">التوصيل</span><span class="num">${Number(o.delivery_fee) === 0 ? 'مجاني' : fmt(o.delivery_fee)}</span></div>
          <div class="between" style="font-size:14px"><b>الإجمالي</b><b class="num">${fmt(o.total)}</b></div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm btn-primary" data-invoice="${esc(o.id)}">${icon('invoice', 'ico-sm')} فاتورة</button>
          <a class="btn btn-sm btn-green" target="_blank" rel="noopener" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, '').replace(/^0/, '212'))}?text=${encodeURIComponent(`السلام ${o.customer_name}، بخصوص الطلبية ${o.order_number} — المجموع ${fmt(o.total)}`)}">${icon('whatsapp', 'ico-sm')} تواصل</a>
          <button class="btn btn-sm btn-ghost" data-expand="${esc(o.id)}">${icon('chevronDown', 'ico-sm')} سد</button>
        </div>
      </div>
    </div>`;
}

function bindOrderRows() {
  $$('[data-expand]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('button, a, select')) return;
    const id = el.dataset.expand;
    const detail = $(`[data-detail="${CSS.escape(id)}"]`);
    if (!detail) return;
    const isHidden = detail.classList.toggle('hidden');
    if (isHidden) A.expanded.delete(id); else A.expanded.add(id);
  }));
  $$('[data-set-status]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = sel.dataset.setStatus;
    sel.disabled = true;
    try {
      await D.setOrderStatus(id, sel.value);
      toast('تبدلت حالة الطلبية', 'ok');
      await loadAll();
      renderOrders();
    } catch (err) { toast(err.message, 'err'); sel.disabled = false; }
  }));
  $$('[data-set-pay]').forEach((sel) => sel.addEventListener('change', async () => {
    try {
      await D.setPaymentStatus(sel.dataset.setPay, sel.value);
      toast('تبدل حالة الأداء', 'ok');
      await loadAll();
      renderOrders();
    } catch (err) { toast(err.message, 'err'); }
  }));
  $$('[data-invoice]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const o = A.orders.find((x) => x.id === b.dataset.invoice);
    if (o) openInvoice({ ...o, invoice_number: String(o.order_number).replace('ORD', 'INV') }, A.settings);
  }));
  $$('[data-print]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const o = A.orders.find((x) => x.id === b.dataset.print);
    if (o) printInvoice({ ...o, invoice_number: String(o.order_number).replace('ORD', 'INV') }, A.settings, 'a4');
  }));
}

/* ── customers ──────────────────────────────────────────────────────────── */
async function renderCustomers() {
  if (!A.customers.length) {
    try { A.customers = await D.getCustomers(); } catch { A.customers = []; }
  }
  const q = A.filters.customerSearch.toLowerCase();
  const list = A.customers.filter((c) => !q || `${c.customer_name} ${c.shop_name} ${c.phone}`.toLowerCase().includes(q));

  $('#page').innerHTML = `
    <div class="toolbar">
      <input class="input grow" id="cSearch" placeholder="قلب على عميل أو هاتف…" value="${esc(A.filters.customerSearch)}" />
      <span class="badge badge-blue">${A.customers.length} عميل</span>
    </div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>العميل</th><th>الهاتف</th><th>الطلبيات</th><th>المشتريات</th><th>الباقي</th><th>آخر طلبية</th><th></th></tr></thead>
        <tbody>
          ${list.length ? list.map((c) => `<tr>
            <td><b>${esc(c.customer_name)}</b><div class="muted" style="font-size:10.5px">${esc(c.shop_name || '—')}</div></td>
            <td dir="ltr" class="num">${esc(c.phone)}</td>
            <td class="num">${Number(c.orders_count)}</td>
            <td class="num"><b>${fmt(c.total_spent)}</b></td>
            <td class="num ${Number(c.outstanding) > 0 ? 'stock-low' : ''}">${fmt(c.outstanding)}</td>
            <td style="font-size:11.5px">${fmtDate(c.last_order)}</td>
            <td><a class="icon-btn" href="https://wa.me/${esc(String(c.phone).replace(/\D/g, '').replace(/^0/, '212'))}" target="_blank" rel="noopener">${icon('whatsapp', 'ico-sm')}</a></td>
          </tr>`).join('') : '<tr><td colspan="7"><div class="empty-admin">ما كاين حتى عميل.</div></td></tr>'}
        </tbody>
      </table>
    </div>`;

  $('#cSearch').addEventListener('input', debounceInput((v) => { A.filters.customerSearch = v; renderCustomers(); }));
}

/* ── invoices ───────────────────────────────────────────────────────────── */
function renderInvoices() {
  const q = A.filters.invoiceSearch.toLowerCase();
  const list = A.orders.filter((o) => !q || `${o.order_number} ${o.customer_name} ${o.phone}`.toLowerCase().includes(q));
  $('#page').innerHTML = `
    <div class="toolbar">
      <input class="input grow" id="iSearch" placeholder="رقم الطلبية، العميل أو الهاتف…" value="${esc(A.filters.invoiceSearch)}" />
    </div>
    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>الفاتورة</th><th>العميل</th><th>التاريخ</th><th>المجموع</th><th>المدفوع</th><th>الباقي</th><th style="text-align:end">طباعة</th></tr></thead>
        <tbody>
          ${list.length ? list.map((o) => {
            const total = Number(o.total);
            const paid = o.payment_status === 'paid' ? total : o.payment_status === 'partial' ? total / 2 : 0;
            return `<tr>
              <td><b class="num">${esc(String(o.order_number).replace('ORD', 'INV'))}</b><div class="muted" style="font-size:10px">${esc(o.order_number)}</div></td>
              <td>${esc(o.customer_name)}<div class="muted" style="font-size:10.5px">${esc(o.shop_name || '')}</div></td>
              <td style="font-size:11.5px">${fmtDate(o.created_at)}</td>
              <td class="num"><b>${fmt(total)}</b></td>
              <td class="num">${fmt(paid)}</td>
              <td class="num ${paid < total ? 'stock-low' : ''}">${fmt(total - paid)}</td>
              <td><div class="actions">
                <button class="icon-btn" data-inv-a4="${esc(o.id)}" title="A4">${icon('printer', 'ico-sm')}</button>
                <button class="icon-btn" data-inv-80="${esc(o.id)}" title="80mm">${icon('invoice', 'ico-sm')}</button>
              </div></td>
            </tr>`;
          }).join('') : '<tr><td colspan="7"><div class="empty-admin">ما كاين حتى فاتورة.</div></td></tr>'}
        </tbody>
      </table>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>ملاحظة</h3></div>
      <p class="muted" style="font-size:12px;line-height:1.8">كل طلبية كيتولد ليها رقم فاتورة فالسيرفر. A4 للطباعة العادية، 80mm للطابعة الحرارية. تأكد من إعدادات الطباعة عندك.</p>
    </div>`;

  $('#iSearch').addEventListener('input', debounceInput((v) => { A.filters.invoiceSearch = v; renderInvoices(); }));
  const get = (id) => A.orders.find((x) => x.id === id);
  $$('[data-inv-a4]').forEach((b) => b.addEventListener('click', () => {
    const o = get(b.dataset.invA4);
    if (o) openInvoice({ ...o, invoice_number: String(o.order_number).replace('ORD', 'INV') }, A.settings);
  }));
  $$('[data-inv-80]').forEach((b) => b.addEventListener('click', () => {
    const o = get(b.dataset.inv80);
    if (o) printInvoice({ ...o, invoice_number: String(o.order_number).replace('ORD', 'INV') }, A.settings, '80');
  }));
}

/* ── settings ───────────────────────────────────────────────────────────── */
function renderSettings() {
  if (A.me?.role !== 'admin') { setPage('dashboard'); return; }
  const s = A.settings;
  const banners = s.banners || [];
  const messages = s.banner_messages || [];
  const val = (k, f = '') => esc(s[k] ?? f);

  $('#page').innerHTML = `
    <form id="settingsForm" class="panels">
      <div class="panel">
        <div class="panel-head"><h3>معلومات المتجر</h3><span class="muted">كيبان فالتطبيق</span></div>
        <div class="form-2">
          <div class="field"><label>سمية المتجر</label><input class="input" name="store_name" value="${val('store_name')}" /></div>
          <div class="field"><label>شعار (URL)</label><input class="input" name="logo_url" value="${val('logo_url')}" dir="ltr" /></div>
          <div class="field"><label>الهاتف</label><input class="input" name="phone" value="${val('phone')}" dir="ltr" /></div>
          <div class="field"><label>واتساب (2126…)</label><input class="input" name="whatsapp" value="${val('whatsapp')}" dir="ltr" /></div>
          <div class="field"><label>البريد الإلكتروني</label><input class="input" name="email" value="${val('email')}" dir="ltr" /></div>
          <div class="field"><label>العنوان</label><input class="input" name="address" value="${val('address')}" /></div>
          <div class="field full"><label>معلومات مهنية / أوقات العمل</label><textarea class="textarea" name="business_info" rows="2">${val('business_info')}</textarea></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>التوصيل والأثمان</h3></div>
        <div class="form-3">
          <div class="field"><label>الحد الأدنى للطلبية</label><input class="input" name="min_order" type="number" step="0.01" value="${val('min_order', 300)}" /></div>
          <div class="field"><label>ثمن التوصيل</label><input class="input" name="delivery_fee" type="number" step="0.01" value="${val('delivery_fee', 25)}" /></div>
          <div class="field"><label>توصيل مجاني من</label><input class="input" name="free_delivery_from" type="number" step="0.01" value="${val('free_delivery_from', 1500)}" /></div>
          <div class="field"><label>الروميز %</label><input class="input" name="promo_percent" type="number" step="0.1" min="0" max="100" value="${val('promo_percent', 1)}" /></div>
          <div class="field"><label>العملة</label><input class="input" name="currency" value="${val('currency', 'د.م.')}" /></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>بانرات الصفحة الرئيسية</h3><button type="button" class="btn btn-sm btn-ghost" id="addBanner">${icon('plus', 'ico-sm')} بانر</button></div>
        <div class="stack" id="bannerList">
          ${banners.length ? banners.map((b, i) => `
            <div class="banner-row" data-banner="${i}">
              <img src="${esc(b.url)}" alt="" />
              <input class="input" data-burl value="${esc(b.url)}" placeholder="/assets/banners/banner-1.svg" dir="ltr" />
              <button type="button" class="icon-btn" data-rm-banner="${i}" style="color:#f87171">${icon('trash', 'ico-sm')}</button>
            </div>`).join('') : '<p class="muted" style="font-size:12px">ما كاين حتى بانر.</p>'}
        </div>
        <div class="field" style="margin-top:12px"><label>رسائل البانر (سطر لكل رسالة)</label>
          <textarea class="textarea" name="banner_messages" rows="3">${esc(messages.join('\n'))}</textarea>
        </div>
      </div>

      <div class="row" style="justify-content:flex-end;gap:8px">
        <button type="submit" class="btn btn-primary" id="saveSettings">${icon('check')} حفظ الإعدادات</button>
      </div>
    </form>`;

  $('#addBanner').addEventListener('click', () => {
    const list = $('#bannerList');
    const i = list.querySelectorAll('[data-banner]').length;
    const div = document.createElement('div');
    div.className = 'banner-row';
    div.dataset.banner = String(i);
    div.innerHTML = `<img src="/assets/banners/banner-1.svg" alt="" />
      <input class="input" data-burl placeholder="/assets/banners/… أو رابط صورة" dir="ltr" />
      <button type="button" class="icon-btn" style="color:#f87171">${icon('trash', 'ico-sm')}</button>`;
    div.querySelector('button').addEventListener('click', () => div.remove());
    list.appendChild(div);
  });
  $$('[data-rm-banner]').forEach((b) => b.addEventListener('click', () => b.closest('[data-banner]').remove()));
  $$('#bannerList [data-burl]').forEach((input) => input.addEventListener('input', () => {
    input.closest('[data-banner]').querySelector('img').src = input.value || '/assets/logo.svg';
  }));

  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const banners = $$('#bannerList [data-banner]').map((row) => ({
      url: row.querySelector('[data-burl]').value.trim(),
      link: '',
    })).filter((b) => b.url);
    const messages = String(fd.get('banner_messages') || '').split('\n').map((m) => m.trim()).filter(Boolean);
    const patch = {
      store_name: String(fd.get('store_name') || '').trim(),
      logo_url: String(fd.get('logo_url') || '').trim() || '/assets/logo.svg',
      phone: String(fd.get('phone') || '').trim(),
      whatsapp: String(fd.get('whatsapp') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      business_info: String(fd.get('business_info') || '').trim(),
      min_order: Math.max(0, numeric(fd.get('min_order'))),
      delivery_fee: Math.max(0, numeric(fd.get('delivery_fee'))),
      free_delivery_from: Math.max(0, numeric(fd.get('free_delivery_from'))),
      promo_percent: Math.min(100, Math.max(0, numeric(fd.get('promo_percent')))),
      currency: String(fd.get('currency') || 'د.م.').trim(),
      banners, banner_messages: messages,
    };
    const btn = $('#saveSettings');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>';
    try {
      A.settings = await D.updateSettings(patch);
      toast('تسجلو الإعدادات — كيبانو فالتطبيق دابا', 'ok', 3500);
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} حفظ الإعدادات`;
    } catch (err) {
      toast(err.message || 'تعذر الحفظ', 'err');
      btn.disabled = false;
      btn.innerHTML = `${icon('check')} حفظ الإعدادات`;
    }
  });
}

/* ── inventory ──────────────────────────────────────────────────────────── */
const CHART_FONT = 'IBM Plex Sans Arabic';
const invState = (p) => (p.stock_qty <= 0 ? 'out' : p.stock_qty <= p.min_stock ? 'low' : 'ok');

function renderCurrent() {
  if (A.page === 'inventory') renderInventory();
  else if (A.page === 'analytics') renderAnalytics();
  else if (A.page === 'dashboard') renderDashboard();
  else renderProducts();
}

async function adjustStock(id, delta) {
  const p = A.products.find((x) => x.id === id);
  if (!p) return;
  const next = Math.max(0, Math.round(Number(p.stock_qty) + delta));
  try {
    await D.saveProduct({ ...p, stock_qty: next });
    toast(`المخزون: ${p.name_ar} → ${next}`, 'ok', 1600);
    await loadAll();
    renderInventory();
  } catch (err) { toast(err.message || 'تعذر تحديث المخزون', 'err'); }
}

function renderInventory() {
  const cats = D.getCategories();
  const f = A.filters;
  const low = A.products.filter((p) => invState(p) === 'low');
  const out = A.products.filter((p) => invState(p) === 'out');
  const stockValue = A.products.reduce((s, p) => s + Number(p.purchase_price || 0) * Number(p.stock_qty || 0), 0);
  const retailValue = A.products.reduce((s, p) => s + priceOf(p) * Number(p.stock_qty || 0), 0);
  const q = f.inventorySearch.trim().toLowerCase();
  const list = A.products.filter((p) => {
    if (f.inventoryCat !== 'all' && p.category_id !== f.inventoryCat) return false;
    if (f.inventoryStatus !== 'all' && invState(p) !== f.inventoryStatus) return false;
    if (q && !`${p.name_ar} ${p.name_fr || ''} ${p.sku || ''} ${p.barcode || ''}`.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => (a.stock_qty - a.min_stock) - (b.stock_qty - b.min_stock));

  $('#page').innerHTML = `
    <div class="kpis">
      <div class="kpi">${icon('box')}<b class="num">${A.products.length}</b><span>منتج فالمخزون</span></div>
      <div class="kpi amber">${icon('alert')}<b class="num">${low.length}</b><span>باقي قليل</span></div>
      <div class="kpi red">${icon('alert')}<b class="num">${out.length}</b><span>نافد</span></div>
      <div class="kpi green">${icon('wallet')}<b class="num">${fmt(stockValue)}</b><span>قيمة المخزون (الشراء)</span></div>
      <div class="kpi">${icon('tag')}<b class="num">${fmt(retailValue)}</b><span>قيمة المخزون (البيع)</span></div>
    </div>

    <div class="toolbar">
      <input class="input grow" id="invSearch" placeholder="قلب على منتج، SKU أو باركود…" value="${esc(f.inventorySearch)}" />
      <select class="select" id="invCat" style="min-width:150px">
        <option value="all">كل الأقسام</option>
        ${cats.map((c) => `<option value="${esc(c.id)}" ${f.inventoryCat === c.id ? 'selected' : ''}>${esc(c.name_ar)}</option>`).join('')}
      </select>
      <select class="select" id="invStatus" style="min-width:140px">
        <option value="all" ${f.inventoryStatus === 'all' ? 'selected' : ''}>كل الحالات</option>
        <option value="ok" ${f.inventoryStatus === 'ok' ? 'selected' : ''}>متوفر</option>
        <option value="low" ${f.inventoryStatus === 'low' ? 'selected' : ''}>باقي قليل</option>
        <option value="out" ${f.inventoryStatus === 'out' ? 'selected' : ''}>نافد</option>
      </select>
    </div>

    <div class="table-wrap">
      <table class="data">
        <thead><tr><th>المنتج</th><th>القسم</th><th>المخزون</th><th>الحد الأدنى</th><th>الحالة</th><th>قيمة المخزون</th><th style="text-align:end">تعديل سريع</th></tr></thead>
        <tbody>
          ${list.length ? list.map((p) => {
            const st = invState(p);
            const cat = cats.find((c) => c.id === p.category_id);
            return `<tr>
              <td><div class="prod-cell"><img src="${esc(p.image_url || '/assets/logo.svg')}" alt="" loading="lazy" />
                <div><b>${esc(p.name_ar)}</b><span>${esc(p.sku || '—')}</span></div></div></td>
              <td>${esc(cat?.name_ar || '—')}</td>
              <td class="num ${st === 'out' ? 'stock-out' : st === 'low' ? 'stock-low' : ''}">${Number(p.stock_qty)}</td>
              <td class="num">${Number(p.min_stock)}</td>
              <td>${st === 'out' ? '<span class="badge badge-red">نافد</span>' : st === 'low' ? '<span class="badge badge-amber">باقي قليل</span>' : '<span class="badge badge-green">متوفر</span>'}</td>
              <td class="num">${fmt(Number(p.purchase_price || 0) * Number(p.stock_qty || 0))}</td>
              <td><div class="actions">
                <button class="icon-btn" data-inv-minus="${esc(p.id)}" title="نقص" aria-label="نقص المخزون">${icon('minus', 'ico-sm')}</button>
                <button class="icon-btn" data-inv-plus="${esc(p.id)}" title="زيد" aria-label="زيد المخزون">${icon('plus', 'ico-sm')}</button>
                <button class="icon-btn" data-inv-edit="${esc(p.id)}" title="تعديل المنتج" aria-label="تعديل المنتج">${icon('edit', 'ico-sm')}</button>
              </div></td>
            </tr>`;
          }).join('') : '<tr><td colspan="7"><div class="empty-admin">ما كاين حتى منتج بهاد الفلاتر.</div></td></tr>'}
        </tbody>
      </table>
    </div>`;

  $('#invSearch').addEventListener('input', debounceInput((v) => { f.inventorySearch = v; renderInventory(); }));
  $('#invCat').addEventListener('change', (e) => { f.inventoryCat = e.target.value; renderInventory(); });
  $('#invStatus').addEventListener('change', (e) => { f.inventoryStatus = e.target.value; renderInventory(); });
  $$('[data-inv-minus]').forEach((b) => b.addEventListener('click', () => adjustStock(b.dataset.invMinus, -1)));
  $$('[data-inv-plus]').forEach((b) => b.addEventListener('click', () => adjustStock(b.dataset.invPlus, 1)));
  $$('[data-inv-edit]').forEach((b) => b.addEventListener('click', () => openProductForm(b.dataset.invEdit)));
}

/* ── analytics ──────────────────────────────────────────────────────────── */
function exportSalesCsv() {
  const rows = ['order_number,date,status,payment,customer,shop,phone,total'];
  for (const o of A.orders) {
    rows.push([o.order_number, o.created_at, o.status, o.payment_status, o.customer_name, o.shop_name || '', o.phone, o.total]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  }
  download(`stock-sales-${new Date().toISOString().slice(0, 10)}.csv`, rows.join('\n'));
  toast('تصدر التقرير', 'ok');
}

async function renderAnalytics() {
  const s = A.stats || {};
  const { bestSellers, days, bestCustomers } = D.deriveInsights(A.orders, A.products);
  const live = A.orders.filter((o) => o.status !== 'cancelled');
  const liveTotal = live.reduce((a, o) => a + Number(o.total || 0), 0);
  const avg = live.length ? liveTotal / live.length : 0;
  const cancelled = A.orders.filter((o) => o.status === 'cancelled').length;
  const cats = D.getCategories();
  const catMap = new Map();
  for (const o of live) {
    for (const i of o.items || []) {
      const p = A.products.find((x) => x.id === i.product_id) || A.products.find((x) => x.name_ar === i.name_ar);
      const c = cats.find((x) => x.id === p?.category_id);
      const key = c?.name_ar || 'أخرى';
      const row = catMap.get(key) || { name: key, revenue: 0, qty: 0 };
      row.revenue += Number(i.line_total) || 0;
      row.qty += Number(i.qty) || 0;
      catMap.set(key, row);
    }
  }
  const catRows = [...catMap.values()].sort((a, b) => b.revenue - a.revenue);
  const statusList = STATUSES.map((st) => ({ st, label: statusLabel(st), count: A.orders.filter((o) => o.status === st).length }));
  const topRevenue = [...bestSellers].sort((a, b) => b.revenue - a.revenue).slice(0, 6);

  $('#page').innerHTML = `
    <div class="kpis">
      <div class="kpi green">${icon('wallet')}<b class="num">${fmt(s.total_sales ?? 0)}</b><span>مبيعات مسلمة</span></div>
      <div class="kpi">${icon('chart')}<b class="num">${fmt(liveTotal)}</b><span>إجمالي الطلبيات النشطة</span></div>
      <div class="kpi">${icon('orders')}<b class="num">${live.length}</b><span>طلبيات نشطة</span></div>
      <div class="kpi">${icon('wallet')}<b class="num">${fmt(avg)}</b><span>متوسط الطلبية</span></div>
      <div class="kpi red">${icon('alert')}<b class="num">${cancelled}</b><span>طلبيات ملغية</span></div>
      <div class="kpi">${icon('users')}<b class="num">${new Set(A.orders.map((o) => o.phone)).size}</b><span>عملاء</span></div>
    </div>

    <div class="toolbar">
      <span class="muted" style="font-size:12px">الأرقام محسوبة من ${A.orders.length} طلبية و${A.products.length} منتج فالقاعدة.</span>
      <div style="flex:1"></div>
      <button class="btn btn-ghost" id="exportSales">${icon('download', 'ico-sm')} تصدير المبيعات CSV</button>
    </div>

    <div class="panels two">
      <div class="panel">
        <div class="panel-head"><h3>المبيعات — آخر 14 يوم</h3><span class="muted num">${fmt(days.reduce((a, d) => a + d.revenue, 0))}</span></div>
        <div class="chart-box"><canvas id="anRev" aria-label="المبيعات آخر 14 يوم"></canvas></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>توزيع الطلبيات حسب الحالة</h3></div>
        <div class="chart-box"><canvas id="anStatus" aria-label="الطلبيات حسب الحالة"></canvas></div>
      </div>
    </div>

    <div class="panels two">
      <div class="panel">
        <div class="panel-head"><h3>أفضل المنتجات بالمبيعات</h3><span class="muted">حسب رقم المعاملات</span></div>
        ${topRevenue.length ? `<div class="chart-box"><canvas id="anTop" aria-label="أفضل المنتجات"></canvas></div>` : '<div class="empty-admin">مازال ما كاين حتى بيع</div>'}
      </div>
      <div class="panel">
        <div class="panel-head"><h3>المبيعات حسب القسم</h3></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>القسم</th><th>الباكيات</th><th>المبيعات</th></tr></thead><tbody>
          ${catRows.length ? catRows.map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${c.qty}</td><td class="num"><b>${fmt(c.revenue)}</b></td></tr>`).join('') : '<tr><td colspan="3"><div class="empty-admin">ما كاين حتى بيع</div></td></tr>'}
        </tbody></table></div>
      </div>
    </div>

    <div class="panels half">
      <div class="panel">
        <div class="panel-head"><h3>حالات الطلبيات</h3></div>
        ${statusList.map((x) => `<div class="list-row"><span class="rank">${icon('orders', 'ico-sm')}</span><span>${esc(x.label)}</span><b class="num">${x.count}</b></div>`).join('')}
      </div>
      <div class="panel">
        <div class="panel-head"><h3>أفضل العملاء</h3></div>
        ${bestCustomers.length ? bestCustomers.map((c, i) => `<div class="list-row"><span class="rank">${i + 1}</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span><b class="num">${fmt(c.total)}</b></div>`).join('') : '<div class="empty-admin">ما كاين حتى عميل</div>'}
      </div>
    </div>`;

  $('#exportSales').addEventListener('click', exportSalesCsv);

  const ok = await ensureChart();
  if (!ok) return;
  const fontTick = { color: '#8ba295', font: { family: CHART_FONT, size: 10 } };
  A.charts.push(new window.Chart($('#anRev'), {
    type: 'line',
    data: {
      labels: days.map((d) => d.day),
      datasets: [{
        data: days.map((d) => d.revenue),
        borderColor: '#a3e635', borderWidth: 2.5, tension: 0.38, fill: true,
        pointRadius: 0, pointHoverRadius: 4, pointBackgroundColor: '#a3e635',
        backgroundColor: (ctx) => {
          const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 250);
          g.addColorStop(0, 'rgba(163,230,53,.32)');
          g.addColorStop(1, 'rgba(163,230,53,0)');
          return g;
        },
      }],
    },
    options: chartOptions(),
  }));
  A.charts.push(new window.Chart($('#anStatus'), {
    type: 'doughnut',
    data: {
      labels: statusList.map((x) => x.label),
      datasets: [{ data: statusList.map((x) => x.count), backgroundColor: ['#a3e635', '#fbbf24', '#f59e0b', '#2dd4bf', '#34d399', '#f87171'], borderColor: '#17261e', borderWidth: 2 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '62%',
      plugins: { legend: { position: 'bottom', labels: { color: '#cfe0d6', font: { family: CHART_FONT, size: 10 }, boxWidth: 10, padding: 12 } } },
    },
  }));
  const topEl = $('#anTop');
  if (topEl) {
    A.charts.push(new window.Chart(topEl, {
      type: 'bar',
      data: {
        labels: topRevenue.map((row) => row.name),
        datasets: [{ data: topRevenue.map((row) => row.revenue), backgroundColor: 'rgba(163,230,53,.6)', hoverBackgroundColor: '#a3e635', borderRadius: 6, barThickness: 14 }],
      },
      options: { ...chartOptions(), indexAxis: 'y', scales: { x: { grid: { display: false }, ticks: fontTick }, y: { grid: { display: false }, ticks: { ...fontTick, color: '#cfe0d6' } } } },
    }));
  }
}

/* ── realtime ───────────────────────────────────────────────────────────── */
function startRealtime() {
  D.subscribeOrders(async (payload) => {
    await loadAll();
    if (payload?.type === 'new' && payload.order) {
      toast(`طلبية جديدة: ${payload.order.order_number} · ${fmt(payload.order.total)}`, 'ok', 5000);
      A.notifications++;
    }
    if (A.page === 'orders') renderOrders();
    if (A.page === 'dashboard') renderDashboard();
  });
}

boot();
