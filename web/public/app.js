const $ = (s, r = document) => r.querySelector(s);
// Semua data lewat server; server memeriksa masuk dan izin
async function kirim(m) {
  let r;
  try {
    r = await (await fetch('api.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pantau': '1' }, body: JSON.stringify(m)
    })).json();
  } catch { return { error: 'Server tidak bisa dihubungi. Periksa koneksi, muat ulang halaman, lalu coba lagi.' }; }
  if (r.masuk) location.replace('masuk.html');
  return r;
}
const state = { saya: null, vehicles: [], settings: DEFAULT_SETTINGS, ekstensi: null, siap: false, saring: 'semua', pilih: new Set() };

const el = (tag, cls, ...isi) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...isi.filter((x) => x != null));
  return e;
};
const tombol = (teks, fn, cls = '') => { const b = el('button', cls, teks); b.type = 'button'; b.onclick = fn; return b; };
const waktu = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function lama(menit) {
  if (menit % 1440 === 0) return `${menit / 1440} hari`;
  if (menit % 60 === 0) return `${menit / 60} jam`;
  return `${menit} menit`;
}
let tPesan;
function pesan(s) {
  $('#pesan').textContent = s; $('#pesan').classList.add('ada');
  clearTimeout(tPesan); tPesan = setTimeout(() => $('#pesan').classList.remove('ada'), 4000);
}

// Ekstensi dihubungi lewat jembatan.js yang disisipkannya ke halaman ini
let nomor = 0;
const tunggu = new Map();
function ekstensi(t, ids, batas = 30000) {
  return new Promise((beres) => {
    const no = ++nomor;
    tunggu.set(no, beres);
    setTimeout(() => { tunggu.delete(no); beres(null); }, batas);
    window.postMessage({ dari: 'web', no, t, ids }, location.origin);
  });
}
window.addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.dari !== 'ekstensi') return;
  if (e.data.siap || e.data.berubah) { muat(); return; }
  tunggu.get(e.data.no)?.(e.data.hasil);
  tunggu.delete(e.data.no);
});

let urutan = 0;
async function muat() {
  const ini = ++urutan;
  const [d, x] = await Promise.all([kirim({ t: 'data' }), ekstensi('status', null, 1500)]);
  if (ini !== urutan) return; // sudah ada pemuatan yang lebih baru
  state.ekstensi = x;
  if (d.error) { if (!d.masuk) { pesan(d.error); gambar(); } return; }
  state.siap = true;
  state.saya = d.saya;
  state.aplikasi = d.aplikasi;
  state.vehicles = d.vehicles.sort((a, b) => a.plat.localeCompare(b.plat, 'id', { numeric: true }));
  state.settings = d.settings;
  state.ringkasan = d.ringkasan;
  state.penanganan = d.penanganan; // terbaru di atas
  const terakhir = new Map();
  for (const p of d.penanganan) if (!terakhir.has(p.vid)) terakhir.set(p.vid, p);
  for (const v of state.vehicles) { v.tindakan = terakhir.get(v.id); v.kondisi = kondisi(v, v.tindakan, d.ringkasan.sejak[v.id]); }
  const ada = new Set(state.vehicles.map((v) => v.id));
  state.pilih.forEach((id) => ada.has(id) || state.pilih.delete(id));
  gambar();
}
// Setelah mengubah data: gambar ulang dan samakan badge ekstensi
const berubah = () => { ekstensi('segarkan'); return muat(); };

const SARING = {
  semua: ['Semua', () => true],
  tempo: ['Perlu dicek', (v) => perluCek(v, state.settings)],
  tilang: [KONDISI.tilang, (v) => v.kondisi === 'tilang'],
  konfirmasi: [KONDISI.konfirmasi, (v) => v.kondisi === 'konfirmasi'],
  selesai: [KONDISI.selesai, (v) => v.kondisi === 'selesai'],
  aman: ['Tidak ada tilang', (v) => v.status === 'aman'],
  beda: ['Data tidak cocok', (v) => v.status === 'beda'],
  belum: ['Belum dicek', (v) => v.status === 'belum']
};

function tampil() {
  const q = $('#cari').value.trim().toLowerCase(), qb = bersih(q);
  return state.vehicles.filter(SARING[state.saring][1]).filter((v) =>
    !q || (qb && bersih(v.plat).includes(qb)) || [v.kendaraan, v.pemilik, v.catatan].join(' ').toLowerCase().includes(q));
}

// Halaman dan hak yang membukanya. Ini hanya mengatur tampilan; server memeriksa hak pada setiap permintaan.
const HALAMAN = {
  ringkasan: ['Dashboard', 'lihat_ringkasan', '#hlmRingkasan'],
  'ringkasan-eksekutif': ['Ringkasan eksekutif', 'lihat_eksekutif', '#hlmEksekutif'],
  kendaraan: ['Kendaraan', 'lihat_kendaraan', '#hlmKendaraan'],
  laporan: ['Laporan', 'lihat_laporan', '#hlmLaporan'],
  jadwal: ['Jadwal', 'atur_jadwal', '#hlmJadwal'],
  pengguna: ['Pengguna', 'kelola_pengguna', '#hlmPengguna'],
  'hak-akses': ['Hak akses', 'kelola_peran', '#hlmPeran'],
  aplikasi: ['Pengaturan aplikasi', 'atur_aplikasi', '#hlmAplikasi']
};
const bisa = (izin) => !!state.saya?.izin.includes(izin);
function halamanKini() {
  const boleh = Object.keys(HALAMAN).filter((k) => bisa(HALAMAN[k][1])), minta = location.hash.slice(1);
  return boleh.includes(minta) ? minta : boleh[0];
}
function bukaTab(nama) {
  history.replaceState(null, '', nama === 'ringkasan' ? location.pathname : `#${nama}`);
  menuSamping(false); $('#tip').hidden = true;
  gambar(); scrollTo(0, 0);
}
function menuSamping(buka) {
  document.body.classList.toggle('bukaMenu', buka);
  $('#btnMenu').setAttribute('aria-expanded', buka);
}
let halamanLama = null;
function gambarKerangka() {
  const kini = halamanKini();
  for (const [k, [, izin, id]] of Object.entries(HALAMAN)) {
    $(id).hidden = k !== kini;
    const b = $(`[data-hlm="${k}"]`); b.hidden = !bisa(izin);
    k === kini ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }
  $('#judulAtur').hidden = !['atur_jadwal', 'kelola_pengguna', 'kelola_peran', 'atur_aplikasi'].some(bisa);
  const { nama, instansi } = state.aplikasi;
  document.title = $('#namaApp').textContent = nama;
  $('#namaInstansi').textContent = instansi || nama; $('#namaInstansi').classList.toggle('layar', !instansi);
  $('#hlmTanpaHak').hidden = !!kini;
  $('#judulHlm').textContent = kini ? HALAMAN[kini][0] : 'Tidak ada akses';
  document.querySelectorAll('[data-izin]').forEach((e) => { e.hidden = !bisa(e.dataset.izin); });
  $('#namaAkun').replaceChildren(state.saya.nama, el('small', '', state.saya.peranNama || 'Tanpa peran'));
  const data = kini === 'ringkasan' || kini === 'kendaraan';
  $('#btnImpor').hidden = $('#btnTambah').hidden = !data || !bisa('ubah_kendaraan');
  $('#btnCetak').hidden = kini !== 'ringkasan' && kini !== 'ringkasan-eksekutif';
  $('#kondisi').hidden = !data;
  $('#pasang').hidden = !data || !!state.ekstensi || !bisa('cek');
  // Isian pengaturan dimuat sekali saat halamannya dibuka, supaya pembaruan berkala tidak menimpa ketikan
  if (kini !== halamanLama) { halamanLama = kini; ({ laporan: bukaLaporan, jadwal: isiJadwal, pengguna: gambarPengguna, 'hak-akses': muatPeran, aplikasi: muatAplikasi })[kini]?.(); }
  return kini;
}

function gambar() {
  if (!state.siap) return;
  const kini = gambarKerangka();
  const semua = state.vehicles, n = semua.filter(SARING.tempo[1]).length, t = semua.filter((v) => ['tilang', 'konfirmasi'].includes(v.kondisi)).length, b = semua.filter(SARING.beda[1]).length;
  $('#ringkas').textContent = !semua.length ? 'Belum ada kendaraan'
    : n ? `${n} dari ${semua.length} kendaraan perlu dicek` : 'Tidak ada yang perlu dicek sekarang';
  const jam = state.ekstensi?.alarm && new Date(state.ekstensi.alarm).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  $('#rinci').textContent = [t ? `${t} kendaraan punya tilang yang belum selesai.` : '', b ? `${b} data tidak cocok, periksa nomor rangka dan mesinnya.` : '',
    `Cek ulang tiap ${lama(state.settings.ulangMenit)}.`, jam ? `Pengingat berikutnya pukul ${jam}.` : ''].filter(Boolean).join(' ');
  const nAsli = semua.filter((v) => SARING.tempo[1](v) && !contoh(v)).length, nContoh = semua.filter(contoh).length;
  if (nContoh) $('#rinci').append(` Termasuk ${nContoh} data contoh, yang tidak dikirim ke ETLE.`);
  $('#btnMulai').disabled = !nAsli && !state.ekstensi?.sesi;
  $('#btnMulai').textContent = state.ekstensi?.sesi ? 'Lanjutkan sesi' : nAsli ? `Mulai cek ${nAsli} kendaraan` : 'Mulai cek';

  $('#saring').replaceChildren(...Object.entries(SARING).map(([k, [nama, f]]) => {
    const b = tombol(`${nama} ${semua.filter(f).length}`, () => { state.saring = k; gambar(); });
    b.setAttribute('aria-pressed', state.saring === k);
    return b;
  }));

  if (kini === 'ringkasan' || kini === 'ringkasan-eksekutif') gambarRingkasan();
  if (kini !== 'kendaraan') return;
  $('#hlmKendaraan .tabel').classList.toggle('tanpaPilih', !bisa('cek') && !bisa('hapus_kendaraan'));

  const list = tampil();
  $('#isi').replaceChildren(...list.map(baris));
  $('#hlmKendaraan table').hidden = !list.length;
  const k = $('#kosong'); k.hidden = !!list.length;
  if (!list.length) k.replaceChildren(...(semua.length ? [el('p', '', 'Tidak ada kendaraan yang sesuai.')]
    : !bisa('ubah_kendaraan') ? [el('p', '', 'Belum ada kendaraan di database.')]
      : [el('p', '', 'Isi database lewat Excel atau tambahkan satu per satu.'), tombol('Impor Excel', bukaImpor, 'utama')]));
  $('#semua').checked = !!list.length && list.every((v) => state.pilih.has(v.id));
  $('#aksi').hidden = !state.pilih.size;
  $('#terpilih').textContent = `${state.pilih.size} dipilih`;
}

function centang(label, on, fn, mati = false) {
  const c = el('input'); c.type = 'checkbox'; c.checked = on; c.disabled = mati; c.setAttribute('aria-label', label);
  c.onchange = () => fn(c.checked);
  return c;
}

function baris(v) {
  const tempo = perluCek(v, state.settings);
  const td = (...x) => el('td', '', ...x);
  return el('tr', '',
    td(centang(`Pilih ${v.plat}`, state.pilih.has(v.id), (on) => { on ? state.pilih.add(v.id) : state.pilih.delete(v.id); gambar(); })),
    td(el('span', 'plat', v.plat)),
    td(v.kendaraan || '-', v.pemilik ? el('small', '', v.pemilik) : null),
    td(`…${v.rangka.slice(-5)}`, el('small', '', `…${v.mesin.slice(-5)}`)),
    td(el('span', `st ${v.kondisi}`, KONDISI[v.kondisi]), v.status === 'tilang' && v.tindakan ? el('small', '', ketTindakan(v)) : null),
    td(v.lastCheck ? waktu(v.lastCheck) : 'Belum pernah', tempo && v.lastCheck ? el('small', 'tempo', 'Perlu dicek ulang') : null),
    td(centang(`Pantau ${v.plat}`, v.aktif, async (aktif) => { const r = await kirim({ t: 'aktif', id: v.id, aktif }); if (r.error) pesan(r.error); berubah(); }, !bisa('ubah_kendaraan'))),
    td(el('div', 'baris',
      ...(v.status === 'tilang' && bisa('tangani') ? [tombol('Tindak lanjut', () => bukaTangani(v))] : []),
      bisa('cek') ? tombol('Cek', () => mulai([v.id])) : '',
      tombol('Riwayat', () => bukaRiwayat(v)),
      bisa('ubah_kendaraan') ? tombol('Ubah', () => bukaForm(v)) : '')));
}

async function mulai(ids) {
  if (ids?.length && ids.every((id) => contoh({ id }))) return pesan('Ini data contoh, jadi tidak dikirim ke ETLE.');
  if (!state.ekstensi) return $('#dlgPasang').showModal();
  const r = await ekstensi('mulai', ids);
  if (!r) pesan('Ekstensi tidak menjawab. Muat ulang halaman ini.');
  else if (r.error) pesan(r.error);
  else if (r?.lanjut && ids) pesan('Masih ada sesi berjalan. Selesaikan atau akhiri dulu.');
}

// Tambah / ubah
let idUbah = null;
function bukaForm(v) {
  idUbah = v?.id || null;
  const f = $('#dlgForm form'); f.reset(); $('.galat', f).textContent = '';
  $('#judulForm').textContent = v ? `Ubah ${v.plat}` : 'Tambah kendaraan';
  if (v) for (const k of ['plat', 'rangka', 'mesin', 'kendaraan', 'pemilik', 'catatan']) f.elements[k].value = v[k] || '';
  $('#dlgForm').showModal();
}
$('#dlgForm form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, r = await kirim({ t: 'simpan', v: { ...Object.fromEntries(new FormData(f)), id: idUbah } });
  if (r?.error) { $('.galat', f).textContent = r.error; return; }
  $('#dlgForm').close(); pesan('Kendaraan disimpan'); berubah();
};

// Impor
const ALIAS = {
  plat: ['nopol', 'nopolisi', 'nomorpolisi', 'plat', 'platnomor', 'nomorplat', 'noplat', 'tnkb', 'nomorkendaraan', 'nokendaraan'],
  rangka: ['rangka', 'norangka', 'nomorrangka', 'vin', 'chassis', 'nochassis', '5digitterakhirnomorrangka'],
  mesin: ['mesin', 'nomesin', 'nomormesin', 'engine', 'noengine', '5digitterakhirnomormesin'],
  kendaraan: ['kendaraan', 'merk', 'merek', 'tipe', 'type', 'jenis', 'model', 'merktipe', 'jeniskendaraan'],
  pemilik: ['pemilik', 'nama', 'namapemilik', 'pemegang', 'pengguna', 'driver', 'pemilikpemegang'],
  catatan: ['catatan', 'keterangan', 'ket']
};
// Excel sering menyimpan nomor sebagai angka; pertahankan bentuk tampilannya bila berupa digit utuh
function teksSel(c) {
  if (!c || c.v == null || c.t === 'e') return '';
  if (c.t === 'n') return /^\d+$/.test(c.w || '') ? c.w : String(c.v);
  return String(c.v).trim();
}
function bacaSheet(ws) {
  if (!ws?.['!ref']) return null;
  const r = XLSX.utils.decode_range(ws['!ref']);
  const sel = (R, C) => teksSel(ws[XLSX.utils.encode_cell({ r: R, c: C })]);
  for (let R = r.s.r; R <= Math.min(r.e.r, r.s.r + 20); R++) {
    const peta = {};
    for (let C = r.s.c; C <= r.e.c; C++) {
      const h = sel(R, C).toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const k in ALIAS) if (!(k in peta) && ALIAS[k].includes(h)) { peta[k] = C; break; }
    }
    if (!('plat' in peta && 'rangka' in peta && 'mesin' in peta)) continue;
    const rows = [];
    for (let B = R + 1; B <= r.e.r; B++) {
      const o = { baris: B + 1 };
      for (const k in peta) o[k] = sel(B, peta[k]);
      if (o.plat || o.rangka || o.mesin) rows.push(o);
    }
    return rows;
  }
  return null;
}
let siapImpor = [];
function bukaImpor() {
  siapImpor = []; $('#berkas').value = ''; $('#pratinjau').replaceChildren(); $('#btnSimpanImpor').disabled = true;
  $('#btnSimpanImpor').textContent = 'Impor';
  $('#dlgImpor').showModal();
}
$('#berkas').onchange = async (e) => {
  const file = e.target.files[0], out = $('#pratinjau');
  siapImpor = []; $('#btnSimpanImpor').disabled = true; out.replaceChildren();
  if (!file) return;
  let rows = null;
  try {
    const csv = /\.csv$/i.test(file.name);
    // raw: angka di CSV dibaca sebagai teks supaya nol di depan tidak hilang
    const wb = csv ? XLSX.read(await file.text(), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer());
    for (const n of wb.SheetNames) if ((rows = bacaSheet(wb.Sheets[n]))) break;
  } catch { out.append(el('p', 'galat', 'Berkas tidak bisa dibaca. Pastikan bukan berkas berkata sandi.')); return; }
  if (!rows) { out.append(el('p', 'galat', 'Kolom nomor polisi, nomor rangka, dan nomor mesin tidak ditemukan. Lihat contoh berkas.')); return; }

  const ada = new Set(state.vehicles.map((v) => v.plat)), lihat = new Set(), salah = [];
  let baru = 0, ubah = 0;
  for (const r of rows) {
    const h = validasi(r);
    if (h.error) { salah.push(`Baris ${r.baris}: ${h.error}`); continue; }
    if (lihat.has(h.data.plat)) { salah.push(`Baris ${r.baris}: ${h.data.plat} muncul dua kali, baris ini dilewati`); continue; }
    lihat.add(h.data.plat); ada.has(h.data.plat) ? ubah++ : baru++;
    siapImpor.push(r);
  }
  out.append(el('p', '', `${baru} kendaraan baru, ${ubah} diperbarui, ${salah.length} baris dilewati.`));
  if (salah.length) out.append(el('ul', '', ...salah.slice(0, 100).map((s) => el('li', '', s))));
  $('#btnSimpanImpor').disabled = !siapImpor.length;
  $('#btnSimpanImpor').textContent = `Impor ${siapImpor.length} kendaraan`;
};
$('#dlgImpor form').onsubmit = async (e) => {
  e.preventDefault();
  if (!siapImpor.length) return;
  const r = await kirim({ t: 'impor', rows: siapImpor });
  $('#dlgImpor').close();
  pesan(r.error || `${r.baru} ditambahkan, ${r.ubah} diperbarui`);
  berubah();
};

function unduh(rows, nama, lembar = 'Kendaraan') {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = rows[0].map((h) => ({ wch: Math.max(16, h.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, lembar);
  XLSX.writeFile(wb, nama);
}
const KOLOM = ['Nomor Polisi', 'Nomor Rangka', 'Nomor Mesin', 'Kendaraan', 'Pemilik', 'Catatan'];
$('#btnTemplate').onclick = () => unduh([KOLOM, ['B 1234 ABC', 'MHKA1BA1JKK012345', '1NRF012345', 'Contoh Avanza', 'Contoh pemilik', 'Hapus baris contoh ini']], 'contoh-kendaraan.xlsx');
$('#btnEkspor').onclick = () => {
  if (!state.vehicles.length) return pesan('Belum ada data untuk diekspor');
  unduh([[...KOLOM, 'Status', 'Terakhir Dicek', 'Teks Hasil'], ...state.vehicles.map((v) =>
    [v.plat, v.rangka, v.mesin, v.kendaraan, v.pemilik, v.catatan, KONDISI[v.kondisi], v.lastCheck ? waktu(v.lastCheck) : '', v.info])], 'data-kendaraan.xlsx');
};

// Tindak lanjut tilang: konfirmasi, pembayaran, atau penyelesaian
const tgl = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
function ketTindakan(v) {
  const p = v.tindakan, isi = `${TAHAP[p.tahap]} ${tgl(p.tanggal)} oleh ${p.pic}`;
  return v.kondisi === 'tilang' ? `Masih tercatat setelah: ${isi}` : isi;
}
let idTangani = null;
function bukaTangani(v) {
  idTangani = v.id;
  const f = $('#dlgTangani form'); f.reset(); $('.galat', f).textContent = '';
  $('#judulTangani').textContent = `Tindak lanjut tilang ${v.plat}`;
  const hariIni = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD
  f.tanggal.value = f.tanggal.max = hariIni;
  f.tahap.value = v.kondisi === 'konfirmasi' ? 'bayar' : 'konfirmasi';
  f.pic.value = state.saya.nama;
  $('#daftarPic').replaceChildren(...[...new Set([state.saya.nama, ...state.penanganan.map((p) => p.pic)])].map((n) => { const o = el('option'); o.value = n; return o; }));
  $('#dlgTangani').showModal();
}
$('#dlgTangani form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, b = $('.utama', f);
  b.disabled = true; // klik ganda tidak boleh mencatat dua kali
  const r = await kirim({ t: 'tangani', id: idTangani, ...Object.fromEntries(new FormData(f)) });
  b.disabled = false;
  if (r.error) { $('.galat', f).textContent = r.error; return; }
  $('#dlgTangani').close(); pesan('Tindak lanjut disimpan'); berubah();
};
async function hapusTangani(p) {
  if (!confirm(`Hapus catatan "${TAHAP[p.tahap]}" ${p.plat} tanggal ${tgl(p.tanggal)}?`)) return;
  const r = await kirim({ t: 'tangani_hapus', id: p.id });
  pesan(r.error || 'Catatan dihapus'); berubah();
}

async function bukaRiwayat(v) {
  $('#judulRiwayat').textContent = `Riwayat ${v.plat}`;
  const r = await kirim({ t: 'riwayat', id: v.id });
  if (r.error) return pesan(r.error);
  const h = [...r.history, ...state.penanganan.filter((p) => p.vid === v.id).map((p) => ({ ...p, at: p.dibuat }))].sort((a, b) => b.at - a.at);
  // Tindakan bisa juga dicatat belakangan, setelah ETLE tidak lagi menampilkan tilangnya
  $('#btnTanganiRiwayat').hidden = !bisa('tangani') || !r.history.some((x) => x.status === 'tilang');
  $('#btnTanganiRiwayat').onclick = () => { $('#dlgRiwayat').close(); bukaTangani(v); };
  $('#riwayat').replaceChildren(...(h.length ? h.map((x) => x.tahap ? el('article', '',
    el('span', `st ${x.tahap === 'konfirmasi' ? 'konfirmasi' : 'selesai'}`, `Tilang ${TAHAP[x.tahap].toLowerCase()}`),
    el('small', 'redup', `  ${tgl(x.tanggal)}, PIC ${x.pic}. Dicatat ${waktu(x.at)} oleh ${x.oleh}`), x.catatan ? el('pre', '', x.catatan) : null) : el('article', '',
    el('span', `st ${x.status}`, STATUS[x.status]), el('small', 'redup', `  ${waktu(x.at)}, oleh ${x.oleh}`), x.info ? el('pre', '', x.info) : null))
    : [el('p', '', 'Belum pernah dicek.')]));
  $('#dlgRiwayat').showModal();
}

$('#btnMulai').onclick = () => mulai();
$('#btnTambah').onclick = () => bukaForm();
$('#btnImpor').onclick = bukaImpor;
$('#cari').oninput = gambar;
$('#semua').onchange = (e) => { tampil().forEach((v) => (e.target.checked ? state.pilih.add(v.id) : state.pilih.delete(v.id))); gambar(); };
$('#btnCekPilih').onclick = () => mulai([...state.pilih]);
$('#btnHapusPilih').onclick = async () => {
  if (!confirm(`Hapus ${state.pilih.size} kendaraan beserta riwayat dan catatan tilangnya untuk semua pengguna? Tidak bisa dibatalkan.`)) return;
  const r = await kirim({ t: 'hapus', ids: [...state.pilih] });
  if (r.error) pesan(r.error);
  berubah();
};

// Akun
$('#btnPasang').onclick = () => $('#dlgPasang').showModal();
$('#btnAkun').onclick = () => {
  const f = $('#dlgAkun form'); f.reset(); $('.galat', f).textContent = '';
  $('#judulAkun').textContent = `${state.saya.nama} (${state.saya.akun}), ${state.saya.peranNama || 'tanpa peran'}`;
  $('#dlgAkun').showModal();
};
$('#btnKeluar').onclick = async () => {
  const r = await kirim({ t: 'keluar' });
  if (r.error) return pesan(r.error);
  await ekstensi('segarkan', null, 3000);
  location.replace('masuk.html');
};
$('#dlgAkun form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, r = await kirim({ t: 'ganti_sandi', lama: f.lama.value, baru: f.baru.value });
  if (r.error) { $('.galat', f).textContent = r.error; return; }
  $('#dlgAkun').close(); pesan('Kata sandi diganti');
};

document.querySelectorAll('[data-hlm]').forEach((b) => (b.onclick = () => bukaTab(b.dataset.hlm)));
$('#btnMenu').onclick = () => menuSamping(!document.body.classList.contains('bukaMenu'));
$('#tirai').onclick = () => menuSamping(false);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') menuSamping(false); });
document.querySelectorAll('[data-tutup]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));

window.addEventListener('focus', muat);
window.addEventListener('hashchange', gambar);
setInterval(muat, 60000);
muat();
