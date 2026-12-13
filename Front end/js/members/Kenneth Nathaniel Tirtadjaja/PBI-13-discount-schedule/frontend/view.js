// PBI-13: interactive builder for progressive discount schedules and minimum floor price.
(() => {
  const { escapeHtml: esc, formatRupiah } = App.utils;
  const { toast } = App.ui;

  const scheduleToText = (schedule = []) => schedule.map((step) => `${step.time}=${step.price}`).join('\n');

  function parse(text) {
    return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const [time, price] = line.split('=').map((part) => part.trim());
      return { time, price: Number(price) };
    });
  }

  function toMinutes(time) {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(time || '').trim());
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  function minutesToTime(minutes) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
    const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
    const mm = String(clamped % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  function readContext(builder) {
    const form = builder.closest('form');
    const baseInput = form?.querySelector('[name="price"]');
    const startInput = form?.querySelector('[name="pickupStart"]');
    const endInput = form?.querySelector('[name="pickupEnd"]');
    const minInput = form?.querySelector('[name="minPrice"]');

    const baseRaw = baseInput ? baseInput.value : builder.dataset.basePrice;
    const startRaw = startInput ? startInput.value : builder.dataset.pickupStart;
    const endRaw = endInput ? endInput.value : builder.dataset.pickupEnd;
    const basePrice = Number(baseRaw);
    const minPrice = Number(minInput?.value || 0);

    return {
      basePrice: Number.isFinite(basePrice) && basePrice > 0 ? basePrice : 0,
      minPrice: Number.isFinite(minPrice) && minPrice > 0 ? minPrice : 0,
      pickupStart: String(startRaw || '').trim(),
      pickupEnd: String(endRaw || '').trim(),
    };
  }

  function describeRowMeta(time, price, context) {
    const { basePrice, minPrice, pickupStart, pickupEnd } = context;
    const notes = [];
    let tone = '';

    if (Number.isFinite(price) && price > 0) {
      if (basePrice > 0 && price > basePrice) {
        notes.push('Melebihi harga promo');
        tone = 'is-warn';
      } else if (minPrice > 0 && price < minPrice) {
        notes.push(`Dibatasi ke min ${formatRupiah(minPrice)}`);
        tone = 'is-warn';
      } else if (basePrice > 0) {
        const drop = Math.max(0, Math.round((1 - price / basePrice) * 100));
        notes.push(drop > 0 ? `Turun ${drop}%` : 'Sama dengan harga promo');
        tone = drop > 0 ? 'is-good' : '';
      }
    }

    const stepMin = toMinutes(time);
    const startMin = toMinutes(pickupStart);
    const endMin = toMinutes(pickupEnd);
    const outBefore = startMin !== null && stepMin !== null && stepMin < startMin;
    const outAfter = endMin !== null && stepMin !== null && stepMin > endMin;
    if (outBefore || outAfter) {
      notes.push(`Di luar jam pengambilan (${pickupStart || '00:00'}–${pickupEnd || '23:59'})`);
      tone = 'is-warn';
    }

    return { text: notes.join(' · ') || 'Isi jam & harga tahap', tone };
  }

  function buildPreviewHtml(steps, context) {
    const { basePrice, minPrice } = context;
    const valid = steps
      .map((step) => ({ time: step.time, minutes: toMinutes(step.time), price: Number(step.price) }))
      .filter((step) => step.minutes !== null && Number.isFinite(step.price) && step.price > 0)
      .sort((a, b) => a.minutes - b.minutes);

    if (!valid.length) {
      return minPrice > 0
        ? `<span>Batas harga terendah aktif: <b>${formatRupiah(minPrice)}</b>. Tambahkan tahap jam untuk menurunkan harga otomatis.</span>`
        : '<span>Tanpa jadwal diskon: harga tetap mengikuti harga promo awal.</span>';
    }

    const chips = valid.map((step) => {
      const effective = minPrice > 0 ? Math.max(step.price, Math.min(minPrice, basePrice || step.price)) : step.price;
      return `<span class="ds-preview-chip"><b>${esc(minutesToTime(step.minutes))}</b><span>${formatRupiah(effective)}</span></span>`;
    }).join('<span aria-hidden="true">→</span>');

    const startBadge = basePrice > 0
      ? `<span class="ds-preview-chip"><b>Awal</b><span>${formatRupiah(basePrice)}</span></span><span aria-hidden="true">→</span>`
      : '';
    return `<span>Simulasi alur harga:</span>${startBadge}${chips}`;
  }

  function renderStepRow(step = {}, context = { basePrice: 0, minPrice: 0, pickupEnd: '' }) {
    const time = String(step.time || '').trim();
    const price = step.price ?? '';
    const meta = describeRowMeta(time, Number(price), context);
    return `
      <div class="ds-row" data-ds-row>
        <input class="field" type="time" data-ds-time value="${esc(time)}" required aria-label="Jam mulai tahap">
        <input class="field" type="number" min="1" step="1" data-ds-price value="${esc(price)}" placeholder="Harga tahap (Rp)" required aria-label="Harga tahap">
        <span class="ds-row-meta ${meta.tone}" data-ds-row-meta>${esc(meta.text)}</span>
        <button class="btn sm danger" type="button" data-ds-remove>Hapus</button>
      </div>`;
  }

  function refreshPreview(builder) {
    if (!builder) return;
    const context = readContext(builder);
    const rows = Array.from(builder.querySelectorAll('[data-ds-row]'));
    const steps = rows.map((row) => {
      const time = row.querySelector('[data-ds-time]')?.value || '';
      const price = Number(row.querySelector('[data-ds-price]')?.value);
      const meta = describeRowMeta(time, price, context);
      const metaEl = row.querySelector('[data-ds-row-meta]');
      if (metaEl) {
        metaEl.textContent = meta.text;
        metaEl.className = `ds-row-meta ${meta.tone}`;
      }
      return { time, price };
    });

    const empty = builder.querySelector('[data-ds-empty]');
    if (empty) empty.hidden = rows.length > 0;

    const preview = builder.querySelector('[data-ds-preview]');
    if (preview) preview.innerHTML = buildPreviewHtml(steps, context);
  }

  function suggestNextStep(builder) {
    const context = readContext(builder);
    const existing = Array.from(builder.querySelectorAll('[data-ds-row]')).map((row) => ({
      minutes: toMinutes(row.querySelector('[data-ds-time]')?.value),
      price: Number(row.querySelector('[data-ds-price]')?.value),
    })).filter((step) => step.minutes !== null);

    const endMin = toMinutes(context.pickupEnd);
    let nextMinutes;
    if (existing.length) {
      const maxMin = Math.max(...existing.map((step) => step.minutes));
      nextMinutes = Math.min(23 * 60 + 59, maxMin + 60);
    } else if (endMin !== null) {
      nextMinutes = Math.max(0, endMin - 120);
    } else {
      nextMinutes = 18 * 60;
    }

    const lastPrice = existing.length
      ? Math.min(...existing.map((step) => step.price).filter((p) => Number.isFinite(p) && p > 0))
      : context.basePrice;
    const base = Number.isFinite(lastPrice) && lastPrice > 0 ? lastPrice : 10000;
    const rawSuggested = Math.max(1000, Math.round((base * 0.8) / 500) * 500);
    const price = context.minPrice > 0 ? Math.max(context.minPrice, rawSuggested) : rawSuggested;

    return { time: minutesToTime(nextMinutes), price };
  }

  function buildPresetSteps(context) {
    const startMin = toMinutes(context.pickupStart) ?? 0;
    const endMin = toMinutes(context.pickupEnd) ?? (21 * 60);
    const offsets = [150, 90, 30];
    const ratios = [0.85, 0.7, 0.55];
    const floor = context.minPrice > 0 ? context.minPrice : Math.max(1000, Math.round((context.basePrice * 0.4) / 500) * 500);

    const usedMinutes = new Set();
    const steps = [];
    let prevPrice = context.basePrice;

    offsets.forEach((offset, idx) => {
      const m = Math.max(startMin, endMin - offset);
      if (m > endMin || usedMinutes.has(m)) return;
      usedMinutes.add(m);
      const candidate = Math.round((context.basePrice * ratios[idx]) / 500) * 500;
      const clamped = Math.min(prevPrice, Math.max(floor, candidate));
      prevPrice = clamped;
      steps.push({ time: minutesToTime(m), price: clamped });
    });
    return steps;
  }

  function field(schedule) {
    const rawSteps = Array.isArray(schedule) ? schedule : schedule?.schedule || [];
    const steps = rawSteps.slice().sort((a, b) => (toMinutes(a.time) ?? 0) - (toMinutes(b.time) ?? 0));
    const minPrice = schedule?.minPrice ?? 0;
    const basePrice = schedule?.basePrice ?? schedule?.price ?? '';
    const pickupStart = schedule?.pickupStart ?? '';
    const pickupEnd = schedule?.pickupEnd ?? '';
    const context = {
      basePrice: Number(basePrice) || 0,
      minPrice: Number(minPrice) || 0,
      pickupStart: String(pickupStart || '').trim(),
      pickupEnd: String(pickupEnd || '').trim(),
    };

    return `
      <div class="form-field">
        <label>Harga terendah (Rp)</label>
        <input class="field" name="minPrice" type="number" min="0" value="${esc(minPrice)}">
        <small class="ds-hint">Batas bawah otomatis agar harga tidak turun di bawah nilai ini.</small>
      </div>
      <div class="form-field full ds-builder" data-ds-builder data-base-price="${esc(basePrice)}" data-pickup-start="${esc(pickupStart)}" data-pickup-end="${esc(pickupEnd)}">
        <div class="ds-builder-head">
          <div>
            <label>Jadwal diskon bertahap (opsional)</label>
            <p class="ds-hint">Tambahkan tahap jam & harga agar harga turun otomatis menjelang tutup.</p>
          </div>
          <div class="btn-row">
            <button class="btn sm" type="button" data-ds-preset>Isi otomatis menjelang tutup</button>
            <button class="btn sm primary" type="button" data-ds-add>+ Tambah tahap</button>
          </div>
        </div>
        <div class="ds-rows" data-ds-rows>
          ${steps.map((step) => renderStepRow(step, context)).join('')}
        </div>
        <p class="ds-empty-rows" data-ds-empty ${steps.length ? 'hidden' : ''}>Belum ada tahap diskon. Klik "+ Tambah tahap" atau "Isi otomatis menjelang tutup".</p>
        <div class="ds-preview" data-ds-preview>${buildPreviewHtml(steps, context)}</div>
      </div>`;
  }

  function values(form) {
    const minInput = form.querySelector('[name="minPrice"]');
    const minRaw = minInput ? minInput.value : '';
    const minPrice = minRaw === '' ? 0 : Number(minRaw);

    const rowsContainer = form.querySelector('[data-ds-rows]');
    if (!rowsContainer) {
      return { minPrice, schedule: parse(form.schedule?.value) };
    }

    const schedule = Array.from(rowsContainer.querySelectorAll('[data-ds-row]'))
      .map((row) => ({
        time: row.querySelector('[data-ds-time]')?.value.trim() || '',
        priceRaw: row.querySelector('[data-ds-price]')?.value.trim() || '',
      }))
      .filter((item) => item.time !== '' || item.priceRaw !== '')
      .map((item) => ({ time: item.time, price: Number(item.priceRaw) }));

    return { minPrice, schedule };
  }

  App.events.on('click', '[data-ds-add]', (button) => {
    const builder = button.closest('[data-ds-builder]');
    if (!builder) return;
    const rows = builder.querySelector('[data-ds-rows]');
    const suggestion = suggestNextStep(builder);
    rows.insertAdjacentHTML('beforeend', renderStepRow(suggestion, readContext(builder)));
    refreshPreview(builder);
    rows.lastElementChild?.querySelector('[data-ds-price]')?.focus();
  });

  App.events.on('click', '[data-ds-remove]', (button) => {
    const builder = button.closest('[data-ds-builder]');
    button.closest('[data-ds-row]')?.remove();
    refreshPreview(builder);
  });

  App.events.on('click', '[data-ds-preset]', (button) => {
    const builder = button.closest('[data-ds-builder]');
    if (!builder) return;
    const context = readContext(builder);
    if (!context.basePrice) {
      toast('Isi harga promo terlebih dahulu untuk membuat jadwal otomatis.', 'warning');
      return;
    }
    const steps = buildPresetSteps(context);
    const rows = builder.querySelector('[data-ds-rows]');
    rows.innerHTML = steps.map((step) => renderStepRow(step, context)).join('');
    refreshPreview(builder);
    toast('Jadwal diskon bertahap otomatis diisi.');
  });

  App.events.on('input', '[data-ds-time], [data-ds-price], [name="minPrice"], [name="price"], [name="pickupStart"], [name="pickupEnd"]', (input) => {
    const form = input.closest('form');
    const builder = input.closest('[data-ds-builder]') || form?.querySelector('[data-ds-builder]');
    if (builder) refreshPreview(builder);
  });

  App.discountSchedule = { field, parse, values, refreshPreview, scheduleToText };
})();
