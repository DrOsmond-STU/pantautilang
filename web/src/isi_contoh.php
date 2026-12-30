<?php
// Mengisi data contoh dari server: php web/src/isi_contoh.php. Sama dengan tombol di Pengaturan aplikasi.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/aksi.php';
$sudah = adaContoh();
if (!$sudah) dalamTransaksi(fn () => isiContoh());
$n = fn (string $dari): int => (int) q("SELECT COUNT(*) FROM $dari")->fetchColumn();
echo $sudah ? 'sudah ada' : 'baru diisi', ': kendaraan contoh ', $n("kendaraan WHERE id LIKE 'contoh%'"), ', kendaraan asli ', $n('kendaraan WHERE ' . BUKAN_CONTOH),
    ', riwayat contoh ', $n("riwayat WHERE vid LIKE 'contoh%'"), ', penanganan contoh ', $n("penanganan WHERE vid LIKE 'contoh%'"), ', pengguna contoh ', $n("pengguna WHERE sandi = '!contoh'"), "\n";
