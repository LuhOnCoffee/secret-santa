// Secret Santa core: the draw and the link codes. No page code in here, so node can test it as it ships.
var SantaCore = (function () {
  var NAME_MAX = 20;          // bytes per name (UTF-8)
  var BLOCK = 2 * NAME_MAX + 2; // [len][giver][len][receiver] + random padding: always 42 bytes
  var SALT = 4, SUM = 2;
  var enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

  function randomBytes(n) { var b = new Uint8Array(n); crypto.getRandomValues(b); return b; }

  // Unbiased random integer in [0, n) by rejection sampling.
  function randomInt(n) {
    var limit = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }

  // Returns p where person i gives to person p[i]. Uniform over all draws with nobody drawing themselves:
  // shuffle fairly, and start again whenever anyone would draw themselves.
  function draw(n) {
    if (n < 2) throw new Error('Need at least 2 participants.');
    for (;;) {
      var p = [], i, j, t, ok = true;
      for (i = 0; i < n; i++) p.push(i);
      for (i = n - 1; i > 0; i--) { j = randomInt(i + 1); t = p[i]; p[i] = p[j]; p[j] = t; }
      for (i = 0; i < n; i++) if (p[i] === i) { ok = false; break; }
      if (ok) return p;
    }
  }

  function keystream(salt, n) {
    // Small scrambler seeded by the salt. This hides the names from a glance; it is not strong encryption.
    var s = (salt[0] | salt[1] << 8 | salt[2] << 16 | salt[3] << 24) >>> 0 || 0x9e3779b9, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      out[i] = (s >>> 11) & 255;
    }
    return out;
  }

  function checksum(bytes) {
    var a = 1, b = 0;
    for (var i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 251; b = (b + a) % 251; }
    return [a, b];
  }

  // Code = "s" + hex of [4 salt bytes][scrambled 42-byte block + 2 check bytes]. Always 97 characters,
  // letters and digits only, whatever the names are.
  function encode(giver, receiver) {
    var g = enc.encode(giver), r = enc.encode(receiver);
    if (!g.length || !r.length || g.length > NAME_MAX || r.length > NAME_MAX) throw new Error('Name too long or empty.');
    var plain = randomBytes(BLOCK + SUM);
    plain[0] = g.length; plain.set(g, 1);
    plain[1 + g.length] = r.length; plain.set(r, 2 + g.length);
    var sum = checksum(plain.subarray(0, BLOCK));
    plain[BLOCK] = sum[0]; plain[BLOCK + 1] = sum[1];
    var salt = randomBytes(SALT), ks = keystream(salt, plain.length), hex = '';
    for (var i = 0; i < SALT; i++) hex += (salt[i] + 256).toString(16).slice(1);
    for (i = 0; i < plain.length; i++) hex += ((plain[i] ^ ks[i]) + 256).toString(16).slice(1);
    return 's' + hex;
  }

  // Returns {giver, receiver} or null if the code is not a valid one.
  function decode(code) {
    try {
      code = String(code).trim().replace(/^.*#/, '').toLowerCase();
      if (!/^s[0-9a-f]+$/.test(code) || code.length !== 1 + 2 * (SALT + BLOCK + SUM)) return null;
      var all = new Uint8Array((code.length - 1) / 2);
      for (var i = 0; i < all.length; i++) all[i] = parseInt(code.substr(1 + 2 * i, 2), 16);
      var salt = all.subarray(0, SALT), body = all.subarray(SALT), ks = keystream(salt, body.length);
      var plain = new Uint8Array(body.length);
      for (i = 0; i < body.length; i++) plain[i] = body[i] ^ ks[i];
      var sum = checksum(plain.subarray(0, BLOCK));
      if (sum[0] !== plain[BLOCK] || sum[1] !== plain[BLOCK + 1]) return null;
      var gl = plain[0]; if (!gl || gl > NAME_MAX) return null;
      var rl = plain[1 + gl]; if (!rl || rl > NAME_MAX) return null;
      return { giver: dec.decode(plain.subarray(1, 1 + gl)), receiver: dec.decode(plain.subarray(2 + gl, 2 + gl + rl)) };
    } catch (e) { return null; }
  }

  // Checks the list and returns cleaned names, or throws with a plain message.
  function cleanNames(text) {
    var names = String(text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (names.length < 2) throw new Error('Enter at least 2 participants, one per line.');
    if (names.length > 60) throw new Error('At most 60 participants.');
    var seen = {};
    names.forEach(function (n) {
      if (enc.encode(n).length > NAME_MAX) throw new Error('"' + n + '" is too long (20 letters at most; accents count double).');
      var k = n.toLowerCase();
      if (seen[k]) throw new Error('"' + n + '" appears twice. Make each name different (add an initial).');
      seen[k] = true;
    });
    return names;
  }

  // A draw that also respects "must not draw" rules. forbidden: list of [giverIndex, receiverIndex].
  // First the fair way: shuffle, and start again whenever a rule is broken (every allowed draw is equally likely).
  // If the rules are so tight that this keeps failing, fall back to a search that finds an allowed draw whenever
  // one exists (still random, but no longer perfectly even), and says so plainly when none exists.
  function drawWithRules(n, forbidden) {
    if (n < 2) throw new Error('Need at least 2 participants.');
    var bad = {}, i, j, t;
    (forbidden || []).forEach(function (f) { bad[f[0] + '>' + f[1]] = true; });
    function allowed(a, b) { return a !== b && !bad[a + '>' + b]; }
    function shuffled(list) {
      var p = list.slice(), x, y, tmp;
      for (x = p.length - 1; x > 0; x--) { y = randomInt(x + 1); tmp = p[x]; p[x] = p[y]; p[y] = tmp; }
      return p;
    }
    var all = []; for (i = 0; i < n; i++) all.push(i);
    for (t = 0; t < 5000; t++) {
      var p = shuffled(all), ok = true;
      for (i = 0; i < n; i++) if (!allowed(i, p[i])) { ok = false; break; }
      if (ok) return p;
    }
    // Search: give each person, in random order, a free allowed name, moving earlier choices aside when needed.
    var givenTo = new Array(n).fill(-1); // givenTo[receiver] = giver
    function place(giver, seen) {
      var options = shuffled(all);
      for (var k = 0; k < n; k++) {
        var r = options[k];
        if (!allowed(giver, r) || seen[r]) continue;
        seen[r] = true;
        if (givenTo[r] === -1 || place(givenTo[r], seen)) { givenTo[r] = giver; return true; }
      }
      return false;
    }
    var order = shuffled(all);
    for (i = 0; i < n; i++) {
      if (!place(order[i], {})) throw new Error('These rules leave no possible draw. Remove a rule and try again.');
    }
    var result = new Array(n);
    for (j = 0; j < n; j++) result[givenTo[j]] = j;
    return result;
  }

  // One draw for a list of names: [{giver, receiver, code}], in the order of the list.
  // rules (optional): [{giver: name, receiver: name}], each meaning "giver must not draw receiver".
  function makeDraw(names, rules) {
    var forbidden = (rules || []).map(function (r) {
      var a = names.indexOf(r.giver), b = names.indexOf(r.receiver);
      if (a < 0 || b < 0) throw new Error('A rule names someone who is not in the list.');
      return [a, b];
    });
    var p = forbidden.length ? drawWithRules(names.length, forbidden) : draw(names.length);
    return names.map(function (name, i) { return { giver: name, receiver: names[p[i]], code: encode(name, names[p[i]]) }; });
  }

  return { draw: draw, drawWithRules: drawWithRules, encode: encode, decode: decode, cleanNames: cleanNames, makeDraw: makeDraw, randomInt: randomInt };
})();
if (typeof module !== 'undefined') module.exports = SantaCore;
