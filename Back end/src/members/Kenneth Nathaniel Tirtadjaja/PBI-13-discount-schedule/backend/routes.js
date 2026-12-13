// PBI-13: CRUD endpoints for retailer progressive discount schedules, minimum price, and manual price.
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { localNow, toMinutes } = require('../../../../core/time');
const { isExpired } = require('../../../../modules/products/products.service');
const { describeSchedule, effectivePrice, minutesToTime, validateScheduleConfig } = require('./pricing.service');

const retailerOnly = { roles: ['retailer'] };

function findOwnedProduct(productId, userId) {
  const products = db.read('products');
  const product = products.find((item) => item.id === productId && item.storeId === userId);
  if (!product) throw new HttpError(404, 'Produk tidak ditemukan.');
  return { products, product };
}

function resolveManualPrice(product, nextPriceInput) {
  if (nextPriceInput === undefined || nextPriceInput === '') return product.price;
  const price = Number(nextPriceInput);
  if (!Number.isFinite(price) || price < 1) {
    throw new HttpError(400, 'Harga promo manual harus minimal Rp 1.');
  }
  if (Number.isFinite(product.originalPrice) && price > product.originalPrice) {
    throw new HttpError(400, 'Harga promo manual tidak boleh melebihi harga normal.');
  }
  return price;
}

function saveSchedule(products, product, { price, minPrice, schedule }, now = localNow()) {
  const targetPrice = resolveManualPrice(product, price);
  const check = validateScheduleConfig(targetPrice, {
    minPrice,
    schedule,
    pickupStart: product.pickupStart,
    pickupEnd: product.pickupEnd,
  });
  if (check.problems) throw new HttpError(400, `Periksa kembali: ${check.problems.join(', ')}.`);
  product.price = targetPrice;
  product.minPrice = check.value.minPrice;
  product.schedule = check.value.schedule;
  product.currentPrice = effectivePrice(product, now);
  db.write('products', products);
  return describeSchedule(product, now, isExpired(product, now));
}

function normalizeParamTime(rawTime) {
  const minutes = toMinutes(String(rawTime || '').trim());
  if (minutes === null) throw new HttpError(400, 'Format jam tahap diskon tidak valid (gunakan HH:MM).');
  return minutesToTime(minutes);
}

function register(router) {
  router.get('/api/retailer/discount-schedules', retailerOnly, (ctx) => {
    const now = localNow();
    const items = db.read('products')
      .filter((product) => product.storeId === ctx.user.id)
      .map((product) => describeSchedule(product, now, isExpired(product, now)));
    ctx.json(200, items);
  });

  router.get('/api/retailer/products/:id/discount-schedule', retailerOnly, (ctx) => {
    const now = localNow();
    const { product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    ctx.json(200, describeSchedule(product, now, isExpired(product, now)));
  });

  router.put('/api/retailer/products/:id/discount-schedule', retailerOnly, async (ctx) => {
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const body = await ctx.body();
    const minPrice = body.minPrice !== undefined ? body.minPrice : product.minPrice;
    const schedule = body.schedule !== undefined ? body.schedule : product.schedule;
    ctx.json(200, saveSchedule(products, product, { price: body.price, minPrice, schedule }));
  });

  router.patch('/api/retailer/products/:id/discount-schedule/price', retailerOnly, async (ctx) => {
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const body = await ctx.body();
    if (body.price === undefined) throw new HttpError(400, 'Isi harga promo manual yang baru.');
    const minPrice = body.minPrice !== undefined ? body.minPrice : product.minPrice;
    ctx.json(200, saveSchedule(products, product, { price: body.price, minPrice, schedule: product.schedule }));
  });

  router.post('/api/retailer/products/:id/discount-schedule/steps', retailerOnly, async (ctx) => {
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const body = await ctx.body();
    const minutes = toMinutes(String(body.time ?? '').trim());
    if (minutes !== null && (product.schedule || []).some((step) => toMinutes(step.time) === minutes)) {
      throw new HttpError(409, 'Tahap diskon untuk jam tersebut sudah ada.');
    }
    const minPrice = body.minPrice !== undefined ? body.minPrice : product.minPrice;
    const schedule = [...(product.schedule || []), { time: body.time, price: body.price }];
    ctx.json(201, saveSchedule(products, product, { minPrice, schedule }));
  });

  router.patch('/api/retailer/products/:id/discount-schedule/steps/:time', retailerOnly, async (ctx) => {
    const targetTime = normalizeParamTime(ctx.params.time);
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const steps = (product.schedule || []).map((step) => ({ ...step }));
    const index = steps.findIndex((step) => {
      const m = toMinutes(step.time);
      return m !== null && minutesToTime(m) === targetTime;
    });
    if (index < 0) throw new HttpError(404, 'Tahap diskon tidak ditemukan.');

    const body = await ctx.body();
    steps[index] = {
      time: body.time !== undefined ? body.time : steps[index].time,
      price: body.price !== undefined ? body.price : steps[index].price,
    };
    const minPrice = body.minPrice !== undefined ? body.minPrice : product.minPrice;
    ctx.json(200, saveSchedule(products, product, { minPrice, schedule: steps }));
  });

  router.delete('/api/retailer/products/:id/discount-schedule/steps/:time', retailerOnly, (ctx) => {
    const targetTime = normalizeParamTime(ctx.params.time);
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const existing = product.schedule || [];
    const remaining = existing.filter((step) => {
      const m = toMinutes(step.time);
      return m === null || minutesToTime(m) !== targetTime;
    });
    if (remaining.length === existing.length) throw new HttpError(404, 'Tahap diskon tidak ditemukan.');
    ctx.json(200, saveSchedule(products, product, { minPrice: product.minPrice, schedule: remaining }));
  });

  router.delete('/api/retailer/products/:id/discount-schedule', retailerOnly, (ctx) => {
    const { products, product } = findOwnedProduct(ctx.params.id, ctx.user.id);
    const result = saveSchedule(products, product, { minPrice: 0, schedule: [] });
    ctx.json(200, { deleted: true, ...result });
  });
}

module.exports = { register };
