<?php
// Pengirim email terjadwal, dijalankan cron tiap 10 menit: php web/src/kirim.php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors', '0');
require __DIR__ . '/aksi.php';
try { putaranSurat(); }
catch (Throwable $e) {
    // Tidak menulis ke layar: keluaran cron dikirim hosting sebagai email setiap putaran
    error_log('pantau-tilang: kirim.php: ' . $e->getMessage() . ' di ' . $e->getFile() . ':' . $e->getLine());
    exit(1);
}
