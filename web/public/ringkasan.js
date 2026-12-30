// Halaman Dashboard (angka utama, grafik, daftar) dan Ringkasan eksekutif. Dipanggil gambar() di app.js.
const angka = (n) => n.toLocaleString('id-ID');
const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const HARI = 86400000;
const penuh = { tilang: false, penanganan: false }; // daftar dibuka penuh atau 10 teratas
const namaBulan = (b, opsi) => new Date(`${b}-15T00:00:00`).toLocaleDateString('id-ID', opsi);

const terbuka = (v) => v.kondisi === 'tilang' || v.kondisi === 'konfirmasi';
function hitungRingkasan(vehicles, settings, r, now = Date.now()) {
  const jumlah = (f) => vehicles.filter(f).length;
  const pantau = vehicles.filter((v) => v.aktif);
  return {
    total: vehicles.length, pantau: pantau.length,
    ...Object.fromEntries(Object.keys(KONDISI).map((k) => [k, jumlah((v) => v.kondisi === k)])),
    terbuka: jumlah(terbuka),
    tempo: jumlah((v) => perluCek(v, settings, now)),
    belumPantau: pantau.filter((v) => v.status === 'belum').length,
    // Terkini: dipantau, punya hasil aman/tilang, dan belum lewat batas cek ulang
    terkini: pantau.filter((v) => ['aman', 'tilang'].includes(v.status) && !perluCek(v, settings, now)).length,
    daftar: vehicles.filter(terbuka)
      .map((v) => ({ ...v, sejak: r.sejak[v.id] || v.lastCheck })).sort((a, b) => a.sejak - b.sejak),
    baru: r.baru, hilang: r.selesai
  };
}

// Kalimat disusun dari angka, tanpa menebak hal yang tidak tercatat
function kalimatRingkasan(h, now = Date.now()) {
  if (!h.total) return { judul: 'Belum ada kendaraan di database', isi: [
    ['Kondisi', 'Belum ada data yang bisa diringkas, jadi semua angka masih nol.'],
    ['Tindak lanjut', 'Impor data kendaraan dari Excel atau tambahkan satu per satu, lalu lakukan pengecekan pertama.']] };
  const judul = h.terbuka ? `${angka(h.terbuka)} dari ${angka(h.total)} kendaraan punya tilang yang belum selesai`
    : h.selesai ? `Semua tilang yang tercatat sudah diselesaikan (${angka(h.selesai)} kendaraan)`
    : h.pantau && h.terkini === h.pantau ? 'Tidak ada tilang pada semua kendaraan yang dipantau'
      : 'Belum ada tilang tercatat, tetapi pengecekan belum lengkap';
  const isi = [];
  if (h.terbuka) {
    const l = h.daftar[0], hari = Math.floor((now - l.sejak) / HARI);
    isi.push(['Kondisi', `Tilang terlama yang belum selesai adalah ${l.plat}${l.pemilik ? ` (${l.pemilik})` : ''}, ${hari ? `sejak ${angka(hari)} hari lalu` : 'dicatat kurang dari sehari lalu'}.`]);
  }
  if (h.terbuka || h.selesai) isi.push(['Penyelesaian', `${angka(h.tilang)} belum dikonfirmasi, ${angka(h.konfirmasi)} sudah dikonfirmasi dan menunggu penyelesaian, ${angka(h.selesai)} sudah diselesaikan atau dibayar.`]);
  isi.push(['Kelengkapan', h.pantau
    ? `${angka(h.terkini)} dari ${angka(h.pantau)} kendaraan yang dipantau (${persen(h.terkini, h.pantau)}%) punya hasil terkini.${h.belumPantau ? ` ${angka(h.belumPantau)} belum pernah dicek.` : ''}`
    : 'Tidak ada kendaraan yang dipantau.']);
  isi.push(['30 hari terakhir', h.baru || h.hilang
    ? `${angka(h.baru)} kendaraan baru tercatat ada tilang, ${angka(h.hilang)} kendaraan berubah menjadi tidak ada tilang.`
    : 'Tidak ada perubahan status tilang.']);
  const aksi = [
    h.tilang ? `konfirmasi tilang ${angka(h.tilang)} kendaraan` : '',
    h.konfirmasi ? `selesaikan tilang ${angka(h.konfirmasi)} kendaraan yang sudah dikonfirmasi` : '',
    h.tempo ? `cek ${angka(h.tempo)} kendaraan yang sudah jatuh tempo` : '',
    h.beda ? `perbaiki nomor rangka atau mesin ${angka(h.beda)} kendaraan yang datanya tidak cocok` : ''
  ].filter(Boolean).join('; ');
  isi.push(['Tindak lanjut', aksi ? `${aksi[0].toUpperCase()}${aksi.slice(1)}.` : 'Tidak ada. Lanjutkan pengecekan sesuai jadwal.']);
  return { judul, isi };
}

function ikon(nama) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('class', 'ikon'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${nama}`); s.append(u);
  return s;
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
  const maks = Math.max(1, ...Object.keys(KONDISI).map((k) => h[k]));
  return Object.keys(KONDISI).map((k) => {
    const isi = el('span', `isi ${k}`); isi.style.width = `${(h[k] / maks) * 100}%`;
    const b = tombol('', () => { state.saring = k; bukaTab('kendaraan'); }, 'batang');
    b.disabled = !bisa('lihat_kendaraan');
    b.append(el('span', 'nama', KONDISI[k]), el('span', 'jalur', isi), el('span', 'nilai', angka(h[k])));
    b.setAttribute('aria-label', `${KONDISI[k]}: ${angka(h[k])} kendaraan, ${persen(h[k], h.total)}%. Lihat daftarnya.`);
    keterangan(b, `${KONDISI[k]}: ${angka(h[k])} kendaraan (${persen(h[k], h.total)}%)`);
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
  $('#btnImporRingkas').hidden = !!h.total || !bisa('ubah_kendaraan');
  $('#tanggalRingkas').textContent = `Per ${waktu(Date.now())}, disusun otomatis dari hasil yang dicatat pengguna.${state.vehicles.some(contoh) ? ' Memuat data contoh, bukan data sebenarnya.' : ''}`;
  $('#isiRingkas').replaceChildren(...k.isi.flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)]));
  $('#angka').replaceChildren(...[
    ['Kendaraan dipantau', angka(h.pantau), !h.total ? 'belum ada data' : h.total > h.pantau ? `dari ${angka(h.total)} di database` : 'semua di database'],
    ['Tilang belum selesai', angka(h.terbuka), h.selesai ? `${angka(h.selesai)} sudah diselesaikan` : `${persen(h.terbuka, h.total)}% dari semua kendaraan`, h.terbuka ? 'tilang' : ''],
    ['Perlu dicek', angka(h.tempo), h.belumPantau ? `${angka(h.belumPantau)} belum pernah dicek` : 'hasil lama atau belum ada'],
    ['Hasil terkini', `${persen(h.terkini, h.pantau)}%`, `berumur kurang dari ${lama(state.settings.ulangMenit)}`]
  ].map(([a, b, c, d], i) => el('div', `kartu ${d || ''}`, el('div', '', el('p', 'nama', a), el('p', 'besar', b), el('p', 'redup', c)), el('span', 'kotak', ikon(['mobil', 'awas', 'jam', 'cek'][i])))));
  
  $('#grafikStatus').replaceChildren(...grafikStatus(h));
  grafikBulan(state.ringkasan.bulan);
  $('#daftarTilang').replaceChildren(...h.daftar.slice(0, penuh.tilang ? undefined : 10).map((v) => el('tr', '',
    el('td', '', el('span', 'plat', v.plat)),
    el('td', '', v.kendaraan || '-', v.pemilik ? el('small', '', v.pemilik) : null),
    el('td', '', el('span', `st ${v.kondisi}`, KONDISI[v.kondisi]), v.tindakan ? el('small', '', ketTindakan(v)) : null),
    el('td', '', new Date(v.sejak).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }), el('small', '', Date.now() - v.sejak < HARI ? 'Kurang dari sehari' : `${angka(Math.floor((Date.now() - v.sejak) / HARI))} hari`)),
    el('td', '', waktu(v.lastCheck)),
    el('td', 'layar', el('div', 'baris', bisa('tangani') ? tombol('Tindak lanjut', () => bukaTangani(v)) : '', bisa('lihat_kendaraan') ? tombol('Riwayat', () => bukaRiwayat(v)) : '')))));
  $('#tabelTilang').hidden = !h.daftar.length;
  $('#ketTilang').textContent = !h.total ? 'Belum ada kendaraan di database.' : !h.daftar.length ? 'Tidak ada tilang yang belum selesai.'
    : h.daftar.length > 10 && !penuh.tilang ? `10 catatan terlama dari ${angka(h.daftar.length)} kendaraan` : 'Diurutkan dari catatan terlama';
  $('#semuaTilang').hidden = h.daftar.length <= 10 || penuh.tilang;
  $('#semuaTilang').textContent = `Lihat semua ${angka(h.daftar.length)} kendaraan`;
  gambarPenanganan();
}

// Semua konfirmasi, pembayaran, dan penyelesaian yang pernah dicatat, terbaru di atas
function gambarPenanganan() {
  const semua = state.penanganan, unit = new Map(state.vehicles.map((v) => [v.id, v]));
  $('#ketPenanganan').textContent = semua.length ? `${angka(semua.length)} catatan, terbaru di atas`
    : !bisa('tangani') ? 'Belum ada catatan.' : 'Belum ada catatan. Klik "Tindak lanjut" pada kendaraan yang ada tilangnya untuk mencatat tanggal dan PIC.';
  $('#tabelPenanganan').hidden = $('#btnEksporPenanganan').hidden = !semua.length;
  $('#semuaPenanganan').hidden = semua.length <= 10 || penuh.penanganan;
  $('#semuaPenanganan').textContent = `Lihat semua ${angka(semua.length)} catatan`;
  $('#daftarPenanganan').replaceChildren(...semua.slice(0, penuh.penanganan ? undefined : 10).map((p) => {
    const v = unit.get(p.vid), boleh = bisa('hapus_tangani') || (bisa('tangani') && p.oleh_id === state.saya.id);
    return el('tr', '',
      el('td', '', el('span', 'plat', p.plat)),
      el('td', '', v?.kendaraan || '-', v?.pemilik ? el('small', '', v.pemilik) : null),
      el('td', '', el('span', `st ${p.tahap === 'konfirmasi' ? 'konfirmasi' : 'selesai'}`, TAHAP[p.tahap])),
      el('td', '', tgl(p.tanggal)), el('td', '', p.pic), el('td', '', p.catatan || '-'),
      el('td', 'layar', el('div', 'baris', ...(boleh ? [tombol('Hapus', () => hapusTangani(p), 'bahaya')] : []))));
  }));
}
$('#btnEksporPenanganan').onclick = () => {
  const unit = new Map(state.vehicles.map((v) => [v.id, v]));
  unduh([['Nomor Polisi', 'Kendaraan', 'Pemilik', 'Tindakan', 'Tanggal', 'PIC', 'Catatan', 'Dicatat Oleh', 'Waktu Dicatat'],
    ...state.penanganan.map((p) => { const v = unit.get(p.vid); return [p.plat, v?.kendaraan || '', v?.pemilik || '', TAHAP[p.tahap], p.tanggal, p.pic, p.catatan, p.oleh, waktu(p.dibuat)]; })],
  'penyelesaian-tilang.xlsx', 'Penyelesaian');
};


$('#semuaTilang').onclick = () => { penuh.tilang = true; gambar(); };
$('#semuaPenanganan').onclick = () => { penuh.penanganan = true; gambar(); };
$('#btnImporRingkas').onclick = bukaImpor;
$('#btnCetak').onclick = () => print();
