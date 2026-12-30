// Halaman Laporan: tiga jenis data, disaring dan dicari di browser, lalu diekspor ke Excel atau PDF.
// Kolom: [judul, kunci, jenis isi]. Yang diekspor selalu sama dengan yang tersaring di layar.
const LAPORAN = {
  kendaraan: { nama: 'Kondisi kendaraan', status: KONDISI, kolom: [['Nomor Polisi', 'plat', 'plat'], ['Kendaraan', 'kendaraan'], ['Pemilik', 'pemilik'],
    ['Kondisi', 'status', 'status'], ['Ada Tilang Sejak', 'sejak', 'waktu'], ['Terakhir Dicek', 'lastCheck', 'waktu'], ['Dipantau', 'pantau']] },
  riwayat: { nama: 'Riwayat pengecekan', periode: true, status: { aman: STATUS.aman, tilang: STATUS.tilang, beda: STATUS.beda }, kolom: [['Waktu Dicek', 'at', 'waktu'],
    ['Nomor Polisi', 'plat', 'plat'], ['Kendaraan', 'kendaraan'], ['Pemilik', 'pemilik'], ['Hasil', 'status', 'status'], ['Dicek Oleh', 'oleh']] },
  penanganan: { nama: 'Konfirmasi dan penyelesaian tilang', periode: true, status: TAHAP, kolom: [['Tanggal', 'tanggal', 'tanggal'], ['Nomor Polisi', 'plat', 'plat'],
    ['Kendaraan', 'kendaraan'], ['Pemilik', 'pemilik'], ['Tindakan', 'status', 'status'], ['PIC', 'pic'], ['Catatan', 'catatan'], ['Dicatat Oleh', 'oleh']] }
};
const BATAS_TAMPIL = 500;
const fLap = $('#formLaporan');
let lapBaris = [], lapUrutan = 0;
const lapKini = () => LAPORAN[fLap.jenis.value];
fLap.jenis.append(...Object.entries(LAPORAN).map(([k, l]) => pilihan(k, l.nama)));

function teksLaporan([, k, jenis], r) {
  const x = r[k];
  if (x == null || x === '') return '';
  return jenis === 'waktu' ? waktu(x) : jenis === 'tanggal' ? tgl(x) : jenis === 'status' ? lapKini().status[x] : String(x);
}

function bukaLaporan() {
  if (!fLap.sampai.value) {
    const kini = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
    fLap.sampai.value = fLap.sampai.max = fLap.dari.max = kini;
    fLap.dari.value = `${kini.slice(0, 8)}01`;
    gantiJenis();
  }
  muatLaporan();
}
function gantiJenis() {
  const l = lapKini();
  fLap.status.replaceChildren(pilihan('', 'Semua'), ...Object.entries(l.status).map(([k, n]) => pilihan(k, n)));
  document.querySelectorAll('#formLaporan .periode').forEach((e) => { e.hidden = !l.periode; });
}
async function muatLaporan() {
  const ini = ++lapUrutan;
  const r = await kirim({ t: 'laporan', jenis: fLap.jenis.value, dari: fLap.dari.value, sampai: fLap.sampai.value });
  if (ini !== lapUrutan) return; // pilihan sudah berganti lagi
  lapBaris = r.baris || [];
  $('.galat', fLap).textContent = r.error || (r.terpotong ? `Data terlalu banyak, hanya ${angka(lapBaris.length)} yang terbaru dimuat. Persempit tanggalnya.` : '');
  gambarLaporan();
}

// Setiap kata harus ada di salah satu kolom; nomor polisi juga cocok tanpa spasi
function saringLaporan() {
  const l = lapKini(), kata = fLap.cari.value.toLowerCase().split(/\s+/).filter(Boolean), plat = bersih(fLap.cari.value), st = fLap.status.value;
  return lapBaris.filter((r) => {
    if (st && r.status !== st) return false;
    if (!kata.length || (plat && bersih(r.plat).includes(plat))) return true;
    const semua = l.kolom.map((k) => teksLaporan(k, r)).join(' ').toLowerCase();
    return kata.every((x) => semua.includes(x));
  });
}
function jumlahStatus(baris) {
  return Object.entries(lapKini().status).map(([k, n]) => [n, baris.filter((r) => r.status === k).length]).filter(([, n]) => n).map(([n, j]) => `${n} ${angka(j)}`).join(', ');
}
function gambarLaporan() {
  const l = lapKini(), baris = saringLaporan();
  const sel = (k, r) => {
    const t = teksLaporan(k, r);
    if (k[2] === 'plat') return el('td', '', el('span', 'plat', t));
    if (k[2] === 'status') return el('td', '', el('span', `st ${r.status === 'bayar' ? 'selesai' : r.status}`, t));
    return el('td', '', t || '-');
  };
  $('#tabelLaporan thead').replaceChildren(el('tr', '', ...l.kolom.map(([h]) => el('th', '', h))));
  $('#tabelLaporan tbody').replaceChildren(...baris.slice(0, BATAS_TAMPIL).map((r) => el('tr', '', ...l.kolom.map((k) => sel(k, r)))));
  $('#tabelLaporan').hidden = !baris.length;
  $('#kosongLaporan').hidden = !!baris.length;
  $('#kosongLaporan').textContent = lapBaris.length ? 'Tidak ada data yang sesuai dengan pencarian.' : l.periode ? 'Tidak ada data pada tanggal ini.' : 'Belum ada kendaraan di database.';
  $('#ketLaporan').textContent = !baris.length ? '' : `${angka(baris.length)} data${baris.length < lapBaris.length ? ` dari ${angka(lapBaris.length)}` : ''}: ${jumlahStatus(baris)}.`
    + (baris.length > BATAS_TAMPIL ? ` Tabel menampilkan ${BATAS_TAMPIL} data pertama; hasil ekspor memuat semuanya.` : '');
  $('#btnLapExcel').disabled = $('#btnLapPdf').disabled = !baris.length;
}

const periodeLaporan = () => (lapKini().periode ? `${tgl(fLap.dari.value)} sampai ${tgl(fLap.sampai.value)}` : `Per ${waktu(Date.now())}`);
const namaBerkas = (akhir) => `laporan-${fLap.jenis.value}-${lapKini().periode ? `${fLap.dari.value}-sd-${fLap.sampai.value}` : fLap.sampai.max}.${akhir}`;

// Tanggal ditulis sebagai angka tanggal Excel (WIB), supaya bisa diurutkan dan disaring di Excel
function selExcel(k, r) {
  const x = r[k[1]];
  if (x && k[2] === 'waktu') return { t: 'n', v: (x + 7 * 3600000) / HARI + 25569, z: 'dd/mm/yyyy hh:mm' };
  if (x && k[2] === 'tanggal') return { t: 'n', v: Date.parse(`${x}T00:00:00Z`) / HARI + 25569, z: 'dd/mm/yyyy' };
  return teksLaporan(k, r);
}
$('#btnLapExcel').onclick = () => {
  const l = lapKini();
  unduh([l.kolom.map(([h]) => h), ...saringLaporan().map((r) => l.kolom.map((k) => selExcel(k, r)))], namaBerkas('xlsx'), 'Laporan');
};

// Pustaka PDF baru dimuat saat dibutuhkan. Versinya ada di nama berkas, jadi tidak perlu ?v=
const muatSkrip = (src) => new Promise((beres, gagal) => {
  const s = el('script'); s.src = src; s.onload = beres; s.onerror = () => { s.remove(); gagal(new Error(src)); };
  document.head.append(s);
});
// Hosting kadang membalas halaman anti-bot sebagai isi berkas dan browser menyimpannya 30 hari,
// jadi isinya diperiksa dan percobaan berikutnya memakai alamat baru
let ulangPdf = '';
async function siapkanPdf() {
  const siap = () => !!window.jspdf?.jsPDF.API.autoTable;
  if (siap()) return;
  try {
    if (!window.jspdf) await muatSkrip(`lib/jspdf-4.2.1.umd.min.js${ulangPdf}`);
    await muatSkrip(`lib/jspdf-autotable-5.0.9.min.js${ulangPdf}`);
  } catch { /* diperiksa di bawah */ }
  if (!siap()) { ulangPdf = `?ulang=${Date.now()}`; throw new Error('pustaka PDF'); }
}
$('#btnLapPdf').onclick = async () => {
  const b = $('#btnLapPdf'); b.disabled = true;
  try { await siapkanPdf(); } catch { b.disabled = false; return pesan('Pembuat PDF gagal dimuat. Periksa koneksi, lalu coba lagi.'); }
  b.disabled = false;
  const l = lapKini(), baris = saringLaporan(), { nama, instansi } = state.aplikasi;
  if (!baris.length) return;
  const d = new jspdf.jsPDF({ orientation: 'landscape', format: 'a4', compress: true }), lebar = d.internal.pageSize.getWidth(), tinggi = d.internal.pageSize.getHeight();
  const saring = [fLap.status.value && `${l.kolom.find((k) => k[2] === 'status')[0]}: ${l.status[fLap.status.value]}`, fLap.cari.value.trim() && `Pencarian: "${fLap.cari.value.trim()}"`].filter(Boolean);
  if (baris.some((r) => r.plat.startsWith('XX '))) saring.unshift('Memuat data contoh, bukan data sebenarnya');
  let y = 11;
  const tulis = (t, ukuran, tebal, warna) => {
    d.setFont('helvetica', tebal ? 'bold' : 'normal').setFontSize(ukuran).setTextColor(warna);
    for (const x of d.splitTextToSize(t, lebar - 28)) { y += ukuran * 0.5; d.text(x, 14, y); }
  };
  tulis(instansi || nama, 9, false, '#5f6c85');
  tulis(`Laporan ${l.nama.toLowerCase()}`, 15, true, '#344767');
  tulis(periodeLaporan(), 9, false, '#344767');
  tulis(`${angka(baris.length)} data: ${jumlahStatus(baris)}`, 9, false, '#344767');
  if (saring.length) tulis(saring.join('; '), 9, false, '#344767');
  d.autoTable({
    startY: y + 5, margin: { left: 14, right: 14, bottom: 16 }, theme: 'grid', rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.8, textColor: '#344767', lineColor: '#d9dee6', lineWidth: 0.1, overflow: 'linebreak' },
    headStyles: { fillColor: '#2b3258', textColor: '#ffffff', fontStyle: 'bold' },
    head: [['No', ...l.kolom.map(([h]) => h)]], body: baris.map((r, i) => [i + 1, ...l.kolom.map((k) => teksLaporan(k, r) || '-')]),
    columnStyles: { 0: { cellWidth: 11, halign: 'right' }, [l.kolom.findIndex((k) => k[2] === 'plat') + 1]: { fontStyle: 'bold', cellWidth: 27 } }
  });
  const hal = d.getNumberOfPages(), kaki = `Dicetak ${waktu(Date.now())} oleh ${state.saya.nama}. Bukan dokumen kepolisian; hasil resmi ada di etle-pmj.id.`;
  for (let i = 1; i <= hal; i++) {
    d.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor('#5f6c85');
    d.text(kaki, 14, tinggi - 8); d.text(`Halaman ${i} dari ${hal}`, lebar - 14, tinggi - 8, { align: 'right' });
  }
  d.setProperties({ title: `Laporan ${l.nama.toLowerCase()}` });
  d.save(namaBerkas('pdf'));
};

fLap.onsubmit = (e) => e.preventDefault();
fLap.jenis.onchange = () => { gantiJenis(); lapBaris = []; muatLaporan(); };
fLap.dari.onchange = fLap.sampai.onchange = muatLaporan;
fLap.status.onchange = fLap.cari.oninput = gambarLaporan;
