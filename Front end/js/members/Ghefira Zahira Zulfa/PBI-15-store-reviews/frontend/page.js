// Customer: memberi ulasan untuk pesanan yang sudah selesai.
(() => {
  const { escapeHtml: esc, shortId } = App.utils;
  const { badge, emptyState, head, panel, toast } = App.ui;

  async function render() {
    const [orders, reviews] = await Promise.all([App.api.get('/api/orders'), App.api.get('/api/reviews')]);
    const completed = orders.filter((order) => order.status === 'Completed');
    const myReviews = new Map(reviews.filter((r) => r.customerId === App.state.user.id).map((r) => [r.orderId, r]));

    const rows = completed.map((order) => {
      const review = myReviews.get(order.id);
      const body = review
        ? `${badge(`${'★'.repeat(review.rating)} ${review.comment}`)}
           <button class="btn sm" data-delete-review="${esc(review.id)}">Hapus ulasan</button>`
        : `<form class="review-form" data-order-id="${esc(order.id)}">
             <select class="field" name="rating">${[5, 4, 3, 2, 1].map((n) => `<option>${n}</option>`).join('')}</select>
             <input class="field" name="comment" placeholder="Komentar" maxlength="500">
             <button class="btn primary" type="submit">Kirim</button>
           </form>`;
      return `<div class="activity"><div>#${esc(shortId(order.id))} · ${esc(order.productName)} · ${esc(order.store)}${body}</div></div>`;
    }).join('');

    return `
      ${head('ULASAN', 'Ulasan saya', 'Beri rating untuk pesanan yang sudah selesai.')}
      ${panel('Pesanan selesai', rows || emptyState('★', 'Belum ada pesanan selesai', 'Ulasan bisa diberikan setelah pesananmu diambil.', '', true))}`;
  }

  App.events.onSubmit('.review-form', async (form, values) => {
    await App.api.post('/api/reviews', { ...values, orderId: form.dataset.orderId });
    toast('Ulasan terkirim.');
    await App.router.refresh();
  });

  App.events.on('click', '[data-delete-review]', async (button) => {
    await App.api.delete(`/api/reviews/${encodeURIComponent(button.dataset.deleteReview)}`);
    await App.router.refresh();
  });

  App.router.registerPage({ id: 'myreviews', label: 'Ulasan saya', icon: '★', roles: ['customer'], order: 60, render });
})();
// PBI-15: customer reviews and ratings for completed orders.
