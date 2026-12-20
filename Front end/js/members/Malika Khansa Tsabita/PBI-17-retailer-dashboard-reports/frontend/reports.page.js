// PBI-17: retailer sales and impact reporting.
(() => {
  const { escapeHtml: esc, formatDateTime, formatRupiah } = App.utils;
  const { emptyState, head, panel, toast } = App.ui;

  async function render() {
    const periodic = await App.api.get('/api/retailer/reports');

    const periodRows = periodic.map((item) => `
      <tr>
        <td>${esc(item.period)}</td>
        <td>${item.orders}</td>
        <td>${item.completed}</td>
        <td>${item.packsSaved}</td>
        <td>${formatRupiah(item.revenue)}</td>
        <td>${formatRupiah(item.commission || 0)}</td>
        <td>${formatDateTime(item.createdAt)}</td>
      </tr>`).join('');

    const periodPanel = panel('Laporan penjualan per periode', `
      <form id="periodReportForm" class="btn-row">
        <input class="field" name="period" type="month" required value="${new Date().toISOString().slice(0, 7)}">
        <button class="btn primary" type="submit">Buat laporan</button>
      </form>
      ${periodRows
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Periode</th><th>Pesanan</th><th>Selesai</th><th>Pack</th><th>Pendapatan</th><th>Komisi</th><th>Dibuat</th></tr></thead>
            <tbody>${periodRows}</tbody></table></div>`
        : emptyState('bar-chart', 'Belum ada laporan periode', 'Buat laporan untuk merangkum penjualan gerai.', '', true)}`);

    return `
      ${head('PENJUALAN', 'Laporan gerai', 'Pantau ringkasan penjualan dan dampak gerai.')}
      ${periodPanel}`;
  }

  App.events.onSubmit('#periodReportForm', async (form, values) => {
    await App.api.post('/api/retailer/reports', values);
    await App.router.refresh();
    toast('Laporan dibuat.');
  });

  App.router.registerPage({ id: 'reports', label: 'Laporan gerai', icon: '⚑', roles: ['retailer'], order: 70, render });
})();
