// Runs the offline app from a local web server, then switches the server off. Run: node offline-test.js <folder for screenshots>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), out = process.argv[2] || '.';
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const serve = port => new Promise(ok => { const s = http.createServer((q, r) => { let f = q.url.split('?')[0].replace('/app/', '/'); if (f === '/') f = '/index.html'; const p = path.join(__dirname, 'docs', f); if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[p.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(p)); }).listen(port, () => ok(s)); });
(async () => {
  const s = await serve(0), url = `http://localhost:${s.address().port}/app/`, b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true });
  let p = await c.newPage(); const watch = p => { p.on('pageerror', e => console.log('PAGE ERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('console:', m.text())); }; watch(p);
  const away = []; c.on('request', r => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) away.push(r.url()); });
  await p.goto(url); await p.waitForFunction(() => document.getElementById('b-off').textContent.startsWith('Ready')); await p.screenshot({ path: `${out}/o1.png` });
  s.closeAllConnections(); await new Promise(r => s.close(r)); console.log('server off');
  await p.close(); p = await c.newPage(); watch(p); await p.goto(url + '?x=1#score'); console.log('opened offline:', await p.innerText('#title'), await p.innerText('#sub'), 'fonts', await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(f => f.status === 'loaded').length; }));
  const card = await p.evaluate(() => __t.practice(__t.PRE[1], 7).toDataURL('image/jpeg', .9));
  await p.selectOption('#card', 'ap10'); await p.setInputFiles('#pick', { name: 'c.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(card.split(',')[1], 'base64') }); await p.waitForSelector('#edit:not([hidden])');
  await p.selectOption('#who', '+'); await p.fill('#newname', 'Zoë Łuk'); await p.selectOption('#team', '+'); await p.fill('#newteam', 'Team A'); console.log('names line hidden', !(await p.isVisible('#names'))); await p.click('#save'); await p.waitForSelector('#edit', { state: 'hidden' });
  await p.reload(); await p.waitForTimeout(300); const table = await p.evaluate(() => { location.hash = 'league'; return document.getElementById('table').innerText; }); console.log('after reload:', JSON.stringify(table));
  const photo = async p => { await p.evaluate(() => location.hash = 'cards'); await p.click('#results .item'); await p.waitForTimeout(300); const ok = await p.evaluate(async () => { const i = new Image(); i.src = document.querySelector('#view image').getAttribute('href'); await i.decode(); return i.naturalWidth; }); return `photo ${ok}px, score ${await p.innerText('#sum')}`; };
  console.log(await photo(p));
  const save = async (p, id) => { await p.evaluate(() => { location.hash = 'setup'; navigator.canShare = undefined; }); await p.click(id); await p.waitForSelector('#b-ready:not([hidden])'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#b-save')]); return fs.readFileSync(await d.path()); };
  const full = await save(p, '#b-all'), lite = await save(p, '#b-lite'); console.log('backup bytes', full.length, lite.length, await p.innerText('#b-last')); await p.evaluate(() => document.getElementById('b-all').scrollIntoView()); await p.screenshot({ path: `${out}/o2.png` });
  // restore on a "new phone"
  const s2 = await serve(new URL(url).port), c2 = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await c2.newPage(); watch(q); await q.goto(url + '#setup');
  const put = async (n, buf) => { await q.setInputFiles('#b-file', { name: n, mimeType: 'application/json', buffer: buf }); await q.waitForTimeout(400); console.log(n, '->', await q.innerText('#toast')); };
  await put('junk', Buffer.from('hello')); await put('cut short', full.subarray(0, full.length - 40));
  await put('hostile', Buffer.from('{"app":"target-league","version":1}\n["__proto__","a",{}]\n{"end":true}\n'));
  console.log('still empty', await q.innerText('#sub')); await put('good', full); await put('good again', full);
  console.log('restored', JSON.stringify(await q.evaluate(() => document.getElementById('table').innerText || document.getElementById('table').textContent)), await photo(q));
  console.log('width ok', await q.evaluate(() => document.documentElement.scrollWidth <= 390), 'outside requests', away.length);
  s2.closeAllConnections(); s2.close(); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
