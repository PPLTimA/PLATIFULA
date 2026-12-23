// PBI-22: admin educational article management.
const { randomUUID } = require('node:crypto');
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso } = require('../../../../core/time');
const { text } = require('../../../../core/validate');

const adminOnly = { roles: ['admin'] };
const ARTICLE_STATUS = ['Draft', 'Published'];

function register(router) {
  router.get('/api/admin/articles', adminOnly, (ctx) => ctx.json(200, db.read('articles')));

  router.post('/api/admin/articles', adminOnly, async (ctx) => {
    const body = await ctx.body();
    const title = text(body.title);
    const content = text(body.content);
    if (title.length < 3 || content.length < 10) {
      throw new HttpError(400, 'Judul minimal 3 karakter dan konten minimal 10 karakter.');
    }

    const article = {
      id: randomUUID(),
      title,
      content,
      status: body.status === 'Draft' ? 'Draft' : 'Published',
      createdAt: nowIso(),
      authorId: ctx.user.id,
    };
    const articles = db.read('articles');
    articles.unshift(article);
    db.write('articles', articles);
    ctx.json(201, article);
  });

  router.patch('/api/admin/articles/:id', adminOnly, async (ctx) => {
    const body = await ctx.body();
    const articles = db.read('articles');
    const article = articles.find((item) => item.id === ctx.params.id);
    if (!article) throw new HttpError(404, 'Artikel tidak ditemukan.');

    const title = text(body.title ?? article.title);
    const content = text(body.content ?? article.content);
    const status = body.status ?? article.status;
    if (title.length < 3 || content.length < 10 || !ARTICLE_STATUS.includes(status)) {
      throw new HttpError(400, 'Judul, konten, atau status artikel tidak valid.');
    }
    Object.assign(article, { title, content, status, updatedAt: nowIso() });
    db.write('articles', articles);
    ctx.json(200, article);
  });
}

module.exports = { register };
