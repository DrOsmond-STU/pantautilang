<?php
// Fungsi inti: koneksi, sesi masuk, validasi. Tidak bisa dibuka langsung dari web.
declare(strict_types=1);

const STATUS_HASIL = ['aman', 'tilang', 'beda'];
const SETELAN_AWAL = ['ingatMenit' => 30, 'ulangMenit' => 1440, 'notifikasi' => true];
// Pengaturan aplikasi dan email. "surat..." adalah catatan pengirim, bukan isian pengguna.
const APLIKASI_AWAL = ['nama' => 'Pantau Tilang', 'instansi' => '', 'emailAktif' => false, 'emailPenerima' => '', 'emailTilang' => true, 'emailTangani' => true,
    'emailRingkas' => 'harian', 'emailJam' => 7, 'suratRiwayat' => 0, 'suratTangani' => 0, 'suratRingkas' => '', 'suratJalan' => 0, 'suratGalat' => 0];
// Bisa diganti lewat 'alamat' dan 'email_dari' di berkas pengaturan server
const ALAMAT_WEB = 'https://tilang.semestateknologiutama.com';
// Domain utama, bukan subdomain: hanya SPF domain utama yang mengizinkan relay email hosting (MailChannels)
const EMAIL_DARI = 'noreply@semestateknologiutama.com';
const TAHAP = ['konfirmasi', 'bayar', 'selesai'];
const VERSI_SKEMA = '6'; // naikkan setiap kali skema() berubah
// Hak akses: kode => [kelompok, nama]. Peran "admin" selalu punya semuanya.
const IZIN = [
    'lihat_ringkasan' => ['Halaman', 'Dashboard'],
    'lihat_eksekutif' => ['Halaman', 'Ringkasan eksekutif'],
    'lihat_kendaraan' => ['Halaman', 'Kendaraan'],
    'lihat_laporan' => ['Halaman', 'Laporan'],
    'atur_jadwal' => ['Halaman', 'Jadwal pengecekan'],
    'kelola_pengguna' => ['Halaman', 'Pengguna'],
    'kelola_peran' => ['Halaman', 'Hak akses'],
    'atur_aplikasi' => ['Halaman', 'Pengaturan aplikasi dan email'],
    'ubah_kendaraan' => ['Fitur', 'Tambah, ubah, dan impor kendaraan'],
    'hapus_kendaraan' => ['Fitur', 'Hapus kendaraan'],
    'cek' => ['Fitur', 'Cek tilang dan catat hasilnya'],
    'tangani' => ['Fitur', 'Catat tindak lanjut tilang'],
    'hapus_tangani' => ['Fitur', 'Hapus tindak lanjut milik orang lain'],
];
const PERAN_AWAL = [
    'admin' => ['Admin', []],
    'anggota' => ['Anggota', ['lihat_ringkasan', 'lihat_eksekutif', 'lihat_kendaraan', 'lihat_laporan', 'ubah_kendaraan', 'hapus_kendaraan', 'cek', 'tangani']],
    'pemantau' => ['Pemantau', ['lihat_ringkasan', 'lihat_eksekutif', 'lihat_kendaraan', 'lihat_laporan']],
];
const UMUR_SESI = 30 * 86400;

class Galat extends Exception {}

function konfig(): array {
    static $k = null;
    // Berkas sandi sengaja di luar folder repo dan di luar folder web
    return $k ??= require (getenv('TILANG_CONFIG') ?: dirname(__DIR__, 3) . '/tilang-config.php');
}

function db(): PDO {
    static $p = null;
    if (!$p) {
        $k = konfig();
        $p = new PDO($k['dsn'], $k['user'], $k['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    return $p;
}

function q(string $sql, array $isi = []): PDOStatement {
    $s = db()->prepare($sql);
    $s->execute($isi);
    return $s;
}

function skema(): void {
    foreach ([
        "CREATE TABLE IF NOT EXISTS pengguna (
            id INT AUTO_INCREMENT PRIMARY KEY, akun VARCHAR(60) NOT NULL UNIQUE, nama VARCHAR(100) NOT NULL,
            sandi VARCHAR(255) NOT NULL, peran VARCHAR(10) NOT NULL, aktif TINYINT NOT NULL DEFAULT 1, dibuat BIGINT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS sesi (
            token CHAR(64) PRIMARY KEY, pengguna_id INT NOT NULL, sampai BIGINT NOT NULL, INDEX (pengguna_id))",
        "CREATE TABLE IF NOT EXISTS gagal_masuk (
            id INT AUTO_INCREMENT PRIMARY KEY, ip VARCHAR(45) NOT NULL, akun VARCHAR(60) NOT NULL, at BIGINT NOT NULL, INDEX (ip, at))",
        "CREATE TABLE IF NOT EXISTS kendaraan (
            id CHAR(32) PRIMARY KEY, plat VARCHAR(12) NOT NULL UNIQUE, rangka VARCHAR(60) NOT NULL, mesin VARCHAR(60) NOT NULL,
            kendaraan VARCHAR(200) NOT NULL, pemilik VARCHAR(200) NOT NULL, catatan VARCHAR(200) NOT NULL,
            aktif TINYINT NOT NULL DEFAULT 1, status VARCHAR(10) NOT NULL DEFAULT 'belum', lastCheck BIGINT NULL,
            info TEXT NOT NULL, dibuat BIGINT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS riwayat (
            id INT AUTO_INCREMENT PRIMARY KEY, vid CHAR(32) NOT NULL, plat VARCHAR(12) NOT NULL, at BIGINT NOT NULL,
            status VARCHAR(10) NOT NULL, info TEXT NOT NULL, oleh VARCHAR(100) NOT NULL, INDEX (vid, at))",
        "CREATE TABLE IF NOT EXISTS penanganan (
            id INT AUTO_INCREMENT PRIMARY KEY, vid CHAR(32) NOT NULL, plat VARCHAR(12) NOT NULL, tahap VARCHAR(10) NOT NULL,
            tanggal DATE NOT NULL, pic VARCHAR(100) NOT NULL, catatan VARCHAR(200) NOT NULL,
            dibuat BIGINT NOT NULL, oleh VARCHAR(100) NOT NULL, oleh_id INT NOT NULL, INDEX (vid))",
        "CREATE TABLE IF NOT EXISTS peran (kode VARCHAR(10) PRIMARY KEY, nama VARCHAR(60) NOT NULL UNIQUE, izin TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS setelan (kunci VARCHAR(30) PRIMARY KEY, nilai TEXT NOT NULL)",
    ] as $sql) db()->exec($sql . ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    db()->exec('ALTER TABLE setelan MODIFY nilai TEXT NOT NULL'); // sebelum versi 5: VARCHAR(100)
    // Yang sudah tercatat sebelum fitur email ada tidak dikirim
    q("INSERT IGNORE INTO setelan (kunci, nilai) SELECT 'suratRiwayat', COALESCE(MAX(id), 0) FROM riwayat");
    q("INSERT IGNORE INTO setelan (kunci, nilai) SELECT 'suratTangani', COALESCE(MAX(id), 0) FROM penanganan");
    if (!q('SELECT 1 FROM peran LIMIT 1')->fetch()) {
        foreach (PERAN_AWAL as $kode => [$nama, $izin]) q('INSERT IGNORE INTO peran (kode, nama, izin) VALUES (?,?,?)', [$kode, $nama, json_encode($izin)]);
    }
    // Versi 4 memisahkan Ringkasan eksekutif dari Dashboard, versi 6 menambah Laporan. Peran yang sudah bisa melihat isinya ikut mendapat haknya.
    $dari = (int) q("SELECT nilai FROM setelan WHERE kunci = 'versi_skema'")->fetchColumn();
    if ($dari >= 3 && $dari <= 5) {
        foreach (q('SELECT kode, izin FROM peran')->fetchAll() as $p) {
            $izin = (array) json_decode($p['izin'], true);
            if ($dari === 3 && in_array('lihat_ringkasan', $izin, true)) $izin[] = 'lihat_eksekutif';
            if (!array_diff(['lihat_ringkasan', 'lihat_kendaraan'], $izin)) $izin[] = 'lihat_laporan';
            q('UPDATE peran SET izin = ? WHERE kode = ?', [json_encode(array_values(array_unique($izin))), $p['kode']]);
        }
    }
    q("REPLACE INTO setelan (kunci, nilai) VALUES ('versi_skema', ?)", [VERSI_SKEMA]);
}

// Database yang dibuat versi lama dilengkapi sendiri saat pertama kali dipakai
function perbaruiSkema(): void {
    if (q("SELECT nilai FROM setelan WHERE kunci = 'versi_skema'")->fetchColumn() !== VERSI_SKEMA) skema();
}

function mdetik(): int { return (int) floor(microtime(true) * 1000); }

function https(): bool {
    return ($_SERVER['HTTPS'] ?? 'off') !== 'off' && ($_SERVER['HTTPS'] ?? '') !== ''
        || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

// Sesi masuk disimpan di database (hanya hash token) supaya tidak hilang oleh pembersihan sesi PHP di hosting
function namaCookie(): string { return https() ? '__Host-pantau' : 'pantau'; }

function setCookieSesi(string $token, int $sampai): void {
    setcookie(namaCookie(), $token, ['expires' => $sampai, 'path' => '/', 'secure' => https(), 'httponly' => true, 'samesite' => 'Lax']);
}

function mulaiSesi(int $id): void {
    $token = bin2hex(random_bytes(32));
    $sampai = time() + UMUR_SESI;
    q('DELETE FROM sesi WHERE sampai < ?', [time()]);
    q('INSERT INTO sesi (token, pengguna_id, sampai) VALUES (?, ?, ?)', [hash('sha256', $token), $id, $sampai]);
    setCookieSesi($token, $sampai);
}

function hashSesi(): string { return hash('sha256', (string) ($_COOKIE[namaCookie()] ?? '')); }

function saya(): ?array {
    if (empty($_COOKIE[namaCookie()])) return null;
    perbaruiSkema();
    $p = q('SELECT p.id, p.akun, p.nama, p.peran, r.nama AS peranNama, r.izin FROM sesi s JOIN pengguna p ON p.id = s.pengguna_id
            LEFT JOIN peran r ON r.kode = p.peran WHERE s.token = ? AND s.sampai > ? AND p.aktif = 1', [hashSesi(), time()])->fetch();
    if (!$p) return null;
    $p['izin'] = izinPeran($p['peran'], $p['izin']);
    return $p;
}

// Dibaca ulang pada setiap permintaan, jadi perubahan hak langsung berlaku tanpa masuk ulang
function izinPeran(string $kode, ?string $json): array {
    if ($kode === 'admin') return array_keys(IZIN);
    return array_values(array_intersect(array_keys(IZIN), (array) json_decode($json ?? '[]', true)));
}

function bisa(array $saya, string ...$izin): bool { return (bool) array_intersect($izin, $saya['izin']); }

// Validasi kendaraan. Aturannya harus sama dengan public/common.js
function teks(mixed $s, int $maks = 200): string {
    return is_scalar($s) ? mb_substr(trim(mb_scrub((string) $s)), 0, $maks) : '';
}

function bersih(mixed $s): string {
    return preg_replace('/[^A-Z0-9]/', '', strtoupper(is_scalar($s) ? (string) $s : ''));
}

function validasi(array $v): array {
    if (!preg_match('/^([A-Z]{1,2})(\d{1,4})([A-Z]{0,3})$/D', bersih($v['plat'] ?? ''), $m)) {
        throw new Galat('Nomor polisi "' . teks($v['plat'] ?? '', 30) . '" tidak dikenali. Contoh: B 1234 ABC');
    }
    $d = ['plat' => trim("$m[1] $m[2] $m[3]")];
    foreach (['rangka', 'mesin'] as $k) {
        $d[$k] = bersih($v[$k] ?? '');
        if (strlen($d[$k]) < 5) throw new Galat("Nomor $k minimal 5 karakter terakhir. Bila diawali angka 0, format sel Excel sebagai Teks.");
        if (strlen($d[$k]) > 60) throw new Galat("Nomor $k terlalu panjang.");
    }
    foreach (['kendaraan', 'pemilik', 'catatan'] as $k) $d[$k] = teks($v[$k] ?? '');
    return $d;
}

// Tanggal kejadian (YYYY-MM-DD), tidak boleh lewat dari hari ini menurut WIB
function tanggal(mixed $s): string {
    $s = teks($s, 11);
    if (!preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/D', $s, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) throw new Galat('Isi tanggal dengan benar.');
    if ($s > (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d')) throw new Galat('Tanggal tidak boleh lewat dari hari ini.');
    return $s;
}

function setelan(): array {
    $s = SETELAN_AWAL;
    foreach (q('SELECT kunci, nilai FROM setelan') as $r) if (isset($s[$r['kunci']])) $s[$r['kunci']] = (int) $r['nilai'];
    $s['notifikasi'] = (bool) $s['notifikasi'];
    return $s;
}

function aplikasi(): array {
    $s = APLIKASI_AWAL;
    foreach (q('SELECT kunci, nilai FROM setelan') as $r) {
        if (isset($s[$r['kunci']])) { $n = $r['nilai']; settype($n, gettype(APLIKASI_AWAL[$r['kunci']])); $s[$r['kunci']] = $n; }
    }
    return $s;
}

function identitas(): array { return array_intersect_key(aplikasi(), ['nama' => 1, 'instansi' => 1]); }

function simpanSetelan(array $isi): void {
    foreach ($isi as $k => $n) q('REPLACE INTO setelan (kunci, nilai) VALUES (?, ?)', [$k, is_bool($n) ? (string) (int) $n : (string) $n]);
}

function periksaSandi(mixed $s): string {
    $s = is_string($s) ? $s : '';
    if (mb_strlen($s) < 10) throw new Galat('Kata sandi minimal 10 karakter.');
    if (strlen($s) > 72) throw new Galat('Kata sandi maksimal 72 karakter.');
    return password_hash($s, PASSWORD_BCRYPT);
}

function periksaAkun(mixed $s): string {
    $s = strtolower(teks($s, 61));
    if (!preg_match('/^[a-z0-9._@+-]{3,60}$/D', $s)) throw new Galat('Nama akun 3-60 karakter: huruf, angka, titik, strip, atau alamat email.');
    return $s;
}
