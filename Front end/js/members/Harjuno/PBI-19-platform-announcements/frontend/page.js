// Admin: pengumuman untuk semua pengguna — judul (maks. 80), isi (maks. 5.000), gambar opsional.
// Customer & retailer melihatnya sebagai pop-up besar setelah login (lihat popup.js).
(() => {
  const { escapeHtml: esc, formatDateTime } = App.utils;
  const { emptyState, head, panel, toast } = App.ui;
  const icon = (name) => App.icons.get(name);

  const TITLE_MAX = 80;
  const BODY_MAX = 5000;
  const IMAGE_TARGET_BYTES = 450 * 1024; // server menolak > 600 KB; gambar dikecilkan otomatis
  const IMAGE_MAX_WIDTH = 1280;

  let pendingImage = null; // data URL gambar terpilih (sudah dikompres)

  /** Membaca file gambar lalu mengecilkannya ke JPEG supaya ukurannya aman. */
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { reject(new Error('Gambar harus PNG, JPG, atau WebP.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, IMAGE_MAX_WIDTH / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.88;
        let data = canvas.toDataURL('image/jpeg', quality);
        while (data.length * 0.75 > IMAGE_TARGET_BYTES && quality > 0.4) {
          quality -= 0.08;
          data = canvas.toDataURL('image/jpeg', quality);
        }
        if (data.length * 0.75 > IMAGE_TARGET_BYTES * 1.3) reject(new Error('Gambar terlalu besar. Pilih gambar yang lebih kecil.'));
        else resolve(data);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File gambar tidak bisa dibaca.')); };
      img.src = url;
    });
  }

  const counter = (value, max) => `${value.length} / ${max}`;

  async function render() {
    pendingImage = null;
    const announcements = await App.api.get('/api/announcements');
    const rows = announcements.map((item) => `
      <div class="ann-row">
        ${item.imageUrl
          ? `<img class="ann-thumb" src="${esc(item.imageUrl)}" alt="" loading="lazy">`
          : `<span class="ann-thumb ann-thumb-empty">${icon('megaphone')}</span>`}
        <div class="ann-row-main">
          <b>${esc(item.title)}</b>
          <p>${esc(item.body)}</p>
          <time>${formatDateTime(item.createdAt)}</time>
        </div>
        <div class="ann-row-actions">
          <button type="button" class="btn sm" data-announcement-preview="${esc(item.id)}">Lihat pop-up</button>
          <button type="button" class="btn sm" data-delete-announcement="${esc(item.id)}">Hapus</button>
        </div>
      </div>`).join('');

    return `
      ${head('ADMIN', 'Pengumuman', 'Kirim pengumuman ke semua pengguna. Customer dan retailer melihatnya sebagai pop-up setelah login.', App.adminExport.link())}
      ${panel('Buat pengumuman', `
        <form id="announcementForm" class="ann-form">
          <div class="form-field">
            <label for="annTitleInput">Judul <small class="ann-count" data-count-for="title">0 / ${TITLE_MAX}</small></label>
            <input id="annTitleInput" class="field" name="title" maxlength="${TITLE_MAX}" required placeholder="Contoh: Promo Hari Selamatkan Makanan">
          </div>
          <div class="form-field">
            <label for="annBodyInput">Isi <small class="ann-count" data-count-for="body">0 / ${BODY_MAX}</small></label>
            <textarea id="annBodyInput" class="field" name="body" maxlength="${BODY_MAX}" rows="6" placeholder="Tulis isi pengumuman (opsional, boleh panjang)."></textarea>
          </div>
          <div class="form-field">
            <label>Gambar <small class="ann-count">opsional · PNG/JPG/WebP · disarankan rasio 16:9</small></label>
            <div class="ann-upload">
              <input type="file" id="annImageInput" accept="image/png,image/jpeg,image/webp" hidden>
              <button type="button" class="btn" data-ann-pick>${icon('arrow-up-right')} Pilih gambar</button>
              <div class="ann-preview" id="annPreview" hidden>
                <img alt="Pratinjau gambar">
                <button type="button" class="btn sm" data-ann-remove>Hapus gambar</button>
              </div>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn primary" type="submit">Kirim</button>
            <button class="btn" type="button" data-announcement-draft-preview>Pratinjau pop-up</button>
          </div>
          <div class="auth-error" role="alert"></div>
        </form>`)}
      ${panel('Riwayat', rows || emptyState('megaphone', 'Belum ada pengumuman', 'Pengumuman yang dikirim akan tercatat di sini.', '', true))}`;
  }

  const form = () => document.getElementById('announcementForm');

  // Penghitung karakter.
  document.addEventListener('input', (event) => {
    const field = event.target;
    if (!field.closest?.('#announcementForm') || !field.name) return;
    const out = document.querySelector(`[data-count-for="${field.name}"]`);
    if (out) out.textContent = counter(field.value, field.name === 'title' ? TITLE_MAX : BODY_MAX);
  });

  App.events.on('click', '[data-ann-pick]', () => document.getElementById('annImageInput').click());

  document.addEventListener('change', async (event) => {
    if (event.target.id !== 'annImageInput') return;
    const file = event.target.files[0];
    if (!file) return;
    try {
      pendingImage = await compressImage(file);
      const box = document.getElementById('annPreview');
      box.querySelector('img').src = pendingImage;
      box.hidden = false;
    } catch (error) {
      pendingImage = null;
      event.target.value = '';
      toast(error.message, 'error');
    }
  });

  App.events.on('click', '[data-ann-remove]', () => {
    pendingImage = null;
    document.getElementById('annImageInput').value = '';
    document.getElementById('annPreview').hidden = true;
  });

  App.events.on('click', '[data-announcement-draft-preview]', () => {
    const values = App.utils.formToObject(form());
    if (!values.title.trim()) { toast('Isi judul dulu untuk melihat pratinjau.', 'error'); return; }
    App.announcements.show([{ id: 'preview-draft', title: values.title.trim(), body: values.body.trim(), imageUrl: pendingImage, createdAt: null }]);
  });

  App.events.on('click', '[data-announcement-preview]', (button) => App.announcements.open(button.dataset.announcementPreview));

  App.events.onSubmit('#announcementForm', async (formEl, values) => {
    await App.api.post('/api/admin/announcements', { title: values.title, body: values.body, image: pendingImage });
    pendingImage = null;
    await App.router.refresh();
    toast('Pengumuman terkirim.');
  });

  App.events.on('click', '[data-delete-announcement]', async (button) => {
    if (!window.confirm('Hapus pengumuman ini?')) return;
    await App.api.delete(`/api/admin/announcements/${encodeURIComponent(button.dataset.deleteAnnouncement)}`);
    await App.router.refresh();
  });

  App.router.registerPage({ id: 'announcements', label: 'Pengumuman', icon: '✦', roles: ['admin'], order: 70, render });
})();
