importScripts('common.js');

const SITUS = 'https://etle-pmj.id/';
const store = chrome.storage.local;

// Data kendaraan tidak boleh terbaca langsung dari halaman web
store.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

async function baca() {
  const d = await store.get(['vehicles', 'history', 'settings', 'session']);
  return {
    vehicles: d.vehicles || {},
    history: d.history || [],
    settings: { ...DEFAULT_SETTINGS, ...d.settings },
    session: d.session || null
  };
}

// Semua perubahan antre satu per satu supaya tidak saling menimpa
let antrean = Promise.resolve();
const serial = (fn) => {
  const p = antrean.then(fn);
  antrean = p.catch(() => {});
  return p;
};

async function pasangAlarm() {
  const { settings } = await baca();
  const a = await chrome.alarms.get('jadwal');
  if (!a || a.periodInMinutes !== settings.ingatMenit) {
    await chrome.alarms.create('jadwal', { delayInMinutes: settings.ingatMenit, periodInMinutes: settings.ingatMenit });
  }
}

async function badge() {
  const { vehicles, settings } = await baca();
  const n = Object.values(vehicles).filter((v) => perluCek(v, settings)).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
  await chrome.action.setBadgeText({ text: n ? (n > 999 ? '999+' : String(n)) : '' });
  return n;
}

async function bukaApp() {
  await chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });
}

const sesiPublik = (d) => {
  const s = d.session;
  if (!s) return null;
  const v = d.vehicles[s.queue[s.idx]];
  if (!v) return null;
  return {
    ke: s.idx + 1, total: s.queue.length, fase: s.fase, baseline: s.baseline || [],
    id: v.id, plat: v.plat, rangka: v.rangka.slice(-5), mesin: v.mesin.slice(-5)
  };
};

// Maju ke kendaraan berikutnya yang masih ada di database
function maju(d) {
  const s = d.session;
  do { s.idx++; } while (s.idx < s.queue.length && !d.vehicles[s.queue[s.idx]]);
  s.fase = 'isi';
  s.baseline = [];
  if (s.idx >= s.queue.length) d.session = null;
}

const aksi = {
  async simpan({ v }) {
    const r = validasi(v);
    if (r.error) return r;
    const d = await baca();
    const kembar = Object.values(d.vehicles).find((x) => x.plat === r.data.plat && x.id !== v.id);
    if (kembar) return { error: `${r.data.plat} sudah ada di database.` };
    tulis(d, r.data, v.id);
    await store.set({ vehicles: d.vehicles });
    return { ok: true };
  },

  async impor({ rows }) {
    const d = await baca();
    const byPlat = new Map(Object.values(d.vehicles).map((x) => [x.plat, x.id]));
    let baru = 0, ubah = 0;
    for (const row of rows) {
      const r = validasi(row);
      if (r.error) continue;
      const id = byPlat.get(r.data.plat);
      if (id) {
        // Kolom kosong di Excel tidak menghapus keterangan yang sudah ada
        for (const k of ['kendaraan', 'pemilik', 'catatan']) if (!r.data[k]) r.data[k] = d.vehicles[id][k];
        ubah++;
      } else baru++;
      byPlat.set(r.data.plat, tulis(d, r.data, id));
    }
    await store.set({ vehicles: d.vehicles });
    return { ok: true, baru, ubah };
  },

  async hapus({ ids }) {
    const d = await baca();
    ids.forEach((id) => delete d.vehicles[id]);
    const set = new Set(ids);
    await store.set({ vehicles: d.vehicles, history: d.history.filter((h) => !set.has(h.vid)) });
    return { ok: true };
  },

  async aktif({ id, aktif }) {
    const d = await baca();
    if (d.vehicles[id]) d.vehicles[id].aktif = !!aktif;
    await store.set({ vehicles: d.vehicles });
    return { ok: true };
  },

  async setelan({ settings }) {
    const angka = (x, min, max) => Math.min(max, Math.max(min, Math.round(Number(x)) || min));
    await store.set({ settings: {
      ingatMenit: angka(settings.ingatMenit, 1, 10080),
      ulangMenit: angka(settings.ulangMenit, 1, 525600),
      notifikasi: !!settings.notifikasi
    } });
    await pasangAlarm();
    return { ok: true };
  },

  // ids kosong = semua yang jatuh tempo
  async mulai({ ids }) {
    const d = await baca();
    if (d.session) {
      try {
        const t = await chrome.tabs.update(d.session.tabId, { active: true });
        await chrome.windows.update(t.windowId, { focused: true });
        return { ok: true, lanjut: true };
      } catch { /* tabnya sudah tidak ada; buat sesi baru */ }
    }
    const queue = ids?.length
      ? ids.filter((id) => d.vehicles[id])
      : Object.values(d.vehicles).filter((v) => perluCek(v, d.settings))
          .sort((a, b) => (a.lastCheck || 0) - (b.lastCheck || 0)).map((v) => v.id);
    if (!queue.length) return { error: 'Tidak ada kendaraan yang perlu dicek sekarang.' };
    const tab = await chrome.tabs.create({ url: 'about:blank' });
    await store.set({ session: { queue, idx: 0, fase: 'isi', tabId: tab.id, baseline: [] } });
    await chrome.tabs.update(tab.id, { url: SITUS });
    return { ok: true };
  },

  async berhenti() {
    await store.set({ session: null });
    return { ok: true };
  }
};

function tulis(d, data, id) {
  const lama = id && d.vehicles[id];
  if (!lama) {
    id = crypto.randomUUID();
    d.vehicles[id] = { id, ...data, aktif: true, status: 'belum', lastCheck: null, info: '', dibuat: Date.now() };
    return id;
  }
  const berubah = ['plat', 'rangka', 'mesin'].some((k) => lama[k] !== data[k]);
  Object.assign(lama, data);
  if (berubah) Object.assign(lama, { status: 'belum', lastCheck: null, info: '' });
  return id;
}

// Pesan dari halaman etle-pmj.id; hanya dilayani di tab milik sesi
const aksiHalaman = {
  async sesi(m, d) { return sesiPublik(d); },

  async terkirim(m, d) {
    d.session.fase = 'hasil';
    d.session.baseline = (m.baseline || []).slice(0, 500);
    await store.set({ session: d.session });
    return sesiPublik(d);
  },

  async ulangi(m, d) {
    d.session.fase = 'isi';
    await store.set({ session: d.session });
    return sesiPublik(d);
  },

  async hasil(m, d) {
    const v = d.vehicles[d.session.queue[d.session.idx]];
    if (!v || v.id !== m.id || !['aman', 'tilang', 'beda'].includes(m.status)) return sesiPublik(d);
    const info = String(m.info || '').slice(0, 1500);
    Object.assign(v, { status: m.status, lastCheck: Date.now(), info });
    d.history.unshift({ vid: v.id, plat: v.plat, at: v.lastCheck, status: m.status, info });
    d.history.length = Math.min(d.history.length, 5000);
    maju(d);
    await store.set({ vehicles: d.vehicles, history: d.history, session: d.session });
    return sesiPublik(d);
  },

  async lewati(m, d) {
    maju(d);
    await store.set({ session: d.session });
    return sesiPublik(d);
  },

  async berhenti() { return aksi.berhenti(); }
};

chrome.runtime.onMessage.addListener((m, sender, balas) => {
  const dariApp = sender.url?.startsWith(chrome.runtime.getURL(''));
  serial(async () => {
    if (dariApp) return aksi[m.t] ? aksi[m.t](m) : { error: 'Perintah tidak dikenal' };
    if (!sender.url?.startsWith(SITUS)) return null;
    const d = await baca();
    if (!d.session || d.session.tabId !== sender.tab?.id || !aksiHalaman[m.t]) return null;
    return aksiHalaman[m.t](m, d);
  }).then(balas, (e) => balas({ error: String(e.message || e) }));
  return true;
});

chrome.storage.onChanged.addListener((c) => { if (c.vehicles || c.settings) badge(); });
chrome.action.onClicked.addListener(bukaApp);

chrome.tabs.onRemoved.addListener((id) => serial(async () => {
  const { session } = await baca();
  if (session?.tabId === id) await store.set({ session: null });
}));

chrome.alarms.onAlarm.addListener(async () => {
  const n = await badge();
  const { settings, session } = await baca();
  if (!n || !settings.notifikasi || session) return;
  chrome.notifications.create('jadwal', {
    type: 'basic', iconUrl: 'icons/128.png', requireInteraction: true,
    title: `${n} kendaraan perlu dicek`,
    message: 'Klik untuk mulai. Form ETLE akan terisi otomatis, Anda tinggal centang verifikasi.'
  });
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  serial(() => aksi.mulai({}));
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  pasangAlarm(); badge();
  if (reason === 'install') bukaApp();
});
chrome.runtime.onStartup.addListener(() => serial(async () => {
  await store.set({ session: null }); // nomor tab berubah setelah Chrome dibuka ulang
  await pasangAlarm();
  await badge();
}));
