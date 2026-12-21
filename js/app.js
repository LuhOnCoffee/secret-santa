// Secret Santa page: shows the right view and runs the organiser form. The draw itself is in core.js.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'secret-santa-draw-v1';   // this tab's memory of the current draw (sessionStorage)
  var SAMPLE = ['Ada', 'Bo', 'Cy', 'Dita', 'Emre', 'Fen', 'Gus', 'Hana'];
  var rules = [];                     // [{a: name, b: name, both: true}]  "a must not draw b"
  var current = null;                 // {rows: [{giver, code}], base, showMap, msg, budget}

  function el(tag, text, className) {
    var e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (className) e.className = className;
    return e;
  }

  // ---------- Which view ----------
  function show(id) { ['reveal', 'bad', 'start'].forEach(function (s) { $(s).hidden = s !== id; }); }

  function route() {
    var h = location.hash.replace(/^#/, '');
    if (!h) { show('start'); return; }
    openCode(h);
  }

  function openCode(code) {
    var d = SantaCore.decode(code);
    if (!d) { show('bad'); return; }
    $('reveal-giver').textContent = d.giver;
    document.querySelectorAll('.giver-again').forEach(function (e) { e.textContent = d.giver; });
    $('reveal-stop').hidden = /\.$/.test(d.giver); // no second full stop after an initial
    $('reveal-receiver').textContent = '';
    $('reveal-receiver').classList.toggle('long', d.receiver.length > 8);
    $('reveal-result').hidden = true;
    $('reveal-btn').hidden = false;
    $('reveal-btn').onclick = function () {
      $('reveal-receiver').textContent = d.receiver; // only written to the page after the tap
      $('reveal-tag').classList.add('turn');
      $('reveal-result').hidden = false;
      $('reveal-btn').hidden = true;
    };
    show('reveal');
  }

  $('code-btn').addEventListener('click', function () { openCode($('code-input').value); });
  $('bad-btn').addEventListener('click', function () { show('start'); $('code-input').focus(); });

  // ---------- Organiser form ----------
  function currentNames() {
    return $('names').value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function nameSelect(label, value, onChange) {
    var s = el('select'); s.setAttribute('aria-label', label);
    var names = currentNames();
    if (names.indexOf(value) < 0) s.append(new Option(names.length ? 'Choose a name' : 'Add names first', ''));
    names.forEach(function (n) { s.append(new Option(n, n)); });
    s.value = names.indexOf(value) < 0 ? '' : value;
    s.addEventListener('change', function () { onChange(s.value); });
    return s;
  }

  function renderRules() {
    var box = $('rules'); box.textContent = '';
    rules.forEach(function (rule, i) {
      var row = el('div', null, 'rule');
      var both = el('input'); both.type = 'checkbox'; both.checked = rule.both;
      both.addEventListener('change', function () { rule.both = both.checked; });
      var bothLabel = el('label', null, 'check'); bothLabel.append(both, el('span', 'and the other way round'));
      var remove = el('button', 'Remove'); remove.type = 'button';
      remove.addEventListener('click', function () { rules.splice(i, 1); renderRules(); });
      row.append(
        nameSelect('Rule ' + (i + 1) + ': the person who gives', rule.a, function (v) { rule.a = v; }),
        el('span', 'must not draw'),
        nameSelect('Rule ' + (i + 1) + ': the person they must not draw', rule.b, function (v) { rule.b = v; }),
        remove, bothLabel);
      box.append(row);
    });
  }

  $('rule-add').addEventListener('click', function () { rules.push({ a: '', b: '', both: true }); renderRules(); });
  $('names').addEventListener('change', renderRules); // keep the choices in step with the list
  $('sample-btn').addEventListener('click', function () { $('names').value = SAMPLE.join('\n'); renderRules(); });

  // Turns the rule rows into "giver must not draw receiver" pairs, or throws with a plain message.
  function rulePairs(names) {
    var pairs = [];
    rules.forEach(function (r, i) {
      var n = i + 1;
      if (!r.a || !r.b) throw new Error('Rule ' + n + ' is not finished: choose two names, or remove it.');
      if (names.indexOf(r.a) < 0 || names.indexOf(r.b) < 0) throw new Error('Rule ' + n + ' names someone who is no longer in the list.');
      if (r.a === r.b) throw new Error('Rule ' + n + ' names the same person twice. Nobody draws themselves anyway: remove it.');
      pairs.push({ giver: r.a, receiver: r.b });
      if (r.both) pairs.push({ giver: r.b, receiver: r.a });
    });
    return pairs;
  }

  try { $('base-url').value = location.href.replace(/#.*$/, ''); } catch (e) {}

  $('draw-btn').addEventListener('click', function () {
    var err = $('draw-error'); err.hidden = true;
    try {
      var names = SantaCore.cleanNames($('names').value);
      var rows = SantaCore.makeDraw(names, rulePairs(names));
      current = {
        rows: rows.map(function (r) { return { giver: r.giver, code: r.code }; }),
        base: $('base-url').value.trim().replace(/#.*$/, ''),
        showMap: $('show-map').checked, msg: $('msg').value, budget: $('budget').value.trim()
      };
    } catch (e) { err.textContent = e.message; err.hidden = false; return; }
    save(); renderDraw();
    $('out').querySelector('h3').scrollIntoView();
  });

  // ---------- The finished draw ----------
  function linkFor(row) { return current.base + '#' + row.code; }

  function messageFor(row) {
    var lines = [];
    var msg = current.msg.trim().replace(/\{name\}/gi, row.giver);
    if (msg) lines.push(msg);
    if (current.budget) lines.push('Gift budget: ' + current.budget);
    lines.push(linkFor(row));
    return lines.join('\n\n');
  }

  function copy(text, status, done) {
    var fail = function () { status.textContent = 'Not copied. Select the text and copy it by hand.'; };
    try { navigator.clipboard.writeText(text).then(function () { status.textContent = done; }, fail); } catch (e) { fail(); }
  }

  function renderDraw() {
    var map = $('map'), links = $('links');
    map.textContent = ''; links.textContent = ''; $('copy-all-msg').textContent = '';
    $('restart-confirm').hidden = true;
    if (current.showMap) {
      var table = el('table'), head = table.insertRow();
      head.append(el('th', 'Giver'), el('th', 'Drew'));
      current.rows.forEach(function (r) {
        var d = SantaCore.decode(r.code), tr = table.insertRow();
        tr.insertCell().textContent = r.giver; tr.insertCell().textContent = d ? d.receiver : '';
      });
      map.append(el('p', 'Who drew whom:'), table);
    }
    current.rows.forEach(function (r) {
      var div = el('div', null, 'row');
      var status = el('span', null, 'note'); status.setAttribute('role', 'status');
      var actions = el('p', null, 'actions');
      var copyMsg = el('button', 'Copy message'); copyMsg.type = 'button';
      copyMsg.addEventListener('click', function () { copy(messageFor(r), status, 'Message copied.'); });
      var copyLink = el('button', 'Copy link'); copyLink.type = 'button';
      copyLink.addEventListener('click', function () { copy(linkFor(r), status, 'Link copied.'); });
      actions.append(copyMsg, copyLink);
      if (navigator.share) { // phones: hand the message straight to a chat app
        var share = el('button', 'Share'); share.type = 'button';
        share.addEventListener('click', function () {
          navigator.share({ text: messageFor(r) }).catch(function () {});
        });
        actions.append(share);
      }
      actions.append(status);
      div.append(el('strong', r.giver), el('code', linkFor(r)), actions);
      links.append(div);
    });
    $('form').hidden = true; $('out').hidden = false;
  }

  $('copy-all').addEventListener('click', function () {
    var text = current.rows.map(function (r) { return r.giver + ': ' + linkFor(r); }).join('\n');
    copy(text, $('copy-all-msg'), 'All ' + current.rows.length + ' links copied, one per line with each name.');
  });

  $('restart-btn').addEventListener('click', function () { $('restart-confirm').hidden = false; $('restart-yes').focus(); });
  $('restart-no').addEventListener('click', function () { $('restart-confirm').hidden = true; });
  $('restart-yes').addEventListener('click', function () {
    current = null; save();
    $('out').hidden = true; $('form').hidden = false; $('names').focus();
  });

  // A reload or a phone putting the tab to sleep must not lose the draw, or the next press would make a second,
  // different one. So the links (not the names drawn in clear) stay in this tab's own storage until "Start over".
  function save() {
    try {
      if (current) sessionStorage.setItem(KEY, JSON.stringify(current)); else sessionStorage.removeItem(KEY);
    } catch (e) {}
  }
  function restore() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(KEY));
      if (saved && Array.isArray(saved.rows) && saved.rows.every(function (r) { return SantaCore.decode(r.code); })) {
        current = saved; $('names').value = saved.rows.map(function (r) { return r.giver; }).join('\n');
        renderDraw();
      }
    } catch (e) {}
  }

  // Closing the tab does lose it: ask first.
  addEventListener('beforeunload', function (e) { if (current) { e.preventDefault(); e.returnValue = ''; } });

  renderRules();
  restore();
  addEventListener('hashchange', route);
  route();
})();
