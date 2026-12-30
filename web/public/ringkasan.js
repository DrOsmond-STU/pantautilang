// Tab Ringkasan: ringkasan eksekutif, angka utama, dan grafik. Dipanggil gambar() di app.js.
const angka = (n) => n.toLocaleString('id-ID');
const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const HARI = 86400000;
const namaBulan = (b, opsi) => new Date(`${b}-15T00:00:00`).toLocaleDateString('id-ID', opsi);

function hitungRingkasan(vehicles, settings, r, now = Date.now()) {
  const jumlah = (f) => vehicles.filter(f).length;
  const pantau = vehicles.filter((v) => v.aktif);
  return {
    total: vehicles.length, pantau: pantau.length,
    tilang: jumlah((v) => v.status === 'tilang'), aman: jumlah((v) => v.status === 'aman'),
    beda: jumlah((v) => v.status === 'beda'), belum: jumlah((v) => v.status === 'belum'),
    tempo: jumlah((v) => perluCek(v, settings, now)),
    belumPantau: pantau.filter((v) => v.status === 'belum').length,
    // Terkini: dipantau, punya hasil aman/tilang, dan belum lewat batas cek ulang
    terkini: pantau.filter((v) => ['aman', 'tilang'].includes(v.status) && !perluCek(v, settings, now)).length,
    daftar: vehicles.filter((v) => v.status === 'tilang')
      .map((v) => ({ ...v, sejak: r.sejak[v.id] || v.lastCheck })).sort((a, b) => a.sejak - b.sejak),
    baru: r.baru, selesai: r.selesai
  };
}

// Kalimat disusun dari angka, tanpa menebak hal yang tidak tercatat
function kalimatRingkasan(h, now = Date.now()) {
  if (!h.total) return { judul: 'Belum ada kendaraan di database', isi: [
    ['Kondisi', 'Belum ada data yang bisa diringkas, jadi semua angka masih nol.'],
    ['Tindak lanjut', 'Impor data kendaraan dari Excel atau tambahkan satu per satu, lalu lakukan pengecekan pertama.']] };
  const judul = h.tilang ? `${angka(h.tilang)} dari ${angka(h.total)} kendaraan tercatat ada tilang`
    : h.pantau && h.terkini === h.pantau ? 'Tidak ada tilang pada semua kendaraan yang dipantau'
      : 'Belum ada tilang tercatat, tetapi pengecekan belum lengkap';
  const isi = [];
  if (h.tilang) {
    const l = h.daftar[0], hari = Math.floor((now - l.sejak) / HARI);
    isi.push(['Kondisi', `Catatan tilang terlama adalah ${l.plat}${l.pemilik ? ` (${l.pemilik})` : ''}, ${hari ? `sejak ${angka(hari)} hari lalu` : 'dicatat kurang dari sehari lalu'}.`]);
  }
  isi.push(['Kelengkapan', h.pantau
    ? `${angka(h.terkini)} dari ${angka(h.pantau)} kendaraan yang dipantau (${persen(h.terkini, h.pantau)}%) punya hasil terkini.${h.belumPantau ? ` ${angka(h.belumPantau)} belum pernah dicek.` : ''}`
    : 'Tidak ada kendaraan yang dipantau.']);
  isi.push(['30 hari terakhir', h.baru || h.selesai
    ? `${angka(h.baru)} kendaraan baru tercatat ada tilang, ${angka(h.selesai)} kendaraan berubah menjadi tidak ada tilang.`
    : 'Tidak ada perubahan status tilang.']);
  const aksi = [
    h.tilang ? `selesaikan tilang ${angka(h.tilang)} kendaraan` : '',
    h.tempo ? `cek ${angka(h.tempo)} kendaraan yang sudah jatuh tempo` : '',
    h.beda ? `perbaiki nomor rangka atau mesin ${angka(h.beda)} kendaraan yang datanya tidak cocok` : ''
  ].filter(Boolean).join('; ');
  isi.push(['Tindak lanjut', aksi ? `${aksi[0].toUpperCase()}${aksi.slice(1)}.` : 'Tidak ada. Lanjutkan pengecekan sesuai jadwal.']);
  return { judul, isi };
}

// Keterangan saat grafik disorot, disentuh, atau difokus dengan keyboard
function keterangan(e, teks) {
  const t = $('#tip');
  const tampilkan = () => {
    t.textContent = teks; t.hidden = false;
    const r = e.getBoundingClientRect(), w = t.offsetWidth;
    t.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    t.style.top = `${Math.max(8, r.top - t.offsetHeight - 8)}px`;
  };
  e.onmouseenter = e.onfocus = tampilkan;
  e.onmouseleave = e.onblur = () => { t.hidden = true; };
}

function grafikStatus(h) {
  const maks = Math.max(1, h.aman, h.tilang, h.beda, h.belum);
  return ['tilang', 'aman', 'beda', 'belum'].map((k) => {
    const isi = el('span', `isi ${k}`); isi.style.width = `${(h[k] / maks) * 100}%`;
    const b = tombol('', () => { state.saring = k; bukaTab('kendaraan'); }, 'batang');
    b.append(el('span', 'nama', STATUS[k]), el('span', 'jalur', isi), el('span', 'nilai', angka(h[k])));
    b.setAttribute('aria-label', `${STATUS[k]}: ${angka(h[k])} kendaraan, ${persen(h[k], h.total)}%. Lihat daftarnya.`);
    keterangan(b, `${STATUS[k]}: ${angka(h[k])} kendaraan (${persen(h[k], h.total)}%)`);
    return b;
  });
}

function grafikBulan(bulan) {
  const maks = Math.max(1, ...bulan.map((b) => b.dicek));
  $('#grafikBulan').replaceChildren(...bulan.map((b) => {
    const tiang = el('div', 'tiang');
    for (const [k, n] of [['lain', b.dicek - b.tilang], ['tilang', b.tilang]]) {
      if (!n) continue;
      const s = el('span', k); s.style.height = `${(n / maks) * 100}%`; tiang.append(s);
    }
    const kolom = el('div', 'kolom', el('span', 'nilai', angka(b.dicek)), tiang, el('span', 'nama', namaBulan(b.bulan, { month: 'short' })));
    const teks = `${namaBulan(b.bulan, { month: 'long', year: 'numeric' })}: ${angka(b.dicek)} kendaraan dicek, ${angka(b.tilang)} ada tilang`;
    kolom.tabIndex = 0; kolom.setAttribute('role', 'img'); kolom.setAttribute('aria-label', teks);
    keterangan(kolom, teks);
    return kolom;
  }));
  $('#tabelBulan').replaceChildren(...bulan.map((b) => el('tr', '', el('td', '', namaBulan(b.bulan, { month: 'long', year: 'numeric' })),
    el('td', '', angka(b.dicek)), el('td', '', angka(b.tilang)))));
}

function gambarRingkasan() {
  const h = hitungRingkasan(state.vehicles, state.settings, state.ringkasan), k = kalimatRingkasan(h);
  $('#judulRingkas').textContent = k.judul;
  $('#btnImporRingkas').hidden = !!h.total;
  $('#tanggalRingkas').textContent = `Per ${waktu(Date.now())}, disusun otomatis dari hasil yang dicatat pengguna.`;
  $('#isiRingkas').replaceChildren(...k.isi.flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)]));
  $('#angka').replaceChildren(...[
    ['Kendaraan dipantau', angka(h.pantau), !h.total ? 'belum ada data' : h.total > h.pantau ? `dari ${angka(h.total)} di database` : 'semua di database'],
    ['Ada tilang', angka(h.tilang), `${persen(h.tilang, h.total)}% dari semua kendaraan`, h.tilang ? 'tilang' : ''],
    ['Perlu dicek', angka(h.tempo), h.belumPantau ? `${angka(h.belumPantau)} belum pernah dicek` : 'hasil lama atau belum ada'],
    ['Hasil terkini', `${persen(h.terkini, h.pantau)}%`, `berumur kurang dari ${lama(state.settings.ulangMenit)}`]
  ].map(([a, b, c, d]) => el('div', `kartu ${d || ''}`, el('p', 'nama', a), el('p', 'besar', b), el('p', 'redup', c))));
  $('#grafikStatus').replaceChildren(...grafikStatus(h));
  grafikBulan(state.ringkasan.bulan);
  $('#daftarTilang').replaceChildren(...h.daftar.slice(0, 10).map((v) => el('tr', '',
    el('td', '', el('span', 'plat', v.plat)),
    el('td', '', v.kendaraan || '-', v.pemilik ? el('small', '', v.pemilik) : null),
    el('td', '', new Date(v.sejak).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }), el('small', '', Date.now() - v.sejak < HARI ? 'Kurang dari sehari' : `${angka(Math.floor((Date.now() - v.sejak) / HARI))} hari`)),
    el('td', '', waktu(v.lastCheck)),
    el('td', 'layar', tombol('Riwayat', () => bukaRiwayat(v))))));
  $('#tabelTilang').hidden = !h.daftar.length;
  $('#ketTilang').textContent = !h.total ? 'Belum ada kendaraan di database.' : !h.daftar.length ? 'Tidak ada kendaraan yang tercatat ada tilang.'
    : h.daftar.length > 10 ? `10 catatan terlama dari ${angka(h.daftar.length)} kendaraan` : 'Diurutkan dari catatan terlama';
  $('#semuaTilang').hidden = h.daftar.length <= 10;
  $('#semuaTilang').textContent = `Lihat semua ${angka(h.daftar.length)} kendaraan`;
}

function bukaTab(nama) {
  history.replaceState(null, '', nama === 'kendaraan' ? '#kendaraan' : location.pathname);
  $('#tip').hidden = true;
  gambar();
}
$('#tabRingkasan').onclick = () => bukaTab('ringkasan');
$('#tabKendaraan').onclick = () => bukaTab('kendaraan');
$('#semuaTilang').onclick = () => { state.saring = 'tilang'; bukaTab('kendaraan'); };
$('#btnImporRingkas').onclick = bukaImpor;
$('#btnCetak').onclick = () => print();
