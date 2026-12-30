# Pantau Tilang Kendaraan

Aplikasi web dengan login (https://tilang.semestateknologiutama.com) untuk menyimpan database kendaraan bersama dan jadwal pengecekan tilang elektronik, ditambah ekstensi Chrome/Edge (Manifest V3) yang mengingatkan dan mengisi form "Cek Data" di https://etle-pmj.id. Semua teks antarmuka berbahasa Indonesia.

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
| `web/public/` | Folder web: `index.html`, `app.css`, `app.js` (kerangka, halaman Kendaraan, dialog), `ringkasan.js` (halaman Dashboard dan Ringkasan eksekutif), `laporan.js` (halaman Laporan), `akses.js` (halaman Jadwal, Pengguna, Hak akses, Pengaturan aplikasi), `masuk.html`, `masuk.js`, `common.js` |
| `web/public/api.php` | Satu pintu untuk semua data. Pesan JSON `{ t: 'nama_aksi', ... }` |
| `web/public/ekstensi.php` | Membuat zip ekstensi dari folder `ekstensi/`, hanya untuk yang sudah masuk |
| `web/src/inti.php` | Koneksi, skema tabel, sesi masuk, `validasi()` |
| `web/src/aksi.php` | Aksi `$umum` (tanpa masuk) dan `$aksi`; hak tiap aksi ada di `HAK_AKSI` |
| `web/src/surat.php` | Notifikasi email: isi surat dan `putaranSurat()` |
| `web/src/kirim.php` | Dijalankan cron hosting tiap 10 menit untuk mengirim email |
| `web/src/contoh.php` | Data contoh yang diisi dan dihapus Admin di Pengaturan aplikasi |
| `web/src/isi_contoh.php` | Mengisi data contoh dari baris perintah server; dengan berkas hash juga membuka akun demo (`AKUN_DEMO`) |
| `web/config.contoh.php` | Contoh pengaturan server |
| `web/public/tema/` | Huruf dan gambar tema beserta lisensinya (Soft UI Dashboard, MIT). Jangan hapus `LISENSI.txt` |
| `web/public/lib/xlsx.full.min.js` | SheetJS 0.20.3 dari paket npm `@e965/xlsx`. Jangan ganti dengan `xlsx` 0.18.5 di npm yang sudah usang |
| `web/public/lib/jspdf-*.min.js` | jsPDF 4.2.1 dan AutoTable 5.0.9 dari npm, dimuat `laporan.js` saat Ekspor PDF ditekan. Versi ada di nama berkas karena tidak memakai `?v=`; ganti namanya bila diperbarui |
| `ekstensi/background.js` | Alarm, notifikasi, badge, sesi cek. Mengambil antrean dan mengirim hasil ke server |
| `ekstensi/jembatan.js` | Penghubung halaman aplikasi web dengan ekstensi |
| `ekstensi/content.js` | Pengisi form dan panel di etle-pmj.id |
| `tests/versi.py` | Memperbarui `?v=` berkas js dan css di HTML |
| `tests/` | `test_api.py` (server), `test_e2e.py` (web, ekstensi, dan tiruan ETLE), `alat.py` |

PHP 8.1+ dan MySQL/MariaDB. Tanpa framework dan tanpa proses build. Pertahankan kecuali diminta lain.

## Data

Di MySQL (skema lengkap di `skema()`):

```
kendaraan:   id, plat, rangka, mesin, kendaraan, pemilik, catatan, aktif, status, lastCheck, info, dibuat
riwayat:     vid, plat, at, status, info, oleh
penanganan:  vid, plat, tahap konfirmasi|bayar|selesai, tanggal, pic, catatan, dibuat, oleh, oleh_id
setelan:     ingatMenit 30, ulangMenit 1440, notifikasi 1     // berlaku untuk semua pengguna
             juga pengaturan aplikasi dan email, lihat APLIKASI_AWAL
pengguna:    akun, nama, sandi (bcrypt), peran (kode), aktif
peran:       kode, nama, izin (JSON). Bawaan: admin, anggota, pemantau
sesi:        token (hash SHA-256), pengguna_id, sampai
gagal_masuk: ip, akun, at
```

Di ekstensi (`chrome.storage.local`), hanya sesi cek yang berjalan:

```
session: { queue: [{ id, plat, rangka, mesin }], idx, fase: 'isi'|'hasil', tabId, baseline: [baris teks] } | null
```

Waktu dalam milidetik. Status: `belum`, `aman`, `tilang`, `beda` (data tidak cocok).

## Aturan bisnis

- `plat` disimpan dalam format `B 1234 ABC` dan harus unik.
- `rangka` dan `mesin` disimpan tanpa spasi atau tanda baca, minimal 5 karakter. Hanya 5 karakter terakhir yang dikirim ke form.
- Kendaraan perlu dicek bila `aktif`, bukan `beda`, dan belum pernah dicek atau hasilnya lebih tua dari `ulangMenit`.
- Mengubah plat, rangka, atau mesin mengembalikan status ke `belum`.
- Ringkasan: "tercatat sejak" adalah awal rentetan hasil `tilang` terakhir di riwayat; hasil `beda` di tengah tidak memutusnya. "Hasil terkini" adalah kendaraan aktif berstatus `aman` atau `tilang` yang belum jatuh tempo. Batas bulan memakai WIB. Hitungan riwayat ada di `ringkasan()` (`aksi.php`).
- Tindak lanjut tilang (`penanganan`) tidak mengubah `status`; `kondisi()` di `common.js` menggabungkan keduanya. Konfirmasi berlaku selama rentetan tilang yang sama. Bayar atau selesai berlaku sampai pengecekan berikutnya: bila masih `tilang`, kendaraan kembali ke "Ada tilang". Catatan orang lain hanya bisa dihapus dengan hak `hapus_tangani`.
- Email: riwayat dan penanganan dengan id sesudah `suratRiwayat` dan `suratTangani` dikumpulkan jadi satu surat; tanda itu baru digeser setelah surat diterima server email. Hanya perubahan menjadi `tilang` yang diberitahukan. Nomor rangka, mesin, dan teks hasil tidak dikirim lewat email.
- Laporan (`laporan` di `aksi.php`) tidak memuat nomor rangka, mesin, dan teks hasil. Batas tanggal memakai WIB. Yang diekspor sama dengan yang tersaring di layar.
- Data contoh ditandai id kendaraan berawalan `contoh`, sandi pengguna `!contoh`, dan kode peran `contoh1`/`contoh2`. Tidak boleh masuk antrean ETLE atau email (`BUKAN_CONTOH`), dan akunnya tidak bisa dipakai masuk kecuali akun demo yang dibuka lewat `isi_contoh.php`. Sandi akun demo tidak boleh masuk git.
- Kalimat ringkasan eksekutif disusun dari angka yang tercatat. Jangan menambahkan dugaan, misalnya nilai denda.
- Impor memperbarui plat yang sudah ada. Sel keterangan yang kosong tidak menghapus isi lama.
- Nol di depan pada sel Excel atau CSV harus dipertahankan (`teksSel()` dan `raw: true`).
- `ingatMenit` mengatur seberapa sering jadwal diperiksa. `ulangMenit` mengatur umur hasil. Keduanya berbeda.

## Alur sesi

1. Halaman web mengirim `mulai` lewat `jembatan.js`. Background meminta `antrean` ke server dan membuka tab etle-pmj.id.
2. `content.js` meminta `sesi`. Tanpa sesi aktif di tab itu, skrip berhenti dan halaman tidak disentuh.
3. Fase `isi`: tiga kolom diisi. Pengguna mencentang verifikasi dan menekan "Cek Data".
4. Event `submit` mengirim `terkirim` beserta teks halaman saat itu (`baseline`), lalu fase menjadi `hasil`.
5. Panel menampilkan teks baru dan menyorot status yang disarankan. Pengguna memilih, background mengirim `hasil` ke server, dan sesi hanya maju bila server sudah menyimpannya.

## Hal teknis yang perlu dijaga

- Hak akses: daftar hak di `IZIN` (`inti.php`), hak tiap aksi di `HAK_AKSI` (`aksi.php`), halaman di `HALAMAN` (`app.js`). Aksi baru wajib didaftarkan di `HAK_AKSI`; yang tidak terdaftar ditolak. Menyembunyikan tombol bukan pengaman.
- Peran `admin` selalu punya semua hak dan tidak bisa diubah. `wajibSetara()` mencegah orang memberi atau mengatur peran yang haknya melebihi miliknya.
- Setiap permintaan ke `api.php` wajib membawa header `X-Pantau` (pelindung permintaan lintas situs).
- `kondisi()` ada di `common.js` dan `surat.php`. Ubah keduanya bersamaan.
- `validasi()` dan aturan jatuh tempo ada di `common.js` dan di `web/src`. Ubah keduanya bersamaan.
- Perubahan sesi di ekstensi lewat antrean `serial()`, supaya tidak saling menimpa.
- Ekstensi hanya menerima 5 karakter terakhir rangka dan mesin. Halaman ETLE hanya menerima kendaraan yang sedang dicek.
- Pesan dari halaman dicek berdasarkan URL dan `tabId`.
- Tampilkan data dengan `textContent`, bukan `innerHTML`.
- Kolom form dicari lewat teks label, karena ada dua kolom "Nomor polisi" di halaman. Ambil yang satu form dengan nomor rangka.
- Pindah ke `https://etle-pmj.id/` tanpa `#hash` dan jangan pakai `reload()`, supaya form tidak terkirim ulang.
- Setelah mengubah `.js` atau `.css` di `web/public`, jalankan `python tests/versi.py`. Hosting memaksa browser menyimpan berkas statis 30 hari, jadi pembaruan hanya terambil bila `?v=` di HTML berubah. `test_api.py` gagal bila versinya basi.
- Bila mengubah `skema()`, naikkan `VERSI_SKEMA` di `inti.php`. Database lama dilengkapi otomatis saat permintaan pertama; `CREATE TABLE IF NOT EXISTS` tidak menambah kolom, jadi kolom baru perlu `ALTER TABLE`.
- Sandi database tidak boleh masuk git.

## Belum terverifikasi

Halaman hasil asli belum pernah dilihat. Pola di fungsi `saran()` (`content.js`) masih perkiraan, begitu juga apakah hasil muncul di halaman baru atau halaman yang sama. Tugas pertama yang disarankan: lakukan satu pengecekan asli bersama pengguna, lalu sesuaikan `saran()` dengan teks yang muncul. Samarkan data pribadi bila teks itu dijadikan data uji.

## Menjalankan

Ekstensi: `chrome://extensions`, Mode pengembang, "Muat yang belum dibuka", pilih folder `ekstensi/`. Setelah mengubah kode, klik muat ulang pada kartu ekstensi dan muat ulang tab yang terbuka.

Uji (perlu PHP dengan pdo_mysql dan zip, serta MariaDB; server uji dinyalakan sendiri di folder sementara):

```
pip install playwright openpyxl
playwright install chromium
python tests/test_api.py
python tests/test_e2e.py
```

Uji tidak mengirim apa pun ke etle-pmj.id maupun server asli. Tambahkan `--gambar` pada `test_e2e.py` untuk memperbarui `docs/gambar/`.

## Hosting

- Repo di-deploy lewat Git Deploy ke `/home/semestat/tilang-app`. Folder web subdomain: `/home/semestat/tilang-app/web/public`.
- Pengaturan dan sandi database: `/home/semestat/tilang-config.php` (di luar repo dan di luar folder web, izin 0600).
- Hosting punya pemeriksaan anti-bot yang kadang membalas halaman "One moment, please" (HTML, status 200), termasuk untuk `api.php`. Jangan diakali; jawaban yang bukan JSON diperlakukan sebagai gagal dan pengguna diminta mencoba lagi.
- Admin pertama dibuat lewat `masuk.html#buat=TOKEN` dengan `token_awal` dari berkas pengaturan. Tabel dibuat saat itu.
