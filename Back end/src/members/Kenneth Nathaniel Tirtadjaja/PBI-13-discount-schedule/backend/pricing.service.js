// PBI-13: calculate, validate, and describe a retailer's progressive discount schedule.
const { localNow, toMinutes } = require('../../../../core/time');

const minutesToTime = (minutes) => {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
};

function sanitizeMinPrice(minPrice) {
  if (minPrice === undefined || minPrice === null || minPrice === '') return 0;
  return Number(minPrice);
}

/**
 * Menormalkan dan memvalidasi `minPrice` serta array `schedule` terhadap harga dasar produk.
 * Mengembalikan `{ value: { minPrice, schedule } }` atau `{ problems: string[] }`.
 */
function validateScheduleConfig(basePrice, { minPrice, schedule, pickupStart, pickupEnd } = {}) {
  const problems = [];
  const normalizedMinPrice = sanitizeMinPrice(minPrice);

  if (!Number.isFinite(normalizedMinPrice) || normalizedMinPrice < 0 || (Number.isFinite(basePrice) && normalizedMinPrice > basePrice)) {
    problems.push('harga terendah');
  }

  const startMin = pickupStart ? toMinutes(pickupStart) : null;
  const endMin = pickupEnd ? toMinutes(pickupEnd) : null;

  const rawSteps = Array.isArray(schedule) ? schedule : [];
  const normalizedSteps = [];
  const seenMinutes = new Set();
  let hasInvalidStep = false;
  let hasDuplicateTime = false;
  let exceedsBasePrice = false;
  let outsidePickupWindow = false;

  rawSteps.forEach((step) => {
    const rawTime = String(step?.time ?? '').trim();
    const minutes = toMinutes(rawTime);
    const price = Number(step?.price);
    if (minutes === null || !Number.isFinite(price) || price <= 0) {
      hasInvalidStep = true;
      return;
    }
    if (seenMinutes.has(minutes)) {
      hasDuplicateTime = true;
    }
    seenMinutes.add(minutes);
    if (Number.isFinite(basePrice) && price > basePrice) {
      exceedsBasePrice = true;
    }
    if (startMin !== null && endMin !== null && startMin <= endMin) {
      if (minutes < startMin || minutes > endMin) outsidePickupWindow = true;
    } else {
      if (startMin !== null && minutes < startMin) outsidePickupWindow = true;
      if (endMin !== null && minutes > endMin) outsidePickupWindow = true;
    }
    normalizedSteps.push({
      time: minutesToTime(minutes),
      price,
      _minutes: minutes,
    });
  });

  if (hasInvalidStep) problems.push('jadwal diskon (format [{"time":"18:00","price":8000}])');
  if (hasDuplicateTime) problems.push('jam pada jadwal diskon tidak boleh duplikat');
  if (exceedsBasePrice) problems.push('harga jadwal diskon tidak boleh melebihi harga promo');
  if (outsidePickupWindow) problems.push('jam jadwal diskon harus berada dalam jam pengambilan');

  normalizedSteps.sort((a, b) => a._minutes - b._minutes);

  for (let i = 1; i < normalizedSteps.length; i += 1) {
    if (normalizedSteps[i].price > normalizedSteps[i - 1].price) {
      problems.push('harga jadwal diskon harus bertahap turun atau tetap');
      break;
    }
  }

  if (problems.length) return { problems };

  return {
    value: {
      minPrice: normalizedMinPrice,
      schedule: normalizedSteps.map(({ time, price }) => ({ time, price })),
    },
  };
}

function effectivePrice(product, now = localNow()) {
  const basePrice = Number(product?.price);
  if (!Number.isFinite(basePrice)) return 0;

  const floor = Math.min(basePrice, Math.max(0, Number(product?.minPrice) || 0));
  let price = basePrice;

  (product?.schedule || [])
    .map((step) => ({
      minutes: toMinutes(step?.time),
      price: Number(step?.price),
    }))
    .filter((step) => step.minutes !== null && Number.isFinite(step.price) && step.price > 0)
    .sort((a, b) => a.minutes - b.minutes)
    .forEach((step) => {
      if (step.minutes <= now.minutes) {
        price = Math.min(basePrice, Math.max(step.price, floor));
      }
    });

  return price;
}

/** Bentuk detail jadwal diskon per produk beserta status tiap tahap (active/passed/upcoming). */
function describeSchedule(product, now = localNow(), expired = false) {
  const basePrice = Number(product.price) || 0;
  const minPrice = Math.min(basePrice, Math.max(0, Number(product.minPrice) || 0));
  const currentPrice = effectivePrice(product, now);

  const sorted = (product.schedule || [])
    .map((step) => ({
      time: String(step?.time ?? '').trim(),
      minutes: toMinutes(step?.time),
      price: Number(step?.price),
    }))
    .filter((step) => step.minutes !== null && Number.isFinite(step.price) && step.price > 0)
    .sort((a, b) => a.minutes - b.minutes);

  let activeIndex = -1;
  sorted.forEach((step, index) => {
    if (step.minutes <= now.minutes) activeIndex = index;
  });

  const steps = sorted.map((step, index) => ({
    time: minutesToTime(step.minutes),
    price: step.price,
    effectiveStepPrice: Math.min(basePrice, Math.max(step.price, minPrice)),
    clampedToMin: step.price < minPrice,
    status: index === activeIndex ? 'active' : index < activeIndex ? 'passed' : 'upcoming',
  }));

  const nextStep = steps.find((step) => step.status === 'upcoming') || null;
  const activeStep = activeIndex >= 0 ? steps[activeIndex] : null;

  return {
    productId: product.id,
    name: product.name,
    category: product.category,
    quantity: product.quantity,
    basePrice,
    originalPrice: Number(product.originalPrice) || basePrice,
    minPrice,
    currentPrice,
    isDiscounted: currentPrice < basePrice,
    pickupStart: product.pickupStart || '',
    pickupEnd: product.pickupEnd || '',
    expiryDate: product.expiryDate || '',
    expired,
    activeStep,
    nextStep,
    schedule: steps,
  };
}

module.exports = {
  describeSchedule,
  effectivePrice,
  minutesToTime,
  validateScheduleConfig,
};
