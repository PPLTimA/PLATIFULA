// Pop-up pengumuman di tengah layar (PBI-19): muncul setelah login untuk customer & retailer,
// berisi gambar + judul + isi. Pengumuman tetap bisa dibuka lagi dari halaman Notifikasi.
(() => {
  const { escapeHtml: esc, formatDateTime } = App.utils;
  const icon = (name) => App.icons.get(name);

  let overlay = null;
  let queue = [];
  let index = 0;
  let markSeen = false;
  let returnFocus = null;

  const seenIds = () => queue.map((item) => item.id).filter((id) => !String(id).startsWith('preview-'));

  function media(item) {
    return item.imageUrl
      ? `<figure class="ann-media"><img src="${esc(item.imageUrl)}" alt="Gambar pengumuman: ${esc(item.title)}"></figure>`
      : `<div class="ann-media ann-media-empty" aria-hidden="true">${icon('megaphone')}</div>`;
  }

  function paint() {
    const item = queue[index];
    const last = index === queue.length - 1;
    overlay.querySelector('.ann-card').innerHTML = `
      <header class="ann-bar">
        <span class="ann-bar-title">${icon('megaphone')} Pengumuman${queue.length > 1 ? ` <em>${index + 1} dari ${queue.length}</em>` : ''}</span>
        <button type="button" class="ann-x" data-ann-close aria-label="Tutup pengumuman">${icon('x')}</button>
      </header>
      <div class="ann-scroll">
        ${media(item)}
        <div class="ann-text">
          <h2 id="annTitle">${esc(item.title)}</h2>
          <time>${item.createdAt ? formatDateTime(item.createdAt) : 'Pratinjau'}</time>
          ${item.body ? `<div class="ann-body">${esc(item.body)}</div>` : ''}
        </div>
      </div>
      <footer class="ann-foot">
        <span class="ann-hint">${icon('bell')} Bisa dilihat lagi di halaman Notifikasi.</span>
        <div class="ann-actions">
          ${index > 0 ? '<button type="button" class="btn" data-ann-prev>Kembali</button>' : ''}
          ${last ? '' : '<button type="button" class="btn primary" data-ann-next>Berikutnya</button>'}
          <button type="button" class="btn${last ? ' primary' : ''}" data-ann-close>Tutup</button>
        </div>
      </footer>`;
    overlay.querySelector('.ann-scroll').scrollTop = 0;
    const focus = overlay.querySelector('[data-ann-next], .btn.primary, [data-ann-close]');
    if (focus) focus.focus();
  }

  function close() {
    if (!overlay) return;
    const ids = markSeen ? seenIds() : [];
    overlay.remove();
    overlay = null;
    document.documentElement.classList.remove('ann-open');
    document.removeEventListener('keydown', onKey, true);
    if (ids.length) App.api.post('/api/announcements/seen', { ids }).catch(() => {});
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
    queue = [];
  }

  function onKey(event) {
    if (event.key === 'Escape') { event.stopPropagation(); close(); return; }
    if (event.key === 'ArrowRight' && index < queue.length - 1) { index += 1; paint(); }
    if (event.key === 'ArrowLeft' && index > 0) { index -= 1; paint(); }
    if (event.key === 'Tab') { // fokus tidak keluar dari pop-up
      const items = [...overlay.querySelectorAll('button')];
      if (!items.length) return;
      const first = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); lastItem.focus(); }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); first.focus(); }
    }
  }

  function show(items, { track = false } = {}) {
    if (!items.length) return;
    if (overlay) close();
    queue = items;
    index = 0;
    markSeen = track;
    returnFocus = document.activeElement;
    overlay = document.createElement('div');
    overlay.className = 'ann-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'annTitle');
    overlay.innerHTML = '<div class="ann-card"></div>';
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay || event.target.closest('[data-ann-close]')) close();
      else if (event.target.closest('[data-ann-next]')) { index += 1; paint(); }
      else if (event.target.closest('[data-ann-prev]')) { index -= 1; paint(); }
    });
    document.body.appendChild(overlay);
    document.documentElement.classList.add('ann-open');
    document.addEventListener('keydown', onKey, true);
    paint();
  }

  /** Dipanggil sekali setelah login: tampilkan pengumuman yang belum pernah dilihat. */
  async function showUnseen() {
    const role = App.state.user?.role;
    if (role !== 'customer' && role !== 'retailer') return;
    try {
      const items = await App.api.get('/api/announcements/popup');
      if (App.state.user && items.length) show(items, { track: true });
    } catch { /* pop-up tidak boleh mengganggu pemakaian */ }
  }

  /** Buka satu pengumuman (dari halaman Notifikasi/Admin). */
  async function open(id) {
    try {
      const all = await App.api.get('/api/announcements');
      const item = all.find((entry) => entry.id === id);
      if (item) show([item]);
    } catch (error) { App.ui.toast(error.message, 'error'); }
  }

  App.announcements = { showUnseen, open, show };
})();
