// PBI-20: no-show records and repeat-customer restrictions.
// No-show bisa ditandai manual oleh retailer, atau OTOMATIS saat batas pengambilan terlewat (sweepNoShows).
const config = require('../../../../config');
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso, zonedToEpoch } = require('../../../../core/time');
const { notify } = require('../../../../modules/notifications/notifications.service');
const { STATUS, isOpen, restoreStock } = require('../../../../modules/orders/orders.service');
const { pickupDeadlineDate } = require('../../../Harjuno/PBI-06-in-app-notifications/backend/reminders');

/** Menandai satu pesanan no-show: stok kembali, hitungan no-show customer naik, notifikasi terkirim. */
function applyNoShow(orders, order, { auto = false } = {}) {
  order.status = STATUS.NO_SHOW;
  order.noShowAt = nowIso();
  if (auto) order.autoNoShow = true;
  db.write('orders', orders);
  restoreStock(order);

  const users = db.read('users');
  const customer = users.find((account) => account.id === order.customerId);
  if (customer) {
    customer.noShowCount = (customer.noShowCount || 0) + 1;
    const blocked = customer.noShowCount >= config.noShowLimit;
    if (blocked) customer.suspended = true;
    db.write('users', users);
    const reason = auto ? `Pesanan ${order.productName} otomatis ditandai tidak diambil karena batas pengambilan terlewat` : 'Pesanan tidak diambil';
    notify(customer.id, blocked
      ? `Akunmu dibatasi karena ${config.noShowLimit} kali tidak mengambil pesanan.`
      : `${reason} (${customer.noShowCount}/${config.noShowLimit}).`, { type: 'warning', page: 'orders' });
  }
  if (auto) {
    notify(order.storeId, `Pesanan #${String(order.id).slice(0, 8).toUpperCase()} (${order.productName}) otomatis ditandai no-show karena tidak diambil sampai batas waktu. Stok dikembalikan.`, { type: 'info', page: 'orders' });
  }
}

/** Batas pengambilan pesanan (ms epoch), atau null bila tidak bisa dihitung. */
function pickupDeadlineMs(order, product) {
  const date = product ? pickupDeadlineDate(order, product) : null;
  return date ? zonedToEpoch(date, product.pickupEnd) : null;
}

/** Semua pesanan berjalan yang batas pengambilannya sudah lewat otomatis menjadi no-show. Mengembalikan jumlahnya. */
function sweepNoShows(nowMs = Date.now()) {
  const orders = db.read('orders');
  if (!orders.some(isOpen)) return 0;
  const products = new Map(db.read('products').map((product) => [product.id, product]));
  const overdue = orders.filter((order) => {
    if (!isOpen(order)) return false;
    const deadline = pickupDeadlineMs(order, products.get(order.productId));
    return deadline !== null && deadline <= nowMs;
  });
  overdue.forEach((order) => applyNoShow(orders, order, { auto: true }));
  return overdue.length;
}

function startNoShowSweeper(intervalMs = 60_000) {
  const run = () => {
    try { sweepNoShows(); } catch (error) { console.error(`[No-show otomatis] ${error.message}`); }
  };
  run();
  return setInterval(run, intervalMs).unref();
}

function markNoShow(ctx) {
  const orders = db.read('orders');
  const order = orders.find((item) => item.id === ctx.params.id);
  if (!order || order.storeId !== ctx.user.id || !isOpen(order)) {
    throw new HttpError(409, 'Pesanan tidak dapat ditandai no-show.');
  }
  applyNoShow(orders, order);
  ctx.json(200, order);
}

function register(router) {
  router.post('/api/retailer/orders/:id/no-show', { roles: ['retailer'] }, markNoShow);
}

module.exports = { register, markNoShow, sweepNoShows, startNoShowSweeper, pickupDeadlineMs };
