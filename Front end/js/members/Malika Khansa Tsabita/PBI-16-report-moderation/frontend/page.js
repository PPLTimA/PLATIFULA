// Admin: moderasi laporan produk dari customer.
(() => {
  const { escapeHtml: esc, formatDateTime } = App.utils;
  const { badge, emptyState, head, panel, toast } = App.ui;

  async function render() {
    const reports = await App.api.get('/api/admin/reports');
    const rows = reports.map((report) => `
      <article class="store-row">
        <div>
          <h3>${esc(report.productName)}</h3>
          <p>${esc(report.reason)} · ${esc(report.details || 'Tanpa keterangan')}</p>
          <small>${formatDateTime(report.createdAt)}</small>
        </div>
        <div class="store-actions">
          ${badge(report.status, report.status === 'Open' ? 'yellow' : '')}
          ${report.status === 'Open' ? `
            <button class="btn sm primary" data-review-report="${esc(report.id)}" data-status="Resolved">Selesaikan</button>
            <button class="btn sm" data-review-report="${esc(report.id)}" data-status="Dismissed">Tutup</button>` : ''}
        </div>
      </article>`).join('');

    return `
      ${head('ADMIN / TRUST', 'Moderasi laporan', 'Tinjau laporan keamanan dan ketepatan listing.')}
      ${panel('Antrean laporan', rows || emptyState('shield-check', 'Antrean bersih', 'Laporan baru akan muncul di sini untuk ditinjau.'))}`;
  }

  App.events.on('click', '[data-review-report]', async (button) => {
    await App.api.patch(`/api/admin/reports/${encodeURIComponent(button.dataset.reviewReport)}`, { status: button.dataset.status });
    await App.router.refresh();
    toast('Status laporan diperbarui.');
  });

  App.router.registerPage({ id: 'moderation', label: 'Moderasi laporan', icon: '⚑', roles: ['admin'], order: 40, render });
})();
// PBI-16: admin report moderation.
