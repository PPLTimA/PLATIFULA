// Artikel edukasi yang sudah terbit (dibaca customer). Admin mengelolanya di admin/articles.page.js.
(() => {
  const { escapeHtml: esc } = App.utils;
  const { emptyState, head } = App.ui;

  async function render() {
    const articles = await App.api.get('/api/articles');
    const cards = articles.map((article) => `
      <article class="food-card article-card">
        <div class="food-info">
          <span class="badge">Edukasi</span>
          <h3>${esc(article.title)}</h3>
          <p>${esc(article.content)}</p>
        </div>
      </article>`).join('');
    return `
      ${head('BELAJAR', 'Artikel edukasi', 'Panduan untuk mengurangi limbah makanan dan menggunakan platform.')}
      <div class="grid cards">${cards || emptyState('✳', 'Artikel segera hadir', 'Panduan seputar penyelamatan pangan akan tersedia di sini.')}</div>`;
  }

  App.router.registerPage({ id: 'articles', label: 'Artikel edukasi', icon: '▤', roles: ['customer'], order: 80, render });
})();
// PBI-22: browse published educational articles.
