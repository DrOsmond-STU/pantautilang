const SITUS = 'https://etle-pmj.id/';
const SERVER = 'https://tilang.semestateknologiutama.com/';
const store = chrome.storage.local;

// Antrean kendaraan tidak boleh terbaca langsung dari halaman web
store.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

const bacaSesi = async () => (await store.get('session')).session || null;

// Database ada di server. Memakai sesi masuk (cookie) dari aplikasi web di browser ini.
async function api(m) {
  try {
    const r = await fetch(`${SERVER}api.php`, {
      method: 'POST', credentials: 'include', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', 'X-Pantau': '1' }, body: JSON.stringify(m)
    });
    const d = await r.json();
    if (d.masuk) d.error = 'Anda belum masuk. Buka aplikasi Pantau Tilang, masuk, lalu coba lagi.';
    return d;
  } catch {
    return { error: 'Server Pantau Tilang tidak bisa dihubungi. Periksa koneksi, buka aplikasi web Pantau Tilang di tab lain, lalu coba lagi.' };
  }
}

// Semua perubahan antre satu per satu supaya tidak saling menimpa
let antrean = Promise.resolve();
const serial = (fn) => {
  const p = antrean.then(fn);
  antrean = p.catch(() => {});
  return p;
};

async function pasangAlarm(menit) {
  const a = await chrome.alarms.get('jadwal');
  if (!a || (menit && a.periodInMinutes !== menit)) {
    await chrome.alarms.create('jadwal', { delayInMinutes: menit || 30, periodInMinutes: menit || 30 });
  }
}

// Menyamakan badge dan alarm dengan server
async function segarkan() {
  const d = await api({ t: 'tempo' });
  await pasangAlarm(d.settings?.ingatMenit);
  if (d.error && !d.masuk) return null; // gangguan jaringan: biarkan badge lama
  await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
  await chrome.action.setBadgeText({ text: d.masuk ? '!' : d.n ? (d.n > 999 ? '999+' : String(d.n)) : '' });
  await chrome.action.setTitle({ title: d.masuk ? 'Masuk ke Pantau Tilang' : 'Buka Pantau Tilang' });
  return d.masuk ? null : d;
}

async function kabariWeb() {
  for (const t of await chrome.tabs.query({ url: `${SERVER}*` })) chrome.tabs.sendMessage(t.id, { t: 'berubah' }).catch(() => {});
}

async function bukaApp() {
  const [t] = await chrome.tabs.query({ url: `${SERVER}*` });
  if (!t) return chrome.tabs.create({ url: SERVER });
  await chrome.tabs.update(t.id, { active: true });
  await chrome.windows.update(t.windowId, { focused: true });
}

const sesiPublik = (s) => s && { ke: s.idx + 1, total: s.queue.length, fase: s.fase, baseline: s.baseline || [], ...s.queue[s.idx] };

async function simpanSesi(session) {
  await store.set({ session });
  return sesiPublik(session);
}

async function maju(s) {
  const lanjut = s.idx + 1 < s.queue.length;
  const r = await simpanSesi(lanjut ? { ...s, idx: s.idx + 1, fase: 'isi', baseline: [] } : null);
  if (!lanjut) kabariWeb();
  return r;
}

// Pesan dari aplikasi web
const aksiWeb = {
  async status() {
    const a = await chrome.alarms.get('jadwal');
    return { ok: true, sesi: !!await bacaSesi(), alarm: a?.scheduledTime || null };
  },

  async segarkan() { await segarkan(); return { ok: true }; },

  // ids kosong = semua yang jatuh tempo
  async mulai({ ids }) {
    const lama = await bacaSesi();
    if (lama) {
      try {
        const t = await chrome.tabs.update(lama.tabId, { active: true });
        await chrome.windows.update(t.windowId, { focused: true });
        return { ok: true, lanjut: true };
      } catch { /* tabnya sudah tidak ada; buat sesi baru */ }
    }
    const d = await api({ t: 'antrean', ids: ids || [] });
    if (d.error) return d;
    if (!d.queue.length) return { error: 'Tidak ada kendaraan yang perlu dicek sekarang.' };
    const tab = await chrome.tabs.create({ url: 'about:blank' });
    await simpanSesi({ queue: d.queue, idx: 0, fase: 'isi', tabId: tab.id, baseline: [] });
    await chrome.tabs.update(tab.id, { url: SITUS });
    kabariWeb();
    return { ok: true };
  }
};

// Pesan dari halaman etle-pmj.id; hanya dilayani di tab milik sesi
const aksiHalaman = {
  async sesi(m, s) { return sesiPublik(s); },
  async terkirim(m, s) { return simpanSesi({ ...s, fase: 'hasil', baseline: (m.baseline || []).slice(0, 500) }); },
  async ulangi(m, s) { return simpanSesi({ ...s, fase: 'isi' }); },

  async hasil(m, s) {
    // Sesi hanya maju bila server sudah menyimpan hasilnya
    const r = await api({ t: 'hasil', ...s.queue[s.idx], status: m.status, info: m.info });
    if (r.error) return { error: r.error };
    const b = await maju(s);
    kabariWeb(); segarkan();
    return b;
  },

  async lewati(m, s) { return maju(s); },
  async berhenti() { await simpanSesi(null); kabariWeb(); return { ok: true }; }
};

chrome.runtime.onMessage.addListener((m, sender, balas) => {
  const dariWeb = sender.url?.startsWith(SERVER);
  // status dan segarkan tidak mengubah sesi, jadi tidak perlu menunggu antrean
  const jalankan = dariWeb && m.t !== 'mulai' ? (fn) => fn() : serial;
  jalankan(async () => {
    if (dariWeb) return aksiWeb[m.t] ? aksiWeb[m.t](m) : { error: 'Perintah tidak dikenal' };
    if (!sender.url?.startsWith(SITUS)) return null;
    const s = await bacaSesi();
    if (!s || s.tabId !== sender.tab?.id || !aksiHalaman[m.t]) return null;
    // Klik ganda: pesan untuk kendaraan yang sudah lewat diabaikan
    if (m.id && m.id !== s.queue[s.idx].id) return sesiPublik(s);
    return aksiHalaman[m.t](m, s);
  }).then(balas, (e) => balas({ error: String(e.message || e) }));
  return true;
});

chrome.action.onClicked.addListener(bukaApp);

chrome.tabs.onRemoved.addListener((id) => serial(async () => {
  if ((await bacaSesi())?.tabId === id) { await simpanSesi(null); kabariWeb(); }
}));

chrome.alarms.onAlarm.addListener(async () => {
  const d = await segarkan();
  if (!d?.n || !d.settings.notifikasi || await bacaSesi()) return;
  chrome.notifications.create('jadwal', {
    type: 'basic', iconUrl: 'icons/128.png', requireInteraction: true,
    title: `${d.n} kendaraan perlu dicek`,
    message: 'Klik untuk mulai. Form ETLE akan terisi otomatis, Anda tinggal centang verifikasi.'
  });
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  serial(async () => { if ((await aksiWeb.mulai({})).error) await bukaApp(); });
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  segarkan();
  if (reason === 'install') bukaApp();
});
chrome.runtime.onStartup.addListener(() => serial(async () => {
  await store.set({ session: null }); // nomor tab berubah setelah Chrome dibuka ulang
  await segarkan();
}));
