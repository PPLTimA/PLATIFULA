// PBI-15: public store reviews and ratings.
const db = require('../../../../core/database');

function register(router) {
  router.get('/api/reviews', { auth: 'none' }, (ctx) => {
    const storeId = ctx.query.get('storeId');
    ctx.json(200, db.read('reviews').filter((review) => !storeId || review.storeId === storeId));
  });
}

module.exports = { register };
