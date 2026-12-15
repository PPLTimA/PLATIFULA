// PBI-14: commission rates, per-order commission records (CRUD), balances, and settlements.
const { randomUUID } = require('node:crypto');
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso } = require('../../../../core/time');
const { text } = require('../../../../core/validate');
const { STATUS } = require('../../../../modules/orders/orders.service');
const {
  createCommissionRecord,
  deleteCommissionRecord,
  deleteRateHistory,
  findCommissionRecord,
  findRecordByOrderId,
  getCommissionSettings,
  listCommissionRecords,
  resetCommissionRate,
  saveCommissionRate,
  updateCommissionRecord,
} = require('./commission.service');

const adminOnly = { roles: ['admin'] };
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const completedOrders = () => db.read('orders').filter((order) => order.status === STATUS.COMPLETED);

function retailerBalances() {
  const completed = completedOrders();
  const settlements = db.read('settlements');
  return db.read('users').filter((account) => account.role === 'retailer').map((retailer) => {
    const sales = completed.filter((order) => order.storeId === retailer.id);
    const gross = sum(sales, (order) => order.total);
    const commission = sum(sales, (order) => order.commission || 0);
    const settled = sum(settlements.filter((item) => item.retailerId === retailer.id), (item) => item.amount);
    return {
      retailerId: retailer.id,
      retailerName: retailer.store?.name || retailer.name,
      grossSales: gross,
      commission,
      payable: gross - commission,
      settled,
      outstanding: gross - commission - settled,
    };
  });
}

async function handleSaveRate(ctx, statusCode) {
  const body = await ctx.body();
  const result = saveCommissionRate(body.rate, { userId: ctx.user.id, note: body.note });
  if (result.error) throw new HttpError(400, result.error);
  ctx.json(statusCode, result.value);
}

function register(router) {
  // CRUD Tarif Komisi
  router.get('/api/admin/commission', adminOnly, (ctx) => {
    ctx.json(200, getCommissionSettings());
  });

  router.post('/api/admin/commission', adminOnly, (ctx) => handleSaveRate(ctx, 201));
  router.put('/api/admin/commission', adminOnly, (ctx) => handleSaveRate(ctx, 200));
  router.patch('/api/admin/commission', adminOnly, (ctx) => handleSaveRate(ctx, 200));

  router.delete('/api/admin/commission', adminOnly, (ctx) => {
    ctx.json(200, { deleted: true, ...resetCommissionRate({ userId: ctx.user.id }) });
  });

  router.delete('/api/admin/commission/history/:id', adminOnly, (ctx) => {
    if (!deleteRateHistory(ctx.params.id)) {
      throw new HttpError(404, 'Riwayat tarif tidak ditemukan.');
    }
    ctx.json(200, { deleted: true });
  });

  // CRUD Catatan Komisi per Pesanan Selesai
  router.get('/api/admin/commissions', adminOnly, (ctx) => {
    const records = listCommissionRecords({
      storeId: ctx.query.get('storeId') || '',
      orderId: ctx.query.get('orderId') || '',
    });
    ctx.json(200, records);
  });

  router.get('/api/admin/commissions/eligible-orders', adminOnly, (ctx) => {
    const eligible = completedOrders().filter((order) => !findRecordByOrderId(order.id));
    ctx.json(200, eligible);
  });

  router.get('/api/admin/commissions/:id', adminOnly, (ctx) => {
    const record = findCommissionRecord(ctx.params.id);
    if (!record) throw new HttpError(404, 'Catatan komisi tidak ditemukan.');
    ctx.json(200, record);
  });

  router.post('/api/admin/commissions', adminOnly, async (ctx) => {
    const result = createCommissionRecord(await ctx.body());
    if (result.error) throw new HttpError(result.status || 400, result.error);
    ctx.json(201, result.value);
  });

  router.patch('/api/admin/commissions/:id', adminOnly, async (ctx) => {
    const result = updateCommissionRecord(ctx.params.id, await ctx.body());
    if (result.error) throw new HttpError(result.status || 400, result.error);
    ctx.json(200, result.value);
  });

  router.delete('/api/admin/commissions/:id', adminOnly, (ctx) => {
    const deleted = deleteCommissionRecord(ctx.params.id);
    if (!deleted) throw new HttpError(404, 'Catatan komisi tidak ditemukan.');
    ctx.json(200, { deleted: true, id: deleted.id });
  });

  // Saldo & Settlement Retailer
  router.get('/api/admin/balances', adminOnly, (ctx) => ctx.json(200, retailerBalances()));

  router.get('/api/admin/settlements', adminOnly, (ctx) => ctx.json(200, db.read('settlements')));

  router.post('/api/admin/settlements', adminOnly, async (ctx) => {
    const body = await ctx.body();
    const amount = Number(body.amount);
    const reference = text(body.reference);
    const retailer = db.read('users')
      .find((account) => account.id === String(body.retailerId || '') && account.role === 'retailer');
    if (!retailer || !Number.isFinite(amount) || amount < 1 || !reference) {
      throw new HttpError(400, 'Pilih retailer dan isi jumlah serta nomor referensi settlement.');
    }

    const settlement = {
      id: randomUUID(),
      retailerId: retailer.id,
      retailerName: retailer.store?.name || retailer.name,
      amount,
      reference,
      createdAt: nowIso(),
      createdBy: ctx.user.id,
    };
    const settlements = db.read('settlements');
    settlements.unshift(settlement);
    db.write('settlements', settlements);
    ctx.json(201, settlement);
  });
}

module.exports = { register };
