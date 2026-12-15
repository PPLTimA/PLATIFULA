// PBI-14: commission rate settings, idempotent per-order recording, and commission ledger CRUD.
const { randomUUID } = require('node:crypto');
const config = require('../../../../config');
const db = require('../../../../core/database');
const { nowIso } = require('../../../../core/time');
const { text } = require('../../../../core/validate');
const { STATUS } = require('../../../../modules/orders/orders.service');

const RATE_KIND = 'rate';
const RECORD_KIND = 'record';
const HISTORY_KIND = 'rate-history';

const isRateRow = (row) => row && (!row.kind || row.kind === RATE_KIND);
const isRecordRow = (row) => row && row.kind === RECORD_KIND;
const isHistoryRow = (row) => row && row.kind === HISTORY_KIND;

function parseRate(value) {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return null;
  return rate;
}

/** Mengambil pengaturan tarif komisi aktif beserta default platform. */
function getCommissionSettings() {
  const rows = db.read('commission');
  const active = rows.find(isRateRow);
  const history = rows.filter(isHistoryRow);
  const isCustom = Boolean(active && Number.isFinite(active.rate));
  return {
    rate: isCustom ? active.rate : config.defaultCommissionRate,
    defaultRate: config.defaultCommissionRate,
    isDefault: !isCustom,
    note: active?.note || '',
    updatedAt: active?.updatedAt || null,
    updatedBy: active?.updatedBy || null,
    history,
  };
}

/** Tarif komisi platform (persen) yang berlaku saat ini. */
function getCommissionRate() {
  return getCommissionSettings().rate;
}

/** Komisi (dibulatkan ke rupiah) dari sebuah nilai penjualan. */
const commissionFor = (total, rate = getCommissionRate()) => Math.round((total * rate) / 100);

/** Simpan atau perbarui tarif komisi aktif dan catat riwayat perubahan. */
function saveCommissionRate(rateInput, { userId = null, note = '' } = {}) {
  const rate = parseRate(rateInput);
  if (rate === null) return { error: 'Komisi harus berada pada rentang 0 sampai 100 persen.' };

  const timestamp = nowIso();
  const cleanNote = text(note);
  const rows = db.read('commission').filter((row) => !isRateRow(row));
  const settings = {
    id: 'active-rate',
    kind: RATE_KIND,
    rate,
    note: cleanNote,
    updatedAt: timestamp,
    updatedBy: userId,
  };
  const historyEntry = {
    id: randomUUID(),
    kind: HISTORY_KIND,
    rate,
    note: cleanNote || 'Tarif komisi diperbarui',
    createdAt: timestamp,
    createdBy: userId,
  };

  db.write('commission', [settings, historyEntry, ...rows]);
  return { value: getCommissionSettings() };
}

/** Hapus tarif kustom dan kembalikan ke tarif default platform. */
function resetCommissionRate({ userId = null } = {}) {
  const rows = db.read('commission').filter((row) => !isRateRow(row));
  const historyEntry = {
    id: randomUUID(),
    kind: HISTORY_KIND,
    rate: config.defaultCommissionRate,
    note: 'Reset ke tarif default platform',
    createdAt: nowIso(),
    createdBy: userId,
  };
  db.write('commission', [historyEntry, ...rows]);
  return getCommissionSettings();
}

function deleteRateHistory(historyId) {
  const rows = db.read('commission');
  const next = rows.filter((row) => !(isHistoryRow(row) && row.id === historyId));
  if (next.length === rows.length) return false;
  db.write('commission', next);
  return true;
}

function listCommissionRecords({ storeId = '', orderId = '' } = {}) {
  return db.read('commission')
    .filter(isRecordRow)
    .filter((record) => (!storeId || record.storeId === storeId) && (!orderId || record.orderId === orderId));
}

function findCommissionRecord(id) {
  return db.read('commission').find((row) => isRecordRow(row) && row.id === id) || null;
}

function findRecordByOrderId(orderId) {
  return db.read('commission').find((row) => isRecordRow(row) && row.orderId === orderId) || null;
}

/**
 * Mencatat komisi otomatis tepat sekali saat pesanan berstatus Completed.
 * Mengembalikan `{ created, record }`.
 */
function recordOrderCommission(order, { rate: explicitRate, note = 'Otomatis saat pesanan selesai', source = 'auto' } = {}) {
  const existing = findRecordByOrderId(order.id);
  if (existing) {
    if (order.commission === undefined) {
      order.commissionRate = existing.rate;
      order.commission = existing.amount;
      order.commissionRecordedAt = existing.createdAt;
    }
    return { created: false, record: existing };
  }

  const rate = explicitRate !== undefined ? explicitRate : getCommissionRate();
  const amount = commissionFor(order.total, rate);
  const timestamp = nowIso();

  Object.assign(order, {
    commissionRate: rate,
    commission: amount,
    commissionRecordedAt: timestamp,
  });

  const record = {
    id: randomUUID(),
    kind: RECORD_KIND,
    orderId: order.id,
    productName: order.productName,
    storeId: order.storeId,
    storeName: order.store,
    customerName: order.customerName,
    orderTotal: order.total,
    rate,
    amount,
    note: text(note),
    source,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const rows = db.read('commission');
  const rateRows = rows.filter(isRateRow);
  const otherRows = rows.filter((row) => !isRateRow(row));
  db.write('commission', [...rateRows, record, ...otherRows]);
  return { created: true, record };
}

function syncOrderCommission(orderId, { rate, amount, recordedAt } = {}) {
  if (!orderId) return;
  const orders = db.read('orders');
  const order = orders.find((item) => item.id === orderId);
  if (!order) return;

  if (amount === null) {
    delete order.commission;
    delete order.commissionRate;
    delete order.commissionRecordedAt;
  } else {
    order.commissionRate = rate;
    order.commission = amount;
    if (recordedAt) order.commissionRecordedAt = recordedAt;
  }
  db.write('orders', orders);
}

/** Membuat catatan komisi baru (untuk pesanan selesai yang belum tercatat atau catatan manual). */
function createCommissionRecord(body) {
  const orderId = text(body.orderId);
  const note = text(body.note);

  if (orderId) {
    const orders = db.read('orders');
    const order = orders.find((item) => item.id === orderId);
    if (!order) return { status: 404, error: 'Pesanan tidak ditemukan.' };
    if (order.status !== STATUS.COMPLETED) {
      return { status: 409, error: 'Komisi hanya dapat dicatat untuk pesanan berstatus Completed.' };
    }
    if (findRecordByOrderId(order.id)) {
      return { status: 409, error: 'Komisi untuk pesanan ini sudah tercatat.' };
    }

    const rate = body.rate !== undefined && body.rate !== '' ? parseRate(body.rate) : getCommissionRate();
    if (rate === null) return { status: 400, error: 'Tarif komisi harus 0 sampai 100 persen.' };

    let explicitAmount = null;
    if (body.amount !== undefined && body.amount !== '') {
      const parsedAmount = Number(body.amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return { status: 400, error: 'Nominal komisi harus berupa angka non-negatif.' };
      }
      explicitAmount = Math.round(parsedAmount);
    }

    const result = recordOrderCommission(order, {
      rate,
      note: note || 'Dicatat manual oleh admin',
      source: 'manual',
    });
    if (explicitAmount !== null) {
      result.record.amount = explicitAmount;
      order.commission = explicitAmount;
      const rows = db.read('commission');
      const target = rows.find((row) => isRecordRow(row) && row.id === result.record.id);
      if (target) target.amount = explicitAmount;
      db.write('commission', rows);
    }
    db.write('orders', orders);
    return { value: result.record };
  }

  // Catatan manual terpisah (tanpa orderId)
  const storeId = text(body.storeId);
  const retailer = storeId
    ? db.read('users').find((account) => account.id === storeId && account.role === 'retailer')
    : null;
  if (storeId && !retailer) return { status: 404, error: 'Retailer tidak ditemukan.' };

  const orderTotal = body.orderTotal !== undefined && body.orderTotal !== '' ? Number(body.orderTotal) : 0;
  if (!Number.isFinite(orderTotal) || orderTotal < 0) {
    return { status: 400, error: 'Nilai transaksi harus berupa angka non-negatif.' };
  }
  const rate = body.rate !== undefined && body.rate !== '' ? parseRate(body.rate) : getCommissionRate();
  if (rate === null) return { status: 400, error: 'Tarif komisi harus 0 sampai 100 persen.' };

  const amount = body.amount !== undefined && body.amount !== ''
    ? Number(body.amount)
    : commissionFor(orderTotal, rate);
  if (!Number.isFinite(amount) || amount < 0) {
    return { status: 400, error: 'Nominal komisi harus berupa angka non-negatif.' };
  }

  const timestamp = nowIso();
  const record = {
    id: randomUUID(),
    kind: RECORD_KIND,
    orderId: null,
    productName: text(body.productName) || 'Penyesuaian komisi',
    storeId: retailer?.id || null,
    storeName: retailer?.store?.name || retailer?.name || text(body.storeName) || 'Platform',
    customerName: text(body.customerName) || '-',
    orderTotal,
    rate,
    amount: Math.round(amount),
    note: note || 'Catatan komisi manual',
    source: 'manual',
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const rows = db.read('commission');
  const rateRows = rows.filter(isRateRow);
  const otherRows = rows.filter((row) => !isRateRow(row));
  db.write('commission', [...rateRows, record, ...otherRows]);
  return { value: record };
}

function updateCommissionRecord(id, body) {
  const rows = db.read('commission');
  const record = rows.find((row) => isRecordRow(row) && row.id === id);
  if (!record) return { status: 404, error: 'Catatan komisi tidak ditemukan.' };

  let nextRate = record.rate;
  if (body.rate !== undefined) {
    const parsed = parseRate(body.rate);
    if (parsed === null) return { status: 400, error: 'Tarif komisi harus 0 sampai 100 persen.' };
    nextRate = parsed;
  }

  let nextAmount = record.amount;
  if (body.amount !== undefined && body.amount !== '') {
    const parsedAmount = Number(body.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return { status: 400, error: 'Nominal komisi harus berupa angka non-negatif.' };
    }
    nextAmount = Math.round(parsedAmount);
  } else if (body.rate !== undefined) {
    nextAmount = commissionFor(record.orderTotal, nextRate);
  }

  record.rate = nextRate;
  record.amount = nextAmount;
  if (body.note !== undefined) record.note = text(body.note);
  record.updatedAt = nowIso();

  db.write('commission', rows);
  syncOrderCommission(record.orderId, { rate: record.rate, amount: record.amount });
  return { value: record };
}

function deleteCommissionRecord(id) {
  const rows = db.read('commission');
  const target = rows.find((row) => isRecordRow(row) && row.id === id);
  if (!target) return null;

  db.write('commission', rows.filter((row) => row !== target));
  syncOrderCommission(target.orderId, { amount: null });
  return target;
}

module.exports = {
  commissionFor,
  createCommissionRecord,
  deleteCommissionRecord,
  deleteRateHistory,
  findCommissionRecord,
  findRecordByOrderId,
  getCommissionRate,
  getCommissionSettings,
  listCommissionRecords,
  recordOrderCommission,
  resetCommissionRate,
  saveCommissionRate,
  updateCommissionRecord,
};
