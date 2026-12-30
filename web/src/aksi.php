<?php
declare(strict_types=1);
require __DIR__ . '/inti.php';
require __DIR__ . '/surat.php';
require __DIR__ . '/contoh.php';

function kendaraanKeluar(array $v): array {
    $v['aktif'] = (bool) $v['aktif'];
    $v['lastCheck'] = $v['lastCheck'] === null ? null : (int) $v['lastCheck'];
    $v['dibuat'] = (int) $v['dibuat'];
    return $v;
}

// Data contoh tidak pernah jatuh tempo di sini, supaya nomor karangan tidak dikirim ke ETLE
const SQL_TEMPO = BUKAN_CONTOH . " AND aktif = 1 AND status <> 'beda' AND (lastCheck IS NULL OR lastCheck <= ?)";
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

function cariPeran(mixed $kode): array {
    $p = q('SELECT * FROM peran WHERE kode = ?', [teks($kode, 10)])->fetch() ?: throw new Galat('Peran tidak ditemukan.');
    $p['izin'] = izinPeran($p['kode'], $p['izin']);
    return $p;
}

// Mencegah orang menaikkan haknya sendiri: hanya peran yang haknya tidak melebihi miliknya yang boleh diatur atau diberikan
function wajibSetara(array $saya, array $peran): void {
    if ($peran['kode'] === 'admin' ? $saya['peran'] !== 'admin' : array_diff($peran['izin'], $saya['izin'])) {
        throw new Galat("Peran $peran[nama] punya hak akses melebihi hak Anda.");
    }
}

function penggunaLain(array $m, array $saya, string $pesan): array {
    $p = cariPengguna($m);
    if ((int) $p['id'] === (int) $saya['id']) throw new Galat($pesan);
    if ($r = q('SELECT kode FROM peran WHERE kode = ?', [$p['peran']])->fetch()) wajibSetara($saya, cariPeran($r['kode']));
    return $p;
}

function daftarPeran(array $saya): array {
    $n = q('SELECT peran, COUNT(*) FROM pengguna GROUP BY peran')->fetchAll(PDO::FETCH_KEY_PAIR);
    return array_map(function ($p) use ($n, $saya) {
        $p['izin'] = izinPeran($p['kode'], $p['izin']);
        $p['pengguna'] = (int) ($n[$p['kode']] ?? 0);
        try { wajibSetara($saya, $p); $p['boleh'] = true; } catch (Galat) { $p['boleh'] = false; }
        return $p;
    }, q("SELECT * FROM peran ORDER BY kode <> 'admin', nama")->fetchAll());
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
    // Nama aplikasi untuk halaman masuk. Sebelum admin dibuat, tabelnya belum ada.
    'identitas' => function (): array {
        try { return identitas(); } catch (PDOException) { return array_intersect_key(APLIKASI_AWAL, ['nama' => 1, 'instansi' => 1]); }
    },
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

// Hak yang dibutuhkan tiap aksi, cukup salah satu. [] = semua yang sudah masuk. Aksi yang tidak terdaftar di sini selalu ditolak.
const HAK_AKSI = [
    'keluar' => [], 'ganti_sandi' => [], 'data' => [], 'tempo' => [],
    'riwayat' => ['lihat_kendaraan'],
    'laporan' => ['lihat_laporan'],
    'simpan' => ['ubah_kendaraan'], 'impor' => ['ubah_kendaraan'], 'aktif' => ['ubah_kendaraan'], 'hapus' => ['hapus_kendaraan'],
    'antrean' => ['cek'], 'hasil' => ['cek'],
    'tangani' => ['tangani'], 'tangani_hapus' => ['tangani', 'hapus_tangani'],
    'setelan' => ['atur_jadwal'],
    'aplikasi' => ['atur_aplikasi'], 'aplikasi_simpan' => ['atur_aplikasi'], 'email_coba' => ['atur_aplikasi'],
    'contoh_isi' => ['atur_aplikasi'], 'contoh_hapus' => ['atur_aplikasi'],
    'pengguna' => ['kelola_pengguna'], 'pengguna_tambah' => ['kelola_pengguna'], 'pengguna_aktif' => ['kelola_pengguna'],
    'pengguna_sandi' => ['kelola_pengguna'], 'pengguna_peran' => ['kelola_pengguna'],
    'peran' => ['kelola_peran'], 'peran_simpan' => ['kelola_peran'], 'peran_hapus' => ['kelola_peran'],
];

// Aksi untuk pengguna yang sudah masuk
$aksi = [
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
    'data' => fn (array $m, array $saya): array => !bisa($saya, 'lihat_ringkasan', 'lihat_eksekutif', 'lihat_kendaraan')
        ? ['saya' => $saya, 'aplikasi' => identitas(), 'settings' => setelan(), 'ringkasan' => ['sejak' => (object) [], 'baru' => 0, 'selesai' => 0, 'bulan' => []], 'vehicles' => [], 'penanganan' => []]
        : ['saya' => $saya, 'aplikasi' => identitas(), 'settings' => setelan(), 'ringkasan' => ringkasan(),
        // Tanpa hak halaman Kendaraan, nomor rangka, mesin, dan teks hasil tidak ikut dikirim
        'vehicles' => array_map('kendaraanKeluar', q('SELECT ' . (bisa($saya, 'lihat_kendaraan') ? '*' : 'id, plat, kendaraan, pemilik, aktif, status, lastCheck, dibuat') . ' FROM kendaraan')->fetchAll()),
        'penanganan' => q('SELECT id, vid, plat, tahap, tanggal, pic, catatan, dibuat, oleh, oleh_id FROM penanganan ORDER BY dibuat DESC, id DESC')->fetchAll(),
    ],
    'riwayat' => fn (array $m): array => ['history' => array_map(
        fn ($h) => ['at' => (int) $h['at']] + $h,
        q('SELECT at, status, info, oleh FROM riwayat WHERE vid = ? ORDER BY at DESC, id DESC LIMIT 200', [teks($m['id'] ?? '')])->fetchAll())],
    // Nomor rangka, mesin, dan teks hasil tidak ikut, supaya laporan aman dibagikan
    'laporan' => function (array $m): array {
        $jenis = $m['jenis'] ?? null;
        if ($jenis === 'kendaraan') return ['baris' => array_map(fn ($v) => ['plat' => $v['plat'], 'kendaraan' => $v['kendaraan'], 'pemilik' => $v['pemilik'], 'status' => $v['kondisi'],
            'sejak' => $v['sejak'], 'lastCheck' => $v['lastCheck'] === null ? null : (int) $v['lastCheck'], 'pantau' => $v['aktif'] ? 'Ya' : 'Tidak'], kendaraanKondisi())];
        if (!in_array($jenis, ['riwayat', 'penanganan'], true)) throw new Galat('Pilih jenis laporan.');
        [$dari, $sampai] = [tanggal($m['dari'] ?? ''), tanggal($m['sampai'] ?? '')];
        if ($dari > $sampai) throw new Galat('Tanggal awal harus sebelum tanggal akhir.');
        $batas = 20000;
        if ($jenis === 'riwayat') {
            $ms = fn (string $t): int => (new DateTimeImmutable($t, new DateTimeZone('Asia/Jakarta')))->getTimestamp() * 1000;
            $baris = q('SELECT r.at, k.plat, k.kendaraan, k.pemilik, r.status, r.oleh FROM riwayat r JOIN kendaraan k ON k.id = r.vid
                        WHERE r.at >= ? AND r.at < ? ORDER BY r.at DESC, r.id DESC LIMIT ' . ($batas + 1), [$ms($dari), $ms("$sampai +1 day")])->fetchAll();
            $baris = array_map(fn ($r) => ['at' => (int) $r['at']] + $r, $baris);
        } else {
            $baris = q('SELECT p.tanggal, k.plat, k.kendaraan, k.pemilik, p.tahap AS status, p.pic, p.catatan, p.oleh FROM penanganan p JOIN kendaraan k ON k.id = p.vid
                        WHERE p.tanggal BETWEEN ? AND ? ORDER BY p.tanggal DESC, p.id DESC LIMIT ' . ($batas + 1), [$dari, $sampai])->fetchAll();
        }
        return ['baris' => array_slice($baris, 0, $batas), 'terpotong' => count($baris) > $batas];
    },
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
        if (!bisa($saya, 'hapus_tangani') && (int) $p['oleh_id'] !== (int) $saya['id']) throw new Galat('Anda hanya bisa menghapus catatan yang Anda buat sendiri.');
        q('DELETE FROM penanganan WHERE id = ?', [$p['id']]);
        return ['ok' => true];
    },
    // Tiga aksi berikut dipakai ekstensi
    'tempo' => fn (array $m, array $saya): array => ['settings' => setelan(),
        'n' => !bisa($saya, 'cek') ? 0 : (int) q('SELECT COUNT(*) FROM kendaraan WHERE ' . SQL_TEMPO, [batasTempo()])->fetchColumn()],
    'antrean' => function (array $m): array {
        $ids = daftarId($m, 1000);
        $semua = $ids
            ? q('SELECT id, plat, rangka, mesin FROM kendaraan WHERE ' . BUKAN_CONTOH . ' AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ') ORDER BY plat', $ids)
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
    // Pengaturan
    'setelan' => function (array $m): array {
        $s = (array) ($m['settings'] ?? []);
        $angka = fn ($k, $maks) => min($maks, max(1, (int) round((float) ($s[$k] ?? 1))));
        foreach (['ingatMenit' => $angka('ingatMenit', 10080), 'ulangMenit' => $angka('ulangMenit', 525600), 'notifikasi' => empty($s['notifikasi']) ? 0 : 1] as $k => $n) {
            q('REPLACE INTO setelan (kunci, nilai) VALUES (?, ?)', [$k, (string) $n]);
        }
        return ['ok' => true];
    },
    'aplikasi' => function (): array {
        $a = aplikasi();
        // Cron berjalan tiap 10 menit; lebih dari 30 menit berarti pengirimnya berhenti
        return array_filter($a, fn ($k) => !str_starts_with($k, 'surat'), ARRAY_FILTER_USE_KEY)
            + ['pengirimJalan' => $a['suratJalan'] > time() - 1800, 'gagalKirim' => $a['suratGalat'] > 0, 'contoh' => adaContoh()];
    },
    'aplikasi_simpan' => function (array $m): array {
        $a = (array) ($m['aplikasi'] ?? []);
        $nama = teks($a['nama'] ?? '', 40);
        if ($nama === '') throw new Galat('Isi nama aplikasi.');
        $penerima = daftarPenerima($a['emailPenerima'] ?? '');
        if (!empty($a['emailAktif']) && !$penerima) throw new Galat('Isi minimal satu alamat email penerima.');
        $ringkas = $a['emailRingkas'] ?? null;
        if (!in_array($ringkas, ['tidak', 'harian', 'mingguan'], true)) throw new Galat('Pilih jadwal email ringkasan.');
        $baru = ['nama' => $nama, 'instansi' => teks($a['instansi'] ?? '', 100), 'emailAktif' => !empty($a['emailAktif']), 'emailPenerima' => implode(', ', $penerima),
            'emailTilang' => !empty($a['emailTilang']), 'emailTangani' => !empty($a['emailTangani']), 'emailRingkas' => $ringkas, 'emailJam' => max(0, min(23, (int) ($a['emailJam'] ?? 7)))];
        $lama = aplikasi();
        if ($baru['emailAktif'] && !$lama['emailAktif']) {
            // Baru dinyalakan: mulai dari kejadian sesudah ini
            $baru['suratRiwayat'] = (int) q('SELECT COALESCE(MAX(id), 0) FROM riwayat')->fetchColumn();
            $baru['suratTangani'] = (int) q('SELECT COALESCE(MAX(id), 0) FROM penanganan')->fetchColumn();
        }
        // Jam yang sudah lewat hari ini berlaku mulai besok, bukan langsung terkirim
        $ubah = $baru['emailAktif'] !== $lama['emailAktif'] || $baru['emailJam'] !== $lama['emailJam'] || $ringkas !== $lama['emailRingkas'];
        if ($ubah && (int) wib()->format('G') >= $baru['emailJam']) $baru['suratRingkas'] = wib()->format('Y-m-d');
        dalamTransaksi(fn () => simpanSetelan($baru));
        return ['ok' => true];
    },
    'email_coba' => function (array $m, array $saya): array {
        if (aplikasi()['emailPenerima'] === '') throw new Galat('Isi dan simpan alamat email penerima dulu.');
        if (!kirimSurat('Email percobaan', "Ini email percobaan yang dikirim oleh $saya[nama] pada " . tanggalId(wib()) . ' pukul ' . wib()->format('H.i') . " WIB.\nBila Anda menerimanya, notifikasi email sudah bisa dipakai.")) {
            throw new Galat('Server email hosting menolak kiriman. Coba lagi beberapa menit lagi.');
        }
        return ['ok' => true];
    },
    'contoh_isi' => function (array $m, array $saya): array {
        if ($saya['peran'] !== 'admin') throw new Galat('Hanya Admin yang bisa mengatur data contoh.');
        if (adaContoh()) throw new Galat('Data contoh sudah ada.');
        dalamTransaksi(fn () => isiContoh());
        return ['ok' => true];
    },
    'contoh_hapus' => function (array $m, array $saya): array {
        if ($saya['peran'] !== 'admin') throw new Galat('Hanya Admin yang bisa mengatur data contoh.');
        dalamTransaksi(fn () => hapusContoh());
        return ['ok' => true];
    },
    'pengguna' => fn (array $m, array $saya): array => ['peran' => daftarPeran($saya), 'pengguna' => array_map(
        fn ($p) => ['id' => (int) $p['id'], 'aktif' => (bool) $p['aktif']] + $p,
        q('SELECT id, akun, nama, peran, aktif FROM pengguna ORDER BY nama')->fetchAll())],
    'pengguna_tambah' => function (array $m, array $saya): array {
        $r = cariPeran($m['peran'] ?? '');
        wajibSetara($saya, $r);
        tambahPengguna($m, $r['kode']);
        return ['ok' => true];
    },
    'pengguna_aktif' => function (array $m, array $saya): array {
        $p = penggunaLain($m, $saya, 'Anda tidak bisa menonaktifkan akun sendiri.');
        q('UPDATE pengguna SET aktif = ? WHERE id = ?', [empty($m['aktif']) ? 0 : 1, $p['id']]);
        q('DELETE FROM sesi WHERE pengguna_id = ?', [$p['id']]);
        return ['ok' => true];
    },
    'pengguna_sandi' => function (array $m, array $saya): array {
        $p = penggunaLain($m, $saya, 'Ubah kata sandi sendiri lewat menu Akun.');
        q('UPDATE pengguna SET sandi = ? WHERE id = ?', [periksaSandi($m['sandi'] ?? ''), $p['id']]);
        q('DELETE FROM sesi WHERE pengguna_id = ?', [$p['id']]);
        return ['ok' => true];
    },
    'pengguna_peran' => function (array $m, array $saya): array {
        $p = penggunaLain($m, $saya, 'Anda tidak bisa mengubah peran sendiri.');
        $r = cariPeran($m['peran'] ?? '');
        wajibSetara($saya, $r);
        q('UPDATE pengguna SET peran = ? WHERE id = ?', [$r['kode'], $p['id']]);
        return ['ok' => true];
    },
    'peran' => fn (array $m, array $saya): array => ['peran' => daftarPeran($saya),
        'izin' => array_map(fn ($k) => ['kode' => $k, 'grup' => IZIN[$k][0], 'nama' => IZIN[$k][1], 'boleh' => bisa($saya, $k)], array_keys(IZIN))],
    'peran_simpan' => fn (array $m, array $saya): array => dalamTransaksi(function () use ($m, $saya) {
        $lama = isset($m['kode']) ? cariPeran($m['kode']) : null;
        if (($lama['kode'] ?? '') === 'admin') throw new Galat('Peran Admin selalu punya semua hak akses.');
        if ($lama) wajibSetara($saya, $lama);
        $nama = teks($m['nama'] ?? '', 60);
        if ($nama === '') throw new Galat('Isi nama peran.');
        $kembar = q('SELECT kode FROM peran WHERE nama = ?', [$nama])->fetch();
        if ($kembar && $kembar['kode'] !== ($lama['kode'] ?? null)) throw new Galat("Peran $nama sudah ada.");
        $izin = array_intersect(array_keys(IZIN), array_filter((array) ($m['izin'] ?? []), 'is_string'));
        // Fitur kendaraan tidak bisa dipakai tanpa halamannya
        if (array_intersect($izin, ['ubah_kendaraan', 'hapus_kendaraan', 'cek']) || (array_intersect($izin, ['tangani', 'hapus_tangani']) && !in_array('lihat_ringkasan', $izin, true))) $izin[] = 'lihat_kendaraan';
        // Pengatur email bisa mengirim isi ringkasan ke alamat mana pun, jadi ia memang harus boleh melihatnya
        if (in_array('atur_aplikasi', $izin, true)) $izin[] = 'lihat_ringkasan';
        $izin = array_values(array_unique($izin));
        $kode = $lama['kode'] ?? 'p' . bin2hex(random_bytes(4));
        wajibSetara($saya, ['kode' => $kode, 'nama' => $nama, 'izin' => $izin]);
        q('REPLACE INTO peran (kode, nama, izin) VALUES (?,?,?)', [$kode, $nama, json_encode($izin)]);
        return ['ok' => true];
    }),
    'peran_hapus' => fn (array $m, array $saya): array => dalamTransaksi(function () use ($m, $saya) {
        $p = cariPeran($m['kode'] ?? '');
        if ($p['kode'] === 'admin') throw new Galat('Peran Admin tidak bisa dihapus.');
        wajibSetara($saya, $p);
        if (q('SELECT 1 FROM pengguna WHERE peran = ? LIMIT 1', [$p['kode']])->fetch()) throw new Galat("Peran $p[nama] masih dipakai. Pindahkan penggunanya ke peran lain dulu.");
        q('DELETE FROM peran WHERE kode = ?', [$p['kode']]);
        return ['ok' => true];
    }),
];

function jalankan(array $m): array {
    global $umum, $aksi;
    $t = is_string($m['t'] ?? null) ? $m['t'] : '';
    if (isset($umum[$t])) return $umum[$t]($m);
    $saya = saya();
    if (!$saya) { http_response_code(401); return ['error' => 'Anda belum masuk.', 'masuk' => true]; }
    if (!isset($aksi[$t], HAK_AKSI[$t])) return ['error' => 'Perintah tidak dikenal.'];
    if (HAK_AKSI[$t] && !bisa($saya, ...HAK_AKSI[$t])) return ['error' => 'Peran Anda tidak punya hak untuk melakukan ini. Hubungi admin.'];
    return $aksi[$t]($m, $saya);
}
