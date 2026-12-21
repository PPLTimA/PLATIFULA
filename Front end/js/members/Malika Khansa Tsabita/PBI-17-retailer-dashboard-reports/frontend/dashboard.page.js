// PBI-17: retailer stock, order, and impact dashboard.
(() => {
  const { escapeHtml: esc, formatRupiah, shortId } = App.utils;
  const { emptyState, head, panel, stat } = App.ui;

  function recentOrdersTable(orders) {
    if (!orders.length) {
      return emptyState('inbox', 'Belum ada pesanan', 'Pesanan terbaru akan muncul di sini saat transaksi pertama dibuat.');
    }
    return `<div class="table-wrap"><table>
      <thead><tr><th>Pesanan</th><th>Customer</th><th>Produk</th><th>Total</th><th>Status</th></tr></thead>
      <tbody>${orders.slice(0, 5).map((order) => `
        <tr>
          <td>#${esc(shortId(order.id))}</td>
          <td>${esc(order.customerName)}</td>
          <td>${esc(order.productName)} · ${order.quantity} pack</td>
          <td>${formatRupiah(order.total)}</td>
          <td><span class="badge ${order.status === 'Awaiting pickup' ? 'yellow' : ''}">${esc(order.status)}</span></td>
        </tr>`).join('')}
      </tbody></table></div>`;
  }

  async function render() {
    const [summary, orders] = await Promise.all([App.api.get('/api/dashboard'), App.api.get('/api/orders')]);
    const stats = [
      stat('Listing aktif', summary.activeListings, 'package', summary.totalStock, 'pack tersedia'),
      stat('Total stok', `${summary.totalStock} pack`, 'layers', summary.activeListings, 'listing aktif'),
      stat('Pesanan masuk', summary.orderCount, 'inbox', summary.completedCount, 'selesai'),
      stat('Penjualan selesai', formatRupiah(summary.grossSales), 'Rp', summary.rescuedPacks, 'pack terselamatkan'),
    ];

    return `
      ${head('RINGKASAN AKUN', `Halo, ${esc(App.state.user.name)}`,
        'Ringkasan produk dan pesanan gerai.',
        '<button class="btn primary" data-goto="products">Kelola produk</button>')}
      <section class="impact-banner retailer-impact">
        <img src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=960&q=80" alt="Bahan pangan segar untuk dibagikan dan diselamatkan">
        <div class="impact-shade"></div>
        <div class="impact-copy">
          <span class="impact-tag"><b>02</b> ZERO HUNGER</span>
          <h2>Surplus hari ini, kesempatan untuk semua.</h2>
          <p>${summary.activeListings} listing aktif · ${summary.totalStock} pack tersedia</p>
        </div>
        <button class="impact-action" data-goto="products" aria-label="Kelola produk">Kelola listing <span>${App.icons.get('arrow-up-right')}</span></button>
      </section>
      <div class="grid stats">${stats.join('')}</div>
      ${panel('Pesanan terbaru', recentOrdersTable(orders), ['Lihat semua', 'orders'])}`;
  }

  App.router.registerPage({ id: 'retailer', label: 'Dashboard gerai', icon: '▦', roles: ['retailer'], order: 10, render });
})();
