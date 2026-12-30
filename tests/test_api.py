"""Uji server: masuk, izin, dan aturan bisnis. Pakai: python tests/test_api.py"""
import io, time, urllib.request, zipfile
from alat import TOKEN, Klien, Server, cocok
from versi import basi

cocok(basi(), [])  # bila gagal: jalankan python tests/versi.py

V = dict(plat='b1234abc', rangka='MHKA1BA1JKK012345', mesin='1NRF-0123-45', kendaraan='Avanza', pemilik='Andi', catatan='')

with Server() as s:
    a = Klien(s.url)
    # Belum masuk
    cocok(a('identitas'), {'nama': 'Pantau Tilang', 'instansi': ''})
    cocok(a('data')['masuk'], True); cocok(a.kode, 401)
    assert 'tidak berlaku' in a('buat_admin', token='salah', akun='admin', sandi='rahasia-1234')['error']
    assert 'tidak berlaku' in a('buat_admin', token=['x'], akun='admin', sandi='rahasia-1234')['error']
    cocok(a('buat_admin', token=TOKEN, akun='admin', sandi='pendek')['error'], 'Kata sandi minimal 10 karakter.')
    cocok(a('buat_admin', token=TOKEN, akun='Admin', nama='Admin Uji', sandi='rahasia-1234'), {'ok': True})
    assert 'HttpOnly' in a.atribut and 'SameSite=Lax' in a.atribut
    assert 'sudah dibuat' in Klien(s.url)('buat_admin', token=TOKEN, akun='x2x', sandi='rahasia-1234')['error']
    cocok(a('data', _header=False)['error'], 'Permintaan tidak dikenal.')  # permintaan lintas situs

    # Kendaraan
    cocok(a('simpan', v=V), {'ok': True})
    cocok(a('simpan', v={**V, 'plat': 'B 1234 ABC'})['error'], 'B 1234 ABC sudah ada di database.')
    assert 'tidak dikenali' in a('simpan', v={**V, 'plat': 'ngawur'})['error']
    assert 'rangka minimal 5' in a('simpan', v={**V, 'plat': 'B 2 A', 'rangka': '123'})['error']
    v = a('data')['vehicles'][0]
    cocok((v['plat'], v['mesin'], v['status'], v['lastCheck'], v['aktif']), ('B 1234 ABC', '1NRF012345', 'belum', None, True))
    cocok(a('impor', rows=[{'plat': 'B1234ABC', 'rangka': V['rangka'], 'mesin': V['mesin'], 'pemilik': 'Budi'}, {'plat': 'x'},
                           {'plat': 'B 7 Z', 'rangka': '00123', 'mesin': '99999'}]), {'ok': True, 'baru': 1, 'ubah': 1})
    d = {x['plat']: x for x in a('data')['vehicles']}
    cocok((d['B 1234 ABC']['kendaraan'], d['B 1234 ABC']['pemilik'], d['B 7 Z']['rangka']), ('Avanza', 'Budi', '00123'))

    # Antrean dan hasil
    cocok(a('tempo')['n'], 2)
    q = a('antrean')['queue']
    cocok(sorted(q[0]), ['id', 'mesin', 'plat', 'rangka'])
    cocok({x['plat']: (x['rangka'], x['mesin']) for x in q}, {'B 1234 ABC': ('12345', '12345'), 'B 7 Z': ('00123', '99999')})
    x = next(i for i in q if i['plat'] == 'B 1234 ABC'); z = next(i for i in q if i['plat'] == 'B 7 Z')
    assert 'diubah saat' in a('hasil', **{**x, 'mesin': '00000'}, status='aman')['error']
    cocok(a('hasil', **x, status='ngawur')['error'], 'Status tidak dikenal.')
    cocok(a('hasil', **x, status='tilang', info='Pasal 287 <b>'), {'ok': True})
    cocok(a('hasil', **z, status='beda', info=''), {'ok': True})
    cocok(a('tempo')['n'], 0)
    h = a('riwayat', id=x['id'])['history']
    cocok([(i['status'], i['info'], i['oleh']) for i in h], [('tilang', 'Pasal 287 <b>', 'Admin Uji')])
    s.sql('UPDATE kendaraan SET lastCheck = lastCheck - 90000000')
    cocok([i['plat'] for i in a('antrean')['queue']], ['B 1234 ABC'])  # "beda" tidak ikut
    # Ringkasan: "beda" di tengah tidak memutus rentetan tilang; hanya status yang berubah yang dihitung
    r = a('data')['ringkasan']
    cocok((r['baru'], r['selesai'], list(r['sejak'])), (1, 0, [x['id']]))
    cocok((len(r['bulan']), r['bulan'][-1]['dicek'], r['bulan'][-1]['tilang']), (6, 2, 1))
    awal = r['sejak'][x['id']] - 40 * 86400000
    s.sql(f"INSERT INTO riwayat (vid, plat, at, status, info, oleh) VALUES ('{x['id']}','B',{awal - 1},'aman','','U'),('{x['id']}','B',{awal},'tilang','','U'),"
          f"('{x['id']}','B',{awal + 1},'beda','','U'),('{z['id']}','B',{awal},'tilang','','U'),('{z['id']}','B',{r['sejak'][x['id']]},'aman','','U')")
    r = a('data')['ringkasan']
    cocok((r['baru'], r['selesai'], r['sejak'][x['id']]), (0, 1, awal))

    # Tindak lanjut tilang; tabelnya dibuat sendiri pada database versi lama
    s.sql("DROP TABLE penanganan; DROP TABLE peran; DELETE FROM setelan WHERE kunci = 'versi_skema'")
    cocok(a('data')['penanganan'], [])
    bayar = dict(id=x['id'], tahap='bayar', tanggal='2026-01-31', pic=' Dewi ', catatan='Bukti 1')
    cocok(a('tangani', **{**bayar, 'tahap': 'x'})['error'], 'Pilih tindakan yang dilakukan.')
    cocok(a('tangani', **{**bayar, 'pic': ' '})['error'], 'Isi nama PIC yang melakukan.')
    for t in ('', '2026-02-30', '31-01-2026', ['x']): cocok(a('tangani', **{**bayar, 'tanggal': t})['error'], 'Isi tanggal dengan benar.')
    assert 'lewat dari hari ini' in a('tangani', **{**bayar, 'tanggal': '2099-01-01'})['error']
    assert 'dihapus' in a('tangani', **{**bayar, 'id': 'tidak-ada'})['error']
    cocok(a('tangani', **bayar), {'ok': True})
    p = a('data')['penanganan'][0]
    cocok((p['vid'], p['plat'], p['tahap'], p['tanggal'], p['pic'], p['catatan'], p['oleh']), (x['id'], 'B 1234 ABC', 'bayar', '2026-01-31', 'Dewi', 'Bukti 1', 'Admin Uji'))
    cocok(next(i for i in a('data')['vehicles'] if i['id'] == x['id'])['status'], 'tilang')  # status tidak ikut berubah

    a('aktif', id=x['id'], aktif=False); cocok(a('tempo')['n'], 0); a('aktif', id=x['id'], aktif=True)
    # Keterangan saja tidak mengubah status; nomor mesin mengembalikan ke "belum"
    a('simpan', v={**d['B 1234 ABC'], 'catatan': 'baru'})
    cocok(next(i for i in a('data')['vehicles'] if i['id'] == x['id'])['status'], 'tilang')
    a('simpan', v={**d['B 1234 ABC'], 'mesin': 'ABCDE'})
    n = next(i for i in a('data')['vehicles'] if i['id'] == x['id']); cocok((n['status'], n['lastCheck'], n['info']), ('belum', None, ''))
    a('setelan', settings={'ingatMenit': 0, 'ulangMenit': 99999999, 'notifikasi': False})
    cocok(a('data')['settings'], {'ingatMenit': 1, 'ulangMenit': 525600, 'notifikasi': False})

    # Izin anggota
    cocok(a('pengguna_tambah', nama='Citra', akun='citra', sandi='sandi-citra-1', peran='anggota'), {'ok': True})
    b = Klien(s.url)
    cocok(b('masuk', akun='CITRA', sandi='sandi-citra-1'), {'ok': True})
    cocok(len(b('data')['vehicles']), 2)
    assert 'buat sendiri' in b('tangani_hapus', id=p['id'])['error']
    cocok(b('tangani', **{**bayar, 'tahap': 'konfirmasi'}), {'ok': True})
    cocok(b('tangani_hapus', id=b('data')['penanganan'][0]['id']), {'ok': True}); cocok(len(a('data')['penanganan']), 1)
    for t in ('setelan', 'aplikasi', 'aplikasi_simpan', 'email_coba', 'pengguna', 'pengguna_tambah', 'pengguna_aktif', 'pengguna_sandi', 'pengguna_peran', 'peran', 'peran_simpan', 'peran_hapus'):
        assert 'tidak punya hak' in b(t)['error']
    ada = {p['akun']: p for p in a('pengguna')['pengguna']}
    assert 'sandi' not in ada['citra']
    assert 'sendiri' in a('pengguna_aktif', id=ada['admin']['id'], aktif=False)['error']
    # Peran: hak dibaca ulang tiap permintaan, dan tidak ada yang bisa menaikkan haknya sendiri
    pr = {p['kode']: p for p in a('peran')['peran']}
    cocok((sorted(pr), len(pr['admin']['izin']), pr['anggota']['pengguna']), (['admin', 'anggota', 'pemantau'], 13, 1))
    idc = ada['citra']['id']
    cocok(a('pengguna_peran', id=idc, peran='pemantau'), {'ok': True})
    d2 = b('data'); cocok((d2['saya']['peranNama'], d2['saya']['izin'], len(d2['vehicles'])), ('Pemantau', ['lihat_ringkasan', 'lihat_eksekutif', 'lihat_kendaraan', 'lihat_laporan'], 2))
    for t in ('simpan', 'impor', 'hapus', 'aktif', 'antrean', 'hasil', 'tangani', 'tangani_hapus'): assert 'tidak punya hak' in b(t)['error'], t
    cocok(b('tempo')['n'], 0); assert 'history' in b('riwayat', id=x['id'])
    # Dari versi 3: hak Ringkasan eksekutif mengikuti hak Dashboard, sekali saja
    s.sql("UPDATE peran SET izin = '[\"lihat_ringkasan\"]' WHERE kode = 'pemantau'; UPDATE peran SET izin = '[\"lihat_kendaraan\"]' WHERE kode = 'anggota'; UPDATE setelan SET nilai = '3' WHERE kunci = 'versi_skema'")
    cocok(b('data')['saya']['izin'], ['lihat_ringkasan', 'lihat_eksekutif'])
    cocok(next(p for p in a('peran')['peran'] if p['kode'] == 'anggota')['izin'], ['lihat_kendaraan'])
    a('peran_simpan', kode='pemantau', nama='Pemantau', izin=['lihat_ringkasan']); cocok(b('data')['saya']['izin'], ['lihat_ringkasan'])
    a('peran_simpan', kode='anggota', nama='Anggota', izin=pr['anggota']['izin'])
    cocok(a('peran_simpan', nama='Ringkas', izin=['lihat_ringkasan', 'ngawur']), {'ok': True})
    ringkas = next(p for p in a('peran')['peran'] if p['nama'] == 'Ringkas'); cocok(ringkas['izin'], ['lihat_ringkasan'])
    a('pengguna_peran', id=idc, peran=ringkas['kode'])
    assert 'rangka' not in b('data')['vehicles'][0] and 'info' not in b('data')['vehicles'][0]; assert 'tidak punya hak' in b('riwayat', id=x['id'])['error']
    cocok(a('peran_simpan', kode=ringkas['kode'], nama='Kosong', izin=[]), {'ok': True}); cocok(b('data')['vehicles'], [])
    a('peran_simpan', kode=ringkas['kode'], nama='Kepala', izin=['cek', 'kelola_pengguna', 'kelola_peran'])
    cocok(b('data')['saya']['izin'], ['lihat_kendaraan', 'kelola_pengguna', 'kelola_peran', 'cek'])  # halaman Kendaraan ikut dibuka
    for hasil in (b('pengguna_tambah', nama='X', akun='xxx', sandi='sandi-xxx-12', peran='admin'), b('pengguna_sandi', id=ada['admin']['id'], sandi='sandi-xxx-12'),
                  b('pengguna_aktif', id=ada['admin']['id'], aktif=False), b('pengguna_peran', id=ada['admin']['id'], peran=ringkas['kode']),
                  b('peran_simpan', kode=ringkas['kode'], nama='Kepala', izin=['cek', 'atur_jadwal']), b('peran_simpan', nama='Baru', izin=['hapus_kendaraan']),
                  b('peran_simpan', kode='anggota', nama='Anggota', izin=[]), b('peran_hapus', kode='anggota')):
        assert 'melebihi hak Anda' in hasil['error'], hasil
    assert 'peran sendiri' in b('pengguna_peran', id=idc, peran='anggota')['error']
    assert 'selalu punya' in a('peran_simpan', kode='admin', nama='Admin', izin=[])['error']; assert 'tidak bisa dihapus' in a('peran_hapus', kode='admin')['error']
    assert 'masih dipakai' in a('peran_hapus', kode=ringkas['kode'])['error']; assert 'sudah ada' in a('peran_simpan', nama='anggota', izin=[])['error']
    cocok(a('pengguna_tambah', nama='X', akun='xxx', sandi='sandi-xxx-12', peran='tidak-ada')['error'], 'Peran tidak ditemukan.')
    a('pengguna_peran', id=idc, peran='anggota'); cocok(a('peran_hapus', kode=ringkas['kode']), {'ok': True})
    b2 = Klien(s.url); b2('masuk', akun='citra', sandi='sandi-citra-1')
    cocok(b('ganti_sandi', lama='salah', baru='sandi-citra-2')['error'], 'Kata sandi lama salah.')
    cocok(b('ganti_sandi', lama='sandi-citra-1', baru='sandi-citra-2'), {'ok': True})
    assert 'vehicles' in b('data') and b2('data')['masuk']  # perangkat lain keluar
    a('pengguna_aktif', id=ada['citra']['id'], aktif=False)
    cocok(b('data')['masuk'], True); cocok(b.kode, 401)
    cocok(b('masuk', akun='citra', sandi='sandi-citra-2')['error'], 'Akun atau kata sandi salah.')

    # Laporan: periode menurut WIB, dan haknya terpisah
    lap = lambda k=a, **u: k('laporan', **{**dict(jenis='riwayat', dari='2026-01-01', sampai='2026-01-31'), **u})
    s.sql(f"INSERT INTO riwayat (vid, plat, at, status, info, oleh) VALUES ('{x['id']}','L',1767200399999,'aman','rahasia','U1'),('{x['id']}','L',1767200400000,'tilang','rahasia','U2'),"
          f"('{x['id']}','L',1769878799999,'aman','rahasia','U3'),('{x['id']}','L',1769878800000,'aman','rahasia','U4')")
    r = lap(); cocok(([i['oleh'] for i in r['baris']], r['terpotong']), (['U3', 'U2'], False)); cocok(r['baris'][1], {'at': 1767200400000, 'plat': 'B 1234 ABC', 'kendaraan': 'Avanza', 'pemilik': 'Budi', 'status': 'tilang', 'oleh': 'U2'})
    cocok([(i['tanggal'], i['status'], i['pic']) for i in lap(jenis='penanganan')['baris']], [('2026-01-31', 'bayar', 'Dewi')]); cocok(lap(jenis='penanganan', sampai='2026-01-30')['baris'], [])
    cocok(sorted(i['plat'] for i in lap(jenis='kendaraan')['baris']), ['B 1234 ABC', 'B 7 Z']); assert 'rangka' not in lap(jenis='kendaraan')['baris'][0]
    assert 'jenis laporan' in lap(jenis=['x'])['error'] and 'sebelum' in lap(dari='2026-02-01')['error'] and 'tanggal' in lap(dari='x')['error']
    s.sql("DELETE FROM riwayat WHERE plat = 'L'")
    # Dari versi 5: yang sudah melihat Dashboard dan Kendaraan mendapat Laporan; yang hanya salah satunya tidak
    a('peran_simpan', nama='Lengkap', izin=['lihat_ringkasan', 'lihat_kendaraan']); a('peran_simpan', nama='Sebagian', izin=['lihat_kendaraan'])
    s.sql("UPDATE setelan SET nilai = '5' WHERE kunci = 'versi_skema'"); pr = {p['nama']: p['izin'] for p in a('peran')['peran']}
    cocok(('lihat_laporan' in pr['Lengkap'], 'lihat_eksekutif' in pr['Lengkap'], 'lihat_laporan' in pr['Sebagian']), (True, False, False))
    a('pengguna_tambah', nama='Lap', akun='lap', sandi='sandi-lap-12', peran=next(p['kode'] for p in a('peran')['peran'] if p['nama'] == 'Sebagian')); lp = Klien(s.url); lp('masuk', akun='lap', sandi='sandi-lap-12')
    assert 'tidak punya hak' in lap(lp)['error']

    # Pengaturan aplikasi dan email
    s.sql("ALTER TABLE setelan MODIFY nilai VARCHAR(100) NOT NULL; DELETE FROM setelan WHERE kunci LIKE 'surat%'; UPDATE setelan SET nilai = '4' WHERE kunci = 'versi_skema'")
    p0 = a('aplikasi'); cocok((p0['nama'], p0['emailAktif'], p0['pengirimJalan']), ('Pantau Tilang', False, False)); assert not any(k.startswith('surat') for k in p0)
    cocok(s.putaran(), []); cocok(a('aplikasi')['pengirimJalan'], True)
    apl = dict(nama='Tilang\r\nBcc: x@x.id', instansi='PT Uji Jaya', emailAktif=True, emailPenerima='a@contoh.id; b@contoh.id,\na@contoh.id', emailTilang=True, emailTangani=True, emailRingkas='tidak', emailJam=0)
    simpan = lambda **u: a('aplikasi_simpan', aplikasi={**apl, **u})
    cocok(simpan(nama=' ')['error'], 'Isi nama aplikasi.'); assert 'minimal satu' in simpan(emailPenerima='')['error']
    for e in ('salah', 'a@contoh.id\r\nBcc:x', '-f@'): assert 'tidak benar' in simpan(emailPenerima=e)['error'], e
    assert 'Maksimal 20' in simpan(emailPenerima=','.join(f'u{i}@contoh.id' for i in range(21)))['error']; assert 'Pilih jadwal' in simpan(emailRingkas=['x'])['error']
    banyak = ', '.join(f'penerima-panjang-{i}@contoh.id' for i in range(20)); cocok(simpan(emailPenerima=banyak), {'ok': True}); cocok(a('aplikasi')['emailPenerima'], banyak)  # lebih dari 100 huruf
    cocok(simpan(), {'ok': True}); cocok(a('aplikasi')['emailPenerima'], 'a@contoh.id, b@contoh.id')
    cocok(a('data')['aplikasi']['instansi'], 'PT Uji Jaya'); cocok(Klien(s.url)('identitas')['instansi'], 'PT Uji Jaya')
    cocok(a('email_coba'), {'ok': True}); [(m, j, i)] = s.surat()
    cocok((m['To'], m['Bcc'], j), ('a@contoh.id, b@contoh.id', None, '[Tilang Bcc: x@x.id] Email percobaan')); assert 'noreply@' in m['From'] and 'Admin Uji' in i and 'PT Uji Jaya' in i
    simpan(nama='Pantau Tilang')
    cocok(s.putaran(), [])  # kejadian lama tidak dikirim
    a('hasil', **x | {'mesin': 'ABCDE'}, status='tilang'); a('hasil', **x | {'mesin': 'ABCDE'}, status='beda'); a('hasil', **x | {'mesin': 'ABCDE'}, status='tilang'); a('tangani', **bayar)
    (s.tmp / 'tolak').touch(); cocok(s.putaran(), []); cocok(a('aplikasi')['gagalKirim'], True); assert 'menolak' in a('email_coba')['error']; (s.tmp / 'tolak').unlink()
    [(m, j, i)] = s.putaran(); assert '1 tindak lanjut tilang dicatat' in j and 'B 1234 ABC (Avanza, Budi): Dibayar 31 Jan 2026, PIC Dewi. Catatan: Bukti 1' in i, i
    cocok((s.putaran(), a('aplikasi')['gagalKirim']), ([], False))
    # Hanya perubahan menjadi tilang yang dikirim, dan hanya jenis yang dipilih
    a('hasil', **z, status='tilang'); [(m, j, i)] = s.putaran(); assert '1 kendaraan baru tercatat ada tilang' in j and 'B 7 Z' in i and 'B 1234' not in i, i
    a('hasil', **z, status='tilang'); cocok(s.putaran(), [])
    simpan(emailTilang=False); a('hasil', **z, status='aman'); a('hasil', **z, status='tilang'); cocok(s.putaran(), []); simpan(); cocok(s.putaran(), [])
    # Ringkasan: jam yang sudah lewat berlaku besok; sekali sehari
    simpan(emailRingkas='harian'); cocok(s.putaran(), [])
    s.sql("UPDATE setelan SET nilai = '2026-01-01' WHERE kunci = 'suratRingkas'")
    [(m, j, i)] = s.putaran(); assert '1 tilang belum selesai' in j and 'Tilang diselesaikan: 1' in i and '- B 7 Z' in i and '- B 1234' not in i, (j, i); cocok(s.putaran(), [])
    simpan(emailAktif=False); a('hasil', **z, status='aman'); a('hasil', **z, status='tilang'); simpan(); cocok(s.putaran(), [])
    a('peran_simpan', nama='Surat', izin=['atur_aplikasi']); cocok(next(p for p in a('peran')['peran'] if p['nama'] == 'Surat')['izin'], ['lihat_ringkasan', 'atur_aplikasi'])

    # Data contoh: mengisi semua menu, tidak pernah ke ETLE atau email, dan terhapus tanpa sisa
    def isi():
        d = a('data'); return sorted(v['plat'] for v in d['vehicles']), len(d['penanganan']), sorted(p['akun'] for p in a('pengguna')['pengguna']), sorted(p['kode'] for p in a('peran')['peran'])
    simpan(emailRingkas='harian'); s.putaran(); awal, antre = isi(), a('antrean')['queue']
    cocok(a('contoh_isi'), {'ok': True}); assert 'sudah ada' in a('contoh_isi')['error']; cocok(a('aplikasi')['contoh'], True)
    d = a('data'); c = [v for v in d['vehicles'] if v['id'].startswith('contoh')]; cocok((len(c), {v['plat'][:3] for v in c}), (30, {'XX '}))
    kond = {}
    for v in lap(jenis='kendaraan')['baris']:
        if v['plat'].startswith('XX'): kond[v['status']] = kond.get(v['status'], 0) + 1
    cocok(kond, {'tilang': 4, 'konfirmasi': 3, 'selesai': 4, 'beda': 2, 'belum': 2, 'aman': 15}); assert all(b['dicek'] for b in d['ringkasan']['bulan'][1:])
    cocok((a('antrean')['queue'], a('tempo')['n'], a('antrean', ids=[v['id'] for v in c])['queue']), (antre, len(antre), []))
    cocok(s.putaran(), []); s.sql("UPDATE setelan SET nilai = '2026-01-01' WHERE kunci = 'suratRingkas'"); [(m, j, i)] = s.putaran(); assert 'XX' not in i and f'database: {len(awal[0])}' in i, i
    for sandi in ('!contoh', ''): assert 'salah' in Klien(s.url)('masuk', akun='contoh-rina', sandi=sandi)['error']
    a('peran_simpan', nama='Atur', izin=['atur_aplikasi']); a('pengguna_peran', id=next(p['id'] for p in a('pengguna')['pengguna'] if p['akun'] == 'lap'), peran=next(p['kode'] for p in a('peran')['peran'] if p['nama'] == 'Atur'))
    assert 'Hanya Admin' in lp('contoh_hapus')['error'] and 'Hanya Admin' in lp('contoh_isi')['error']; a('peran_hapus', kode='x')
    cocok(a('contoh_hapus'), {'ok': True}); akhir = isi(); cocok((akhir[:3], a('aplikasi')['contoh']), (awal[:3], False)); assert not any(k.startswith('contoh') for k in akhir[3])
    # Diisi dari server: sekali saja, tidak menggandakan
    import os, subprocess; from alat import ROOT
    for awalan in ('baru diisi', 'sudah ada'):
        r = subprocess.run(['php', str(ROOT / 'web/src/isi_contoh.php')], env={**os.environ, 'TILANG_CONFIG': str(s.tmp / 'k.php')}, capture_output=True, text=True)
        assert r.returncode == 0 and r.stdout.startswith(awalan + ': kendaraan contoh 30,'), r.stdout + r.stderr
    # Akun demo untuk klien: bisa masuk sesuai perannya, dan ikut terhapus
    hash = subprocess.run(['php', '-r', "echo password_hash('demo-klien-1', PASSWORD_BCRYPT);"], capture_output=True, text=True).stdout
    akun = ['contoh-bayu', 'contoh-rina', 'contoh-sari', 'contoh-dodi']; import json
    (s.tmp / 'demo.json').write_text(json.dumps({**{k: hash for k in akun}, 'admin': hash}))
    r = subprocess.run(['php', str(ROOT / 'web/src/isi_contoh.php'), str(s.tmp / 'demo.json')], env={**os.environ, 'TILANG_CONFIG': str(s.tmp / 'k.php')}, capture_output=True, text=True)
    assert r.returncode == 0 and 'akun demo dibuka 4' in r.stdout, r.stdout + r.stderr
    klien = [Klien(s.url) for _ in akun]
    for k, n in zip(klien, akun): assert 'error' not in k('masuk', akun=n, sandi='demo-klien-1')
    assert 'salah' in Klien(s.url)('masuk', akun='admin', sandi='demo-klien-1')['error']
    cocok(['error' in k(t, jenis='kendaraan') for k in klien for t in ('laporan', 'antrean', 'pengguna', 'aplikasi')],
          [False, False, True, True, True, False, True, True, False, True, True, True, True, True, True, True])  # Pemantau sudah dipersempit di atas
    cocok(a('contoh_hapus'), {'ok': True}); assert 'error' in klien[0]('data') and 'salah' in Klien(s.url)('masuk', akun='contoh-bayu', sandi='demo-klien-1')['error']
    s.sql('DELETE FROM gagal_masuk')

    # Unduh ekstensi hanya setelah masuk
    unduh = lambda c: urllib.request.urlopen(urllib.request.Request(s.url + 'ekstensi.php', headers={'Cookie': c})).read()
    assert b'<title>Masuk' in unduh('')
    isi = zipfile.ZipFile(io.BytesIO(unduh(a.cookie))).namelist()
    for f in ('manifest.json', 'background.js', 'content.js', 'jembatan.js', 'icons/128.png'): assert f'pantau-tilang/{f}' in isi, isi

    cocok(a('hapus', ids=[x['id']]), {'ok': True}); cocok(a('riwayat', id=x['id'])['history'], []); cocok(a('data')['penanganan'], [])
    lama = a.cookie; a('keluar'); a.cookie = lama; cocok(a('data')['masuk'], True)

    # Pembatasan percobaan masuk
    for _ in range(8): cocok(b('masuk', akun='admin', sandi='salah')['error'], 'Akun atau kata sandi salah.')
    assert 'Terlalu banyak' in b('masuk', akun='admin', sandi='rahasia-1234')['error']
print('Semua uji server lolos')
