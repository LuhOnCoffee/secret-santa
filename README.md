# Secret Santa

A Secret Santa draw in one static page. The organiser types the names and gets one link per person. Each link
shows one name: the person its owner is buying a gift for.

**Try it:** https://luhoncoffee.github.io/secret-santa/ (press "Fill in sample names").

No server, no account, no tracking, no dependencies. The draw happens in the organiser's browser and lives only
inside the links.

| The organiser's form | A participant's link |
|---|---|
| <img src="docs/organiser-form.png" alt="The form: names, must-not-draw rules, message, draw button" width="420"> | <img src="docs/reveal-phone.png" alt="A phone showing Hello Dita and a gift tag that reads To Emre" width="240"> |

The names in the pictures are made up.

## What it does

- **One link per person.** The page greets the person by name first, so a link sent to the wrong person is
  noticed before anything is revealed. The drawn name appears only after a tap.
- **Nobody draws themselves**, and without rules every possible draw is equally likely.
- **"Must not draw" rules**, for couples or for people who do not know each other. An impossible set of rules is
  refused with a plain message.
- **A message for each person**, with their name, an optional gift budget and their link, ready to copy or to
  share from a phone.
- **A who-drew-whom table**, off by default, for an organiser who is not taking part.
- **The draw survives a reload.** The links stay in the tab until "Start over", which asks first, so a draw is
  not replaced by accident after some links have gone out.
- **Light and dark**, phone to desktop, and no movement when the device asks for reduced motion.

## Limits, said plainly

- **The links are scrambled, not encrypted.** The scrambling stops a draw being read at a glance. Whoever hands
  out the links can open any of them, and so can anyone else who gets hold of one.
- **A link that has been sent cannot be cancelled.** It keeps opening.
- **Names are 20 letters at most** (accented letters count double), so that every link has the same length and
  the length gives nothing away.

## How it works

`js/core.js` holds the draw and the link codes, with no page code in it.

- **The draw.** A fair shuffle with the browser's cryptographic random numbers, started again whenever someone
  would draw themselves or a rule would be broken. That makes every allowed draw equally likely. When rules are
  so tight that shuffling keeps failing, a matching search takes over: it finds an allowed draw whenever one
  exists (still random, no longer perfectly even) and reports when none does.
- **The code.** Each link ends in `#` and 97 letters and digits. They hold the giver's name and the drawn name in
  a fixed-size block, padded with random bytes, scrambled with a per-link salt, and followed by a checksum so a
  cut or altered link is rejected rather than showing a wrong name.
- **The page.** `js/app.js` shows the right view and runs the form. Nothing is fetched or sent.

## Run it yourself

It is a static site: fork it and switch on GitHub Pages, or open `index.html` from any web server. The links are
built from the address the organiser's page is opened at.

## Tests

```
npm test                 # the draw and the codes (node only)
npm run test:browser     # every link opened in a headless browser (needs Playwright)
npm run test:layout      # screenshots and layout measurements (needs Playwright)
```

`npm test` runs 200,000 draws of 11 (no self-draws, always one-to-one, even spread), 100,000 draws with rules
(none broken), tamper checks on every character of a code, and a set of codes from the first release that must
keep opening: links already sent depend on it.

The browser tests need a Playwright module and a Chromium. Point `PLAYWRIGHT` and `CHROME` at them if they are
not installed in this folder.

## Credits

- Typeface: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage), SIL Open Font License 1.1
  (`fonts/OFL.txt`).
- Built with Claude Code.

## Licence

MIT. See `LICENSE`.
