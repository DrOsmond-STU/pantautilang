# UI/UX Pantau Tilang

Acuan nilai pasti ada di `app.css` dan variabel `css` di `content.js`. Dokumen ini menjelaskan maksudnya.

## Pengguna dan tujuan

Pemilik atau pengelola beberapa kendaraan yang bekerja di komputer. Dua pertanyaan yang harus terjawab begitu aplikasi dibuka: kendaraan mana yang kena tilang, dan mana yang perlu dicek sekarang.

Verifikasi manusia di situs ETLE tidak bisa dihilangkan, jadi desain mengurangi pekerjaan lain di sekitarnya: tidak mengetik ulang data, tidak mengingat jadwal, tidak mencatat di tempat lain.

## Alur utama

```
Notifikasi / "Mulai cek"
  -> Form ETLE terisi
  -> Pengguna: centang verifikasi, tekan "Cek Data"
  -> Pengguna: pilih status di panel
  -> Kendaraan berikutnya ... -> Selesai
```

## Gaya visual

Ciri khasnya adalah pelat nomor: putih, huruf tebal, garis tepi gelap. Dipakai untuk setiap nomor polisi di tabel dan panel. Kepala halaman berupa pita biru laut selebar layar berisi navigasi, kondisi sekarang, "Mulai cek", dan tab; isi berupa kartu putih di atas latar biru muda.

| Token | Nilai | Pemakaian |
|---|---|---|
| `--laut` | `#0e3254` | Pita kepala halaman, halaman masuk, panel di situs ETLE |
| `--biru` | `#0b5cad` | Tombol utama, saringan terpilih |
| `--ink` | `#10253a` | Teks |
| `--redup` | `#516275` | Teks pendukung, status belum dicek |
| `--garis` | `#cfdae5` | Garis tepi tombol |
| `--dasar` | `#e9f0f7` | Latar halaman, garis tabel |
| `--kertas` | `#ffffff` | Permukaan |
| `--merah` | `#b3261e` | Ada tilang, hapus, badge |
| `--hijau` | `#1b6e43` | Tidak ada tilang |
| `--kuning` | `#7a5200` | Data tidak cocok, perlu dicek ulang |
| `--toska` | `#0b7285` | Tilang diselesaikan |

- Biru juga menandai tilang yang sudah dikonfirmasi. Merah, hijau, kuning, dan toska hanya untuk status dan tindakan hapus.
- Huruf: `system-ui`. Isi 15px, keterangan 13-14px, judul dialog 19px, ringkasan 26px, angka utama 34px. Angka tabel memakai `tabular-nums`.
- Sudut: tombol 8px, permukaan 12px, dialog 14px. Bayangan hanya pada dialog dan panel.
- Lebar isi maksimal 1180px. Hanya mode terang.

## Layar

### 0. Ringkasan (`gambar/9-ringkasan.png`)

Tab pertama yang terbuka setelah masuk, untuk pimpinan yang perlu tahu kondisi tanpa membaca tabel. Semua bagian selalu tampil. Bila belum ada kendaraan, angkanya nol dan ringkasan berisi ajakan Impor Excel. Angka utama berada paling atas.

- **Ringkasan eksekutif:** satu kalimat kesimpulan, lalu Kondisi, Kelengkapan, 30 hari terakhir, dan Tindak lanjut. Bila pengecekan belum lengkap, kesimpulan mengatakannya dan tidak menyebut "aman".
- **Angka utama:** dipantau, tilang belum selesai, perlu dicek, hasil terkini.
- **Status kendaraan:** batang mendatar; klik untuk membuka tab Kendaraan dengan saringan itu.
- **Pengecekan 6 bulan terakhir:** batang bertumpuk, dengan legenda, keterangan saat disorot, dan tabel. Abu-abu `#7b8da3` untuk yang tanpa catatan tilang.
- **Tilang yang belum selesai:** 10 catatan terlama, dengan tombol Tindak lanjut.
- **Konfirmasi dan penyelesaian tilang:** 10 catatan terbaru berisi tindakan, tanggal, PIC, dan catatan; bisa diekspor ke Excel.
- **Tindak lanjut (`gambar/10-tindak-lanjut.png`):** pilih Dikonfirmasi, Dibayar, atau Diselesaikan tanpa pembayaran, lalu tanggal dan PIC. Juga bisa dibuka dari tab Kendaraan dan dari Riwayat.
- **Cetak:** hanya isi tab, tanpa tombol dan navigasi.

### 1. Kendaraan (`gambar/1-dashboard.png`)

- **Kepala:** Akun, Pengguna dan Jadwal (hanya admin), Impor Excel, Tambah kendaraan.
- **Ajakan pasang ekstensi:** muncul di atas ringkasan bila ekstensi tidak terdeteksi.
- **Ringkasan:** satu kalimat besar tentang kondisi sekarang dan tombol utama. Teks tombol menyebut jumlah, misalnya "Mulai cek 4 kendaraan".
- **Alat:** saringan status dengan jumlah, pencarian, Ekspor Excel.
- **Tabel:** pilih, nomor polisi, kendaraan dan pemilik, 5 digit rangka/mesin, status, terakhir dicek, pantau, tindakan.
- **Pilihan massal:** baris "n dipilih" muncul hanya bila ada yang dicentang.

| Kondisi | Ringkasan | Tombol utama |
|---|---|---|
| Kosong | Belum ada kendaraan | Nonaktif; tabel diganti ajakan Impor Excel |
| Ada yang jatuh tempo | 3 dari 4 kendaraan perlu dicek | Mulai cek 3 kendaraan |
| Tidak ada yang jatuh tempo | Tidak ada yang perlu dicek sekarang | Nonaktif |
| Sesi berjalan | Mengikuti jumlah | Lanjutkan sesi |
| Pencarian tanpa hasil | Tidak berubah | Tabel diganti "Tidak ada kendaraan yang sesuai." |

### 2. Tambah / ubah kendaraan (`gambar/2-form.png`)

Wajib: nomor polisi, nomor rangka, nomor mesin. Pesan kesalahan muncul di dalam dialog dan isian tidak hilang.

### 3. Impor Excel (`gambar/3-impor.png`)

Pilih berkas, lihat pratinjau, baru simpan. Pratinjau menyebut jumlah baru, diperbarui, dan dilewati, lengkap dengan nomor baris serta alasannya. Teks tombol menyebut jumlah yang akan masuk.

### 4. Jadwal (`gambar/4-jadwal.png`)

Dua setelan terpisah: seberapa sering mengingatkan, dan kapan kendaraan dicek ulang. Jelaskan bahwa pengingat berjalan selama Chrome terbuka.

### 5. Panel di situs ETLE (`gambar/5-panel-isi.png`, `gambar/6-panel-hasil.png`)

Panel gelap 320px di kanan bawah. Gambar memakai situs tiruan, jadi halaman di belakangnya polos.

- **Isi:** urutan kendaraan, pelat, instruksi, Catat hasil, Lewati.
- **Hasil:** kutipan teks baru dari halaman, tiga pilihan status, Ulangi, Lewati. Status yang disarankan berwarna putih, tetapi tidak pernah dipilih otomatis.
- **Selesai / form tidak ditemukan:** pesan singkat dan satu tindakan lanjutan.
- **Gagal menyimpan:** pesan di dalam panel, pilihan status tetap ada untuk dicoba lagi.
- "Akhiri sesi" selalu tersedia. Hasil yang sudah dicatat tetap tersimpan.
- Panel tidak boleh menutupi atau meniru kotak verifikasi maupun tombol "Cek Data".

### 6. Riwayat dan notifikasi

Riwayat menampilkan status, waktu, nama pencatat, dan teks hasil, terbaru di atas. Notifikasi menyebut jumlah kendaraan dan langsung memulai sesi saat diklik. Badge ikon menampilkan jumlah yang jatuh tempo, atau "!" bila pengguna belum masuk.

### 7. Pengguna dan masuk (`gambar/7-pengguna.png`, `gambar/8-masuk.png`)

Admin menambah, menonaktifkan, dan mengatur ulang sandi pengguna. Halaman masuk hanya berisi nama akun dan kata sandi; tidak ada pendaftaran terbuka.

## Penulisan

- Tombol berupa kata kerja dan objek: "Tambah kendaraan", "Ekspor Excel".
- Pesan kesalahan menyebut masalah dan cara memperbaikinya.
- Pakai istilah STNK: nomor polisi, nomor rangka, nomor mesin.
- Jangan memakai logo atau gaya kepolisian. Cantumkan bahwa aplikasi ini bukan milik kepolisian.

## Aksesibilitas dan ukuran layar

- Status selalu punya teks, tidak hanya warna.
- Semua kontrol bisa dipakai dengan keyboard dan punya fokus yang terlihat.
- Kotak centang dan input tanpa label tampak memiliki `aria-label`.
- Di bawah 640px kolom pencarian selebar layar dan hanya tabel yang bergulir ke samping.
- Transisi dimatikan pada `prefers-reduced-motion`.
