// PBI-14: commission rate CRUD, per-order commission ledger CRUD, balances, and settlements.
(() => {
  const { escapeHtml: esc, formatDateTime, formatRupiah, shortId } = App.utils;
  const { badge, emptyState, head, panel, stat, toast } = App.ui;

  let records = [];
  let eligibleOrders = [];
  let editingRecordId = null;

  function renderRecordEditor(settings) {
    const editing = editingRecordId ? records.find((item) => item.id === editingRecordId) : null;
    if (editing) {
      return `
        <div class="panel" id="commissionRecordPanel">
          <div class="panel-head">
            <h2>Ubah catatan komisi ${editing.orderId ? `#${esc(shortId(editing.orderId))}` : ''}</h2>
            <button class="link" type="button" data-close-commission-edit>Batal ×</button>
          </div>
          <form id="commissionRecordForm" data-record-id="${esc(editing.id)}">
            <div class="form-grid">
              <div class="form-field"><label>Gerai / Produk</label><input class="field" value="${esc(editing.storeName || '-')} · ${esc(editing.productName || '-')}" disabled></div>
              <div class="form-field"><label>Nilai penjualan (Rp)</label><input class="field" name="orderTotal" type="number" value="${esc(editing.orderTotal || 0)}" disabled></div>
              <div class="form-field"><label>Tarif komisi (%)</label><input class="field" name="rate" type="number" min="0" max="100" step="0.1" required value="${esc(editing.rate)}"></div>
              <div class="form-field"><label>Nominal komisi (Rp, kosongkan untuk hitung otomatis)</label><input class="field" name="amount" type="number" min="0" value="${esc(editing.amount)}"></div>
              <div class="form-field full"><label>Catatan</label><input class="field" name="note" value="${esc(editing.note || '')}" placeholder="Alasan penyesuaian atau catatan audit"></div>
            </div>
            <div class="btn-row">
              <button class="btn primary" type="submit">Simpan perubahan</button>
              <button class="btn" type="button" data-close-commission-edit>Batal</button>
            </div>
            <div class="auth-error" role="alert"></div>
          </form>
        </div>`;
    }

    const orderOptions = eligibleOrders.map((order) => `
      <option value="${esc(order.id)}">#${esc(shortId(order.id))} · ${esc(order.store)} · ${esc(order.productName)} (${formatRupiah(order.total)})</option>`).join('');

    return `
      <form id="commissionCreateForm">
        <div class="form-grid">
          <div class="form-field full">
            <label>Pesanan selesai yang belum tercatat (opsional untuk penyesuaian manual)</label>
            <select class="field" name="orderId">
              <option value="">-- Catatan manual tanpa ID pesanan --</option>
              ${orderOptions}
            </select>
          </div>
          <div class="form-field"><label>Nilai transaksi (Rp, jika manual)</label><input class="field" name="orderTotal" type="number" min="0" placeholder="0"></div>
          <div class="form-field"><label>Tarif (%)</label><input class="field" name="rate" type="number" min="0" max="100" step="0.1" value="${esc(settings.rate)}" required></div>
          <div class="form-field"><label>Nominal komisi (Rp, opsional)</label><input class="field" name="amount" type="number" min="0" placeholder="Otomatis dari tarif"></div>
          <div class="form-field"><label>Catatan</label><input class="field" name="note" placeholder="Catatan pencatatan komisi"></div>
        </div>
        <button class="btn primary" type="submit">Catat komisi</button>
        <div class="auth-error" role="alert"></div>
      </form>`;
  }

  async function render() {
    const [settings, ledger, eligible, settlements, balances] = await Promise.all([
      App.api.get('/api/admin/commission'),
      App.api.get('/api/admin/commissions'),
      App.api.get('/api/admin/commissions/eligible-orders'),
      App.api.get('/api/admin/settlements'),
      App.api.get('/api/admin/balances'),
    ]);
    records = ledger;
    eligibleOrders = eligible;
    if (editingRecordId && !records.some((item) => item.id === editingRecordId)) editingRecordId = null;

    const totalCommission = records.reduce((sum, item) => sum + (item.amount || 0), 0);
    const autoCount = records.filter((item) => item.source === 'auto').length;

    const rateHistoryRows = (settings.history || []).map((entry) => `
      <tr>
        <td><b>${esc(entry.rate)}%</b></td>
        <td>${esc(entry.note || '-')}</td>
        <td>${formatDateTime(entry.createdAt)}</td>
        <td><button class="link" type="button" data-delete-rate-history="${esc(entry.id)}">Hapus</button></td>
      </tr>`).join('');

    const recordRows = records.map((item) => `
      <tr>
        <td>${item.orderId ? `#${esc(shortId(item.orderId))}` : badge('Manual', 'gray')}</td>
        <td>${esc(item.storeName || '-')}</td>
        <td>${esc(item.productName || '-')}</td>
        <td>${formatRupiah(item.orderTotal)}</td>
        <td>${esc(item.rate)}%</td>
        <td><b>${formatRupiah(item.amount)}</b></td>
        <td>${badge(item.source === 'auto' ? 'Otomatis' : 'Manual', item.source === 'auto' ? '' : 'yellow')}</td>
        <td>${esc(item.note || '-')}</td>
        <td>${formatDateTime(item.createdAt)}</td>
        <td>
          <button class="link" type="button" data-edit-commission="${esc(item.id)}">Ubah</button>
          <button class="link" type="button" data-delete-commission="${esc(item.id)}">Hapus</button>
        </td>
      </tr>`).join('');

    const balanceRows = balances.map((item) => `
      <tr>
        <td>${esc(item.retailerName)}</td>
        <td>${formatRupiah(item.grossSales)}</td>
        <td>${formatRupiah(item.commission)}</td>
        <td>${formatRupiah(item.settled)}</td>
        <td><b>${formatRupiah(item.outstanding)}</b></td>
        <td>${item.outstanding > 0 ? `<button class="btn sm" type="button" data-settle="${esc(item.retailerId)}" data-amount="${item.outstanding}">Isi form</button>` : ''}</td>
      </tr>`).join('');

    const settlementRows = settlements.map((item) => `
      <tr><td>${esc(item.retailerName)}</td><td>${formatRupiah(item.amount)}</td><td>${esc(item.reference)}</td><td>${formatDateTime(item.createdAt)}</td></tr>`).join('');

    return `
      ${head('ADMIN / FINANCE', 'Komisi & settlement', 'Tetapkan tarif komisi, kelola catatan komisi per pesanan selesai, dan catat settlement.')}
      <div class="stats">
        ${stat('Tarif komisi aktif', `${settings.rate}%`, 'percent', settings.isDefault ? 'Tarif default' : 'Tarif kustom', `Default platform ${settings.defaultRate}%`)}
        ${stat('Total komisi tercatat', formatRupiah(totalCommission), 'wallet', `${records.length} catatan`, `${autoCount} otomatis`)}
        ${stat('Pesanan siap dicatat', eligibleOrders.length, 'inbox', 'Status Completed', 'Belum punya catatan komisi')}
        ${stat('Riwayat settlement', settlements.length, 'check-circle', 'Transfer tercatat', 'Pembayaran ke retailer')}
      </div>
      <div class="grid two-col">
        ${panel(`Tarif komisi ${settings.isDefault ? '(Default)' : '(Kustom)'}`, `
          <form id="commissionForm">
            <div class="form-field"><label>Persentase (%)</label><input class="field" name="rate" type="number" min="0" max="100" step="0.1" required value="${esc(settings.rate)}"></div>
            <div class="form-field"><label>Catatan perubahan (opsional)</label><input class="field" name="note" value="${esc(settings.note || '')}" placeholder="Mis. Penyesuaian tarif kuartal ini"></div>
            <div class="btn-row">
              <button class="btn primary" type="submit">Simpan tarif</button>
              ${!settings.isDefault ? `<button class="btn danger" type="button" data-reset-commission>Reset ke default (${settings.defaultRate}%)</button>` : ''}
            </div>
            <div class="auth-error" role="alert"></div>
          </form>
          <p class="muted">Tarif berlaku otomatis untuk pesanan yang diselesaikan setelah perubahan.</p>`)}
        ${panel('Catat settlement', `
          <form id="settlementForm">
            <div class="form-field"><label>Retailer</label>
              <select class="field" name="retailerId" required>
                ${balances.map((item) => `<option value="${esc(item.retailerId)}">${esc(item.retailerName)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field"><label>Jumlah (Rp)</label><input class="field" name="amount" type="number" min="1" required></div>
            <div class="form-field"><label>Referensi transfer</label><input class="field" name="reference" required></div>
            <button class="btn primary" type="submit">Catat settlement</button>
            <div class="auth-error" role="alert"></div>
          </form>`)}
      </div>
      ${editingRecordId ? renderRecordEditor(settings) : panel('Catat komisi pesanan / manual', renderRecordEditor(settings))}
      ${panel('Catatan komisi per pesanan selesai', recordRows
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Pesanan</th><th>Retailer</th><th>Produk</th><th>Penjualan</th><th>Tarif</th><th>Komisi</th><th>Sumber</th><th>Catatan</th><th>Tanggal</th><th>Aksi</th></tr></thead>
            <tbody>${recordRows}</tbody></table></div>`
        : emptyState('percent', 'Belum ada catatan komisi', 'Komisi tercatat otomatis saat retailer menyelesaikan pesanan dengan kode pickup.', '', true))}
      ${panel('Riwayat perubahan tarif komisi', rateHistoryRows
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Tarif</th><th>Catatan</th><th>Tanggal</th><th>Aksi</th></tr></thead>
            <tbody>${rateHistoryRows}</tbody></table></div>`
        : emptyState('clock', 'Belum ada riwayat perubahan tarif', 'Perubahan tarif komisi akan tercatat di sini.', '', true))}
      ${panel('Saldo retailer', balanceRows
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Retailer</th><th>Penjualan</th><th>Komisi</th><th>Sudah dibayar</th><th>Sisa dibayar</th><th></th></tr></thead>
            <tbody>${balanceRows}</tbody></table></div>`
        : emptyState('store', 'Belum ada retailer', 'Saldo muncul setelah ada retailer terdaftar.'))}
      ${panel('Riwayat settlement', settlementRows
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Retailer</th><th>Jumlah</th><th>Referensi</th><th>Tanggal</th></tr></thead>
            <tbody>${settlementRows}</tbody></table></div>`
        : emptyState('wallet', 'Belum ada settlement', 'Settlement yang dicatat akan muncul dalam riwayat ini.'))}`;
  }

  App.events.onSubmit('#commissionForm', async (form, values) => {
    await App.api.put('/api/admin/commission', { rate: Number(values.rate), note: values.note });
    await App.router.refresh();
    toast('Tarif komisi tersimpan.');
  });

  App.events.on('click', '[data-reset-commission]', async () => {
    if (!window.confirm('Kembalikan tarif komisi ke nilai default platform?')) return;
    await App.api.delete('/api/admin/commission');
    await App.router.refresh();
    toast('Tarif komisi dikembalikan ke default.');
  });

  App.events.on('click', '[data-delete-rate-history]', async (button) => {
    await App.api.delete(`/api/admin/commission/history/${encodeURIComponent(button.dataset.deleteRateHistory)}`);
    await App.router.refresh();
    toast('Riwayat tarif dihapus.');
  });

  App.events.onSubmit('#commissionCreateForm', async (form, values) => {
    await App.api.post('/api/admin/commissions', {
      orderId: values.orderId || undefined,
      orderTotal: values.orderTotal === '' ? undefined : Number(values.orderTotal),
      rate: Number(values.rate),
      amount: values.amount === '' ? undefined : Number(values.amount),
      note: values.note,
    });
    await App.router.refresh();
    toast('Catatan komisi ditambahkan.');
  });

  App.events.on('click', '[data-edit-commission]', async (button) => {
    editingRecordId = button.dataset.editCommission;
    await App.router.refresh();
  });

  App.events.on('click', '[data-close-commission-edit]', async () => {
    editingRecordId = null;
    await App.router.refresh();
  });

  App.events.onSubmit('#commissionRecordForm', async (form, values) => {
    const id = form.dataset.recordId;
    await App.api.patch(`/api/admin/commissions/${encodeURIComponent(id)}`, {
      rate: Number(values.rate),
      amount: values.amount === '' ? undefined : Number(values.amount),
      note: values.note,
    });
    editingRecordId = null;
    await App.router.refresh();
    toast('Catatan komisi diperbarui.');
  });

  App.events.on('click', '[data-delete-commission]', async (button) => {
    if (!window.confirm('Hapus catatan komisi ini?')) return;
    await App.api.delete(`/api/admin/commissions/${encodeURIComponent(button.dataset.deleteCommission)}`);
    if (editingRecordId === button.dataset.deleteCommission) editingRecordId = null;
    await App.router.refresh();
    toast('Catatan komisi dihapus.');
  });

  App.events.onSubmit('#settlementForm', async (form, values) => {
    await App.api.post('/api/admin/settlements', { ...values, amount: Number(values.amount) });
    await App.router.refresh();
    toast('Settlement dicatat.');
  });

  App.events.on('click', '[data-settle]', (button) => {
    const form = document.getElementById('settlementForm');
    form.retailerId.value = button.dataset.settle;
    form.amount.value = button.dataset.amount;
    form.reference.focus();
  });

  App.router.registerPage({ id: 'commission', label: 'Komisi & settlement', icon: '％', roles: ['admin'], order: 80, render });
})();
// PBI-14: commission and settlement management.
