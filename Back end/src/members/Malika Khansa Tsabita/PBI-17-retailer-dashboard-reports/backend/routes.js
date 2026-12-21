// PBI-17: retailer sales and impact reports.
const { randomUUID } = require('node:crypto');
const db = require('../../../../core/database');
const { nowIso } = require('../../../../core/time');
const { text } = require('../../../../core/validate');
const { STATUS } = require('../../../../modules/orders/orders.service');

function register(router) {
  router.get('/api/retailer/reports', { roles: ['retailer'] }, (ctx) => {
    ctx.json(200, db.read('retailerReports').filter((report) => report.retailerId === ctx.user.id));
  });

  router.post('/api/retailer/reports', { roles: ['retailer'] }, async (ctx) => {
    const body = await ctx.body();
    const period = text(body.period) || nowIso().slice(0, 7);
    const orders = db.read('orders').filter((order) => order.storeId === ctx.user.id);
    const completed = orders.filter((order) => order.status === STATUS.COMPLETED);

    const report = {
      id: randomUUID(),
      retailerId: ctx.user.id,
      period,
      orders: orders.length,
      completed: completed.length,
      revenue: completed.reduce((sum, order) => sum + order.total, 0),
      commission: completed.reduce((sum, order) => sum + (order.commission || 0), 0),
      packsSaved: completed.reduce((sum, order) => sum + order.quantity, 0),
      createdAt: nowIso(),
    };
    const reports = db.read('retailerReports');
    reports.unshift(report);
    db.write('retailerReports', reports);
    ctx.json(201, report);
  });
}

module.exports = { register };
