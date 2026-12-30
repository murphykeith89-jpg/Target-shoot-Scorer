// Draws cards with known holes, distorts them like a phone photo, and checks the reading. Run: node test.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  p.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await p.goto('file://' + __dirname + '/index.html#score');
  const r = await p.evaluate(() => {
    const out = [];
    for (const card of __t.PRE) for (const tilt of [0, 1]) for (const seed of [7, 99, 1234]) {
      // capture true hole centres by hooking the arc calls that draw holes
      const P = CanvasRenderingContext2D.prototype, arc = P.arc, fill = P.fill, truth = []; let last;
      P.arc = function (x, y, r, ...a) { last = [x, y]; return arc.call(this, x, y, r, ...a); };
      P.fill = function () { if (this.fillStyle === '#3f8fd0') truth.push(last); return fill.call(this); };
      const src = __t.practice(card, seed); P.arc = arc; P.fill = fill;
      const T = tilt ? [.94, .10, -.07, .86, 150, 40] : [1, 0, 0, 1, 0, 0];
      const c = document.createElement('canvas'); c.width = src.width + (tilt ? 200 : 0); c.height = src.height + (tilt ? 200 : 0);
      const g = c.getContext('2d'); g.fillStyle = '#5d4a38'; g.fillRect(0, 0, c.width, c.height); g.setTransform(...T); if (tilt) g.filter = 'blur(1.2px)'; g.drawImage(src, 0, 0); g.resetTransform(); g.filter = 'none';
      if (tilt) { const s = g.createLinearGradient(0, 0, c.width, c.height); s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = s; g.fillRect(0, 0, c.width, c.height); }
      const img = g.getImageData(0, 0, c.width, c.height); if (tilt) for (let i = 0; i < img.data.length; i++) if (i % 4 < 3) img.data[i] += (Math.random() - .5) * 24;
      const t0 = performance.now(), bulls = Detect.findBulls(img, card), shots = bulls.flatMap((q, i) => Detect.findShots(img, q, card, bulls.filter((_, j) => j !== i))), ms = performance.now() - t0;
      const real = truth.map(([x, y]) => [T[0] * x + T[2] * y + T[4], T[1] * x + T[3] * y + T[5]]);
      const near = (x, y) => bulls.reduce((a, q) => Math.hypot(...Detect.toMM(q, x, y)) < Math.hypot(...Detect.toMM(a, x, y)) ? q : a, bulls[0]);
      const sc = a => bulls.length ? a.reduce((s, [x, y]) => s + Detect.score(card, near(x, y), x, y).v, 0) : null;
      // true score from the flat drawing geometry
      const flat = Detect.findBulls(src.getContext('2d').getImageData(0, 0, src.width, src.height), card);
      const tr = truth.reduce((s, [x, y]) => { const q = flat.reduce((a, q) => Math.hypot(x - q.cx, y - q.cy) < Math.hypot(x - a.cx, y - a.cy) ? q : a, flat[0]); return s + Detect.score(card, q, x, y).v; }, 0);
      const miss = real.filter(([x, y]) => !shots.some(s => Math.hypot(...Detect.toMM(near(x, y), s.x, s.y).map((v, i) => v - Detect.toMM(near(x, y), x, y)[i])) < card.hole * .35)).length;
      out.push(`${card.id} ${tilt ? 'tilted' : 'flat  '} bulls ${bulls.length}/${card.bulls} shots ${shots.length}/${truth.length} misplaced ${miss} score ${sc(shots.map(s => [s.x, s.y]))} true ${tr} ${Math.round(ms)}ms`);
    }
    return out;
  });
  console.log(r.join('\n'));
  await b.close();
})();
