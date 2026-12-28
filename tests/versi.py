"""Menyamakan ?v= pada berkas .js dan .css di HTML dengan isi berkasnya. Jalankan setelah mengubah js atau css.
Hosting memaksa browser menyimpan berkas statis 30 hari, jadi tanpa versi baru pengguna tetap memakai berkas lama."""
import hashlib, re
from pathlib import Path

PUBLIK = Path(__file__).resolve().parent.parent / 'web/public'

def dengan_versi(html):
    def ganti(m):
        return f'{m[1]}="{m[2]}?v={hashlib.sha256((PUBLIK / m[2]).read_bytes()).hexdigest()[:10]}"'
    return re.sub(r'(src|href)="([\w./-]+\.(?:js|css))(?:\?v=\w*)?"', ganti, html)

def basi():
    return [p.name for p in PUBLIK.glob('*.html') if dengan_versi(p.read_text(encoding='utf-8')) != p.read_text(encoding='utf-8')]

if __name__ == '__main__':
    for p in PUBLIK.glob('*.html'):
        p.write_text(dengan_versi(p.read_text(encoding='utf-8')), encoding='utf-8')
    print('Versi berkas diperbarui')
