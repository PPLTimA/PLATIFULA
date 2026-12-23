// Admin: menulis, menerbitkan, dan menjadikan draft artikel edukasi.
(() => {
  const { escapeHtml: esc } = App.utils;
  const { badge, emptyState, head, panel, toast } = App.ui;

  async function render() {
    const articles = await App.api.get('/api/admin/articles');
    const rows = articles.map((article) => {
      const draft = article.status === 'Draft';
      return `
        <article class="store-row">
          <div><h3>${esc(article.title)}</h3><p>${esc(article.content)}</p></div>
          <div class="store-actions">
            ${badge(article.status, draft ? 'yellow' : '')}
            <button class="link" data-toggle-article="${esc(article.id)}" data-status="${draft ? 'Published' : 'Draft'}">${draft ? 'Terbitkan' : 'Jadikan draft'}</button>
          </div>
        </article>`;
    }).join('');

    return `
      ${head('ADMIN / EDUCATION', 'Artikel edukasi', 'Tulis dan terbitkan konten edukasi.', '<button class="btn primary" data-new-article>+ Artikel baru</button>')}
      <div id="articleForm"></div>
      ${panel('Semua artikel', rows || emptyState('✳', 'Belum ada artikel', 'Mulai dengan menulis artikel edukasi pertama.', '<button class="btn primary" data-new-article>+ Artikel baru</button>'))}`;
  }

  App.events.on('click', '[data-new-article]', () => {
    document.getElementById('articleForm').innerHTML = `
      <section class="panel">
        <form id="articleFormSubmit">
          <div class="form-field"><label>Judul</label><input class="field" name="title" minlength="3" required></div>
          <div class="form-field"><label>Konten</label><textarea name="content" minlength="10" required></textarea></div>
          <div class="form-field"><label>Status</label><select class="field" name="status"><option>Draft</option><option>Published</option></select></div>
          <button class="btn primary" type="submit">Simpan artikel</button>
          <div class="auth-error" role="alert"></div>
        </form>
      </section>`;
  });

  App.events.onSubmit('#articleFormSubmit', async (form, values) => {
    await App.api.post('/api/admin/articles', values);
    await App.router.refresh();
    toast('Artikel tersimpan.');
  });

  App.events.on('click', '[data-toggle-article]', async (button) => {
    await App.api.patch(`/api/admin/articles/${encodeURIComponent(button.dataset.toggleArticle)}`, { status: button.dataset.status });
    await App.router.refresh();
    toast('Status artikel diperbarui.');
  });

  App.router.registerPage({ id: 'articles', label: 'Artikel edukasi', icon: '▤', roles: ['admin'], order: 50, render });
})();
// PBI-22: admin educational-article management.
