<?php
// Notifikasi email. Dikirim oleh kirim.php (cron), bukan saat pengguna menyimpan, supaya aplikasi tidak menunggu
// server email dan satu sesi cek menjadi satu email saja.
declare(strict_types=1);

const NAMA_TAHAP = ['konfirmasi' => 'Dikonfirmasi', 'bayar' => 'Dibayar', 'selesai' => 'Diselesaikan tanpa pembayaran'];
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function wib(?int $ms = null): DateTimeImmutable {
    return (new DateTimeImmutable('@' . intdiv($ms ?? mdetik(), 1000)))->setTimezone(new DateTimeZone('Asia/Jakarta'));
}
function tanggalId(DateTimeImmutable $t): string { return $t->format('j ') . NAMA_BULAN[(int) $t->format('n') - 1] . $t->format(' Y'); }

function daftarPenerima(mixed $s): array {
    $semua = array_values(array_unique(preg_split('/[\s,;]+/', teks($s, 4000), -1, PREG_SPLIT_NO_EMPTY)));
    foreach ($semua as $e) if (!filter_var($e, FILTER_VALIDATE_EMAIL)) throw new Galat("Alamat email \"$e\" tidak benar.");
    if (count($semua) > 20) throw new Galat('Maksimal 20 penerima email.');
    return $semua;
}

// true berarti server email hosting menerima surat ini, belum tentu sudah sampai ke kotak masuk
function kirimSurat(string $judul, string $isi): bool {
    $a = aplikasi();
    $penerima = daftarPenerima($a['emailPenerima']);
    if (!$penerima) return false;
    $dari = konfig()['email_dari'] ?? EMAIL_DARI;
    // Selalu disandikan, supaya tanda baca atau baris baru dalam nama tidak terbaca sebagai alamat atau kepala surat
    $kode = fn (string $s): string => implode("\r\n ", array_map(fn ($x) => '=?UTF-8?B?' . base64_encode($x) . '?=', mb_str_split(preg_replace('/[\x00-\x1F\x7F]+/', ' ', $s), 10)));
    $isi .= "\n\nBuka aplikasi: " . (konfig()['alamat'] ?? ALAMAT_WEB) . "\n\n--\n" . trim("$a[nama]\n$a[instansi]")
        . "\nEmail otomatis, tidak perlu dibalas. Penerima diatur di menu Pengaturan aplikasi.\nAplikasi ini bukan milik kepolisian. Hasil resmi ada di etle-pmj.id.\n";
    return mail(implode(', ', $penerima), $kode("[$a[nama]] $judul"), chunk_split(base64_encode($isi)), [
        'From' => $kode($a['nama']) . " <$dari>", 'MIME-Version' => '1.0', 'Content-Type' => 'text/plain; charset=UTF-8',
        'Content-Transfer-Encoding' => 'base64', 'Auto-Submitted' => 'auto-generated',
    ], "-f$dari");
}

function namaKendaraan(array $v): string {
    $k = implode(', ', array_filter([$v['kendaraan'] ?? '', $v['pemilik'] ?? ''], fn ($x) => $x !== ''));
    return $v['plat'] . ($k === '' ? '' : " ($k)");
}

function daftarTeks(array $baris, int $maks = 50): string {
    $lebih = count($baris) - $maks;
    return '- ' . implode("\n- ", array_slice($baris, 0, $maks)) . ($lebih > 0 ? "\n- dan $lebih lainnya" : '');
}

// Aturannya harus sama dengan kondisi() di public/common.js
function kondisi(array $v, ?array $akhir, ?int $sejak): string {
    if ($v['status'] !== 'tilang' || !$akhir) return $v['status'];
    if ($akhir['tahap'] === 'konfirmasi') return $akhir['dibuat'] >= ($sejak ?: $v['lastCheck']) ? 'konfirmasi' : 'tilang';
    return $akhir['dibuat'] >= $v['lastCheck'] ? 'selesai' : 'tilang';
}

// Semua kendaraan beserta 'kondisi' dan 'sejak' (awal rentetan tilang, hanya untuk yang tilangnya belum selesai)
function kendaraanKondisi(): array {
    $semua = q('SELECT id, plat, kendaraan, pemilik, aktif, status, lastCheck FROM kendaraan ORDER BY plat')->fetchAll();
    $sejak = (array) ringkasan()['sejak'];
    $akhir = [];
    foreach (q('SELECT vid, tahap, dibuat FROM penanganan ORDER BY dibuat, id') as $p) $akhir[$p['vid']] = $p;
    foreach ($semua as &$v) {
        $v['kondisi'] = kondisi($v, $akhir[$v['id']] ?? null, $sejak[$v['id']] ?? null);
        $v['sejak'] = in_array($v['kondisi'], ['tilang', 'konfirmasi'], true) ? (int) ($sejak[$v['id']] ?? $v['lastCheck']) : null;
    }
    return $semua;
}

// [judul, isi], atau null bila belum ada kendaraan
function suratRingkasan(): ?array {
    $semua = array_filter(kendaraanKondisi(), fn ($v) => !str_starts_with($v['id'], 'contoh'));
    if (!$semua) return null;
    $n = array_count_values(array_column($semua, 'kondisi')) + array_fill_keys(['tilang', 'konfirmasi', 'selesai', 'beda'], 0);
    $buka = array_filter($semua, fn ($v) => $v['sejak'] !== null);
    usort($buka, fn ($a, $b) => $a['sejak'] <=> $b['sejak']);
    $tempo = (int) q('SELECT COUNT(*) FROM kendaraan WHERE ' . SQL_TEMPO, [batasTempo()])->fetchColumn();
    $isi = 'Ringkasan ' . tanggalId(wib()) . "\n\nKendaraan di database: " . count($semua) . "\nTilang belum selesai: " . count($buka)
        . " ($n[tilang] belum dikonfirmasi, $n[konfirmasi] sudah dikonfirmasi)\nTilang diselesaikan: $n[selesai]\nPerlu dicek: $tempo\nData tidak cocok: $n[beda]";
    if ($buka) $isi .= "\n\nTilang yang belum selesai, dari yang terlama:\n" . daftarTeks(array_map(
        fn ($v) => namaKendaraan($v) . ', sejak ' . tanggalId(wib($v['sejak'])) . ($v['kondisi'] === 'konfirmasi' ? ', sudah dikonfirmasi' : ''), $buka));
    return [count($buka) || $tempo ? count($buka) . " tilang belum selesai, $tempo kendaraan perlu dicek" : 'Tidak ada yang perlu ditindaklanjuti', $isi];
}

// Kejadian sesudah id yang sudah dikirim. Hanya kendaraan yang baru berubah menjadi tilang, bukan setiap hasil "tilang".
function suratKejadian(array $a, int $rMulai, int $rSampai, int $pMulai, int $pSampai): ?array {
    $judul = $bagian = [];
    if ($a['emailTilang']) {
        $baru = q("SELECT k.plat, k.kendaraan, k.pemilik, r.at, r.oleh FROM (SELECT id, vid, at, status, oleh, LAG(status) OVER (PARTITION BY vid ORDER BY at, id) AS sebelum
                   FROM riwayat WHERE status <> 'beda') r JOIN kendaraan k ON k.id = r.vid
                   WHERE r.id > ? AND r.id <= ? AND k.id NOT LIKE 'contoh%' AND r.status = 'tilang' AND (r.sebelum IS NULL OR r.sebelum <> 'tilang') ORDER BY r.id", [$rMulai, $rSampai])->fetchAll();
        if ($baru) {
            $judul[] = count($baru) . ' kendaraan baru tercatat ada tilang';
            $bagian[] = "Baru tercatat ada tilang:\n" . daftarTeks(array_map(fn ($r) => namaKendaraan($r) . ', dicek ' . tanggalId(wib((int) $r['at'])) . ' pukul ' . wib((int) $r['at'])->format('H.i') . " oleh $r[oleh]", $baru));
        }
    }
    if ($a['emailTangani']) {
        $catat = q('SELECT p.plat, p.tahap, p.tanggal, p.pic, p.catatan, k.kendaraan, k.pemilik FROM penanganan p JOIN kendaraan k ON k.id = p.vid WHERE p.id > ? AND p.id <= ? AND k.' . BUKAN_CONTOH . ' ORDER BY p.id', [$pMulai, $pSampai])->fetchAll();
        if ($catat) {
            $judul[] = count($catat) . ' tindak lanjut tilang dicatat';
            $bagian[] = "Tindak lanjut tilang:\n" . daftarTeks(array_map(fn ($p) => namaKendaraan($p) . ': ' . NAMA_TAHAP[$p['tahap']] . ' ' . tanggalId(new DateTimeImmutable($p['tanggal'])) . ", PIC $p[pic]" . ($p['catatan'] === '' ? '' : ". Catatan: $p[catatan]"), $catat));
        }
    }
    return $bagian ? [implode(', ', $judul), implode("\n\n", $bagian)] : null;
}

// Satu putaran cron. Yang gagal dikirim dicoba lagi pada putaran berikutnya karena tandanya tidak digeser.
function putaranSurat(): void {
    if (!q("SELECT GET_LOCK(CONCAT(DATABASE(), '.surat'), 0)")->fetchColumn()) return;
    perbaruiSkema();
    $a = aplikasi();
    simpanSetelan(['suratJalan' => time()]);
    $r = (int) q('SELECT COALESCE(MAX(id), 0) FROM riwayat')->fetchColumn();
    $p = (int) q('SELECT COALESCE(MAX(id), 0) FROM penanganan')->fetchColumn();
    $kirim = $a['emailAktif'] && $a['emailPenerima'] !== '';
    $gagal = false;

    $s = $kirim ? suratKejadian($a, $a['suratRiwayat'], $r, $a['suratTangani'], $p) : null;
    if (!$s || kirimSurat(...$s)) simpanSetelan(['suratRiwayat' => $r, 'suratTangani' => $p]);
    else $gagal = true;

    $kini = wib();
    $hari = $kini->format('Y-m-d');
    if ($kirim && ($a['emailRingkas'] === 'harian' || ($a['emailRingkas'] === 'mingguan' && $kini->format('N') === '1'))
        && (int) $kini->format('G') >= $a['emailJam'] && $a['suratRingkas'] !== $hari) {
        $s = suratRingkasan();
        if (!$s || kirimSurat(...$s)) simpanSetelan(['suratRingkas' => $hari]);
        else $gagal = true;
    }
    simpanSetelan(['suratGalat' => $gagal ? time() : 0]);
}
