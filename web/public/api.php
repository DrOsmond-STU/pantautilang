<?php
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    require dirname(__DIR__) . '/src/aksi.php';
    // Header khusus tidak bisa dikirim situs lain tanpa izin CORS, jadi permintaan palsu lintas situs tertolak
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !isset($_SERVER['HTTP_X_PANTAU'])) {
        http_response_code(400);
        $r = ['error' => 'Permintaan tidak dikenal.'];
    } else {
        $m = json_decode(file_get_contents('php://input'), true);
        $r = is_array($m) ? jalankan($m) : ['error' => 'Permintaan tidak dikenal.'];
    }
} catch (Throwable $e) {
    if ($e instanceof Galat) $r = ['error' => $e->getMessage()];
    else {
        error_log('pantau-tilang: ' . $e->getMessage() . ' di ' . $e->getFile() . ':' . $e->getLine());
        http_response_code(500);
        $r = ['error' => 'Server sedang bermasalah. Coba lagi sebentar.'];
    }
}
echo json_encode($r, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
