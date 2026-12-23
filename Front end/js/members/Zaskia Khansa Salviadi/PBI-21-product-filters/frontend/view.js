// PBI-21: product search, filters, and saved filter preferences.
(() => {
  const { debounce, escapeHtml: esc } = App.utils;
  const { toast } = App.ui;
  let coords = null;

  function render(categories, saved) {
    const selected = (name) => (saved.category === name ? 'selected' : '');
    const checked = (key) => (saved[key] ? 'checked' : '');
    return `
      <form id="discoverFilters">
        <div class="discover-tools">
          <label class="discover-search">
            <span aria-hidden="true">⌕</span>
            <input class="field search" id="foodSearch" name="search" value="${esc(saved.search || '')}" placeholder="Cari hidangan atau gerai..." autocomplete="off">
          </label>
          <select class="field" id="categoryFilter" name="category" aria-label="Filter kategori">
            <option value="">Semua kategori</option>
            ${categories.map((c) => `<option value="${esc(c.name)}" ${selected(c.name)}>${esc(c.name)}</option>`).join('')}
          </select>
          <button class="btn" type="button" data-goto="map">⌖ Peta gerai</button>
        </div>
        <details class="report-box" ${saved.maxPrice || saved.radius || saved.halal || saved.closingSoon ? 'open' : ''}>
          <summary>Filter lanjutan</summary>
          <div class="form-grid">
            <div class="form-field"><label>Harga maks (Rp)</label><input class="field" name="maxPrice" type="number" min="1" value="${esc(saved.maxPrice || '')}"></div>
            <div class="form-field"><label>Jarak maks (km)</label><input class="field" name="radius" type="number" min="1" value="${esc(saved.radius || '')}"></div>
            <label><input type="checkbox" name="halal" value="1" ${checked('halal')}> Halal</label>
            <label><input type="checkbox" name="closingSoon" value="1" ${checked('closingSoon')}> Tutup ≤ 1 jam</label>
          </div>
          <div class="btn-row">
            <button class="btn primary" type="submit">Terapkan</button>
            <button class="btn" type="button" data-save-filter>Simpan filter</button>
          </div>
        </details>
      </form>`;
  }

  function current() {
    const values = App.utils.formToObject(document.getElementById('discoverFilters'));
    return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
  }

  function getLocation() {
    return new Promise((resolve) => {
      if (coords) return resolve(coords);
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        ({ coords: position }) => { coords = { lat: position.latitude, lng: position.longitude }; resolve(coords); },
        () => resolve(null),
        { timeout: 8000 },
      );
    });
  }

  async function withLocation(filters) {
    if (!filters.radius) return filters;
    const location = await getLocation();
    if (location) Object.assign(filters, location);
    else toast('Lokasi tidak tersedia, filter jarak diabaikan.');
    return filters;
  }

  function bind(reload) {
    App.events.on('input', '#foodSearch', debounce(reload, 300));
    App.events.on('change', '#discoverFilters select, #discoverFilters input[type="checkbox"]', reload);
    App.events.onSubmit('#discoverFilters', async (form) => {
      await reload();
      form.querySelector('[type="submit"]').disabled = false;
    });
    App.events.on('click', '[data-save-filter]', async () => {
      await App.api.put('/api/filters', current());
      toast('Filter disimpan.');
    });
  }

  App.productFilters = {
    current,
    loadSaved: () => App.api.get('/api/filters'),
    render,
    withLocation,
    bind,
  };
})();
