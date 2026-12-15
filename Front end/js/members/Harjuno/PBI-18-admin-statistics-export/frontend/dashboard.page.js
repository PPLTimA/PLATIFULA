// Admin: ringkasan platform (PBI-18).
// Tampilan: banner "perlu tindakan", kartu KPI, antrean prioritas (verifikasi & laporan),
// komposisi akun, ringkasan keuangan, dan menu cepat. Semua data dari endpoint yang sudah ada.
(() => {
  const { formatRupiah, escapeHtml } = App.utils;
  const { head, stat } = App.ui;
  const icon = (name) => App.icons.get(name);
  const QUEUE_LIMIT = 4;

  const shortDate = (value) => (value
    ? new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    : '-');
  const oldestFirst = (field) => (a, b) => new Date(a[field] || 0) - new Date(b[field] || 0);
  const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
  const settled = (result, fallback) => (result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : fallback);

  const SHORTCUTS = [
    { page: 'moderation', icon: 'flag', title: 'Moderasi laporan', text: 'Periksa laporan produk dan ubah status review.', tone: 'rose' },
    { page: 'users', icon: 'users', title: 'Pengguna', text: 'Lihat akun, suspend, hapus, atau tambah admin baru.', tone: 'sky' },
    { page: 'verifications', icon: 'shield-check', title: 'Verifikasi retailer', text: 'Setujui, tolak, atau cabut verifikasi usaha.', tone: 'green' },
    { page: 'articles', icon: 'book', title: 'Artikel edukasi', text: 'Terbitkan panduan atau simpan sebagai draft.', tone: 'violet' },
    { page: 'commission', icon: 'percent', title: 'Komisi & settlement', text: 'Atur persentase, lihat saldo, catat settlement.', tone: 'amber' },
    { page: 'announcements', icon: 'megaphone', title: 'Pengumuman', text: 'Kirim pengumuman ke semua pengguna dan ekspor CSV.', tone: 'green' },
  ];

  function actionBanner(pending, openReports) {
    const total = pending + openReports;
    const done = total === 0;
    const title = done ? 'Semua terkendali' : `${total} hal menunggu keputusanmu`;
    const text = done
      ? 'Tidak ada verifikasi retailer maupun laporan produk yang perlu ditinjau saat ini.'
      : 'Selesaikan antrean di bawah supaya retailer cepat tayang dan laporan tidak menumpuk.';
    const chip = (count, label, page, name) => `
      <button type="button" class="adm-chip${count ? ' has-items' : ''}" data-goto="${page}">
        <span class="adm-chip-icon">${icon(name)}</span>
        <span class="adm-chip-body"><b>${count}</b><small>${label}</small></span>
        ${icon('arrow-up-right')}
      </button>`;
    return `
      <section class="adm-hero${done ? ' is-clear' : ''}">
        <div class="adm-hero-copy">
          <span class="adm-hero-kicker">${icon(done ? 'check-circle' : 'zap')} ${done ? 'Status antrean' : 'Perlu tindakan'}</span>
          <h2>${title}</h2>
          <p>${text}</p>
        </div>
        <div class="adm-hero-chips">
          ${chip(pending, 'Verifikasi menunggu', 'verifications', 'shield-check')}
          ${chip(openReports, 'Laporan terbuka', 'moderation', 'flag')}
        </div>
      </section>`;
  }

  function queueBlock({ title, name, page, rows, empty }) {
    const shown = rows.slice(0, QUEUE_LIMIT);
    const more = rows.length - shown.length;
    const body = shown.length
      ? `<ul class="adm-list">${shown.map((row) => `
          <li class="adm-row">
            <span class="adm-row-icon">${icon(name)}</span>
            <div class="adm-row-main"><b>${escapeHtml(row.title)}</b><small>${escapeHtml(row.sub)}</small></div>
            <button type="button" class="btn sm" data-goto="${page}">Tinjau</button>
          </li>`).join('')}</ul>${more > 0 ? `<p class="adm-more">+${more} lainnya di antrean</p>` : ''}`
      : `<div class="adm-empty">${icon('check-circle')}<span>${empty}</span></div>`;
    return `
      <div class="adm-queue-block">
        <div class="adm-queue-title"><b>${title}</b><span class="adm-count${rows.length ? '' : ' is-zero'}">${rows.length}</span></div>
        ${body}
      </div>`;
  }

  function compositionPanel(users, summary) {
    const customers = users.filter((u) => u.role === 'customer').length;
    const retailers = users.filter((u) => u.role === 'retailer').length;
    const admins = users.filter((u) => u.role === 'admin').length;
    const total = customers + retailers + admins || 1;
    const suspended = users.filter((u) => u.suspended).length;
    const noShow = users.reduce((n, u) => n + (u.noShowCount || 0), 0);
    const seg = (cls, count) => (count ? `<span class="adm-seg ${cls}" style="flex:${count}"></span>` : '');
    const legend = (cls, label, count) => `<li><i class="adm-dot ${cls}"></i>${label}<b>${count}</b><small>${pct(count, total)}%</small></li>`;
    return `
      <section class="panel adm-side">
        <div class="panel-head"><h2>Komposisi akun</h2><button class="link" data-goto="users">Kelola${icon('arrow-up-right')}</button></div>
        <div class="adm-bar" role="img" aria-label="Komposisi akun">${seg('c-customer', customers)}${seg('c-retailer', retailers)}${seg('c-admin', admins)}</div>
        <ul class="adm-legend">
          ${legend('c-customer', 'Customer', customers)}
          ${legend('c-retailer', 'Retailer', retailers)}
          ${legend('c-admin', 'Admin', admins)}
        </ul>
        <div class="adm-mini">
          <div><b>${suspended}</b><small>akun disuspend</small></div>
          <div><b>${noShow}</b><small>total no-show</small></div>
          <div><b>${summary.userCount}</b><small>total akun</small></div>
        </div>
      </section>`;
  }

  function financePanel(summary) {
    const rate = summary.grossSales ? ((summary.commissionTotal / summary.grossSales) * 100).toFixed(1).replace('.', ',') : '0';
    return `
      <section class="panel adm-finance-panel">
        <div class="panel-head"><h2>Ringkasan keuangan</h2><button class="link" data-goto="commission">Komisi${icon('arrow-up-right')}</button></div>
        <dl class="adm-finance">
          <div><dt>Penjualan selesai</dt><dd>${formatRupiah(summary.grossSales)}</dd></div>
          <div><dt>Komisi platform</dt><dd class="is-green">${formatRupiah(summary.commissionTotal)}<span class="adm-pill">${rate}%</span></dd></div>
          <div><dt>Total pesanan</dt><dd>${summary.orderCount}</dd></div>
        </dl>
      </section>`;
  }

  function shortcuts() {
    return `
      <div class="adm-section-head"><h2>Menu cepat</h2><p>Lompat langsung ke fitur pengelolaan platform.</p></div>
      <div class="adm-shortcuts">
        ${SHORTCUTS.map((item) => `
          <button type="button" class="adm-tile tone-${item.tone}" data-goto="${item.page}">
            <span class="adm-tile-icon">${icon(item.icon)}</span>
            <span class="adm-tile-body"><b>${item.title}</b><small>${item.text}</small></span>
            <span class="adm-tile-arrow">${icon('arrow-right')}</span>
          </button>`).join('')}
      </div>`;
  }

  async function render() {
    const [summaryRes, usersRes, verifRes, reportsRes] = await Promise.allSettled([
      App.api.get('/api/admin/summary'),
      App.api.get('/api/admin/users'),
      App.api.get('/api/admin/verifications'),
      App.api.get('/api/admin/reports'),
    ]);
    if (summaryRes.status === 'rejected') throw summaryRes.reason;
    const summary = summaryRes.value;
    const users = settled(usersRes, []);
    const pendingRows = settled(verifRes, [])
      .filter((item) => item.status === 'pending')
      .sort(oldestFirst('submittedAt'))
      .map((item) => ({ title: item.name, sub: `${item.ownerName ? `${item.ownerName} · ` : ''}diajukan ${shortDate(item.submittedAt)}` }));
    const reportRows = settled(reportsRes, [])
      .filter((item) => item.status === 'Open')
      .sort(oldestFirst('createdAt'))
      .map((item) => ({ title: item.productName || 'Produk', sub: `${item.reason || 'Laporan'} · ${shortDate(item.createdAt)}` }));
    const pending = pendingRows.length || summary.pendingVerifications || 0;
    const openReports = reportRows.length || summary.openReports || 0;

    return `
      ${head('PLATFORM MANAGEMENT', 'Ringkasan platform', 'Pantau akun, aktivitas pesanan, dan laporan produk.', App.adminExport ? App.adminExport.link() : '')}
      ${actionBanner(pending, openReports)}
      <div class="grid stats">
        ${stat('Total akun', summary.userCount, 'users', summary.customerCount, 'customer')}
        ${stat('Retailer', summary.retailerCount, 'store', `${summary.pendingVerifications} menunggu`, 'verifikasi usaha')}
        ${stat('Laporan terbuka', summary.openReports, 'flag', 'perlu review', 'laporan produk')}
        ${stat('Penjualan selesai', formatRupiah(summary.grossSales), 'wallet', formatRupiah(summary.commissionTotal), `komisi · ${summary.orderCount} pesanan`)}
      </div>
      <div class="adm-grid">
        <section class="panel adm-queue">
          <div class="panel-head"><h2>Antrean prioritas</h2><span class="adm-hint">Yang terlama di atas</span></div>
          ${queueBlock({ title: 'Verifikasi retailer', name: 'shield-check', page: 'verifications', rows: pendingRows, empty: 'Tidak ada pengajuan verifikasi yang menunggu.' })}
          ${queueBlock({ title: 'Laporan produk', name: 'flag', page: 'moderation', rows: reportRows, empty: 'Tidak ada laporan produk yang terbuka.' })}
        </section>
        ${compositionPanel(users, summary)}
      </div>
      ${financePanel(summary)}
      ${shortcuts()}`;
  }

  App.router.registerPage({ id: 'admin', label: 'Ringkasan platform', icon: '▦', roles: ['admin'], order: 10, render });
})();
