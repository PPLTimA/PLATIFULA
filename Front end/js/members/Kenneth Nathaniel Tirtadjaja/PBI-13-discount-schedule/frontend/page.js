// PBI-13: retailer page for full CRUD of progressive discount schedules and minimum price.
(() => {
  const { escapeHtml: esc, formatRupiah } = App.utils;
  const { badge, emptyState, head, panel, stat, toast } = App.ui;

  let items = [];
  let activeProductId = null;

  const STATUS_LABEL = {
    active: { text: 'Aktif', tone: '' },
    upcoming: { text: 'Akan datang', tone: 'yellow' },
    passed: { text: 'Lewat', tone: 'gray' },
  };

  function renderStepChip(productId, step) {
    const meta = STATUS_LABEL[step.status] || STATUS_LABEL.upcoming;
    const priceText = step.clampedToMin
      ? `${formatRupiah(step.effectiveStepPrice)} <small class="muted">(min)</small>`
      : formatRupiah(step.price);
    return `
      <span class="ds-step-chip is-${esc(step.status)}">
        <b>${esc(step.time)}</b>
        <span>${priceText}</span>
        ${badge(meta.text, meta.tone)}
        <button class="ds-step-del" type="button" data-ds-delete-step="${esc(step.time)}" data-product-id="${esc(productId)}" title="Hapus tahap ${esc(step.time)}" aria-label="Hapus tahap ${esc(step.time)}">×</button>
      </span>`;
  }

  function renderProductCard(item) {
    const hasConfig = item.schedule.length > 0 || item.minPrice > 0;
    const statusBadges = [
      item.isDiscounted ? badge('Diskon aktif') : '',
      item.expired ? badge('Kedaluwarsa', 'red') : item.quantity < 1 ? badge('Habis', 'yellow') : '',
    ].filter(Boolean).join(' ');

    const nextText = item.nextStep
      ? `${esc(item.nextStep.time)} → ${formatRupiah(item.nextStep.effectiveStepPrice)}`
      : item.schedule.length ? 'Tahap akhir tercapai' : 'Belum dijadwalkan';

    return `
      <article class="ds-card" data-ds-card="${esc(item.productId)}">
        <div class="ds-card-top">
          <div>
            <div class="ds-card-title">
              <h3>${esc(item.name)}</h3>
              ${statusBadges}
            </div>
            <p class="ds-card-sub">
              ${esc(item.category || '-')} · Stok ${item.quantity} pack
              ${item.pickupEnd ? `· Pickup s/d ${esc(item.pickupEnd)}` : ''}
              ${item.expiryDate ? `· Kedaluwarsa ${esc(item.expiryDate)}` : ''}
            </p>
          </div>
          <div class="btn-row">
            <button class="btn sm primary" type="button" data-ds-edit="${esc(item.productId)}">${hasConfig ? 'Ubah jadwal' : '+ Atur jadwal'}</button>
            ${hasConfig ? `<button class="btn sm danger" type="button" data-ds-clear="${esc(item.productId)}">Hapus jadwal</button>` : ''}
          </div>
        </div>
        <div class="ds-metrics">
          <div class="ds-metric"><small>Harga promo awal</small><b>${formatRupiah(item.basePrice)}</b></div>
          <div class="ds-metric"><small>Harga berlaku kini</small><b class="${item.isDiscounted ? 'is-active' : ''}">${formatRupiah(item.currentPrice)}</b></div>
          <div class="ds-metric"><small>Harga terendah</small><b>${item.minPrice > 0 ? formatRupiah(item.minPrice) : 'Rp 0 (tanpa batas)'}</b></div>
          <div class="ds-metric"><small>Tahap berikutnya</small><b>${nextText}</b></div>
        </div>
        <div class="ds-timeline">
          ${item.schedule.length
            ? item.schedule.map((step) => renderStepChip(item.productId, step)).join('')
            : '<span class="muted">Belum ada jadwal diskon bertahap.</span>'}
        </div>
      </article>`;
  }

  function renderEditor(product) {
    if (!product) return '';
    return `
      <section class="panel" id="dsEditorPanel">
        <div class="panel-head">
          <h2>Atur jadwal diskon & harga terendah</h2>
          <button class="link" type="button" data-ds-close-editor>Tutup ×</button>
        </div>
        <form id="discountScheduleForm" data-product-id="${esc(product.productId)}">
          <div class="form-grid">
            <div class="form-field">
              <label>Pilih produk</label>
              <select class="field" name="productId" id="dsProductSelect">
                ${items.map((item) => `<option value="${esc(item.productId)}" ${item.productId === product.productId ? 'selected' : ''}>${esc(item.name)} (${formatRupiah(item.basePrice)})</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>Info harga & pickup</label>
              <div class="ds-editor-meta">
                <span>Harga normal: <b>${formatRupiah(product.originalPrice)}</b></span>
                <span>Berlaku kini: <b>${formatRupiah(product.currentPrice)}</b></span>
                <span>Jam pickup: <b>${esc(product.pickupStart ? `${product.pickupStart}–${product.pickupEnd}` : product.pickupEnd ? `s/d ${product.pickupEnd}` : '-')}</b></span>
              </div>
            </div>
            <div class="form-field">
              <label>Harga promo manual (Rp)</label>
              <input class="field" name="price" type="number" min="1" max="${esc(product.originalPrice)}" required value="${esc(product.basePrice)}">
              <small class="ds-hint">Ubah harga dasar produk secara manual bila diperlukan.</small>
            </div>
            ${App.discountSchedule.field(product)}
          </div>
          <div class="btn-row">
            <button class="btn primary" type="submit">Simpan jadwal diskon</button>
            <button class="btn" type="button" data-ds-close-editor>Batal</button>
          </div>
          <div class="auth-error" role="alert"></div>
        </form>
      </section>`;
  }

  function openEditor(productId) {
    activeProductId = productId || items[0]?.productId || null;
    const container = document.getElementById('dsEditorWrap');
    const selected = items.find((item) => item.productId === activeProductId);
    if (!container || !selected) return;
    container.innerHTML = renderEditor(selected);
    container.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function render() {
    items = await App.api.get('/api/retailer/discount-schedules');
    if (activeProductId && !items.some((item) => item.productId === activeProductId)) {
      activeProductId = null;
    }

    const scheduledCount = items.filter((item) => item.schedule.length > 0).length;
    const activeDiscountCount = items.filter((item) => item.isDiscounted).length;
    const totalSteps = items.reduce((sum, item) => sum + item.schedule.length, 0);

    const actions = items.length
      ? '<button class="btn primary" type="button" data-ds-open-editor>+ Atur jadwal produk</button><button class="btn" type="button" data-goto="products">Kelola produk</button>'
      : '<button class="btn primary" type="button" data-goto="products">+ Tambah produk</button>';

    const listBody = items.length
      ? `<div class="ds-product-list">${items.map(renderProductCard).join('')}</div>`
      : emptyState('percent', 'Belum ada produk surplus', 'Tambahkan produk surplus terlebih dahulu untuk mengatur jadwal diskon bertahap dan harga terendah.', '<button class="btn primary" type="button" data-goto="products">Tambah produk</button>');

    return {
      html: `
        ${head('HARGA DINAMIS', 'Jadwal diskon bertahap', 'Atur penurunan harga otomatis menjelang tutup dan jaga batas harga terendah.', actions)}
        <div class="stats">
          ${stat('Total produk', items.length, 'package', `${scheduledCount} berjadwal`, 'Listing gerai')}
          ${stat('Produk berjadwal', scheduledCount, 'clock', `${totalSteps} tahap`, 'Total aturan jam')}
          ${stat('Sedang diskon', activeDiscountCount, 'percent', 'Otomatis aktif', 'Mengikuti jam saat ini')}
          ${stat('Batas aman aktif', items.filter((item) => item.minPrice > 0).length, 'shield-check', 'Harga terendah', 'Terlindungi floor price')}
        </div>
        <div id="dsEditorWrap">${activeProductId ? renderEditor(items.find((item) => item.productId === activeProductId)) : ''}</div>
        ${panel('Daftar jadwal diskon per produk', listBody)}`,
    };
  }

  App.events.on('click', '[data-ds-open-editor]', () => openEditor(items[0]?.productId));
  App.events.on('click', '[data-ds-edit]', (button) => openEditor(button.dataset.dsEdit));
  App.events.on('click', '[data-ds-close-editor]', () => {
    activeProductId = null;
    const wrap = document.getElementById('dsEditorWrap');
    if (wrap) wrap.innerHTML = '';
  });

  App.events.on('change', '#dsProductSelect', (select) => {
    openEditor(select.value);
  });

  App.events.onSubmit('#discountScheduleForm', async (form) => {
    const productId = form.dataset.productId;
    const priceInput = form.querySelector('[name="price"]');
    const payload = {
      ...(priceInput ? { price: Number(priceInput.value) } : {}),
      ...App.discountSchedule.values(form),
    };
    await App.api.put(`/api/retailer/products/${encodeURIComponent(productId)}/discount-schedule`, payload);
    activeProductId = null;
    await App.router.refresh();
    toast('Jadwal diskon, harga manual, dan harga terendah tersimpan.');
  });

  App.events.on('click', '[data-ds-delete-step]', async (button) => {
    const productId = button.dataset.productId;
    const time = button.dataset.dsDeleteStep;
    await App.api.delete(`/api/retailer/products/${encodeURIComponent(productId)}/discount-schedule/steps/${encodeURIComponent(time)}`);
    await App.router.refresh();
    toast(`Tahap diskon jam ${time} dihapus.`);
  });

  App.events.on('click', '[data-ds-clear]', async (button) => {
    if (!window.confirm('Hapus seluruh jadwal diskon dan reset harga terendah produk ini?')) return;
    await App.api.delete(`/api/retailer/products/${encodeURIComponent(button.dataset.dsClear)}/discount-schedule`);
    if (activeProductId === button.dataset.dsClear) activeProductId = null;
    await App.router.refresh();
    toast('Jadwal diskon produk direset.');
  });

  App.router.registerPage({
    id: 'discount-schedule',
    label: 'Jadwal diskon',
    icon: 'percent',
    roles: ['retailer'],
    order: 25,
    render,
  });
})();
