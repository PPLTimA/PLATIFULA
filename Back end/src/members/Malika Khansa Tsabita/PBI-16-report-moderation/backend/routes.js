// PBI-16: admin report moderation.
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso } = require('../../../../core/time');

const adminOnly = { roles: ['admin'] };

function register(router) {
  router.get('/api/admin/reports', adminOnly, (ctx) => ctx.json(200, db.read('reports')));

  router.patch('/api/admin/reports/:id', adminOnly, async (ctx) => {
    const { status } = await ctx.body();
    if (!['Open', 'Resolved', 'Dismissed'].includes(status)) throw new HttpError(400, 'Status laporan tidak valid.');

    const reports = db.read('reports');
    const report = reports.find((item) => item.id === ctx.params.id);
    if (!report) throw new HttpError(404, 'Laporan tidak ditemukan.');
    Object.assign(report, { status, reviewedAt: nowIso(), reviewedBy: ctx.user.id });
    db.write('reports', reports);
    ctx.json(200, report);
  });
}

module.exports = { register };
