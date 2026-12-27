# Pantau Tilang Kendaraan

Ekstensi Chrome/Edge (Manifest V3) untuk menyimpan database kendaraan, menjadwalkan pengecekan tilang elektronik, dan mengisi form "Cek Data" di https://etle-pmj.id. Semua teks antarmuka berbahasa Indonesia.

Baca `docs/UI-UX.md` sebelum mengubah tampilan.

## Batasan yang tidak boleh dilanggar

Form "Cek Data" dilindungi Cloudflare Turnstile ("Verifikasi bahwa Anda adalah manusia").

- Jangan menulis kode yang mencentang, memecahkan, atau melewati verifikasi itu, termasuk layanan pemecah CAPTCHA, browser siluman, atau pemakaian ulang token.
- Jangan menekan tombol "Cek Data" lewat kode. Pengguna yang mencentang dan mengirim, sekali per kendaraan.
- Jangan mencatat status tanpa konfirmasi pengguna. Teks halaman hanya dipakai untuk memberi saran.
- Pengecekan tanpa klik hanya boleh dibuat bila ada akses data resmi dari pengelola.

## Struktur

| Berkas | Isi |
|---|---|
| `manifest.json` | Izin: `storage`, `unlimitedStorage`, `alarms`, `notifications` |
| `common.js` | Setelan awal, label status, `validasi()`, `perluCek()`. Dipakai background dan app |
| `background.js` | Satu-satunya penulis data. Alarm, notifikasi, badge, sesi cek |
| `app.html`, `app.css`, `app.js` | Dashboard, dialog, impor dan ekspor Excel |
| `content.js` | Pengisi form dan panel di etle-pmj.id |
| `lib/xlsx.full.min.js` | SheetJS 0.20.3 dari paket npm `@e965/xlsx`. Jangan ganti dengan `xlsx` 0.18.5 di npm yang sudah usang |
| `tests/test_e2e.py` | Uji menyeluruh dengan tiruan form ETLE |

Tanpa framework, tanpa proses build, tanpa server. Pertahankan kecuali diminta lain.

## Data (`chrome.storage.local`)

```
vehicles: { [id]: { id, plat, rangka, mesin, kendaraan, pemilik, catatan,
                    aktif, status, lastCheck, info, dibuat } }
history:  [ { vid, plat, at, status, info } ]          // terbaru di depan, maksimal 5000
settings: { ingatMenit: 30, ulangMenit: 1440, notifikasi: true }
session:  { queue: [id], idx, fase: 'isi'|'hasil', tabId, baseline: [baris teks] } | null
```

Status: `belum`, `aman`, `tilang`, `beda` (data tidak cocok).

## Aturan bisnis

- `plat` disimpan dalam format `B 1234 ABC` dan harus unik.
- `rangka` dan `mesin` disimpan tanpa spasi atau tanda baca, minimal 5 karakter. Hanya 5 karakter terakhir yang dikirim ke form.
- Kendaraan perlu dicek bila `aktif`, bukan `beda`, dan belum pernah dicek atau hasilnya lebih tua dari `ulangMenit`.
- Mengubah plat, rangka, atau mesin mengembalikan status ke `belum`.
- Impor memperbarui plat yang sudah ada. Sel keterangan yang kosong tidak menghapus isi lama.
- Nol di depan pada sel Excel atau CSV harus dipertahankan (`teksSel()` dan `raw: true`).
- `ingatMenit` mengatur seberapa sering jadwal diperiksa. `ulangMenit` mengatur umur hasil. Keduanya berbeda.

## Alur sesi

1. App mengirim `mulai`. Background membuat antrean dan membuka tab etle-pmj.id.
2. `content.js` meminta `sesi`. Tanpa sesi aktif di tab itu, skrip berhenti dan halaman tidak disentuh.
3. Fase `isi`: tiga kolom diisi. Pengguna mencentang verifikasi dan menekan "Cek Data".
4. Event `submit` mengirim `terkirim` beserta teks halaman saat itu (`baseline`), lalu fase menjadi `hasil`.
5. Panel menampilkan teks baru dan menyorot status yang disarankan. Pengguna memilih, background menyimpan, lalu lanjut ke kendaraan berikutnya.

## Hal teknis yang perlu dijaga

- Semua perubahan data lewat pesan ke `background.js`, dalam antrean `serial()`, supaya tidak saling menimpa.
- Halaman web hanya menerima data kendaraan yang sedang dicek. Pesan dari halaman dicek berdasarkan URL dan `tabId`.
- Tampilkan data dengan `textContent`, bukan `innerHTML`.
- Kolom form dicari lewat teks label, karena ada dua kolom "Nomor polisi" di halaman. Ambil yang satu form dengan nomor rangka.
- Pindah ke `https://etle-pmj.id/` tanpa `#hash` dan jangan pakai `reload()`, supaya form tidak terkirim ulang.

## Belum terverifikasi

Halaman hasil asli belum pernah dilihat. Pola di fungsi `saran()` (`content.js`) masih perkiraan, begitu juga apakah hasil muncul di halaman baru atau halaman yang sama. Tugas pertama yang disarankan: lakukan satu pengecekan asli bersama pengguna, lalu sesuaikan `saran()` dengan teks yang muncul. Samarkan data pribadi bila teks itu dijadikan data uji.

## Menjalankan

Pasang: `chrome://extensions`, aktifkan Mode pengembang, "Muat yang belum dibuka", pilih folder ini. Setelah mengubah kode, klik ikon muat ulang pada kartu ekstensi dan muat ulang tab yang terbuka.

Uji:

```
pip install playwright openpyxl
playwright install chromium
python tests/test_e2e.py
```

Uji memakai situs tiruan dan tidak mengirim apa pun ke etle-pmj.id. Tambahkan `--gambar` untuk memperbarui `docs/gambar/`.
