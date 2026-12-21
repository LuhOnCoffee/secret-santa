// Screenshots of every view (light and dark, phone and laptop) into test/shots/, plus layout measurements:
// no sideways scroll, no wrapped button, no text under 12 px, every control at least 44 px tall.
// Run: node test/shots.js      PLAYWRIGHT=<path to a playwright module>  CHROME=<path to a headless Chromium>
const path = require('path'), fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const S = require('../js/core.js');
const page0 = 'file://' + path.join(__dirname, '..', 'index.html');
const out = path.join(__dirname, 'shots'); fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
  const code = S.encode('Dita', 'Emre');
  const problems = [];
  for (const scheme of ['light', 'dark']) for (const [w, h] of [[390, 780], [1366, 850], [320, 640], [1920, 1000]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const tag = `${scheme}-${w}`;
    const measure = async (p, view) => {
      const r = await p.evaluate(() => {
        const res = { scroll: document.documentElement.scrollWidth > innerWidth, wrapped: [], small: [], low: [], font: document.fonts.check('800 20px "Bricolage Grotesque"') };
        for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (!r.width) continue;
          if (r.height > 60) res.wrapped.push(b.textContent); if (r.height < 44) res.low.push(b.textContent + ' ' + r.height); }
        for (const e of document.querySelectorAll('input[type=text],textarea,select,summary')) { const r = e.getBoundingClientRect(); if (r.width && r.height < 44) res.low.push(e.id || e.tagName); }
        for (const e of document.querySelectorAll('p,label,span,strong,code,td,th,h1,h2,h3,button,select,summary,a')) { const r = e.getBoundingClientRect(); if (!r.width) continue;
          if (parseFloat(getComputedStyle(e).fontSize) < 12) res.small.push(e.tagName);
          if (r.right > innerWidth + 0.5 || r.left < -0.5) res.wrapped.push('off-edge ' + e.tagName + ' ' + e.textContent.slice(0, 20)); }
        return res; });
      if (r.scroll || r.wrapped.length || r.small.length || r.low.length || !r.font) problems.push(`${tag} ${view}: ${JSON.stringify(r)}`);
    };
    const shot = (p, name, full = true) => p.screenshot({ path: path.join(out, `${name}-${tag}.png`), fullPage: full });
    const keep = w === 390 || w === 1366;

    const p = await ctx.newPage();
    await p.goto(page0); await p.evaluate(() => document.fonts.ready);
    await p.click('#sample-btn'); await p.click('#rule-add');
    await p.selectOption('#rules .rule select >> nth=0', 'Ada'); await p.selectOption('#rules .rule select >> nth=1', 'Bo');
    await p.fill('#budget', '$20');
    await p.click('summary'); await p.fill('#base-url', 'https://example.org/secret-santa/'); await p.click('summary'); await p.mouse.move(2, 2);
    await measure(p, 'form'); if (keep) await shot(p, 'form');
    await p.click('#draw-btn'); await p.mouse.move(2, 2);
    await measure(p, 'links'); if (keep) await shot(p, 'links');
    await p.click('#restart-btn'); await measure(p, 'start-over');

    const q = await ctx.newPage();
    await q.goto(page0 + '#' + code); await q.evaluate(() => document.fonts.ready);
    await measure(q, 'reveal-before'); if (w === 390) await shot(q, 'reveal-before', false);
    await q.click('#reveal-btn'); await q.waitForTimeout(700); await q.mouse.move(2, 2);
    await measure(q, 'reveal-after'); if (keep) await shot(q, 'reveal-after', false);

    const b = await ctx.newPage();
    await b.goto(page0 + '#nonsense'); await measure(b, 'bad'); if (w === 390) await shot(b, 'bad', false);
    await ctx.close();
  }
  // Long names: the worst case for the tag and the greeting.
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } }); const p = await ctx.newPage();
  await p.goto(page0 + '#' + S.encode('Marie-Antoinette B.', 'Jean-Christophe Dub.')); await p.click('#reveal-btn'); await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(out, 'reveal-longnames-320.png'), fullPage: true });
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push('long names: sideways scroll at 320');
  // Reduced motion: nothing animates.
  const rm = await browser.newContext({ viewport: { width: 390, height: 780 }, reducedMotion: 'reduce' }); const q = await rm.newPage();
  await q.goto(page0 + '#' + code); await q.click('#reveal-btn');
  if (await q.evaluate(() => document.getAnimations().length)) problems.push('reduced motion: an animation ran');
  console.log(problems.length ? 'PROBLEMS\n' + problems.join('\n') : 'layout: no sideways scroll, no wrapped button, no text under 12 px, every control 44 px or taller, typeface loaded, still under reduced motion (320 to 1920 px, light and dark)');
  await browser.close(); process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
