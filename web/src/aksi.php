<?php
declare(strict_types=1);
require __DIR__ . '/inti.php';

function kendaraanKeluar(array $v): array {
    $v['aktif'] = (bool) $v['aktif'];
    $v['lastCheck'] = $v['lastCheck'] === null ? null : (int) $v['lastCheck'];
    $v['dibuat'] = (int) $v['dibuat'];
    return $v;
}

const SQL_TEMPO = "aktif = 1 AND status <> 'beda' AND (lastCheck IS NULL OR lastCheck <= ?)";
function batasTempo(): int { return mdetik() - setelan()['ulangMenit'] * 60000; }

function tulis(array $d, ?array $lama): void {
    if (!$lama) {
        q("INSERT INTO kendaraan (id, plat, rangka, mesin, kendaraan, pemilik, catatan, info, dibuat) VALUES (?,?,?,?,?,?,?,'',?)",
            [bin2hex(random_bytes(16)), ...array_values($d), mdetik()]);
        return;
    }
    q('UPDATE kendaraan SET plat=?, rangka=?, mesin=?, kendaraan=?, pemilik=?, catatan=? WHERE id=?', [...array_values($d), $lama['id']]);
    foreach (['plat', 'rangka', 'mesin'] as $k) {
        if ($lama[$k] !== $d[$k]) {
            q("UPDATE kendaraan SET status='belum', lastCheck=NULL, info='' WHERE id=?", [$lama['id']]);
            break;
        }
    }
}

// Angka dari riwayat untuk tab Ringkasan. "beda" bukan jawaban soal tilang, jadi dilewati saat membandingkan urutan status.
function ringkasan(): array {
    $urut = "SELECT vid, at, status, LAG(status) OVER (PARTITION BY vid ORDER BY at, id) AS sebelum FROM riwayat WHERE status <> 'beda'";
    $sejak = q("SELECT vid, MAX(at) AS at FROM ($urut) r WHERE status = 'tilang' AND (sebelum IS NULL OR sebelum <> 'tilang') GROUP BY vid")
        ->fetchAll(PDO::FETCH_KEY_PAIR);
    $ubah = q("SELECT COUNT(DISTINCT CASE WHEN status = 'tilang' AND (sebelum IS NULL OR sebelum <> 'tilang') THEN vid END) AS baru,
               COUNT(DISTINCT CASE WHEN status = 'aman' AND sebelum = 'tilang' THEN vid END) AS selesai
               FROM ($urut) r WHERE at >= ?", [mdetik() - 30 * 86400000])->fetch();
    // Batas bulan memakai WIB, tidak bergantung zona waktu server
    $kini = new DateTimeImmutable('first day of this month 00:00', new DateTimeZone('Asia/Jakarta'));
    $bulan = [];
    for ($i = 5; $i >= 0; $i--) {
        $awal = $kini->modify("-$i months");
        $n = q("SELECT COUNT(DISTINCT vid) AS dicek, COUNT(DISTINCT CASE WHEN status = 'tilang' THEN vid END) AS tilang FROM riwayat WHERE at >= ? AND at < ?",
            [$awal->getTimestamp() * 1000, $awal->modify('+1 month')->getTimestamp() * 1000])->fetch();
        $bulan[] = ['bulan' => $awal->format('Y-m'), 'dicek' => (int) $n['dicek'], 'tilang' => (int) $n['tilang']];
    }
    return ['sejak' => (object) array_map('intval', $sejak), 'baru' => (int) $ubah['baru'], 'selesai' => (int) $ubah['selesai'], 'bulan' => $bulan];
}

function daftarId(array $m, int $maks = 5000): array {
    return array_slice(array_values(array_filter((array) ($m['ids'] ?? []), 'is_string')), 0, $maks);
}

function dalamTransaksi(callable $fn): mixed {
    db()->beginTransaction();
    try { $r = $fn(); db()->commit(); return $r; }
    catch (Throwable $e) { db()->rollBack(); throw $e; }
}

function cariPengguna(array $m): array {
    return q('SELECT * FROM pengguna WHERE id = ?', [(int) ($m['id'] ?? 0)])->fetch() ?: throw new Galat('Pengguna tidak ditemukan.');
}

function tambahPengguna(array $m, string $peran): int {
    $akun = periksaAkun($m['akun'] ?? '');
    $nama = teks($m['nama'] ?? '', 100) ?: $akun;
    $sandi = periksaSandi($m['sandi'] ?? '');
    if (q('SELECT 1 FROM pengguna WHERE akun = ?', [$akun])->fetch()) throw new Galat("Akun $akun sudah ada.");
    q('INSERT INTO pengguna (akun, nama, sandi, peran, dibuat) VALUES (?,?,?,?,?)', [$akun, $nama, $sandi, $peran, mdetik()]);
    return (int) db()->lastInsertId();
}

// Aksi tanpa masuk
$umum = [
    'buat_admin' => function (array $m): array {
        $benar = (string) (konfig()['token_awal'] ?? '');
        if ($benar === '' || !is_string($m['token'] ?? null) || !hash_equals($benar, $m['token'])) throw new Galat('Tautan pembuatan admin tidak berlaku.');
        skema();
        if (q('SELECT 1 FROM pengguna LIMIT 1')->fetch()) throw new Galat('Admin sudah dibuat. Silakan masuk.');
        mulaiSesi(tambahPengguna($m, 'admin'));
        return ['ok' => true];
    },
    'masuk' => function (array $m): array {
        $akun = strtolower(teks($m['akun'] ?? '', 60));
        $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
        $sejak = time() - 900;
        q('DELETE FROM gagal_masuk WHERE at < ?', [$sejak]);
        $n = q('SELECT COUNT(*) AS semua, COALESCE(SUM(akun = ?), 0) AS ini FROM gagal_masuk WHERE ip = ?', [$akun, $ip])->fetch();
        if ($n['ini'] >= 8 || $n['semua'] >= 40) throw new Galat('Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
        $p = q('SELECT id, sandi FROM pengguna WHERE akun = ? AND aktif = 1', [$akun])->fetch();
        // Hash pengganti menjaga waktu jawab tetap sama saat akun tidak ada
        $hash = $p['sandi'] ?? '$2y$10$QmC9p9PuBPIHmtvDpnJi1OxVxwSa0zXK6ekflbjJ0N9ZgAiZs8OaG';
        if (!password_verify(is_string($m['sandi'] ?? null) ? $m['sandi'] : '', $hash) || !$p) {
            q('INSERT INTO gagal_masuk (ip, akun, at) VALUES (?,?,?)', [$ip, $akun, time()]);
            throw new Galat('Akun atau kata sandi salah.');
        }
        q('DELETE FROM gagal_masuk WHERE ip = ? AND akun = ?', [$ip, $akun]);
        mulaiSesi((int) $p['id']);
        return ['ok' => true];
    },
];

// Aksi untuk semua pengguna yang sudah masuk
$anggota = [
    'keluar' => function (): array {
        q('DELETE FROM sesi WHERE token = ?', [hashSesi()]);
        setCookieSesi('', 1);
        return ['ok' => true];
    },
    'ganti_sandi' => function (array $m, array $saya): array {
        $p = q('SELECT sandi FROM pengguna WHERE id = ?', [$saya['id']])->fetch();
        if (!password_verify(is_string($m['lama'] ?? null) ? $m['lama'] : '', $p['sandi'])) throw new Galat('Kata sandi lama salah.');
        q('UPDATE pengguna SET sandi = ? WHERE id = ?', [periksaSandi($m['baru'] ?? ''), $saya['id']]);
        q('DELETE FROM sesi WHERE pengguna_id = ? AND token <> ?', [$saya['id'], hashSesi()]);
        return ['ok' => true];
    },
    'data' => fn (array $m, array $saya): array => [
        'saya' => $saya, 'settings' => setelan(), 'ringkasan' => ringkasan(),
        'vehicles' => array_map('kendaraanKeluar', q('SELECT * FROM kendaraan')->fetchAll()),
        'penanganan' => q('SELECT id, vid, plat, tahap, tanggal, pic, catatan, dibuat, oleh, oleh_id FROM penanganan ORDER BY dibuat DESC, id DESC')->fetchAll(),
    ],
    'riwayat' => fn (array $m): array => ['history' => array_map(
        fn ($h) => ['at' => (int) $h['at']] + $h,
        q('SELECT at, status, info, oleh FROM riwayat WHERE vid = ? ORDER BY at DESC, id DESC LIMIT 200', [teks($m['id'] ?? '')])->fetchAll())],
    'simpan' => function (array $m): array {
        $v = (array) ($m['v'] ?? []);
        $d = validasi($v);
        $id = teks($v['id'] ?? '');
        $lama = $id !== '' ? q('SELECT * FROM kendaraan WHERE id = ?', [$id])->fetch() : null;
        if ($lama === false) throw new Galat('Kendaraan ini sudah dihapus pengguna lain.');
        $kembar = q('SELECT id FROM kendaraan WHERE plat = ?', [$d['plat']])->fetch();
        if ($kembar && $kembar['id'] !== $id) throw new Galat("$d[plat] sudah ada di database.");
        dalamTransaksi(fn () => tulis($d, $lama));
        return ['ok' => true];
    },
    'impor' => fn (array $m): array => dalamTransaksi(function () use ($m) {
        $rows = (array) ($m['rows'] ?? []);
        if (count($rows) > 5000) throw new Galat('Maksimal 5000 baris sekali impor. Bagi berkasnya menjadi beberapa bagian.');
        $baru = $ubah = 0;
        foreach ($rows as $row) {
            try { $d = validasi((array) $row); } catch (Galat) { continue; }
            $lama = q('SELECT * FROM kendaraan WHERE plat = ?', [$d['plat']])->fetch() ?: null;
            // Kolom kosong di Excel tidak menghapus keterangan yang sudah ada
            if ($lama) foreach (['kendaraan', 'pemilik', 'catatan'] as $k) if ($d[$k] === '') $d[$k] = $lama[$k];
            tulis($d, $lama);
            $lama ? $ubah++ : $baru++;
        }
        return ['ok' => true, 'baru' => $baru, 'ubah' => $ubah];
    }),
    'hapus' => fn (array $m): array => dalamTransaksi(function () use ($m) {
        foreach (daftarId($m) as $id) {
            q('DELETE FROM kendaraan WHERE id = ?', [$id]);
            q('DELETE FROM riwayat WHERE vid = ?', [$id]);
            q('DELETE FROM penanganan WHERE vid = ?', [$id]);
        }
        return ['ok' => true];
    }),
    'aktif' => function (array $m): array {
        q('UPDATE kendaraan SET aktif = ? WHERE id = ?', [empty($m['aktif']) ? 0 : 1, teks($m['id'] ?? '')]);
        return ['ok' => true];
    },
    // Konfirmasi, pembayaran, atau penyelesaian tilang. Tidak mengubah status, karena status hanya berasal dari hasil pengecekan.
    'tangani' => function (array $m, array $saya): array {
        $v = q('SELECT id, plat FROM kendaraan WHERE id = ?', [teks($m['id'] ?? '')])->fetch();
        if (!$v) throw new Galat('Kendaraan ini sudah dihapus pengguna lain.');
        if (!in_array($m['tahap'] ?? null, TAHAP, true)) throw new Galat('Pilih tindakan yang dilakukan.');
        if (!q("SELECT 1 FROM riwayat WHERE vid = ? AND status = 'tilang' LIMIT 1", [$v['id']])->fetch()) throw new Galat("$v[plat] tidak punya catatan tilang.");
        $tanggal = tanggal($m['tanggal'] ?? '');
        $pic = teks($m['pic'] ?? '', 100);
        if ($pic === '') throw new Galat('Isi nama PIC yang melakukan.');
        q('INSERT INTO penanganan (vid, plat, tahap, tanggal, pic, catatan, dibuat, oleh, oleh_id) VALUES (?,?,?,?,?,?,?,?,?)',
            [$v['id'], $v['plat'], $m['tahap'], $tanggal, $pic, teks($m['catatan'] ?? ''), mdetik(), $saya['nama'], $saya['id']]);
        return ['ok' => true];
    },
    'tangani_hapus' => function (array $m, array $saya): array {
        $p = q('SELECT id, oleh_id FROM penanganan WHERE id = ?', [(int) ($m['id'] ?? 0)])->fetch();
        if (!$p) throw new Galat('Catatan ini sudah dihapus.');
        if ($saya['peran'] !== 'admin' && (int) $p['oleh_id'] !== (int) $saya['id']) throw new Galat('Hanya pencatat atau admin yang bisa menghapus catatan ini.');
        q('DELETE FROM penanganan WHERE id = ?', [$p['id']]);
        return ['ok' => true];
    },
    // Tiga aksi berikut dipakai ekstensi
    'tempo' => fn (): array => ['settings' => setelan(),
        'n' => (int) q('SELECT COUNT(*) FROM kendaraan WHERE ' . SQL_TEMPO, [batasTempo()])->fetchColumn()],
    'antrean' => function (array $m): array {
        $ids = daftarId($m, 1000);
        $semua = $ids
            ? q('SELECT id, plat, rangka, mesin FROM kendaraan WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ') ORDER BY plat', $ids)
            : q('SELECT id, plat, rangka, mesin FROM kendaraan WHERE ' . SQL_TEMPO . ' ORDER BY COALESCE(lastCheck, 0), plat LIMIT 1000', [batasTempo()]);
        // Ekstensi hanya menerima yang dikirim ke form
        return ['queue' => array_map(fn ($v) => ['id' => $v['id'], 'plat' => $v['plat'],
            'rangka' => substr($v['rangka'], -5), 'mesin' => substr($v['mesin'], -5)], $semua->fetchAll())];
    },
    'hasil' => fn (array $m, array $saya): array => dalamTransaksi(function () use ($m, $saya) {
        $v = q('SELECT * FROM kendaraan WHERE id = ? FOR UPDATE', [teks($m['id'] ?? '')])->fetch();
        if (!$v) throw new Galat('Kendaraan ini sudah dihapus dari database. Tekan Lewati.');
        if (!in_array($m['status'] ?? null, STATUS_HASIL, true)) throw new Galat('Status tidak dikenal.');
        if ($v['plat'] !== ($m['plat'] ?? null) || substr($v['rangka'], -5) !== ($m['rangka'] ?? null) || substr($v['mesin'], -5) !== ($m['mesin'] ?? null)) {
            throw new Galat('Data kendaraan ini diubah saat sedang dicek, jadi hasilnya tidak dicatat. Tekan Lewati, lalu cek ulang.');
        }
        $info = teks($m['info'] ?? '', 1500);
        $at = mdetik();
        q('UPDATE kendaraan SET status = ?, lastCheck = ?, info = ? WHERE id = ?', [$m['status'], $at, $info, $v['id']]);
        q('INSERT INTO riwayat (vid, plat, at, status, info, oleh) VALUES (?,?,?,?,?,?)', [$v['id'], $v['plat'], $at, $m['status'], $info, $saya['nama']]);
        return ['ok' => true];
    }),
];

// Aksi khusus admin
$admin = [
    'setelan' => function (array $m): array {
        $s = (array) ($m['settings'] ?? []);
        $angka = fn ($k, $maks) => min($maks, max(1, (int) round((float) ($s[$k] ?? 1))));
        foreach (['ingatMenit' => $angka('ingatMenit', 10080), 'ulangMenit' => $angka('ulangMenit', 525600), 'notifikasi' => empty($s['notifikasi']) ? 0 : 1] as $k => $n) {
            q('REPLACE INTO setelan (kunci, nilai) VALUES (?, ?)', [$k, (string) $n]);
        }
        return ['ok' => true];
    },
    'pengguna' => fn (): array => ['pengguna' => array_map(
        fn ($p) => ['id' => (int) $p['id'], 'aktif' => (bool) $p['aktif']] + $p,
        q('SELECT id, akun, nama, peran, aktif FROM pengguna ORDER BY nama')->fetchAll())],
    'pengguna_tambah' => function (array $m): array {
        tambahPengguna($m, ($m['peran'] ?? '') === 'admin' ? 'admin' : 'anggota');
        return ['ok' => true];
    },
    'pengguna_aktif' => function (array $m, array $saya): array {
        $p = cariPengguna($m);
        if ((int) $p['id'] === (int) $saya['id']) throw new Galat('Anda tidak bisa menonaktifkan akun sendiri.');
        q('UPDATE pengguna SET aktif = ? WHERE id = ?', [empty($m['aktif']) ? 0 : 1, $p['id']]);
        q('DELETE FROM sesi WHERE pengguna_id = ?', [$p['id']]);
        return ['ok' => true];
    },
    'pengguna_sandi' => function (array $m, array $saya): array {
        $p = cariPengguna($m);
        if ((int) $p['id'] === (int) $saya['id']) throw new Galat('Ubah kata sandi sendiri lewat menu Akun.');
        q('UPDATE pengguna SET sandi = ? WHERE id = ?', [periksaSandi($m['sandi'] ?? ''), $p['id']]);
        q('DELETE FROM sesi WHERE pengguna_id = ?', [$p['id']]);
        return ['ok' => true];
    },
];

function jalankan(array $m): array {
    global $umum, $anggota, $admin;
    $t = is_string($m['t'] ?? null) ? $m['t'] : '';
    if (isset($umum[$t])) return $umum[$t]($m);
    $saya = saya();
    if (!$saya) { http_response_code(401); return ['error' => 'Anda belum masuk.', 'masuk' => true]; }
    perbaruiSkema();
    if (isset($anggota[$t])) return $anggota[$t]($m, $saya);
    if (!isset($admin[$t])) return ['error' => 'Perintah tidak dikenal.'];
    if ($saya['peran'] !== 'admin') return ['error' => 'Hanya admin yang bisa melakukan ini.'];
    return $admin[$t]($m, $saya);
}
