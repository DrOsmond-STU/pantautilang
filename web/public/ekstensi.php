<?php
// Mengunduh ekstensi sebagai zip, hanya untuk pengguna yang berhak mengecek
declare(strict_types=1);
ini_set('display_errors', '0');
require dirname(__DIR__) . '/src/inti.php';
$saya = saya();
if (!$saya) { header('Location: masuk.html'); exit; }
if (!bisa($saya, 'cek')) { http_response_code(403); exit('Peran Anda tidak punya hak untuk mengecek tilang.'); }
$dir = dirname(__DIR__, 2) . '/ekstensi';
$tmp = tempnam(sys_get_temp_dir(), 'ptk');
$zip = new ZipArchive();
$zip->open($tmp, ZipArchive::OVERWRITE);
foreach ([...glob("$dir/*.{js,json}", GLOB_BRACE), ...glob("$dir/icons/*.png")] as $f) {
    $zip->addFile($f, 'pantau-tilang' . substr($f, strlen($dir)));
}
$zip->close();
header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="pantau-tilang.zip"');
header('Cache-Control: no-store');
readfile($tmp);
unlink($tmp);
