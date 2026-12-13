// PBI-13: scheduler setiap 5 menit zona WIB untuk Auto Price Update dan Expire Product.
const db = require('../../../../core/database');
const { localNow, nowIso } = require('../../../../core/time');
const { isExpired } = require('../../../../modules/products/products.service');
const { effectivePrice } = require('./pricing.service');

const WIB_TIMEZONE = 'Asia/Jakarta';
const FIVE_MINUTES_MS = 5 * 60_000;

const wibNow = (date = new Date()) => localNow(date, WIB_TIMEZONE);

function runProductScheduleTick(now = wibNow()) {
  const products = db.read('products');
  let changed = false;
  let updatedPrices = 0;
  let expiredCount = 0;

  products.forEach((product) => {
    if (product.status !== 'Expired' && isExpired(product, now)) {
      product.status = 'Expired';
      product.expiredAt = nowIso();
      changed = true;
      expiredCount += 1;
      return;
    }

    if (product.status !== 'Expired') {
      const nextPrice = effectivePrice(product, now);
      if (product.currentPrice !== nextPrice) {
        product.currentPrice = nextPrice;
        product.autoPriceUpdatedAt = nowIso();
        changed = true;
        updatedPrices += 1;
      }
    }
  });

  if (changed) db.write('products', products);
  return { updatedPrices, expiredCount };
}

function markExpiredProducts(now = wibNow()) {
  return runProductScheduleTick(now).expiredCount;
}

function startProductScheduler(intervalMs = FIVE_MINUTES_MS) {
  runProductScheduleTick();
  return setInterval(() => runProductScheduleTick(), intervalMs).unref();
}

module.exports = {
  FIVE_MINUTES_MS,
  WIB_TIMEZONE,
  markExpiredProducts,
  runProductScheduleTick,
  startProductScheduler,
};
