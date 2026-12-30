"""Uji menyeluruh: aplikasi web, ekstensi, dan tiruan form ETLE. Tidak menghubungi situs asli maupun server asli.
Pakai: python tests/test_e2e.py [--gambar]"""
import re, shutil, sys, tempfile
from pathlib import Path
import openpyxl
from playwright.sync_api import sync_playwright
from alat import TOKEN, Server, cocok

ROOT = Path(__file__).resolve().parent.parent
GAMBAR = '--gambar' in sys.argv
TMP = Path(tempfile.mkdtemp())
EXT = TMP / 'ext'
shutil.copytree(ROOT / 'ekstensi', EXT)
# Panel dibuka hanya di salinan uji supaya bisa dibaca Playwright
isi = EXT / 'content.js'
isi.write_text(isi.read_text(encoding='utf-8').replace("mode: 'closed'", "mode: 'open'"), encoding='utf-8')

wb = openpyxl.Workbook(); w = wb.active
for r in [['Daftar armada'], ['No', 'No. Polisi', 'No. Rangka', 'No. Mesin', 'Merk/Tipe', 'Nama Pemilik'],
          [1, 'b1234abc', 'MHKA1BA1JKK012345', '1NRF-0123-45', 'Avanza', 'Andi'],
          [2, 'B 99 XY', 'MHKV5EA2JLK023456', 54321, 'Xenia', 'Budi'],
          [3, 'B 7 Z', '00123', '99999', 'Brio', 'Citra'],
          [4, 'ngawur', '11111', '22222', '', ''], [5, 'B 5 A', 123, '22222', '', '']]:
    w.append(r)
wb.save(TMP / 'a.xlsx')
(TMP / 'b.csv').write_text('Nopol;Rangka;Mesin\nB 1 CSV;00077;00088\n')

FORM = '''<html><body><h1>Situs tiruan untuk uji</h1>
<form><label for=a>Nomor polisi</label><input id=a><label for=k>Kode referensi</label><input id=k></form>
<form method=post action="/hasil"><label for=p>Nomor polisi</label><input id=p name=p>
<label for=r>5 digit terakhir nomor rangka</label><input id=r name=r>
<label for=m>5 digit terakhir nomor mesin</label><input id=m name=m><button id=cek>Cek Data</button></form></body></html>'''
HASIL = ['Tidak ditemukan pelanggaran untuk kendaraan ini', 'Kode referensi: AB123 Pasal 287', 'Data kendaraan tidak ditemukan']
SARAN = ['Tidak ada tilang', 'Ada tilang', 'Data tidak cocok']
# Kalimat perkiraan, bukan teks asli ETLE
UJI_SARAN = [
    ('Verifikasi tidak valid, coba lagi', None), ('Gagal memuat verifikasi', None),
    ('Tidak terdaftar pelanggaran untuk kendaraan ini', 'aman'), ('Data pelanggaran tidak ditemukan', 'aman'),
    ('Kendaraan Anda tidak memiliki pelanggaran', 'aman'), ('Tidak ditemukan 1 pelanggaran pun', 'aman'),
    ('Ditemukan 1 pelanggaran', 'tilang'), ('Terdapat 12 data pelanggaran', 'tilang'),
    ('Kode Referensi\nAB123\nPasal\n287', 'tilang'), ('Ditemukan 0 pelanggaran', None),
    ('Kendaraan tidak terdaftar', 'beda'), ('Nomor rangka tidak valid', 'beda'),
    ('Data tidak cocok, pelanggaran tidak ditemukan', 'beda'), ('Data tidak tersedia', None),
]
kiriman, galat = [], []

def layani(route):
    if route.request.method == 'POST':
        kiriman.append(route.request.post_data)
        body = f'<html><body><h1>Situs tiruan untuk uji</h1><p>{HASIL[(len(kiriman) - 1) % 3]}</p></body></html>'
    else:
        body = FORM
    route.fulfill(content_type='text/html', body=body)

def foto(page, nama):
    if GAMBAR:
        (ROOT / 'docs/gambar').mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(ROOT / 'docs/gambar' / nama))

with Server() as server, sync_playwright() as p:
    # Salinan uji ekstensi diarahkan ke server uji
    for f in EXT.glob('*.js*'):
        f.write_text(f.read_text(encoding='utf-8').replace('https://tilang.semestateknologiutama.com/', server.url), encoding='utf-8')
    c = p.chromium.launch_persistent_context(str(TMP / 'profil'), channel='chromium', headless=True,
        viewport={'width': 1280, 'height': 720},
        # Koneksi di luar c.route (misalnya prakoneksi browser) diarahkan ke alamat mati, bukan ke situs asli
        proxy={'server': 'http://127.0.0.1:9', 'bypass': '127.0.0.1'},
        args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
    c.route('https://etle-pmj.id/**', layani)
    sw = c.service_workers[0] if c.service_workers else c.wait_for_event('serviceworker')
    a = c.new_page(); a.on('pageerror', lambda e: galat.append(str(e)))
    a.goto(server.url); a.wait_for_url('**/masuk.html')
    a.goto(f'{server.url}masuk.html?1#buat={TOKEN}')
    for k, v in dict(nama='Admin Uji', akun='admin', sandi='rahasia-1234').items(): a.fill(f'[name={k}]', v)
    a.click('button.utama')
    a.wait_for_selector('text=Belum ada kendaraan')
    assert a.is_visible('#grafikStatus') and not a.is_visible('#judulRingkas')
    a.click('#tabEksekutif'); assert a.is_visible('#btnImporRingkas') and a.is_visible('#btnCetak') and not a.is_visible('#grafikStatus'); foto(a, '13-ringkasan-eksekutif.png')
    a.click('#tabRingkasan'); cocok(a.locator('#angka .kartu').count(), 4)
    if GAMBAR: a.screenshot(path=str(TMP.parent / 'kosong.png'))
    assert not a.is_visible('#pasang'), 'ekstensi tidak terdeteksi'

    fungsi = re.search(r'function saran\(teks\) \{.*?\n  \}', isi.read_text(encoding='utf-8'), re.S)[0]
    for teks, harap in UJI_SARAN:
        cocok((teks, a.evaluate(f'(t) => {{ {fungsi}; return saran(t); }}', teks)), (teks, harap))

    for f, teks in (('a.xlsx', '3 kendaraan baru, 0 diperbarui, 2 baris dilewati.'),
                    ('a.xlsx', '0 kendaraan baru, 3 diperbarui, 2 baris dilewati.'),
                    ('b.csv', '1 kendaraan baru, 0 diperbarui, 0 baris dilewati.')):
        a.click('#btnImpor'); a.set_input_files('#berkas', str(TMP / f))
        a.wait_for_selector('#pratinjau p')
        cocok(a.inner_text('#pratinjau p'), teks)
        if teks[0] == '3': foto(a, '3-impor.png')
        
        with a.expect_response(lambda r: '"t":"data"' in (r.request.post_data or '')): a.click('#btnSimpanImpor')
        a.wait_for_timeout(300)
    assert a.is_visible('#hlmRingkasan') and 'belum lengkap' in a.inner_text('#judulRingkas')
    a.click('#tabKendaraan')
    a.wait_for_selector('#isi >> text=…00077')  # nol di depan tidak hilang

    a.click('#btnTambah'); foto(a, '2-form.png')
    for k, v in dict(plat='b1csv', rangka='12345', mesin='12345').items(): a.fill(f'#dlgForm [name={k}]', v)
    a.click('#dlgForm .utama'); a.wait_for_timeout(300)
    cocok(a.inner_text('#dlgForm .galat'), 'B 1 CSV sudah ada di database.')
    a.click('#dlgForm [data-tutup]')

    a.click('#tabJadwal'); a.wait_for_selector('#formJadwal'); a.fill('[name=ingatMenit]', '5'); a.fill('[name=ulang]', '6'); a.select_option('[name=satuan]', '60')
    foto(a, '4-jadwal.png')
    a.click('#formJadwal .utama'); a.wait_for_timeout(400); a.click('#tabKendaraan')
    cocok(sw.evaluate('chrome.alarms.getAll()')[0]['periodInMinutes'], 5)

    with c.expect_page() as info: a.click('#btnMulai')
    s = info.value
    for n in range(4):
        s.wait_for_selector('text=Form sudah terisi')
        if n == 0: foto(s, '5-panel-isi.png')
        s.click('#cek')
        s.wait_for_selector('text=Lihat hasil di halaman')
        cocok(s.locator('.b .saran').all_inner_texts(), [SARAN[n % 3]])
        if n == 1: foto(s, '6-panel-hasil.png')
        if n == 2:  # server gagal: sesi tidak boleh maju dan hasil tidak boleh dianggap tersimpan
            server.boleh = ("'uji.riwayat' doesn't exist",); server.sql('RENAME TABLE riwayat TO r2'); s.click('.b .saran')
            s.wait_for_selector('text=Server sedang bermasalah'); server.sql('RENAME TABLE r2 TO riwayat')
        s.click('.b .saran')
    s.wait_for_selector('text=sudah selesai')
    cocok(sorted(kiriman), sorted(['p=B+1234+ABC&r=12345&m=12345', 'p=B+99+XY&r=23456&m=54321',
                                   'p=B+7+Z&r=00123&m=99999', 'p=B+1+CSV&r=00077&m=00088']))
    a.bring_to_front(); a.wait_for_timeout(400); foto(a, '1-dashboard.png')
    cocok(a.evaluate("(() => { const t = document.querySelector('#hlmKendaraan .tabel'); return t.scrollWidth - t.clientWidth; })()"), 0)
    cocok(a.inner_text('#ringkas'), 'Tidak ada yang perlu dicek sekarang')

    a.click('#tabRingkasan'); assert not a.is_visible('#btnImporRingkas')
    cocok(a.inner_text('#judulRingkas'), '1 dari 4 kendaraan punya tilang yang belum selesai')
    cocok(a.locator('#angka .besar').all_inner_texts(), ['4', '1', '0', '75%'])
    cocok(a.locator('#grafikStatus .nilai').all_inner_texts(), ['1', '0', '0', '2', '1', '0'])
    cocok(a.locator('#grafikBulan .nilai').all_inner_texts()[-1], '4')
    a.hover('#grafikBulan .kolom:last-child'); assert '4 kendaraan dicek, 1 ada tilang' in a.inner_text('#tip')
    # Tindak lanjut: konfirmasi, lalu bayar dengan tanggal dan PIC
    status = lambda: a.locator('#grafikStatus .nilai').all_inner_texts()
    def tangani(tahap, pic, letak='#daftarTilang'):
        a.click(f'{letak} >> text=Tindak lanjut'); cocok(a.input_value('#dlgTangani [name=pic]'), 'Admin Uji')
        a.select_option('[name=tahap]', tahap); a.fill('[name=tanggal]', '2026-01-31'); a.fill('#dlgTangani [name=pic]', pic)
        if tahap == 'bayar': foto(a, '10-tindak-lanjut.png')
        a.click('#dlgTangani .utama'); a.wait_for_selector(f'#daftarPenanganan >> text={pic}')
    tangani('konfirmasi', 'Dewi'); cocok(status(), ['0', '1', '0', '2', '1', '0'])
    assert 'Dikonfirmasi 31 Jan 2026 oleh Dewi' in a.inner_text('#daftarTilang')
    tangani('bayar', 'Eko'); cocok(status(), ['0', '0', '1', '2', '1', '0'])
    cocok(a.inner_text('#judulRingkas'), 'Semua tilang yang tercatat sudah diselesaikan (1 kendaraan)')
    cocok(a.locator('#daftarPenanganan tr').count(), 2); assert '31 Jan 2026' in a.inner_text('#daftarPenanganan tr:first-child')
    with a.expect_download() as u: a.click('#btnEksporPenanganan')
    u.value.save_as(TMP / 'p.xlsx')
    cocok([r[5] for r in openpyxl.load_workbook(TMP / 'p.xlsx').active.iter_rows(values_only=True)], ['PIC', 'Eko', 'Dewi'])
    # Pengecekan setelah pembayaran masih tilang: muncul lagi
    server.sql("UPDATE kendaraan SET lastCheck = UNIX_TIMESTAMP(NOW(3)) * 1000 WHERE status = 'tilang'")
    a.reload(); a.wait_for_selector('#daftarTilang >> text=Masih tercatat setelah: Dibayar 31 Jan 2026 oleh Eko')
    cocok(status(), ['1', '0', '0', '2', '1', '0'])
    a.once('dialog', lambda d: d.accept()); a.click('#daftarPenanganan tr:first-child >> text=Hapus'); a.wait_for_selector('text=Catatan dihapus')
    a.wait_for_function("document.querySelectorAll('#daftarPenanganan tr').length === 1")
    a.click('#daftarTilang >> text=Riwayat'); a.wait_for_selector('#riwayat >> text=Tilang dikonfirmasi'); a.click('#dlgRiwayat menu button:last-child')
    server.sql("DELETE FROM penanganan"); a.reload(); a.wait_for_selector('#ketPenanganan >> text=Belum ada catatan')
    a.click('#grafikStatus .batang:first-child'); cocok(a.locator('#isi tr').count(), 1)
    a.click('#saring button:first-child'); cocok(a.locator('#isi tr').count(), 4)

    z = c.new_page(); z.goto('https://etle-pmj.id/'); z.wait_for_timeout(400)
    cocok(z.input_value('#p'), '')  # tanpa sesi, halaman tidak disentuh

    a.click('tr:has-text("B 99 XY") >> text=Riwayat')
    a.wait_for_selector('#riwayat article'); assert 'oleh Admin Uji' in a.inner_text('#riwayat'); a.click('#dlgRiwayat menu button:last-child')

    server.sql('UPDATE kendaraan SET lastCheck = lastCheck - 7 * 3600000')
    a.reload(); a.wait_for_selector('#isi tr'); sw.evaluate('segarkan()')
    a.wait_for_timeout(500)
    cocok(a.inner_text('#ringkas'), '3 dari 4 kendaraan perlu dicek')  # "data tidak cocok" tidak ikut
    cocok(sw.evaluate('chrome.action.getBadgeText({})'), '3')

    # Ringkasan dengan riwayat beberapa bulan, layar lebar, sempit, dan cetak
    # Data contoh: 36 kendaraan dengan riwayat dan tindak lanjut
    server.sql("INSERT INTO kendaraan (id,plat,rangka,mesin,kendaraan,pemilik,catatan,status,lastCheck,info,dibuat) SELECT MD5(seq),CONCAT('B ',2000+seq,' KTR'),'AAAAA','BBBBB','Contoh unit',CONCAT('Pemegang ',seq),'',IF(seq%7=0,'tilang',IF(seq%11=0,'belum','aman')),IF(seq%11=0 AND seq%7,NULL,UNIX_TIMESTAMP()*1000-seq*1800000),'',0 FROM seq_1_to_36")
    server.sql("INSERT INTO riwayat (vid,plat,at,status,info,oleh) SELECT MD5(k.seq),'B',UNIX_TIMESTAMP()*1000-b.seq*2592000000,IF((k.seq+b.seq)%7=0 OR (k.seq%7=0 AND b.seq<k.seq/7),'tilang','aman'),'','Uji' FROM seq_1_to_36 k JOIN seq_0_to_5 b WHERE k.seq > b.seq*5")
    server.sql("INSERT INTO penanganan (vid,plat,tahap,tanggal,pic,catatan,dibuat,oleh,oleh_id) SELECT MD5(n),CONCAT('B ',2000+n,' KTR'),t,'2026-01-20','Contoh PIC',IF(t='bayar','Bukti contoh',''),UNIX_TIMESTAMP()*1000+n,'Uji',1 FROM (SELECT 14 n,'konfirmasi' t UNION SELECT 21,'konfirmasi' UNION SELECT 28,'bayar' UNION SELECT 35,'selesai') x")
    a.reload(); a.click('#tabRingkasan'); a.wait_for_timeout(500)
    if GAMBAR: a.screenshot(path=str(ROOT / 'docs/gambar/9-ringkasan.png'), full_page=True)
    a.click('#tabEksekutif'); a.wait_for_timeout(200); foto(a, '13-ringkasan-eksekutif.png'); a.click('#tabRingkasan')
    a.set_viewport_size({'width': 390, 'height': 800}); a.click('#btnMenu'); a.wait_for_timeout(300); a.screenshot(path=str(TMP.parent / 'menu.png')); a.click('#tabRingkasan'); a.wait_for_timeout(300); a.screenshot(path=str(TMP.parent / 'sempit.png'), full_page=True)
    cocok(a.evaluate('document.documentElement.scrollWidth'), 390)
    a.set_viewport_size({'width': 1280, 'height': 720})
    a.emulate_media(media='print'); a.pdf(path=str(TMP.parent / 'cetak.pdf'), format='A4'); a.emulate_media(media='screen')
    a.click('#tabKendaraan')

    # Laporan: cari, saring, lalu ekspor persis yang tersaring
    a.click('#tabLaporan'); a.wait_for_selector('#ketLaporan >> text=40 data')
    assert not a.is_visible('#formLaporan [name=dari]')
    a.fill('#formLaporan [name=cari]', 'b2021'); cocok(a.locator('#tabelLaporan tbody tr').count(), 1)
    a.fill('#formLaporan [name=cari]', 'contoh dikonfirmasi'); cocok(a.locator('#tabelLaporan tbody tr').count(), 2)
    with a.expect_download() as info: a.click('#btnLapExcel')
    info.value.save_as(TMP / 'lap.xlsx'); ws = openpyxl.load_workbook(TMP / 'lap.xlsx').active
    cocok(([c.value for c in ws[1]][:4], ws.max_row), (['Nomor Polisi', 'Kendaraan', 'Pemilik', 'Kondisi'], 3)); assert ws['E2'].is_date and ws['E2'].value.year >= 2026, ws['E2'].value
    a.fill('#formLaporan [name=cari]', 'zzz'); assert a.is_disabled('#btnLapPdf') and a.is_visible('#kosongLaporan'); a.fill('#formLaporan [name=cari]', '')
    a.select_option('#formLaporan [name=jenis]', 'riwayat'); a.fill('#formLaporan [name=dari]', '2026-01-01'); a.wait_for_selector('#tabelLaporan tbody tr:nth-child(41)')
    a.select_option('#formLaporan [name=status]', 'tilang'); a.wait_for_timeout(200); foto(a, '15-laporan.png')
    cocok(a.locator('#tabelLaporan tbody .st:not(.tilang)').count(), 0)
    a.select_option('#formLaporan [name=status]', '')
    # Berkas pustaka tercegat halaman anti-bot: ada pesan, dan percobaan kedua berhasil
    cegat = lambda r: r.fulfill(status=200, content_type='text/html', body='<html>One moment</html>')
    a.route('**/lib/jspdf*.js', cegat); a.click('#btnLapPdf'); a.wait_for_selector('text=Pembuat PDF gagal dimuat'); a.unroute('**/lib/jspdf*.js', cegat)
    galat.clear()
    with a.expect_download() as info: a.click('#btnLapPdf')
    info.value.save_as(TMP.parent / 'laporan.pdf'); assert (TMP.parent / 'laporan.pdf').read_bytes()[:5] == b'%PDF-' and info.value.suggested_filename.startswith('laporan-riwayat-2026-01-01')
    a.set_viewport_size({'width': 390, 'height': 800}); a.wait_for_timeout(200); cocok(a.evaluate('document.documentElement.scrollWidth'), 390); a.screenshot(path=TMP.parent / 'lap-hp.png'); a.set_viewport_size({'width': 1280, 'height': 720})
    a.select_option('#formLaporan [name=jenis]', 'penanganan'); a.wait_for_selector('#ketLaporan >> text=4 data')
    a.fill('#formLaporan [name=dari]', '2099-01-01'); a.wait_for_selector('#formLaporan .galat >> text=Tanggal')

    # Pengguna dan hak akses, lalu keluar
    a.click('#tabPengguna'); a.wait_for_selector('#daftarPengguna >> text=Admin Uji (Anda)')
    for k, v in dict(nama='Citra', akun='citra', sandi='sandi-citra-1').items(): a.fill(f'#formPengguna [name={k}]', v)
    a.click('#formPengguna .utama'); a.wait_for_selector('#daftarPengguna select'); cocok(a.input_value('#daftarPengguna select'), 'anggota')
    a.wait_for_timeout(300); foto(a, '7-pengguna.png'); cocok(a.input_value('#formPengguna [name=peran]'), 'anggota')
    a.click('#tabPeran'); a.wait_for_selector('#matriks >> text=Pemantau')
    a.fill('#formPeran [name=nama]', 'Petugas'); a.select_option('#formPeran [name=salin]', label='Pemantau'); a.click('#formPeran .utama')
    a.wait_for_selector('#matriks >> text=Petugas'); a.check('[aria-label="Catat tindak lanjut tilang untuk Petugas"]'); a.uncheck('[aria-label="Dashboard untuk Petugas"]'); a.uncheck('[aria-label="Laporan untuk Petugas"]'); a.uncheck('[aria-label="Ringkasan eksekutif untuk Petugas"]')
    assert a.is_disabled('[aria-label="Pengguna untuk Admin"]')
    a.click('#btnSimpanPeran'); a.wait_for_selector('text=Hak akses disimpan'); assert a.is_checked('[aria-label="Catat tindak lanjut tilang untuk Petugas"]')
    a.set_viewport_size({'width': 1280, 'height': 960}); a.evaluate('scrollTo(0, 0)'); a.wait_for_timeout(200); foto(a, '11-hak-akses.png'); a.set_viewport_size({'width': 1280, 'height': 720})
    a.click('#tabPengguna'); a.select_option('#daftarPengguna select', label='Petugas'); a.wait_for_selector('text=Peran Citra diubah')
    server.putaran(); a.click('#tabAplikasi'); a.wait_for_selector('text=paling lambat 10 menit'); assert a.is_disabled('#btnCobaEmail')
    a.fill('#hlmAplikasi [name=instansi]', 'PT Contoh Armada'); a.check('#hlmAplikasi [name=emailAktif]'); a.fill('#hlmAplikasi [name=emailPenerima]', 'salah')
    a.click('#hlmAplikasi .utama'); a.wait_for_selector('text=Alamat email "salah" tidak benar.')
    a.fill('#hlmAplikasi [name=emailPenerima]', 'armada@contoh.id, pimpinan@contoh.id'); a.click('#hlmAplikasi .utama'); a.wait_for_selector('text=Pengaturan disimpan')
    cocok(a.inner_text('#namaInstansi'), 'PT Contoh Armada'); a.set_viewport_size({'width': 1280, 'height': 960}); a.wait_for_timeout(200); foto(a, '14-pengaturan-aplikasi.png'); a.set_viewport_size({'width': 1280, 'height': 720})
    a.click('#btnIsiContoh'); a.wait_for_selector('text=Data contoh diisi'); a.wait_for_selector('#btnHapusContoh'); a.click('#tabKendaraan'); a.wait_for_selector('#rinci >> text=Termasuk 30 data contoh')
    a.click('tr:has-text("XX 1001 DMY") >> text="Cek"'); a.wait_for_selector('text=Ini data contoh, jadi tidak dikirim ke ETLE.')
    a.click('#tabEksekutif'); assert 'Memuat data contoh' in a.inner_text('#tanggalRingkas')
    a.click('#tabAplikasi'); a.once('dialog', lambda d: d.accept()); a.click('#btnHapusContoh'); a.wait_for_selector('text=Data contoh dihapus'); a.wait_for_selector('#btnIsiContoh')
    a.click('#btnCobaEmail'); a.wait_for_selector('text=Email percobaan dikirim'); cocok(len(server.surat()), 1)
    a.click('#btnAkun'); a.click('#btnKeluar'); a.wait_for_url('**/masuk.html'); foto(a, '8-masuk.png')
    cocok(sw.evaluate('chrome.action.getBadgeText({})'), '!')
    a.fill('[name=akun]', 'citra'); a.fill('[name=sandi]', 'sandi-citra-1'); a.click('button.utama')
    # Petugas: hanya halaman Kendaraan, tanpa tombol yang bukan haknya
    a.wait_for_selector('#isi tr'); cocok(a.locator('.samping nav button:visible').all_inner_texts(), ['Kendaraan'])
    for x in ('#btnTambah', '#btnImpor', '#btnMulai', '#pasang', '#semua', '#isi >> text=Ubah'): assert not a.is_visible(x), x
    assert a.locator('#isi >> text=Tindak lanjut').count() and a.locator('#isi input:enabled:visible').count() == 0
    a.goto(f'{server.url}#hak-akses'); a.wait_for_timeout(300); cocok(a.inner_text('#judulHlm'), 'Kendaraan')
    foto(a, '12-petugas.png')
    cocok(galat, [])
    c.close()
shutil.rmtree(TMP, ignore_errors=True)
print('Semua uji lolos')
