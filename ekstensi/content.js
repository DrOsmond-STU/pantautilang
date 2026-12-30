// Berjalan di etle-pmj.id, hanya saat sesi cek dimulai dari aplikasi.
// Mengisi tiga kolom dan mencatat hasil yang dikonfirmasi pengguna.
// Kotak "Verifikasi bahwa Anda adalah manusia" dan tombol "Cek Data"
// sengaja TIDAK disentuh: keduanya harus dilakukan oleh pengguna.
(async () => {
  let sesi = null;
  const kirim = (m) => chrome.runtime.sendMessage({ ...m, id: sesi?.id });
  sesi = await kirim({ t: 'sesi' });
  if (!sesi) return;

  const kolom = (re) => {
    for (const l of document.querySelectorAll('label')) {
      if (re.test(l.textContent)) {
        const el = l.control || l.parentElement?.querySelector('input');
        if (el) return el;
      }
    }
    return null;
  };

  function cariForm() {
    const rangka = kolom(/nomor\s+rangka/i), mesin = kolom(/nomor\s+mesin/i);
    const form = rangka?.closest('form');
    if (!form || !mesin) return null;
    // Ada dua kolom "Nomor polisi" di halaman; ambil yang satu form dengan nomor rangka
    const plat = [...form.querySelectorAll('label')].find((l) => /nomor\s+polisi/i.test(l.textContent));
    const inPlat = plat?.control || plat?.parentElement?.querySelector('input');
    return inPlat ? { form, plat: inPlat, rangka, mesin } : null;
  }

  const isi = (el, val) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const baris = () => [...new Set(document.body.innerText.split('\n').map((s) => s.trim()).filter(Boolean))];

  // Panel
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  document.documentElement.append(host);
  const css = `
    :host{all:initial}
    .p{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:320px;max-width:calc(100vw - 32px);box-sizing:border-box;
      background:#2b3258;color:#fff;border-radius:12px;padding:16px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px #0005}
    .top{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;color:#cbd3da;font-size:13px}
    .plat{display:inline-block;background:#fff;color:#2b3258;border-radius:6px;padding:4px 12px;font-weight:700;font-size:20px;letter-spacing:.04em;
      box-shadow:inset 0 0 0 2px #fff,inset 0 0 0 3.5px #2b3258}
    p{margin:12px 0}.galat{color:#ffb4ab;font-weight:600}.kutip{max-height:110px;overflow:auto;background:#ffffff14;border-radius:6px;padding:8px;font-size:13px;white-space:pre-wrap;color:#e4eae8}
    .b{display:grid;gap:8px}button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:10px 12px;cursor:pointer;background:#ffffff1f;color:#fff;text-align:left}
    button:hover{background:#ffffff33}button:focus-visible{outline:3px solid #8fd3ff;outline-offset:2px}
    .saran{background:#fff;color:#2b3258}.saran:hover{background:#e6ecea}
    .kecil{display:flex;gap:8px;margin-top:8px}.kecil button{flex:1;font-weight:500;font-size:13px;text-align:center;padding:8px}
    .x{padding:4px 8px;background:none;font-size:13px;font-weight:500;text-decoration:underline}`;

  function panel(isiPanel) {
    root.replaceChildren();
    const st = document.createElement('style'); st.textContent = css;
    const p = el('div', 'p');
    p.setAttribute('role', 'region'); p.setAttribute('aria-label', 'Pantau Tilang');
    p.append(...isiPanel);
    root.append(st, p);
  }
  const el = (tag, cls, teks) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (teks != null) e.textContent = teks;
    return e;
  };
  const tombol = (teks, fn, cls) => {
    const b = el('button', cls, teks); b.type = 'button';
    b.onclick = (e) => { if (e.isTrusted) fn(); };
    return b;
  };
  const kepala = () => {
    const t = el('div', 'top');
    t.append(el('span', '', `Kendaraan ${sesi.ke} dari ${sesi.total}`),
      tombol('Akhiri sesi', async () => { await kirim({ t: 'berhenti' }); selesai('Sesi dihentikan. Hasil yang sudah dicatat tetap tersimpan.'); }, 'x'));
    return [t, el('div', 'plat', sesi.plat)];
  };

  function selesai(teks) {
    panel([el('p', '', teks), tombol('Tutup panel', () => host.remove(), 'saran')]);
  }

  // URL tanpa #hash supaya halaman dimuat baru, bukan mengirim ulang form
  const kembali = () => location.assign('https://etle-pmj.id/');
  const lanjut = (s) => {
    if (s?.error) return galat(s.error);
    s ? kembali() : selesai('Semua kendaraan dalam sesi ini sudah selesai.');
  };
  // Hasil belum tersimpan: panel tetap terbuka supaya pengguna bisa mencoba lagi
  function galat(teks) {
    const p = root.querySelector('.p');
    p.querySelector('.galat')?.remove();
    const g = el('p', 'galat', teks); g.setAttribute('role', 'alert');
    p.append(g);
  }

  // Cadangan bila pengiriman form tidak terdeteksi
  async function bukaHasil() {
    const s = await kirim({ t: 'terkirim', baseline: [] });
    if (s) { sesi = s; tampilHasil(); }
  }

  function tampilIsi() {
    const f = cariForm();
    if (!f) {
      panel([...kepala(), el('p', '', 'Form Cek Data tidak ditemukan di halaman ini.'),
        tombol('Buka halaman depan', kembali, 'saran'),
        tombol('Hasil sudah tampil, catat', bukaHasil),
        el('p', '', 'Bila sudah di halaman depan dan pesan ini tetap muncul, tampilan situs mungkin berubah.')]);
      return;
    }
    isi(f.plat, sesi.plat); isi(f.rangka, sesi.rangka); isi(f.mesin, sesi.mesin);
    f.form.scrollIntoView({ block: 'center' });
    if (!f.form.dataset.pantau) {
      f.form.dataset.pantau = '1';
      f.form.addEventListener('submit', () => {
        kirim({ t: 'terkirim', baseline: baris() }).then((s) => { if (s) { sesi = s; tampilHasil(); amati(); } });
      });
    }
    const k = el('div', 'kecil');
    k.append(tombol('Catat hasil', bukaHasil), tombol('Lewati', async () => lanjut(await kirim({ t: 'lewati' }))));
    panel([...kepala(), el('p', '', 'Form sudah terisi. Centang kotak verifikasi, lalu tekan "Cek Data".'), k]);
  }

  // Menebak hasil dari teks yang baru muncul. Hanya saran; pengguna yang memutuskan.
  function saran(teks) {
    // Verifikasi manusia yang gagal bukan hasil pengecekan
    if (/(verifikasi|captcha)[^.\n]*(gagal|tidak\s+(valid|berhasil|sesuai)|kedaluwarsa)|gagal[^.\n]*(verifikasi|captcha)/i.test(teks)) return null;
    if (/tidak\s+(cocok|sesuai|valid)|tidak\s+terdaftar(?![^.\n]*(pelanggaran|tilang))|kendaraan\s+tidak\s+ditemukan/i.test(teks)) return 'beda';
    if (/(tidak\s+(ada|ditemukan|memiliki|terdapat|terdaftar)|belum\s+(ada|memiliki)|nihil)[^.\n]*(pelanggaran|tilang)|(pelanggaran|tilang)[^.\n]*tidak\s+(ada|ditemukan)/i.test(teks)) return 'aman';
    if (/(ada|ditemukan|memiliki|terdapat)\s+[1-9]\d*\s+(data\s+)?(pelanggaran|tilang)|pasal\s+\d|(kode|nomor)\s+referensi\s*:?\s*\S*\d/i.test(teks)) return 'tilang';
    return null;
  }

  let terakhir = null;
  function tampilHasil() {
    const dulu = new Set(sesi.baseline);
    const teks = baris().filter((b) => !dulu.has(b)).join('\n').slice(0, 1500);
    if (teks === terakhir) return;
    terakhir = teks;
    const s = saran(teks);
    const catat = (status) => async () => lanjut(await kirim({ t: 'hasil', status, info: teks }));
    const b = el('div', 'b');
    b.append(
      tombol('Tidak ada tilang', catat('aman'), s === 'aman' ? 'saran' : ''),
      tombol('Ada tilang', catat('tilang'), s === 'tilang' ? 'saran' : ''),
      tombol('Data tidak cocok', catat('beda'), s === 'beda' ? 'saran' : ''));
    const k = el('div', 'kecil');
    k.append(
      tombol('Ulangi', async () => { await kirim({ t: 'ulangi' }); kembali(); }),
      tombol('Lewati', async () => lanjut(await kirim({ t: 'lewati' }))));
    panel([...kepala(), el('p', '', 'Lihat hasil di halaman, lalu catat:'),
      ...(teks ? [el('div', 'kutip', teks)] : []), b, k]);
  }

  // Bila situs menampilkan hasil tanpa pindah halaman
  function amati() {
    let w;
    new MutationObserver(() => { clearTimeout(w); w = setTimeout(() => sesi.fase === 'hasil' && tampilHasil(), 400); })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  if (sesi.fase === 'hasil') { tampilHasil(); amati(); } else tampilIsi();
})();
