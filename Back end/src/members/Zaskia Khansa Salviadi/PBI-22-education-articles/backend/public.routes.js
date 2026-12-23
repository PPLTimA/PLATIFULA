// PBI-22: public educational article listing.
const db = require('../../../../core/database');

function register(router) {
  router.get('/api/articles', (ctx) => {
    ctx.json(200, db.read('articles').filter((article) => article.status === 'Published'));
  });
}

module.exports = { register };
