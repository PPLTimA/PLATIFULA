// PBI-21: product search, filters, and saved filter preferences.
const db = require('../../../../core/database');
const { toMinutes } = require('../../../../core/time');

const kilometers = (lat1, lng1, lat2, lng2) => {
  const rad = (degree) => (degree * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};

function filterCatalog(products, query, stores, now, isRetailer) {
  const search = (query.get('search') || '').toLowerCase();
  const category = query.get('category');
  const maxPrice = Number(query.get('maxPrice'));
  const radius = Number(query.get('radius'));
  const lat = Number(query.get('lat'));
  const lng = Number(query.get('lng'));

  return products.filter((product) => {
    const shownPrice = isRetailer ? product.currentPrice : product.price;
    if (category && product.category !== category) return false;
    if (search && !`${product.name} ${product.store}`.toLowerCase().includes(search)) return false;
    if (maxPrice && shownPrice > maxPrice) return false;
    if (query.get('halal') === '1' && !product.halal) return false;
    if (query.get('closingSoon') === '1') {
      const end = toMinutes(product.pickupEnd);
      if (end === null || end < now.minutes || end - now.minutes > 60) return false;
    }
    if (radius && Number.isFinite(lat) && Number.isFinite(lng)) {
      const store = stores.get(product.storeId);
      if (store?.latitude != null && kilometers(lat, lng, store.latitude, store.longitude) > radius) return false;
    }
    return true;
  });
}

function register(router) {
  router.get('/api/filters', (ctx) => {
    ctx.json(200, ctx.user.savedFilter || {});
  });

  router.put('/api/filters', async (ctx) => {
    const body = await ctx.body();
    const allowed = ['search', 'category', 'maxPrice', 'radius', 'halal', 'closingSoon'];
    const filter = Object.fromEntries(allowed.filter((key) => body[key]).map((key) => [key, body[key]]));
    const users = db.read('users');
    users.find((account) => account.id === ctx.user.id).savedFilter = filter;
    db.write('users', users);
    ctx.json(200, filter);
  });
}

module.exports = { register, filterCatalog };
