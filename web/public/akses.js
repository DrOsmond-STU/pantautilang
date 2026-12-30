// Halaman pengaturan: Jadwal, Pengguna, dan Hak akses. Dipanggil gambarKerangka() di app.js.
function isiJadwal() {
  const f = $('#formJadwal').elements, s = state.settings;
  const sat = [1440, 60, 1].find((x) => s.ulangMenit % x === 0);
  f.ingatMenit.value = s.ingatMenit; f.ulang.value = s.ulangMenit / sat; f.satuan.value = sat; f.notifikasi.checked = s.notifikasi;
}
$('#formJadwal').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const r = await kirim({ t: 'setelan', settings: { ingatMenit: f.ingatMenit.value, ulangMenit: f.ulang.value * f.satuan.value, notifikasi: f.notifikasi.checked } });
  pesan(r.error || 'Jadwal disimpan');
  if (!r.error) { await berubah(); isiJadwal(); }
};

const pilihan = (nilai, teks) => { const o = el('option', '', teks); o.value = nilai; return o; };

// Pengguna
async function gambarPengguna() {
  const r = await kirim({ t: 'pengguna' }), out = $('#daftarPengguna');
  if (r.error) return pesan(r.error);
  const peran = new Map(r.peran.map((p) => [p.kode, p])), boleh = r.peran.filter((p) => p.boleh);
  const jalankan = async (m, teks) => { const h = await kirim(m); pesan(h.error || teks); gambarPengguna(); };
  // Bawaan bukan Admin, termasuk setelah formulir dikosongkan
  const awal = (boleh.find((p) => p.kode === 'anggota') || boleh.at(-1))?.kode;
  $('#formPengguna [name=peran]').replaceChildren(...boleh.map((p) => { const o = pilihan(p.kode, p.nama); o.defaultSelected = p.kode === awal; return o; }));
  out.replaceChildren(...r.pengguna.map((p) => {
    const pr = peran.get(p.peran), saya = p.id === state.saya.id, atur = !saya && (!pr || pr.boleh);
    let isiPeran = pr?.nama || 'Tanpa peran';
    if (atur) {
      isiPeran = el('select', '', ...(pr ? [] : [pilihan('', 'Tanpa peran')]), ...boleh.map((x) => pilihan(x.kode, x.nama)));
      isiPeran.value = pr ? p.peran : ''; isiPeran.setAttribute('aria-label', `Peran ${p.nama}`);
      isiPeran.onchange = () => jalankan({ t: 'pengguna_peran', id: p.id, peran: isiPeran.value }, `Peran ${p.nama} diubah`);
    }
    return el('tr', '',
      el('td', '', p.nama, saya ? ' (Anda)' : '', el('small', '', p.akun)),
      el('td', '', isiPeran),
      el('td', '', el('span', `st ${p.aktif ? 'aman' : ''}`, p.aktif ? 'Aktif' : 'Nonaktif')),
      el('td', '', el('div', 'baris', ...(!atur ? [] : [
        tombol('Atur ulang sandi', () => {
          const sandi = prompt(`Kata sandi baru untuk ${p.nama} (minimal 10 karakter):`);
          if (sandi) jalankan({ t: 'pengguna_sandi', id: p.id, sandi }, 'Kata sandi diatur ulang');
        }),
        tombol(p.aktif ? 'Nonaktifkan' : 'Aktifkan', () => jalankan({ t: 'pengguna_aktif', id: p.id, aktif: !p.aktif }, p.aktif ? 'Pengguna dinonaktifkan' : 'Pengguna diaktifkan'))
      ]))));
  }));
}
$('#formPengguna').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, r = await kirim({ t: 'pengguna_tambah', ...Object.fromEntries(new FormData(f)) });
  $('.galat', f).textContent = r.error || '';
  if (r.error) return;
  f.reset(); gambarPengguna(); pesan('Pengguna ditambahkan');
};

// Hak akses: baris = hak, kolom = peran
let peranKini = [], izinKini = [], diubah = new Set();
async function muatPeran() {
  const r = await kirim({ t: 'peran' });
  if (r.error) return pesan(r.error);
  peranKini = r.peran; izinKini = r.izin; diubah = new Set();
  $('#formPeran [name=salin]').replaceChildren(pilihan('', 'Mulai kosong'), ...peranKini.filter((p) => p.boleh && p.kode !== 'admin').map((p) => pilihan(p.kode, p.nama)));
  gambarMatriks();
}
function tandaiPeran() {
  $('#btnSimpanPeran').disabled = !diubah.size;
  $('#ketPeran').textContent = diubah.size ? 'Ada perubahan yang belum disimpan.' : '';
}
function gambarMatriks() {
  const kunci = (p) => p.kode === 'admin' || !p.boleh;
  $('#matriks thead').replaceChildren(el('tr', '', el('th', '', 'Hak'), ...peranKini.map((p) => el('th', '', p.nama, el('small', '', `${p.pengguna} pengguna`)))));
  const baris = [];
  let grup = '';
  for (const i of izinKini) {
    if (i.grup !== grup) { grup = i.grup; const t = el('th', '', grup); t.colSpan = peranKini.length + 1; baris.push(el('tr', 'grup', t)); }
    baris.push(el('tr', '', el('th', '', i.nama), ...peranKini.map((p) => el('td', '', centang(`${i.nama} untuk ${p.nama}`, p.izin.includes(i.kode), (on) => {
      p.izin = on ? [...p.izin, i.kode] : p.izin.filter((k) => k !== i.kode);
      diubah.add(p.kode); tandaiPeran();
    }, kunci(p) || !i.boleh)))));
  }
  $('#matriks tbody').replaceChildren(...baris);
  $('#matriks tfoot').replaceChildren(el('tr', '', el('th'), ...peranKini.map((p) => el('td', '', kunci(p) ? '' : el('div', 'baris',
    tombol('Ganti nama', () => {
      const nama = prompt('Nama peran:', p.nama);
      if (nama && nama !== p.nama) { p.nama = nama; diubah.add(p.kode); gambarMatriks(); }
    }),
    p.pengguna ? '' : tombol('Hapus', async () => {
      if (diubah.size) return pesan('Simpan perubahan hak akses dulu.');
      if (!confirm(`Hapus peran ${p.nama}?`)) return;
      const r = await kirim({ t: 'peran_hapus', kode: p.kode });
      pesan(r.error || 'Peran dihapus'); muatPeran();
    }, 'bahaya'))))));
  tandaiPeran();
}
$('#btnSimpanPeran').onclick = async () => {
  $('#btnSimpanPeran').disabled = true;
  for (const p of peranKini.filter((x) => diubah.has(x.kode))) {
    const r = await kirim({ t: 'peran_simpan', kode: p.kode, nama: p.nama, izin: p.izin });
    if (r.error) { pesan(r.error); return tandaiPeran(); }
    diubah.delete(p.kode);
  }
  await muatPeran(); await muat(); pesan('Hak akses disimpan');
};
$('#formPeran').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, galat = $('.galat', f);
  if (diubah.size) { galat.textContent = 'Simpan perubahan hak akses di atas dulu.'; return; }
  const r = await kirim({ t: 'peran_simpan', nama: f.nama.value, izin: peranKini.find((p) => p.kode === f.salin.value)?.izin || [] });
  galat.textContent = r.error || '';
  if (r.error) return;
  f.reset(); muatPeran(); pesan('Peran ditambahkan. Atur haknya di tabel.');
};
window.addEventListener('beforeunload', (e) => { if (diubah.size) e.preventDefault(); });
