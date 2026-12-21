// PBI-15: create, edit, or delete a review for a completed order.
const { randomUUID } = require('node:crypto');
const db = require('../../../../core/database');
const { HttpError } = require('../../../../core/http');
const { nowIso } = require('../../../../core/time');
const { notify } = require('../../../../modules/notifications/notifications.service');
const { STATUS } = require('../../../../modules/orders/orders.service');

const validRating = (value) => Number.isInteger(value) && value >= 1 && value <= 5;

function register(router) {
  router.post('/api/reviews', { roles: ['customer'] }, async (ctx) => {
    const body = await ctx.body();
    const rating = Number(body.rating);
    const order = db.read('orders').find((item) => item.id === body.orderId && item.customerId === ctx.user.id);

    if (!order || order.status !== STATUS.COMPLETED) {
      throw new HttpError(400, 'Ulasan hanya untuk pesanan yang sudah selesai.');
    }
    if (!validRating(rating)) throw new HttpError(400, 'Rating harus bilangan bulat 1 sampai 5.');

    const reviews = db.read('reviews');
    if (reviews.some((review) => review.orderId === order.id)) throw new HttpError(409, 'Pesanan sudah diulas.');

    const review = {
      id: randomUUID(),
      orderId: order.id,
      storeId: order.storeId,
      customerId: ctx.user.id,
      customerName: ctx.user.name,
      rating,
      comment: String(body.comment || '').slice(0, 500),
      createdAt: nowIso(),
    };
    reviews.unshift(review);
    db.write('reviews', reviews);
    notify(order.storeId, `Ulasan baru (${rating}/5) untuk pesananmu.`, { type: 'review', page: 'retailer' });
    ctx.json(201, review);
  });

  router.patch('/api/reviews/:id', { roles: ['customer'] }, async (ctx) => {
    const reviews = db.read('reviews');
    const review = reviews.find((item) => item.id === ctx.params.id && item.customerId === ctx.user.id);
    if (!review) throw new HttpError(404, 'Ulasan tidak ditemukan.');

    const body = await ctx.body();
    if (body.rating !== undefined) {
      if (!validRating(Number(body.rating))) throw new HttpError(400, 'Rating harus bilangan bulat 1 sampai 5.');
      review.rating = Number(body.rating);
    }
    if (body.comment !== undefined) review.comment = String(body.comment).slice(0, 500);
    db.write('reviews', reviews);
    ctx.json(200, review);
  });

  router.delete('/api/reviews/:id', { roles: ['customer'] }, (ctx) => {
    const reviews = db.read('reviews');
    const review = reviews.find((item) => item.id === ctx.params.id && item.customerId === ctx.user.id);
    if (!review) throw new HttpError(404, 'Ulasan tidak ditemukan.');
    db.write('reviews', reviews.filter((item) => item !== review && item.id !== review.id));
    ctx.json(200, review);
  });
}

module.exports = { register };
