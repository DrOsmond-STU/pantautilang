<?php
// Mengisi data contoh dari server: php web/src/isi_contoh.php. Sama dengan tombol di Pengaturan aplikasi.
// Bila ada berkas JSON { akun: hash bcrypt } di argumen pertama, akun demo juga dibuka untuk klien.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/aksi.php';
$sudah = adaContoh();
if (!$sudah) dalamTransaksi(fn () => isiContoh());
$demo = isset($argv[1]) ? dalamTransaksi(fn () => bukaDemo(json_decode((string) file_get_contents($argv[1]), true, 4, JSON_THROW_ON_ERROR))) : 0;
$n = fn (string $dari): int => (int) q("SELECT COUNT(*) FROM $dari")->fetchColumn();
echo $sudah ? 'sudah ada' : 'baru diisi', ': kendaraan contoh ', $n("kendaraan WHERE id LIKE 'contoh%'"), ', kendaraan asli ', $n('kendaraan WHERE ' . BUKAN_CONTOH),
    ', riwayat contoh ', $n("riwayat WHERE vid LIKE 'contoh%'"), ', penanganan contoh ', $n("penanganan WHERE vid LIKE 'contoh%'"), ', pengguna contoh ', $n('pengguna WHERE ' . PILIH_CONTOH), ', akun demo dibuka ', $demo, "\n";
