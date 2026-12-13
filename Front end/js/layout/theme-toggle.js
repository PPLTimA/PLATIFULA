// Mode terang / gelap. Pilihan disimpan di localStorage dan dipasang sedini mungkin
// (skrip ini dimuat di <head>) supaya halaman tidak berkedip saat dibuka.
(() => {
  const KEY = 'platiful-theme';
  const root = document.documentElement;

  const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const write = (value) => { try { localStorage.setItem(KEY, value); } catch { /* mode privat: abaikan */ } };

  function syncButtons(theme) {
    const label = theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap';
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      button.title = label;
    });
  }

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    syncButtons(theme);
  }

  apply(read() === 'dark' ? 'dark' : 'light');

  document.addEventListener('click', (event) => {
    if (!event.target.closest('[data-theme-toggle]')) return;
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    write(next);
    apply(next);
  });
  document.addEventListener('DOMContentLoaded', () => syncButtons(root.getAttribute('data-theme')));
})();
