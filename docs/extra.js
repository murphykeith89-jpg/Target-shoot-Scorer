// Offline version only: backup and restore, the install hint and the offline-ready message.
{
const { $, toast } = window.app, get = k => { try { return localStorage.getItem(k); } catch {} }, set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`; };
const last = () => { const t = +get('target-league-backup'); $('b-last').textContent = t ? `Last backup: ${new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'No backup made yet.'; };
let file = null;
const make = photos => async () => {
  toast('Preparing the backup…');
  try { const b = await window.store.backup(photos); file = new File([b], `target-league-${day()}.json`, { type: 'application/json' }); $('b-size').textContent = `Backup ready, ${(b.size / 1048576).toFixed(1)} MB. Save it somewhere other than this phone, such as iCloud or Google Drive.`; $('b-ready').hidden = false; $('b-save').focus(); $('toast').hidden = true; }
  catch (e) { console.error(e); toast('The backup couldn’t be made. Try the one without photos.'); }
};
$('b-all').onclick = make(true); $('b-lite').onclick = make(false);
$('b-save').onclick = async () => {
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    set('target-league-backup', Date.now()); $('b-ready').hidden = true; last();
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('The file couldn’t be saved. Try again.'); } }
};
$('b-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const c = await window.store.restore(f); toast(`Backup restored: ${c} ${c === 1 ? 'card' : 'cards'}`); }
  catch (x) { console.error(x); toast('That isn’t a complete Target league backup, so nothing was changed.'); }
};
last();
const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!app && !get('target-league-hint')) { $('install').hidden = false; $('i-how').textContent = /iPhone|iPad/.test(navigator.userAgent) ? 'In Safari, tap Share, then Add to Home Screen. Do this before saving scores: the installed app keeps its own.' : 'Open your browser’s menu and choose Install app or Add to Home screen.'; }
$('i-no').onclick = () => { set('target-league-hint', 1); $('install').hidden = true; };
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(e => { console.error(e); $('b-off').textContent = 'Offline use couldn’t be set up. Reopen the app while you have a connection.'; });
  navigator.serviceWorker.ready.then(() => $('b-off').textContent = 'Ready to use without a connection.');
} else $('b-off').textContent = 'This browser can’t run the app offline.';
}
