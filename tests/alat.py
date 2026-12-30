"""Menyiapkan server uji: MariaDB sementara dan server PHP bawaan, semuanya di folder sementara."""
import json, os, shutil, socket, subprocess, tempfile, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOKEN = 'token-uji'

def port_kosong():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]

def cocok(a, b):
    assert a == b, f'dapat {a!r}, seharusnya {b!r}'

class Server:
    boleh = ()  # potongan galat yang memang dipancing oleh uji
    def __enter__(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='ptk'))
        data, self.sock = self.tmp / 'db', self.tmp / 's'
        akar = ['--user=root'] if hasattr(os, 'geteuid') and os.geteuid() == 0 else []
        subprocess.run(['mariadb-install-db', '--no-defaults', f'--datadir={data}', '--auth-root-authentication-method=normal',
                        '--skip-test-db', *akar], check=True, capture_output=True)
        self.db = subprocess.Popen([shutil.which('mariadbd') or '/usr/sbin/mariadbd', '--no-defaults', f'--datadir={data}', f'--socket={self.sock}',
                                    '--skip-networking', *akar], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            if self.sql('CREATE DATABASE uji', db=''): break
            time.sleep(.1)
        else: raise RuntimeError('MariaDB tidak menyala')
        (self.tmp / 'k.php').write_text(f"<?php return ['dsn'=>'mysql:unix_socket={self.sock};dbname=uji;charset=utf8mb4','user'=>'root','pass'=>'','token_awal'=>'{TOKEN}'];")
        # Pengganti sendmail: surat ditulis ke berkas. Bila ada berkas "tolak", pengiriman gagal.
        kirim = self.tmp / 'sendmail'
        kirim.write_text(f'#!/bin/sh\n[ -e {self.tmp}/tolak ] && exit 75\ncat >> {self.tmp}/surat; printf "\\n=====\\n" >> {self.tmp}/surat\n'); kirim.chmod(0o755)
        self.port = port_kosong()
        self.url = f'http://127.0.0.1:{self.port}/'
        self.log = open(self.tmp / 'php.log', 'w')
        self.php = subprocess.Popen(['php', '-d', f'sendmail_path={self.tmp}/sendmail', '-S', f'127.0.0.1:{self.port}', '-t', str(ROOT / 'web/public')], stdout=self.log, stderr=self.log,
                                    env={**os.environ, 'TILANG_CONFIG': str(self.tmp / 'k.php'), 'PHP_CLI_SERVER_WORKERS': '4'}, start_new_session=True)
        for _ in range(100):
            try: socket.create_connection(('127.0.0.1', self.port), 1).close(); break
            except OSError: time.sleep(.05)
        return self

    def putaran(self):
        """Menjalankan pengirim email seperti cron, lalu mengembalikan surat baru sebagai (kepala, judul, isi)."""
        r = subprocess.run(['php', '-d', f'sendmail_path={self.tmp}/sendmail', '-d', 'log_errors=1', '-d', 'error_log=/dev/stderr', str(ROOT / 'web/src/kirim.php')],
                           env={**os.environ, 'TILANG_CONFIG': str(self.tmp / 'k.php')}, capture_output=True, text=True)
        assert r.returncode == 0 and not r.stdout and not r.stderr, r.stdout + r.stderr
        return self.surat()

    def surat(self):
        import email, email.policy
        f = self.tmp / 'surat'
        if not f.exists(): return []
        semua = [email.message_from_string(x.strip(), policy=email.policy.default) for x in f.read_text().split('\n=====\n') if x.strip()]
        f.unlink()
        return [(m, str(m['Subject']), m.get_content()) for m in semua]

    def sql(self, q, db='uji'):
        return subprocess.run(['mariadb', '--no-defaults', f'--socket={self.sock}', '-uroot', '-e', q, *([db] if db else [])], capture_output=True).returncode == 0

    def __exit__(self, *_):
        import signal
        os.killpg(self.php.pid, signal.SIGTERM); self.php.wait()
        self.db.terminate(); self.db.wait()
        self.log.close()
        galat = [b for b in (self.tmp / 'php.log').read_text().splitlines() if 'pantau-tilang:' in b or 'PHP ' in b and 'Development Server' not in b]
        galat = [b for b in galat if not any(x in b for x in self.boleh)]
        shutil.rmtree(self.tmp, ignore_errors=True)
        if galat: print('\n'.join(galat[:10]))
        assert not galat or _[0], 'ada galat PHP di log'

class Klien:
    """Satu browser: menyimpan cookie sendiri."""
    def __init__(self, url): self.url, self.cookie, self.kode = url, '', 0

    def __call__(self, t, _header=True, **isi):
        h = {'Content-Type': 'application/json', 'Cookie': self.cookie}
        if _header: h['X-Pantau'] = '1'
        try: r = urllib.request.urlopen(urllib.request.Request(self.url + 'api.php', json.dumps({'t': t, **isi}).encode(), h))
        except urllib.error.HTTPError as e: r = e
        self.kode = r.status
        if c := r.headers.get('Set-Cookie'): self.cookie = c.split(';')[0]; self.atribut = c
        return json.loads(r.read())
