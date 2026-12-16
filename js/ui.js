/* Small shared UI toolkit: DOM helpers, money, dates, toasts, sheets, dialogs. */
import { icon } from './icons.js';
import { t } from './i18n.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Escape untrusted text before it goes into innerHTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function money(n, currency = 'د.م.') {
  const v = Number(n);
  if (!Number.isFinite(v)) return `0.00 ${currency}`;
  const fixed = v.toFixed(2);
  return `${fixed} ${currency}`;
}

export function compact(n) {
  const v = Number(n) || 0;
  if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(Math.round(v));
}

const pad = (n) => String(n).padStart(2, '0');
export function fmtDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const base = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  return withTime ? `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}` : base;
}

export function normalizePhone(value) {
  let v = String(value || '').replace(/[^\d+]/g, '');
  if (v.startsWith('+212')) v = '0' + v.slice(4);
  else if (v.startsWith('00212')) v = '0' + v.slice(5);
  else if (v.startsWith('212') && v.length > 9) v = '0' + v.slice(3);
  return v;
}
export const isValidPhone = (v) => /^0[5-7]\d{8}$/.test(normalizePhone(v));

export function debounce(fn, wait = 250) {
  let id;
  return (...args) => { clearTimeout(id); id = setTimeout(() => fn(...args), wait); };
}

export function toast(message, type = 'info', ms = 2800) {
  let wrap = $('.toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
  }
  const name = type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'info';
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(name)}<span>${esc(message)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 240);
  }, ms);
}

/* ── overlay stack ──────────────────────────────────────────────────────── */
const overlays = [];

export function openOverlay(contentHtml, { center = false, sheet = true, onClose = null } = {}) {
  const ov = document.createElement('div');
  ov.className = `overlay ${center ? 'center' : ''}`;
  ov.innerHTML = `<div class="${sheet ? 'sheet' : 'modal'}" role="dialog" aria-modal="true">${contentHtml}</div>`;
  document.body.appendChild(ov);
  overlays.push({ ov, onClose });
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => ov.classList.add('open'));
  ov.addEventListener('click', (e) => { if (e.target === ov) closeOverlay(); });
  ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOverlay(); });
  setTimeout(() => ov.querySelector('button, input, textarea, a')?.focus({ preventScroll: true }), 120);
  return ov;
}

export function closeOverlay() {
  const top = overlays.pop();
  if (!top) return;
  top.ov.classList.remove('open');
  setTimeout(() => top.ov.remove(), 260);
  if (!overlays.length) document.body.classList.remove('no-scroll');
  try { top.onClose?.(); } catch { /* ignore */ }
}

export function confirmDialog({ title, message, confirmText = 'تأكيد', cancelText = 'إلغاء', danger = false }) {
  return new Promise((resolve) => {
    const ov = openOverlay(`
      <div class="modal-head"><h3>${esc(title)}</h3>
        <button class="icon-btn" data-x style="width:34px;height:34px">${icon('close')}</button></div>
      <p class="muted" style="font-size:13px;line-height:1.7">${esc(message)}</p>
      <div class="row" style="margin-top:18px;justify-content:flex-end">
        <button class="btn btn-ghost" data-x>${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmText)}</button>
      </div>`, { center: true, sheet: false });
    const done = (val) => { closeOverlay(); resolve(val); };
    ov.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => done(false)));
    ov.querySelector('[data-ok]').addEventListener('click', () => done(true));
  });
}

/* ── domain helpers ─────────────────────────────────────────────────────── */
export const priceOf = (p) => Math.round(Number(p.pack_price) * (1 - Number(p.discount || 0) / 100) * 100) / 100;
export const unitOf = (p) => Math.round((priceOf(p) / (Number(p.pack_qty) || 1)) * 100) / 100;
export const savingsOf = (p) => {
  const retail = Number(p.retail_unit_price || 0) * Number(p.pack_qty || 1);
  if (!retail) return Math.round((Number(p.pack_price) - priceOf(p)) * 100) / 100;
  return Math.max(0, Math.round((retail - priceOf(p)) * 100) / 100);
};
export const stockState = (p) => (p.stock_qty <= 0 ? 'out' : p.stock_qty <= p.min_stock ? 'low' : 'in');

export const STATUSES = ['new', 'confirming', 'preparing', 'ready', 'delivered', 'cancelled'];
export const statusMeta = (status) => ({
  new: { key: 'status_new', cls: 'badge-blue' },
  confirming: { key: 'status_confirming', cls: 'badge-amber' },
  preparing: { key: 'status_preparing', cls: 'badge-amber' },
  ready: { key: 'status_ready', cls: 'badge-green' },
  delivered: { key: 'status_delivered', cls: 'badge-green' },
  cancelled: { key: 'status_cancelled', cls: 'badge-red' },
}[status] || { key: 'status_new', cls: 'badge-blue' });

export const statusLabel = (status) => t(statusMeta(status).key);

export function skeletonCards(n = 8) {
  return Array.from({ length: n }, () => `
    <div class="pcard skel">
      <div class="thumb skeleton"></div>
      <div class="body">
        <div class="skeleton" style="height:12px;width:88%"></div>
        <div class="skeleton" style="height:12px;width:60%"></div>
        <div class="skeleton" style="height:16px;width:50%;margin-top:6px"></div>
        <div class="skeleton" style="height:32px;width:100%;margin-top:8px"></div>
      </div>
    </div>`).join('');
}

export function emptyState(iconName, title, text, action = '') {
  return `<div class="empty">
    <div class="empty-ico">${icon(iconName, 'ico-lg')}</div>
    <h3>${esc(title)}</h3>
    ${text ? `<p>${esc(text)}</p>` : ''}
    ${action}
  </div>`;
}

export function download(filename, content, type = 'text/csv;charset=utf-8') {
  const blob = new Blob(['\ufeff' + content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const waLink = (phone, text) => {
  const p = String(phone || '').replace(/\D/g, '').replace(/^0/, '212');
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
};
