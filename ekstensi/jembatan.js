// Berjalan di aplikasi web Pantau Tilang. Meneruskan pesan antara halaman dan ekstensi.
(() => {
  const keHalaman = (m) => window.postMessage({ dari: 'ekstensi', ...m }, location.origin);
  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.dari !== 'web') return;
    let hasil;
    try { hasil = await chrome.runtime.sendMessage({ t: e.data.t, ids: e.data.ids }); }
    catch { hasil = { error: 'Ekstensi baru diperbarui. Muat ulang halaman ini.' }; }
    keHalaman({ no: e.data.no, hasil });
  });
  chrome.runtime.onMessage.addListener((m) => { if (m?.t === 'berubah') keHalaman({ berubah: true }); });
  keHalaman({ siap: true });
})();
