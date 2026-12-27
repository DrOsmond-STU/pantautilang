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
    a.wait_for_selector('#isi >> text=…00077 / …00088')  # nol di depan tidak hilang

    a.click('#btnTambah'); foto(a, '2-form.png')
    for k, v in dict(plat='b1csv', rangka='12345', mesin='12345').items(): a.fill(f'#dlgForm [name={k}]', v)
    a.click('#dlgForm .utama'); a.wait_for_timeout(300)
    cocok(a.inner_text('#dlgForm .galat'), 'B 1 CSV sudah ada di database.')
    a.click('#dlgForm [data-tutup]')

    a.click('#btnSetelan'); a.fill('[name=ingatMenit]', '5'); a.fill('[name=ulang]', '6'); a.select_option('[name=satuan]', '60')
    foto(a, '4-jadwal.png')
    a.click('#dlgSetelan .utama'); a.wait_for_timeout(400)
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
    cocok(a.inner_text('#ringkas'), 'Tidak ada yang perlu dicek sekarang')

    z = c.new_page(); z.goto('https://etle-pmj.id/'); z.wait_for_timeout(400)
    cocok(z.input_value('#p'), '')  # tanpa sesi, halaman tidak disentuh

    a.click('tr:has-text("B 99 XY") >> text=Riwayat')
    a.wait_for_selector('#riwayat article'); assert 'oleh Admin Uji' in a.inner_text('#riwayat'); a.click('#dlgRiwayat button')

    server.sql('UPDATE kendaraan SET lastCheck = lastCheck - 7 * 3600000')
    a.reload(); a.wait_for_selector('#isi tr'); sw.evaluate('segarkan()')
    a.wait_for_timeout(500)
    cocok(a.inner_text('#ringkas'), '3 dari 4 kendaraan perlu dicek')  # "data tidak cocok" tidak ikut
    cocok(sw.evaluate('chrome.action.getBadgeText({})'), '3')

    # Pengguna, lalu keluar
    a.click('#btnPengguna')
    for k, v in dict(nama='Citra', akun='citra', sandi='sandi-citra-1').items(): a.fill(f'#dlgPengguna [name={k}]', v)
    a.click('#dlgPengguna .utama'); a.wait_for_selector('.orang >> text=citra, anggota'); foto(a, '7-pengguna.png')
    a.click('#dlgPengguna [data-tutup]')
    a.click('#btnAkun'); a.click('#btnKeluar'); a.wait_for_url('**/masuk.html'); foto(a, '8-masuk.png')
    cocok(sw.evaluate('chrome.action.getBadgeText({})'), '!')
    a.fill('[name=akun]', 'citra'); a.fill('[name=sandi]', 'sandi-citra-1'); a.click('button.utama')
    a.wait_for_selector('#isi tr'); assert not a.is_visible('#btnPengguna') and not a.is_visible('#btnSetelan')
    cocok(galat, [])
    c.close()
shutil.rmtree(TMP, ignore_errors=True)
print('Semua uji lolos')
