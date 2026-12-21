// PBI-19: pengumuman platform (judul, isi, gambar opsional) + pop-up saat login untuk customer/retailer.
const { randomUUID } = require('node:crypto');
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso } = require('../../../../core/time');
const { text } = require('../../../../core/validate');
const { notifyMany } = require('../../../../modules/notifications/notifications.service');

const TITLE_MAX = 80;
const BODY_MAX = 5000;
const IMAGE_MAX_BYTES = 600 * 1024;
const POPUP_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // pop-up hanya untuk pengumuman 30 hari terakhir
const POPUP_LIMIT = 5;
const IMAGE_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;
const hasPrefix = (bytes, prefix) => prefix.every((value, index) => bytes[index] === value);

/** Memeriksa gambar (data URL base64): tipe, ukuran, dan isi file benar-benar gambar. */
function validateImage(image) {
  if (image === undefined || image === null || image === '') return null;
  const formatError = 'Gambar harus PNG, JPG, atau WebP.';
  const data = typeof image === 'object' ? image.data : image;
  const match = typeof data === 'string' ? data.match(IMAGE_PATTERN) : null;
  if (!match) throw new HttpError(400, formatError);
  const [, type, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded) throw new HttpError(400, formatError);
  if (bytes.length > IMAGE_MAX_BYTES) throw new HttpError(400, `Ukuran gambar maksimal ${IMAGE_MAX_BYTES / 1024} KB.`);
  const valid = {
    'image/png': () => hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    'image/jpeg': () => hasPrefix(bytes, [0xff, 0xd8, 0xff]),
    'image/webp': () => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
  }[type]();
  if (!valid) throw new HttpError(400, formatError);
  return { type, data: encoded };
}

/** Bentuk publik: gambar tidak ikut dikirim di daftar, hanya alamat untuk memuatnya. */
const present = ({ image, ...item }) => ({ ...item, imageUrl: image ? `/api/announcements/${item.id}/image` : null });

function register(router) {
  router.get('/api/announcements', { auth: 'none' }, (ctx) => {
    ctx.json(200, db.read('announcements').map(present));
  });

  router.get('/api/announcements/:id/image', { auth: 'none' }, (ctx) => {
    const item = db.read('announcements').find((entry) => entry.id === ctx.params.id);
    if (!item?.image) throw new HttpError(404, 'Gambar tidak ditemukan.');
    ctx.send(200, {
      'Content-Type': item.image.type,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    }, Buffer.from(item.image.data, 'base64'));
  });

  // Pengumuman yang belum pernah ditutup/dilihat pengguna ini (untuk pop-up setelah login).
  router.get('/api/announcements/popup', { roles: ['customer', 'retailer'] }, (ctx) => {
    const me = db.read('users').find((user) => user.id === ctx.user.id);
    const seen = new Set(me?.seenAnnouncements || []);
    const since = Date.now() - POPUP_WINDOW_MS;
    const unseen = db.read('announcements')
      .filter((item) => !seen.has(item.id) && Date.parse(item.createdAt) >= since)
      .slice(0, POPUP_LIMIT);
    ctx.json(200, unseen.map(present));
  });

  router.post('/api/announcements/seen', { roles: ['customer', 'retailer'] }, async (ctx) => {
    const body = await ctx.body();
    const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 50) : [];
    const users = db.read('users');
    const me = users.find((user) => user.id === ctx.user.id);
    if (me && ids.length) {
      me.seenAnnouncements = [...new Set([...(me.seenAnnouncements || []), ...ids])].slice(-200);
      db.write('users', users);
    }
    ctx.json(200, { ok: true });
  });

  router.post('/api/admin/announcements', { roles: ['admin'] }, async (ctx) => {
    const body = await ctx.body();
    const title = text(body.title);
    const content = text(body.body);
    if (!title) throw new HttpError(400, 'Judul wajib diisi.');
    if (title.length > TITLE_MAX) throw new HttpError(400, `Judul maksimal ${TITLE_MAX} karakter.`);
    if (content.length > BODY_MAX) throw new HttpError(400, `Isi maksimal ${BODY_MAX} karakter.`);
    const image = validateImage(body.image);

    const announcement = { id: randomUUID(), title, body: content, image, createdAt: nowIso() };
    const announcements = db.read('announcements');
    announcements.unshift(announcement);
    db.write('announcements', announcements);
    notifyMany(db.read('users').map((user) => user.id), `Pengumuman: ${title}`, { type: 'announce', page: 'notifications' });
    ctx.json(201, present(announcement));
  });

  router.delete('/api/admin/announcements/:id', { roles: ['admin'] }, (ctx) => {
    db.write('announcements', db.read('announcements').filter((item) => item.id !== ctx.params.id));
    ctx.json(200, { ok: true });
  });
}

module.exports = { register, validateImage, TITLE_MAX, BODY_MAX, IMAGE_MAX_BYTES };
