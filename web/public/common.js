// Dipakai app.js. validasi() dan perluCek() harus sama dengan aturan di web/src (server yang menentukan)
const DEFAULT_SETTINGS = {
  ingatMenit: 30,     // seberapa sering jadwal diperiksa
  ulangMenit: 1440,   // kendaraan dicek ulang bila hasil terakhir lebih tua dari ini
  notifikasi: true
};

const STATUS = {
  belum: 'Belum dicek',
  aman: 'Tidak ada tilang',
  tilang: 'Ada tilang',
  beda: 'Data tidak cocok'
};

const bersih = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// "b1234abc" -> "B 1234 ABC"; null bila bukan format nomor polisi
function formatPlat(s) {
  const m = bersih(s).match(/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/);
  return m ? [m[1], m[2], m[3]].filter(Boolean).join(' ') : null;
}

// Mengembalikan { data } atau { error }
function validasi(v) {
  const plat = formatPlat(v.plat);
  if (!plat) return { error: `Nomor polisi "${v.plat || ''}" tidak dikenali. Contoh: B 1234 ABC` };
  const rangka = bersih(v.rangka), mesin = bersih(v.mesin);
  if (rangka.length < 5) return { error: 'Nomor rangka minimal 5 karakter terakhir. Bila diawali angka 0, format sel Excel sebagai Teks.' };
  if (mesin.length < 5) return { error: 'Nomor mesin minimal 5 karakter terakhir. Bila diawali angka 0, format sel Excel sebagai Teks.' };
  const t = (x) => String(x ?? '').trim().slice(0, 200);
  return { data: { plat, rangka, mesin, kendaraan: t(v.kendaraan), pemilik: t(v.pemilik), catatan: t(v.catatan) } };
}

// Perlu dicek: aktif, datanya tidak bermasalah, dan hasil terakhir sudah lewat batas
function perluCek(v, settings, now = Date.now()) {
  if (!v.aktif || v.status === 'beda') return false;
  return !v.lastCheck || now - v.lastCheck >= settings.ulangMenit * 60000;
}
