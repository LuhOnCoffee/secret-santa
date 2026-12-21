// Browser test, headless (no window). Makes a draw on the real page, opens every link in a fresh page and checks
// it shows that person's draw and nobody else's; then checks rules, messages, reload and "start over".
// Run: node test/links.test.js [page address]
//   PLAYWRIGHT=<path to a playwright module>  CHROME=<path to a headless Chromium>  N=<people, default 11>
const path = require('path'), assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const N = +(process.env.N || 11);
const page0 = process.argv[2] || 'file://' + path.join(__dirname, '..', 'index.html');
const numbers = Array.from({ length: N }, (_, i) => String(i + 1));

async function drawOn(page, { showMap = false, names = numbers } = {}) {
  await page.goto(page0);
  await page.fill('#names', names.join('\n'));
  if (showMap) await page.check('#show-map');
  await page.click('#draw-btn');
  const links = await page.$$eval('#links code', cs => cs.map(c => c.textContent));
  const map = await page.$$eval('#map tr', trs => trs.slice(1).map(tr => [...tr.cells].map(c => c.textContent)));
  return { links, map };
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
  try {
    // 1. A draw with the who-drew-whom table on, then every link opened alone.
    const org = await browser.newPage();
    await org.goto(page0);
    assert.ok(await org.isVisible('#start') && !(await org.isVisible('#reveal')));
    const { links, map } = await drawOn(org, { showMap: true });
    assert.strictEqual(map.length, N); assert.strictEqual(links.length, N);
    assert.deepStrictEqual(map.map(r => +r[1]).sort((a, b) => a - b), numbers.map(Number));
    console.log('giver | drew | the link, opened alone, shows');
    for (let i = 0; i < N; i++) {
      const [giver, receiver] = map[i];
      assert.notStrictEqual(giver, receiver);
      const p = await browser.newPage();
      await p.goto(links[i]);
      assert.ok(await p.isVisible('#reveal') && !(await p.isVisible('#start')));
      assert.strictEqual(await p.textContent('#reveal-receiver'), ''); // before the tap the name is not in the page
      assert.ok(!(await p.isVisible('#reveal-result')));
      assert.strictEqual(await p.textContent('#reveal-giver'), giver);
      await p.click('#reveal-btn');
      const shown = await p.textContent('#reveal-receiver');
      assert.strictEqual(shown, receiver);
      assert.strictEqual(await p.textContent('#links'), ''); // nothing of anyone else's draw
      assert.strictEqual(await p.textContent('#map'), '');
      console.log(`${giver.padStart(5)} | ${receiver.padStart(4)} | "Hello ${giver}" then "To ${shown}"`);
      await p.close();
    }

    // 2. Broken or altered links show the error and no name.
    for (const bad of ['#nonsense', links[0].slice(0, -1) + (links[0].endsWith('0') ? '1' : '0'), links[0].slice(0, -10)]) {
      const p = await browser.newPage();
      await p.goto(bad.startsWith('#') ? page0 + bad : bad);
      assert.ok(await p.isVisible('#bad') && !(await p.isVisible('#reveal')));
      await p.close();
    }
    console.log('altered and broken links: all show "not valid", no name');

    // 3. Paste-in fallback.
    const f = await browser.newPage();
    await f.goto(page0);
    await f.fill('#code-input', links[4].replace(/^.*#/, ''));
    await f.click('#code-btn'); await f.click('#reveal-btn');
    assert.strictEqual(await f.textContent('#reveal-receiver'), map[4][1]);
    console.log('paste-in code: works');

    // 4. Default mode: links only, no who-drew-whom table.
    const real = await browser.newPage();
    const plain = await drawOn(real);
    assert.strictEqual(await real.textContent('#map'), '');
    assert.strictEqual(plain.links.length, N);
    console.log(`default mode: ${N} links, no who-drew-whom table`);

    // 5. The draw survives a reload; "Start over" asks first, then clears it.
    real.on('dialog', d => d.accept());
    await real.reload();
    assert.deepStrictEqual(await real.$$eval('#links code', cs => cs.map(c => c.textContent)), plain.links);
    assert.ok(!(await real.isVisible('#draw-btn')));
    await real.click('#restart-btn');
    assert.ok(await real.isVisible('#restart-confirm'));
    await real.click('#restart-no');
    assert.strictEqual((await real.$$('#links code')).length, N);
    await real.click('#restart-btn'); await real.click('#restart-yes');
    assert.ok(await real.isVisible('#draw-btn') && !(await real.isVisible('#out')));
    await real.reload();
    assert.ok(await real.isVisible('#draw-btn') && !(await real.isVisible('#out')));
    console.log('reload keeps the same links; start over asks first, then clears');

    // 6. Rules: a couple never draw each other; an impossible set is refused in plain words.
    const r = await browser.newPage();
    await r.goto(page0);
    await r.click('#sample-btn');
    await r.click('#rule-add');
    await r.selectOption('#rules .rule select >> nth=0', 'Ada');
    await r.selectOption('#rules .rule select >> nth=1', 'Bo');
    await r.check('#show-map');
    for (let t = 0; t < 25; t++) {
      await r.click('#draw-btn');
      const m = Object.fromEntries(await r.$$eval('#map tr', trs => trs.slice(1).map(tr => [...tr.cells].map(c => c.textContent))));
      assert.ok(m.Ada !== 'Bo' && m.Bo !== 'Ada' && Object.keys(m).length === 8);
      await r.click('#restart-btn'); await r.click('#restart-yes');
    }
    await r.fill('#names', 'Ada\nBo'); await r.dispatchEvent('#names', 'change');
    await r.selectOption('#rules .rule select >> nth=0', 'Ada'); await r.selectOption('#rules .rule select >> nth=1', 'Bo');
    await r.click('#draw-btn');
    assert.match(await r.textContent('#draw-error'), /no possible draw/);
    await r.click('#rule-add'); await r.click('#draw-btn');
    assert.match(await r.textContent('#draw-error'), /not finished/);
    console.log('rules: kept in 25 draws; impossible and unfinished rules refused with a message');

    // 7. Messages: name, budget and link; "copy all" is one "Name: link" line each.
    const ctx = await browser.newContext(); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    const c = await ctx.newPage();
    await c.goto(page0); await c.click('#sample-btn'); await c.fill('#budget', '$20'); await c.click('#draw-btn');
    const cl = await c.$$eval('#links code', cs => cs.map(x => x.textContent));
    await c.click('#links .row >> nth=0 >> text=Copy message');
    let clip = await c.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (clip === null) console.log('messages: clipboard not readable here, skipped');
    else {
      assert.ok(clip.startsWith('Hi Ada!') && clip.includes('Gift budget: $20') && clip.endsWith(cl[0]));
      await c.click('#copy-all');
      clip = await c.evaluate(() => navigator.clipboard.readText());
      assert.deepStrictEqual(clip.split('\n'), ['Ada', 'Bo', 'Cy', 'Dita', 'Emre', 'Fen', 'Gus', 'Hana'].map((n, i) => n + ': ' + cl[i]));
      console.log('messages: name, budget and link in each; copy all gives one "Name: link" line each');
    }
    console.log('links test: PASS');
  } finally { await browser.close(); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
