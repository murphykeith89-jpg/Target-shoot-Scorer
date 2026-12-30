// Drives the whole flow against an in-memory stand-in for the page's database. Run: node ui.js <folder for screenshots>
const { chromium } = require('playwright'), out = process.argv[2] || '.';
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  p.on('pageerror', e => console.log('PAGE ERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('console:', m.text()));
  await p.addInitScript(() => { const S = {}, L = {}; const fire = k => (L[k] || []).forEach(f => f({ docs: Object.entries(S[k] || {}).map(([id, v]) => ({ id, exists: true, data: () => v })) }));
    window.S = S; window.claude = { use: async n => n === 'db' ? { doc: q => { const [k, i] = q.split('/'); return { set: async v => { (S[k] ||= {})[i] = structuredClone(v); fire(k); }, delete: async () => { delete S[k][i]; fire(k); } }; }, collection: k => ({ onSnapshot: f => { (L[k] ||= []).push(f); setTimeout(() => fire(k), 20); } }) } : n === 'assets' ? { upload: async () => ({ id: 'photo1' }), delete: async () => {} } : n === 'sample' ? Object.assign(() => {}, { limits: async () => ({ images: { maxCount: 5 } }), json: async (q, o) => { window.Q = q; window.NP = o.images.length; await new Promise(r => setTimeout(r, 60)); if (window.R?.code) throw window.R; return window.R || { shooter: null, team: null }; } }) : null }; });
  await p.goto('file://' + __dirname + '/index.html'); await p.waitForTimeout(400);
  const shot = n => p.screenshot({ path: `${out}/${n}.png` });
  await shot('1-empty');
  const wide = async n => { const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 390) console.log('TOO WIDE', n, w); };
  const upload = async (card, seed, who) => {
    await p.click('nav a[href="#score"]'); await p.selectOption('#card', card); 
    const url = await p.evaluate(([c, s]) => __t.practice(__t.PRE.find(x => x.id === c), s).toDataURL('image/png'), [card, seed]);
    await p.setInputFiles('#pick', { name: 'c.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') });
    await p.waitForSelector('#edit:not([hidden])'); await p.waitForTimeout(300);
    if (who) { const has = await p.evaluate(w => [...document.querySelectorAll('#who option')].find(o => o.textContent === w)?.value, who);
      await p.selectOption('#who', has || '+'); if (!has) await p.fill('#newname', who); await wide('edit ' + card); await p.click('#save'); await p.waitForSelector('#edit', { state: 'hidden' }); await p.waitForTimeout(150); }
  };
  await upload('ap10', 7, 'Shooter A'); await upload('ap10', 99, 'Shooter B'); await upload('ap10', 1234, 'Shooter A'); await upload('ar10', 7, 'Shooter C');
  await wide('league'); await p.waitForTimeout(4600); await shot('2-league'); console.log(await p.innerText('#table'));
  // editing: open, delete a marker, undo, add a marker by tapping, drag it
  await upload('ap10', 7); await p.waitForTimeout(200); await p.evaluate(() => document.querySelector('.total').scrollIntoView()); await shot('3-edit');
  const n = () => p.evaluate(() => __t.state().shots.length), sum = () => p.innerText('#sum'); console.log('start', await n(), await sum());
  const pos = await p.evaluate(() => { const s = __t.state().shots[0], m = document.querySelector('#view').getScreenCTM(), q = new DOMPoint(s.x, s.y).matrixTransform(m); return [q.x, q.y]; });
  await p.mouse.move(...pos); await p.mouse.down(); await p.mouse.move(pos[0] + 30, pos[1] + 30, { steps: 4 }); await shot('4-drag'); await p.mouse.up(); console.log('dragged', await n(), await sum());
  await p.click('#undo'); console.log('undone', await n(), await sum());
  await p.mouse.click(...pos); await p.click('#del'); console.log('removed', await n(), await sum(), '|', await p.innerText('#sumnote'));
  await p.mouse.click(...pos); console.log('tapped back', await n(), await sum());
  await p.click('#m-rings'); await p.waitForTimeout(100); await shot('5-rings');
  await p.click('#m-shots'); await p.click('#zoom'); await p.waitForTimeout(100); await shot('5b-zoom');
  await p.click('#cancel'); await p.click('#cancel');
  await upload('ar10', 7); await p.evaluate(() => document.querySelector('.total').scrollIntoView()); await shot('6-multi'); await p.click('#bulls [data-b="2"]'); await p.waitForTimeout(100); await shot('7-bull'); await p.click('#count'); console.log('left out', await p.innerText('#sumnote')); await p.click('#cancel'); await p.click('#cancel');
  await p.click('nav a[href="#cards"]'); await p.click('#results .item'); await p.waitForTimeout(200); console.log('reopened', await n(), await sum()); await p.click('#save'); await p.waitForTimeout(200);
  console.log('results kept', await p.evaluate(() => Object.keys(S.results).length));
  await p.click('nav a[href="#setup"]'); await p.click('[data-c="n25"]'); await wide('setup'); await shot('8-type'); await p.click('#f-x');
  await p.click('#lnew'); await p.fill('#f-name', 'Spring <b>league</b>'); await p.click('#dlg .go'); await p.waitForTimeout(100); console.log('new league:', await p.innerText('#title'), await p.evaluate(() => Object.values(S.leagues).map(l => l.name)));
  // names read from the card
  const note = async () => (await p.innerText('#names')) + ' -> ' + await p.evaluate(() => ['who', 'team'].map(i => document.getElementById(i).selectedOptions[0].textContent).join(' / ') + ' / ' + newname.value + ' / ' + newteam.value);
  const reads = async R => { await p.evaluate(r => { window.R = r; }, R); await upload('ap10', 7); await p.waitForTimeout(150); console.log('READ', await note()); };
  const save = async () => { await p.click('#save'); await p.waitForSelector('#edit', { state: 'hidden' }); await p.waitForTimeout(100); };
  await reads({ shooter: 'Shooter D', shooterNo: null, team: 'Town <i>A</i>', teamNo: null, sure: true }); await p.evaluate(() => names.scrollIntoView()); await shot('10-names'); await wide('names'); await save();
  await reads({ shooter: 'S. D', shooterNo: 4, team: 'town i a i', teamNo: 99, sure: false }); await save();
  await reads({ shooter: 'shooter a', shooterNo: null, team: 'Village', teamNo: null, sure: true }); await save();
  await reads({ code: 'upstream_error' }); await p.click('#cancel'); await p.click('#cancel');
  await reads('nonsense'); await p.click('#cancel'); await p.click('#cancel');
  console.log('images', await p.evaluate(() => NP), 'teams', await p.evaluate(() => Object.values(S.teams).map(t => t.name)), 'shooters', await p.evaluate(() => Object.values(S.shooters).map(t => t.name)));
  await p.click('nav a[href="#league"]'); await p.click('[data-v=team]'); await p.waitForTimeout(4600); console.log(await p.innerText('#table')); await shot('11-teams'); await p.click('[data-v=shooter]'); await shot('12-shooters');
  await p.click('nav a[href="#cards"]'); await p.click('#results .item'); console.log('reopened', await note(), await p.isVisible('#names')); await p.click('nav a[href="#score"]'); await p.click('#save'); await p.waitForTimeout(100);
  await p.evaluate(() => location.hash = 'score'); await p.click('#manual'); await p.selectOption('#f-team', ''); await p.fill('#f-score', '88'); await p.click('#dlg .go'); await p.waitForTimeout(100); console.log('manual, no team', await p.evaluate(() => Object.values(S.results).at(-1).score), 'dialog open', await p.evaluate(() => dlg.open));
  await p.click('nav a[href="#setup"]');
  await p.emulateMedia({ colorScheme: 'dark' }); await shot('9-setup-dark');
  await b.close();
})();
