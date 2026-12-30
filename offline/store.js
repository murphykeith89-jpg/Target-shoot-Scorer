// Keeps everything on this phone, in IndexedDB. It offers the same few calls the online page uses,
// so app.js is identical in both versions.
{
const KINDS = ['leagues', 'shooters', 'teams', 'cards', 'results'];
window.OFFLINE = true;
const opened = new Promise((ok, no) => {
  const q = indexedDB.open('target-league', 1);
  q.onupgradeneeded = () => { for (const k of [...KINDS, 'photos']) q.result.createObjectStore(k); };
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
});
opened.catch(() => {});
// Runs work in one transaction and resolves only once it is safely written.
const tx = async (stores, mode, work) => { const d = await opened; return new Promise((ok, no) => { const t = d.transaction(stores, mode); let out; t.oncomplete = () => ok(out?.result); t.onerror = t.onabort = () => no(t.error); out = work(t); }); };
const all = k => new Promise(async (ok, no) => { try { const d = await opened, o = [], c = d.transaction(k).objectStore(k).openCursor(); c.onsuccess = () => { const r = c.result; if (!r) return ok(o); o.push([r.key, r.value]); r.continue(); }; c.onerror = () => no(c.error); } catch (e) { no(e); } });
const subs = {};
const tell = async k => { const rows = await all(k); for (const f of subs[k] || []) f({ docs: rows.map(([id, v]) => ({ id, data: () => v })) }); };
let asked = false;
const persist = () => { if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); } };
const db = {
  doc(path) { const [k, id] = path.split('/'); return {
    set: async v => { persist(); await tx([k], 'readwrite', t => t.objectStore(k).put(structuredClone(v), id)); await tell(k); },
    delete: async () => { await tx([k], 'readwrite', t => t.objectStore(k).delete(id)); await tell(k); } }; },
  collection: k => ({ onSnapshot(f, bad) { (subs[k] ||= []).push(f); tell(k).catch(bad); } }) };
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const photo = id => tx(['photos'], 'readonly', t => t.objectStore('photos').get(id));
const assets = {
  upload: async b => { const id = uid(), buf = await b.arrayBuffer(); await tx(['photos'], 'readwrite', t => t.objectStore('photos').put(buf, id)); return { id }; },
  delete: id => tx(['photos'], 'readwrite', t => t.objectStore('photos').delete(id)),
  url: async id => { const b = await photo(id); return b ? URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })) : ''; } };
window.claude = { use: async n => { if (n === 'assets') return assets; if (n !== 'db') return null; await opened; return db; } };

/* ---------- backup file: one JSON record per line ---------- */
const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const HEAD = { app: 'target-league', version: 1 };
async function backup(withPhotos) {
  const parts = [JSON.stringify({ ...HEAD, made: new Date().toISOString() }) + '\n'];
  for (const k of KINDS) for (const [id, v] of await all(k)) parts.push(JSON.stringify([k, id, v]) + '\n');
  if (withPhotos) { const d = await opened, ids = await new Promise((ok, no) => { const q = d.transaction('photos').objectStore('photos').getAllKeys(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
    for (const id of ids) parts.push(new Blob([JSON.stringify(['photos', id, b64(await photo(id))]) + '\n'])); }
  parts.push(JSON.stringify({ end: true }) + '\n');
  return new Blob(parts, { type: 'application/json' });
}
// Numbers from a file are forced to be numbers, as the page draws with them.
const n = v => Number.isFinite(+v) ? +v : 0, txt = (v, m = 80) => String(v ?? '').slice(0, m);
const card = c => { const o = { name: txt(c?.name), rule: ['in', 'out', 'mid'].includes(c?.rule) ? c.rule : 'in' }; if (c?.id) o.id = txt(c.id); for (const k of ['top', 'low', 'dTop', 'dLow', 'black', 'hole', 'inner', 'dot', 'bulls', 'perBull']) o[k] = n(c?.[k]); if (!(o.black > 0 && o.hole > 0 && o.top >= o.low && o.top <= 100 && o.low >= 0)) throw new Error('bad card'); return o; };
const CLEAN = {
  leagues: v => ({ name: txt(v.name), at: n(v.at) }), teams: v => ({ name: txt(v.name) }), shooters: v => ({ name: txt(v.name), team: txt(v.team) }), cards: card,
  results: v => { const o = { league: txt(v.league), shooter: txt(v.shooter), team: txt(v.team), card: txt(v.card), cardName: txt(v.cardName), date: /^\d{4}-\d\d-\d\d$/.test(v.date) ? v.date : '', at: n(v.at), score: n(v.score), tens: n(v.tens), max: n(v.max) };
    if (v.manual) return { ...o, manual: true };
    return { ...o, xs: n(v.xs), def: card(v.def), photo: v.photo ? txt(v.photo) : null, W: n(v.W), H: n(v.H), bulls: v.bulls.map(b => ({ cx: n(b.cx), cy: n(b.cy), ux: n(b.ux), uy: n(b.uy), vx: n(b.vx), vy: n(b.vy), off: !!b.off })), shots: v.shots.map(s => ({ x: n(s.x), y: n(s.y) })) }; },
  photos: v => Uint8Array.from(atob(v), c => c.charCodeAt(0)).buffer };
async function restore(file) {
  const lines = (await file.text()).split('\n').filter(Boolean), head = JSON.parse(lines[0]);
  if (head.app !== HEAD.app || head.version !== 1) throw new Error('not a backup');
  if (JSON.parse(lines.at(-1)).end !== true) throw new Error('cut short');
  const rows = lines.slice(1, -1).map(l => { const [k, id, v] = JSON.parse(l); if (!Object.hasOwn(CLEAN, k) || typeof id !== 'string' || !id || id.length > 80 || id === '__proto__') throw new Error('bad record'); return [k, id, CLEAN[k](v)]; });
  persist(); await tx([...KINDS, 'photos'], 'readwrite', t => { for (const [k, id, v] of rows) t.objectStore(k).put(v, id); });
  for (const k of KINDS) await tell(k);
  return rows.filter(r => r[0] === 'results').length;
}
window.store = { backup, restore };
}
