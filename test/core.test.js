// Tests the draw and the codes, on the same file the page loads.
// Run: node test/core.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const S = require('../js/core.js');
const html = ['index.html', 'js/core.js', 'js/app.js'].map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');

const N = 11, RUNS = 200000;
let selfDraws = 0, notPerm = 0;
const counts = Array.from({ length: N }, () => new Array(N).fill(0));
const cycleKinds = new Set();
for (let r = 0; r < RUNS; r++) {
  const p = S.draw(N);
  if (p.length !== N || new Set(p).size !== N || p.some(x => x < 0 || x >= N)) notPerm++;
  const seen = new Array(N).fill(false), cyc = [];
  for (let i = 0; i < N; i++) {
    if (p[i] === i) selfDraws++;
    counts[i][p[i]]++;
    if (!seen[i]) { let len = 0, j = i; while (!seen[j]) { seen[j] = true; j = p[j]; len++; } cyc.push(len); }
  }
  cycleKinds.add(cyc.sort((a, b) => a - b).join('+'));
}
const expected = RUNS / (N - 1);
let min = Infinity, max = 0;
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) { min = Math.min(min, counts[i][j]); max = Math.max(max, counts[i][j]); }
console.log(`draws run:                         ${RUNS}`);
console.log(`draws where someone drew themself: ${selfDraws}`);
console.log(`draws that were not a full 1-to-1: ${notPerm}`);
console.log(`each giver->receiver pair expected ${expected.toFixed(0)} times; seen between ${min} and ${max}`);
console.log(`different group shapes seen:       ${cycleKinds.size} (one big circle is only one of them)`);
assert.strictEqual(selfDraws, 0);
assert.strictEqual(notPerm, 0);
assert.ok(min > expected * 0.95 && max < expected * 1.05, 'spread too uneven');
assert.ok(cycleKinds.size > 1);

// Codes: round trip, fixed length, safe characters, tamper detection.
const names = Array.from({ length: N }, (_, i) => String(i + 1));
const rows = S.makeDraw(names);
for (const r of rows) {
  assert.deepStrictEqual(S.decode(r.code), { giver: r.giver, receiver: r.receiver });
  assert.strictEqual(r.code.length, 97);
  assert.ok(/^[a-z0-9]+$/.test(r.code));
  assert.ok(!r.code.includes(r.receiver + ',') );
}
assert.strictEqual(S.decode(S.encode('Élodie-Anne B.', 'x'.repeat(20))).giver, 'Élodie-Anne B.');
assert.strictEqual(S.encode('1', '2').length, S.encode('A long name here 123', 'Another long name 45').length);
let caught = 0, tries = 0;
for (const r of rows) for (let pos = 1; pos < r.code.length; pos++) {
  const c = r.code[pos] === '0' ? '1' : '0';
  const bad = r.code.slice(0, pos) + c + r.code.slice(pos + 1);
  tries++; const d = S.decode(bad);
  if (!d) caught++;
}
console.log(`altered codes rejected:            ${caught} of ${tries}`);
for (const junk of ['', 's', 'hello', 's' + 'g'.repeat(96), rows[0].code.slice(0, 50), '../x', '<script>']) assert.strictEqual(S.decode(junk), null);
assert.throws(() => S.cleanNames('a'));
assert.throws(() => S.cleanNames('Ann\nann'));
assert.throws(() => S.cleanNames('a\n' + 'b'.repeat(21)));
assert.deepStrictEqual(S.cleanNames(' 1 \n\n2\r\n3'), ['1', '2', '3']);
// The shipped files must hold no draw: no code-like string anywhere in them.
assert.ok(!/s[0-9a-f]{96}/.test(html));
console.log('core tests: PASS');

// Codes made by the first released version must open for ever: links already sent depend on it.
const fixed = require('./fixtures-v1.json');
for (const f of fixed) assert.deepStrictEqual(S.decode(f.code), { giver: f.giver, receiver: f.receiver });
console.log(`codes from the first version still open: ${fixed.length} of ${fixed.length}`);

// "Must not draw" rules: never broken, still one-to-one, and every allowed pair still comes up.
{
  const n = 12, forbidden = [[0, 1], [1, 0], [2, 3], [3, 2], [4, 5], [5, 4], [6, 0]];
  const bad = new Set(forbidden.map(f => f.join('>'))), seenPair = new Set();
  let broken = 0, notPerm2 = 0;
  for (let r = 0; r < 100000; r++) {
    const p = S.drawWithRules(n, forbidden);
    if (new Set(p).size !== n) notPerm2++;
    p.forEach((x, i) => { if (x === i || bad.has(i + '>' + x)) broken++; seenPair.add(i + '>' + x); });
  }
  console.log(`draws with rules:                  100000, rules broken ${broken}, not 1-to-1 ${notPerm2}`);
  assert.strictEqual(broken, 0); assert.strictEqual(notPerm2, 0);
  assert.strictEqual(seenPair.size, n * (n - 1) - forbidden.length);
  // Rules so tight that only one draw is left: it is found.
  const one = S.drawWithRules(3, [[0, 2], [1, 0], [2, 1]]);
  assert.deepStrictEqual(one, [1, 2, 0]);
  // A chain of 30 where each person may draw only the next one: far too tight for shuffling, found by the search.
  const tight = []; for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) if (j !== (i + 1) % 30 && j !== i) tight.push([i, j]);
  assert.deepStrictEqual(S.drawWithRules(30, tight), Array.from({ length: 30 }, (_, i) => (i + 1) % 30));
  // Impossible rules are refused with a plain message.
  assert.throws(() => S.drawWithRules(3, [[0, 1], [0, 2]]), /no possible draw/);
  assert.throws(() => S.drawWithRules(4, [[0, 3], [1, 3], [2, 3]]), /no possible draw/);
  const viaNames = S.makeDraw(['Ada', 'Bo', 'Cy'], [{ giver: 'Ada', receiver: 'Bo' }]);
  assert.strictEqual(viaNames[0].receiver, 'Cy');
  assert.throws(() => S.makeDraw(['Ada', 'Bo'], [{ giver: 'Ada', receiver: 'Zed' }]), /not in the list/);
  console.log('rules tests: PASS');
}
