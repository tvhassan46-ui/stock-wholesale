/* ============================================================================
   Invoices — A4 sheet and 80 mm thermal receipt, with print support.
   ========================================================================== */
import { esc, money, fmtDate, openOverlay } from './ui.js';
import { icon } from './icons.js';

export function invoiceData(order, settings = {}) {
  const total = Number(order.total) || 0;
  const paid = Number(order.paid ?? (order.payment_status === 'paid' ? total : 0)) || 0;
  return {
    number: order.invoice_number || String(order.order_number || '').replace('ORD', 'INV'),
    order_number: order.order_number,
    date: order.created_at,
    customer: {
      name: order.customer_name || '—',
      shop: order.shop_name || '',
      phone: order.phone || '',
      address: order.address || '',
    },
    items: order.items || [],
    subtotal: Number(order.subtotal) || 0,
    discount: Number(order.discount) || 0,
    delivery: Number(order.delivery_fee) || 0,
    total,
    paid,
    balance: Math.round((total - paid) * 100) / 100,
    paidStatus: order.payment_status || (paid >= total && total > 0 ? 'paid' : 'unpaid'),
    store: {
      name: settings.store_name || 'stock',
      logo: settings.logo_url || '/assets/logo.svg',
      phone: settings.phone || '',
      email: settings.email || '',
      address: settings.address || '',
      info: settings.business_info || '',
      currency: settings.currency || 'د.م.',
    },
  };
}

const fmt = (order, settings) => money(order, settings.currency);

/* ── A4 ─────────────────────────────────────────────────────────────────── */
function a4Body(order, settings, d) {
  const cur = d.store.currency;
  return `
  <div class="inv-a4">
    <header class="inv-head">
      <div class="inv-brand">
        <img src="${esc(d.store.logo)}" alt="" />
        <div>
          <h1>${esc(d.store.name)}</h1>
          <p>${esc(d.store.address)}</p>
          <p>${esc(d.store.phone)}${d.store.email ? ' · ' + esc(d.store.email) : ''}</p>
        </div>
      </div>
      <div class="inv-meta">
        <div class="inv-title">فاتورة</div>
        <table>
          <tr><td>رقم الفاتورة</td><td><b>${esc(d.number)}</b></td></tr>
          <tr><td>رقم الطلبية</td><td>${esc(d.order_number || '—')}</td></tr>
          <tr><td>التاريخ</td><td>${fmtDate(d.date, true)}</td></tr>
          <tr><td>الحالة</td><td>${d.paidStatus === 'paid' ? 'مؤداة' : d.paidStatus === 'partial' ? 'جزئية' : 'غير مؤداة'}</td></tr>
        </table>
      </div>
    </header>

    <section class="inv-to">
      <h2>العميل</h2>
      <b>${esc(d.customer.name)}</b>${d.customer.shop ? ` — ${esc(d.customer.shop)}` : ''}
      <p>${esc(d.customer.phone)}</p>
      <p>${esc(d.customer.address)}</p>
    </section>

    <table class="inv-table">
      <thead>
        <tr>
          <th style="width:34px">#</th>
          <th>المنتج</th>
          <th>عدد الحبات</th>
          <th>الكمية</th>
          <th>ثمن الباكية</th>
          <th>المجموع</th>
        </tr>
      </thead>
      <tbody>
        ${d.items.map((it, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${esc(it.name_ar)}</td>
            <td>${Number(it.pack_qty) || 1}</td>
            <td>${Number(it.qty)}</td>
            <td>${fmt(it.pack_price, d.store)}</td>
            <td><b>${fmt(it.line_total, d.store)}</b></td>
          </tr>`).join('')}
      </tbody>
    </table>

    <div class="inv-bottom">
      <div class="inv-note">
        <h3>معلومات</h3>
        <p>${esc(d.store.info || 'شكرا على ثقتكم. هاد الفاتورة صادرة أوتوماتيكيا من منصة stock.')}</p>
        <p>طريقة الأداء: نقدا عند التوصيل.</p>
      </div>
      <table class="inv-totals">
        <tr><td>المجموع الفرعي</td><td>${fmt(d.subtotal, d.store)}</td></tr>
        <tr><td>روميز</td><td>-${fmt(d.discount, d.store)}</td></tr>
        <tr><td>التوصيل</td><td>${d.delivery === 0 ? 'مجاني' : fmt(d.delivery, d.store)}</td></tr>
        <tr class="grand"><td>المجموع الإجمالي</td><td>${fmt(d.total, d.store)}</td></tr>
        <tr><td>المدفوع</td><td>${fmt(d.paid, d.store)}</td></tr>
        <tr><td>الباقي</td><td><b>${fmt(d.balance, d.store)}</b></td></tr>
      </table>
    </div>

    <footer class="inv-foot">
      <div>توقيع العميل</div>
      <div>${esc(d.store.name)} · ${esc(cur)} · ${new Date().getFullYear()}</div>
      <div>الخاتم</div>
    </footer>
  </div>`;
}

/* ── 80 mm receipt ──────────────────────────────────────────────────────── */
function receiptBody(order, settings, d) {
  return `
  <div class="inv-80">
    <div class="r-center">
      <img src="${esc(d.store.logo)}" alt="" />
      <h1>${esc(d.store.name)}</h1>
      <p>${esc(d.store.phone)}</p>
      <p>${esc(d.store.address)}</p>
    </div>
    <div class="r-line"></div>
    <div class="r-row"><span>فاتورة</span><b>${esc(d.number)}</b></div>
    <div class="r-row"><span>التاريخ</span><span>${fmtDate(d.date, true)}</span></div>
    <div class="r-row"><span>العميل</span><span>${esc(d.customer.shop || d.customer.name)}</span></div>
    <div class="r-row"><span>الهاتف</span><span>${esc(d.customer.phone)}</span></div>
    <div class="r-line"></div>
    ${d.items.map((it) => `
      <div class="r-item">
        <div>${esc(it.name_ar)}</div>
        <div class="r-row"><span>${Number(it.qty)} × ${fmt(it.pack_price, d.store)}</span><b>${fmt(it.line_total, d.store)}</b></div>
      </div>`).join('')}
    <div class="r-line"></div>
    <div class="r-row"><span>المجموع</span><span>${fmt(d.subtotal, d.store)}</span></div>
    <div class="r-row"><span>الروميز</span><span>-${fmt(d.discount, d.store)}</span></div>
    <div class="r-row"><span>التوصيل</span><span>${d.delivery === 0 ? 'مجاني' : fmt(d.delivery, d.store)}</span></div>
    <div class="r-row r-total"><span>الإجمالي</span><b>${fmt(d.total, d.store)}</b></div>
    <div class="r-row"><span>المدفوع</span><span>${fmt(d.paid, d.store)}</span></div>
    <div class="r-row"><span>الباقي</span><b>${fmt(d.balance, d.store)}</b></div>
    <div class="r-line"></div>
    <p class="r-center">شكرا على تعاملكم معنا</p>
    <p class="r-center small">stock</p>
  </div>`;
}

const css = `
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: "Cairo", Tahoma, sans-serif; color:#101a14; background:#fff; direction: rtl; }
  img { max-width:100%; }
  .inv-a4 { padding: 4px; font-size: 12.5px; direction: rtl; }
  .inv-head { display:flex; justify-content:space-between; gap:20px; border-bottom:3px solid #65a30d; padding-bottom:14px; }
  .inv-brand { display:flex; gap:12px; align-items:flex-start; }
  .inv-brand img { width:56px; height:56px; border-radius:14px; }
  .inv-brand h1 { margin:0; font-size:19px; }
  .inv-brand p { margin:1px 0; font-size:11px; color:#4b5563; }
  .inv-meta { min-width:215px; }
  .inv-title { font-size:22px; font-weight:800; color:#65a30d; text-align:left; margin-bottom:4px; }
  .inv-meta table { width:100%; font-size:11px; border-collapse:collapse; }
  .inv-meta td { padding:1px 0; color:#4b5563; }
  .inv-meta td:last-child { text-align:left; color:#101a14; }
  .inv-to { margin:16px 0; padding:10px 14px; background:#f3f6fb; border-radius:10px; font-size:11.5px; }
  .inv-to h2 { margin:0 0 4px; font-size:11px; color:#6b7280; font-weight:600; }
  .inv-to p { margin:1px 0; color:#374151; }
  .inv-table { width:100%; border-collapse:collapse; font-size:11.5px; }
  .inv-table th { background:#101a14; color:#fff; padding:8px 9px; text-align:right; font-weight:600; font-size:11px; }
  .inv-table td { padding:8px 9px; border-bottom:1px solid #e5e7eb; }
  .inv-table tbody tr:nth-child(even) { background:#f8fafc; }
  .inv-bottom { display:flex; gap:18px; margin-top:16px; align-items:flex-start; }
  .inv-note { flex:1; font-size:10.5px; color:#4b5563; }
  .inv-note h3 { margin:0 0 4px; font-size:11px; color:#111827; }
  .inv-note p { margin:0 0 4px; line-height:1.6; }
  .inv-totals { width:260px; border-collapse:collapse; font-size:11.5px; }
  .inv-totals td { padding:5px 8px; border-bottom:1px solid #e5e7eb; }
  .inv-totals td:last-child { text-align:left; font-weight:600; }
  .inv-totals .grand td { background:#eff6ff; color:#4d7c0f; font-weight:800; font-size:13px; border-bottom:2px solid #65a30d; }
  .inv-foot { display:flex; justify-content:space-between; gap:16px; margin-top:26px; padding-top:12px; border-top:1px dashed #cbd5e1; font-size:10.5px; color:#6b7280; }
  .inv-foot div { min-width:120px; }

  .inv-80 { width:72mm; font-size:10.5px; direction:rtl; padding:2mm; }
  .inv-80 img { width:42px; height:42px; border-radius:10px; }
  .r-center { text-align:center; }
  .inv-80 h1 { font-size:13px; margin:4px 0 2px; }
  .inv-80 p { margin:1px 0; font-size:9.5px; }
  .inv-80 .small { font-size:8.5px; color:#6b7280; }
  .r-line { border-top:1px dashed #9ca3af; margin:5px 0; }
  .r-row { display:flex; justify-content:space-between; gap:8px; font-size:9.8px; padding:1.5px 0; }
  .r-item { padding:2.5px 0; border-bottom:1px dotted #e5e7eb; }
  .r-item div:first-child { font-weight:600; font-size:9.8px; }
  .r-total { font-size:12px; border-top:1px solid #111827; margin-top:3px; padding-top:3px; }
  @media print { .inv-a4 { padding:0 } body { background:#fff } }
`;

export function invoiceHtml(order, settings, format = 'a4') {
  const d = invoiceData(order, settings);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <title>${esc(d.number)}</title>
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
    <style>${css}
      @page { size: ${format === '80' ? '80mm auto' : 'A4'}; margin: ${format === '80' ? '4mm' : '12mm'}; }
    </style></head><body>
    ${format === '80' ? receiptBody(order, settings, d) : a4Body(order, settings, d)}
    <script>window.onload=function(){setTimeout(function(){window.print()},350)}<\/script>
    </body></html>`;
}

export function printInvoice(order, settings, format = 'a4') {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(invoiceHtml(order, settings, format));
  doc.close();
  setTimeout(() => iframe.remove(), 60000);
}

/** Screen preview with A4 and 80 mm print buttons. */
export function openInvoice(order, settings = {}, { onClose } = {}) {
  if (!order) return;
  const d = invoiceData(order, settings);
  const ov = openOverlay(`
    <div class="sheet-head">
      <h3>${esc(d.number)}</h3>
      <button class="icon-btn" data-close style="width:34px;height:34px" aria-label="سد">${icon('close')}</button>
    </div>
    <div style="background:#e8edf6;border-radius:14px;padding:10px;overflow:auto;max-height:52svh">
      <div class="inv-screen" style="background:#fff;color:#101a14;border-radius:8px;overflow:hidden">
        <style>${css}</style>
        ${a4Body(order, settings, d)}
      </div>
    </div>
    <div class="row" style="gap:8px;margin-top:12px">
      <button class="btn btn-primary" style="flex:1" data-print-a4>${icon('printer')} A4</button>
      <button class="btn btn-ghost" style="flex:1" data-print-80>${icon('printer')} 80mm</button>
    </div>`, { onClose });
  ov.querySelector('[data-print-a4]').addEventListener('click', () => printInvoice(order, settings, 'a4'));
  ov.querySelector('[data-print-80]').addEventListener('click', () => printInvoice(order, settings, '80'));
}
