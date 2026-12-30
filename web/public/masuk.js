const form = document.querySelector('#form'), galat = document.querySelector('.galat'), tombol = form.querySelector('button');
const token = new URLSearchParams(location.hash.slice(1)).get('buat');
if (token) {
  document.querySelector('#judul').textContent = 'Buat admin';
  document.querySelector('#ajakan').hidden = true;
  document.querySelector('#ket').hidden = document.querySelector('#barisNama').hidden = false;
  tombol.textContent = 'Buat admin';
  form.sandi.autocomplete = 'new-password'; form.sandi.minLength = 10;
}
form.onsubmit = async (e) => {
  e.preventDefault();
  galat.textContent = ''; tombol.disabled = true;
  try {
    const r = await (await fetch('api.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pantau': '1' },
      body: JSON.stringify({ t: token ? 'buat_admin' : 'masuk', token, nama: form.nama.value, akun: form.akun.value, sandi: form.sandi.value })
    })).json();
    if (r.ok) return location.replace('./');
    galat.textContent = r.error;
  } catch { galat.textContent = 'Server tidak bisa dihubungi. Periksa koneksi, muat ulang halaman, lalu coba lagi.'; }
  tombol.disabled = false;
};
// Nama aplikasi dan instansi dari pengaturan; bila gagal dimuat, nama bawaan tetap tampil
fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pantau': '1' }, body: '{"t":"identitas"}' })
  .then((r) => r.json()).then(({ nama, instansi }) => {
    if (!nama) return;
    document.querySelector('#namaApp').textContent = nama; document.title = `Masuk - ${nama}`;
    const i = document.querySelector('#namaInstansi'); i.textContent = instansi; i.hidden = !instansi;
  }).catch(() => {});
