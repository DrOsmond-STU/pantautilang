<?php
// Data contoh untuk mencoba semua menu. Ditandai lewat id kendaraan berawalan "contoh" (id asli selalu heksadesimal),
// sandi pengguna "!contoh" (bukan hash, jadi tidak pernah bisa dipakai masuk), dan kode peran berawalan "contoh".
// Kecuali empat akun demo di bawah, yang bisa dibuka lewat bukaDemo() supaya klien bisa mencoba.
// Data contoh tidak pernah masuk antrean cek ke ETLE dan tidak ikut dikirim lewat email.
declare(strict_types=1);

const BUKAN_CONTOH = "id NOT LIKE 'contoh%'";
const PERAN_CONTOH = [
    'contoh1' => ['Petugas lapangan (contoh)', ['lihat_kendaraan', 'cek', 'tangani']],
    'contoh2' => ['Pimpinan (contoh)', ['lihat_ringkasan', 'lihat_eksekutif', 'lihat_laporan']],
];
// Akun demo dan perannya. Tidak ada Admin, supaya klien tidak bisa mengubah akun atau pengaturan.
const AKUN_DEMO = ['contoh-bayu' => 'anggota', 'contoh-rina' => 'contoh1', 'contoh-sari' => 'contoh2', 'contoh-dodi' => 'pemantau'];
const PILIH_CONTOH = "(sandi = '!contoh' OR akun IN ('contoh-bayu', 'contoh-rina', 'contoh-sari', 'contoh-dodi'))";

/** Memasang hash bcrypt per akun demo. Mengembalikan jumlah akun yang dibuka. */
function bukaDemo(array $hash): int {
    $n = 0;
    foreach (AKUN_DEMO as $akun => $peran) {
        if (!str_starts_with((string) ($hash[$akun] ?? ''), '$2y$')) continue;
        $n += (int) (bool) q('SELECT 1 FROM pengguna WHERE akun = ?', [$akun])->fetch();
        q('UPDATE pengguna SET sandi = ?, peran = ?, aktif = 1 WHERE akun = ?', [$hash[$akun], $peran, $akun]);
    }
    return $n;
}

function adaContoh(): bool {
    return (bool) q("SELECT 1 FROM kendaraan WHERE id LIKE 'contoh%' UNION SELECT 1 FROM pengguna WHERE " . PILIH_CONTOH . ' LIMIT 1')->fetch();
}

function isiContoh(): void {
    $kini = mdetik();
    $jam = 3600000;
    $hari = 24 * $jam;
    foreach (PERAN_CONTOH as $kode => [$nama, $izin]) q('INSERT IGNORE INTO peran (kode, nama, izin) VALUES (?,?,?)', [$kode, $nama, json_encode($izin)]);
    foreach ([['rina', 'Rina (contoh)', 'contoh1', 1], ['bayu', 'Bayu (contoh)', 'contoh1', 1], ['sari', 'Sari (contoh)', 'contoh2', 1], ['dodi', 'Dodi (contoh)', 'pemantau', 0]] as [$akun, $nama, $peran, $aktif]) {
        q("INSERT IGNORE INTO pengguna (akun, nama, sandi, peran, aktif, dibuat) VALUES (?,?,'!contoh',?,?,?)", ["contoh-$akun", $nama, $peran, $aktif, $kini]);
    }
    $unit = ['Toyota Avanza 2021', 'Daihatsu Gran Max 2019', 'Mitsubishi L300 2020', 'Honda Brio 2022', 'Isuzu Elf 2018', 'Suzuki Carry 2021', 'Toyota Innova 2023'];
    $pemegang = ['Divisi Operasional', 'Divisi Penjualan', 'Divisi Logistik', 'Kantor Pusat', 'Cabang Bekasi'];
    $petugas = ['Rina (contoh)', 'Bayu (contoh)'];
    $catat = fn (string $id, string $plat, int $i, string $tahap, int $at) => q('INSERT INTO penanganan (vid, plat, tahap, tanggal, pic, catatan, dibuat, oleh, oleh_id) VALUES (?,?,?,?,?,?,?,?,0)',
        [$id, $plat, $tahap, wib($at)->format('Y-m-d'), $petugas[$i % 2], ['konfirmasi' => 'Sudah dicek ke pemegang kendaraan', 'bayar' => 'Bukti bayar contoh ' . (100 + $i), 'selesai' => 'Bukan pelanggaran kendaraan ini'][$tahap], $at, $petugas[$i % 2]]);
    for ($i = 0; $i < 30; $i++) {
        $id = sprintf('contoh%026d', $i);
        // "XX" bukan kode wilayah Indonesia, jadi tidak mungkin sama dengan nomor polisi orang lain
        $plat = 'XX ' . (1001 + $i) . ' DMY';
        // 0-3 ada tilang, 4-6 dikonfirmasi, 7-10 diselesaikan, 11-12 data tidak cocok, 13-14 belum dicek, sisanya aman
        $akhir = $i <= 10 ? 'tilang' : ($i <= 12 ? 'beda' : ($i <= 14 ? 'belum' : 'aman'));
        $cek = $i % 5 === 0 ? $kini - 3 * $hari - $i * $jam : $kini - (2 + $i % 9) * $jam;
        q('INSERT INTO kendaraan (id, plat, rangka, mesin, kendaraan, pemilik, catatan, aktif, status, lastCheck, info, dibuat) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
            [$id, $plat, sprintf('CONTOHRANGKA%05d', $i), sprintf('CONTOHMESIN%05d', $i), $unit[$i % 7], $pemegang[$i % 5], 'Data contoh', $i < 28 ? 1 : 0, $akhir, $akhir === 'belum' ? null : $cek, $akhir === 'belum' ? '' : 'Data contoh, bukan hasil dari ETLE', $kini - 170 * $hari]);
        if ($akhir === 'belum') continue;
        $tilangLama = null;
        for ($b = 5; $b >= 0; $b--) {
            if ($b && $i % 6 < $b) continue; // makin lama makin sedikit yang dicek, supaya grafik bulanan bervariasi
            $at = $b ? $kini - $b * 30 * $hari - $i * $jam : $cek;
            $status = !$b ? $akhir : ($i <= 6 && $b <= 1 || $i >= 7 && $i <= 10 && $b <= 2 || $i >= 15 && $i <= 18 && ($b === 2 || $b === 3) ? 'tilang' : 'aman');
            if ($b && $status === 'tilang') $tilangLama = $at;
            q('INSERT INTO riwayat (vid, plat, at, status, info, oleh) VALUES (?,?,?,?,?,?)', [$id, $plat, $at, $status, 'Data contoh', $petugas[($i + $b) % 2]]);
        }
        if ($i >= 4 && $i <= 10) $catat($id, $plat, $i, 'konfirmasi', $cek + $jam / 2);
        if ($i >= 7 && $i <= 10) $catat($id, $plat, $i, $i % 3 ? 'bayar' : 'selesai', $cek + $jam);
        if ($akhir === 'aman' && $tilangLama) { $catat($id, $plat, $i, 'konfirmasi', $tilangLama + 2 * $hari); $catat($id, $plat, $i, 'bayar', $tilangLama + 5 * $hari); }
    }
}

function hapusContoh(): void {
    foreach (['riwayat', 'penanganan'] as $t) q("DELETE FROM $t WHERE vid LIKE 'contoh%'");
    q("DELETE FROM kendaraan WHERE id LIKE 'contoh%'");
    q('DELETE FROM sesi WHERE pengguna_id IN (SELECT id FROM pengguna WHERE ' . PILIH_CONTOH . ')');
    q('DELETE FROM pengguna WHERE ' . PILIH_CONTOH);
    // Peran contoh yang terlanjur dipakai pengguna asli tidak dihapus
    q("DELETE FROM peran WHERE kode IN ('contoh1', 'contoh2') AND kode NOT IN (SELECT peran FROM pengguna)");
}
