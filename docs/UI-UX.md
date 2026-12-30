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

Mengikuti Soft UI Dashboard (Creative Tim, MIT): latar abu sangat muda, kartu putih bersudut 16px dengan bayangan lembut, menu samping dengan ikon berkotak, dan gradasi ungu ke magenta. Ditulis sebagai CSS biasa, tanpa Tailwind. Ciri khas aplikasi tetap pelat nomor: putih, huruf tebal, garis tepi gelap.

| Token | Nilai | Pemakaian |
|---|---|---|
| `--ungu` | gradasi `#7928ca` ke `#d6006c` | Tombol utama, menu dan saringan terpilih, ikon angka utama |
| `--gelap` | gradasi `#141727` ke `#3a416f` | Kartu "Mulai cek", bidang grafik bulanan |
| `--ink` / `--redup` | `#344767` / `#5f6c85` | Teks / teks pendukung |
| `--merah` | `#d1041c` | Ada tilang, hapus |
| `--biru` | `#1d4fe0` | Tilang dikonfirmasi |
| `--toska` | `#0b7285` | Tilang diselesaikan |
| `--hijau` | `#157a2a` | Tidak ada tilang, pengguna aktif |
| `--kuning` | `#a04a06` | Data tidak cocok, perlu dicek ulang |

- Magenta lebih gelap dari contoh aslinya supaya teks putih di atasnya terbaca.
- Merah, biru, toska, hijau, dan kuning hanya untuk status dan tindakan hapus. Label status memakai latar muda dengan teks tua.
- Huruf Open Sans, disimpan di server sendiri. Isi 14px, keterangan 13px, judul kartu 16px, kesimpulan 22px, angka utama 26px.
- Menu samping 266px; di bawah 992px menjadi laci yang dibuka tombol menu. Lebar isi maksimal 1240px. Hanya mode terang.

## Layar

### 0. Dashboard (`gambar/9-ringkasan.png`)

Halaman pertama yang terbuka setelah masuk, untuk pimpinan yang perlu tahu kondisi tanpa membaca tabel. Semua bagian selalu tampil. Bila belum ada kendaraan, angkanya nol. Angka utama berada paling atas.

- **Angka utama:** dipantau, tilang belum selesai, perlu dicek, hasil terkini.
- **Status kendaraan:** batang mendatar; klik untuk membuka halaman Kendaraan dengan saringan itu.
- **Pengecekan 6 bulan terakhir:** batang bertumpuk, dengan legenda, keterangan saat disorot, dan tabel. Di atas bidang gelap: abu muda untuk yang tanpa catatan tilang, merah muda untuk yang ada tilang.
- **Tilang yang belum selesai:** 10 catatan terlama, dengan tombol Tindak lanjut.
- **Konfirmasi dan penyelesaian tilang:** 10 catatan terbaru berisi tindakan, tanggal, PIC, dan catatan; bisa diekspor ke Excel.
- **Tindak lanjut (`gambar/10-tindak-lanjut.png`):** pilih Dikonfirmasi, Dibayar, atau Diselesaikan tanpa pembayaran, lalu tanggal dan PIC. Juga bisa dibuka dari halaman Kendaraan dan dari Riwayat.
- **Cetak:** tombol di kepala halaman, juga di Ringkasan eksekutif. Hanya isi halaman, tanpa tombol dan navigasi.

### 0b. Ringkasan eksekutif (`gambar/13-ringkasan-eksekutif.png`)

Menu dan hak akses sendiri, tidak ditaruh di Dashboard. Isinya satu kalimat kesimpulan, lalu Kondisi, Kelengkapan, 30 hari terakhir, dan Tindak lanjut. Bila pengecekan belum lengkap, kesimpulan mengatakannya dan tidak menyebut "aman". Bila belum ada kendaraan, berisi ajakan Impor Excel.

### 1. Kendaraan (`gambar/1-dashboard.png`)

- **Kepala:** judul halaman, Impor Excel, Tambah kendaraan, dan akun beserta nama perannya.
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

Halaman sendiri di menu Pengaturan.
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

Halaman Pengguna untuk menambah, menonaktifkan, mengganti peran, dan mengatur ulang sandi. Halaman masuk hanya berisi nama akun dan kata sandi; tidak ada pendaftaran terbuka.

### 8. Hak akses (`gambar/11-hak-akses.png`, `gambar/12-petugas.png`)

Tabel hak (baris) dan peran (kolom) dengan kotak centang; perubahan baru berlaku setelah Simpan. Menu, halaman, dan tombol yang bukan hak pengguna disembunyikan, bukan dinonaktifkan. Kolom Admin dan peran yang haknya melebihi pengguna terkunci.

### 9. Pengaturan aplikasi (`gambar/14-pengaturan-aplikasi.png`)

Identitas (nama aplikasi dan instansi) dan notifikasi email dalam satu formulir. Baris di atas isian email menyatakan apakah pengirim otomatis berjalan. Tombol email percobaan mati selama ada perubahan yang belum disimpan. Admin juga bisa mengisi dan menghapus data contoh; selama ada, Dashboard, Ringkasan eksekutif, dan PDF menyebutkannya.

### 10. Laporan (`gambar/15-laporan.png`)

Saringan di atas (jenis, tanggal, status, cari), lalu tombol ekspor, jumlah data per status, dan tabel. Kolom tanggal disembunyikan untuk laporan kondisi kendaraan karena isinya keadaan saat ini. Tabel menampilkan paling banyak 500 baris; ekspor memuat semuanya. PDF berupa A4 mendatar dengan nama instansi, periode, saringan, pencetak, dan nomor halaman.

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
