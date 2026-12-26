/**
 * Prüft die Anzeigen auf Handygrößen: nichts ragt hinaus, nichts überlappt, nichts ist zu klein, waagerecht sind mindestens
 * 60 Grad zu sehen. Läuft gegen den Entwicklungsserver: node scripts/score-phone.mjs [ordner für Bilder]
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const dir = process.argv[2];
if (dir) mkdirSync(dir, { recursive: true });
/** Breite, Höhe und Aussparungen: oben, rechts, unten, links. */
const SIZES = {
  'hoch 360x640': [360, 640], 'hoch 390x750': [390, 750], 'hoch 430x860': [430, 860], 'hoch 375x553': [375, 553], 'hoch 393x852 App': [393, 852, 59, 0, 34, 0],
  'quer 640x300': [640, 300], 'quer 844x340': [844, 340, 0, 47, 21, 47], 'quer 932x400': [932, 400], 'quer 852x393 App': [852, 393, 0, 59, 21, 59],
  'Tablet 768x960': [768, 960], 'Tablet 1024x700': [1024, 700],
};
/** Was gleichzeitig zu sehen sein kann, jeweils mit den längsten Texten. */
const STATES = {
  Aufstellung: { flags: { panel: 'none', help: 'true', stand: 'wait', race: 'true', event: 'true', tip: 'false', versus: 'none', hasBest: 'true', hasLast: 'false', fore: 'false', aft: 'false', lamps: '0', alert: 'false', done: 'false' }, text: { mode: 'Lap', lap: '1/3', place: '20', starters: '/20', event: 'Arclight Cup, race 4 of 4', eventHint: 'Tap Start to race 19 rivals', kmh: '0' } },
  Ampel: { flags: { help: 'false', stand: 'run', event: 'false', tip: 'true', lamps: '3', starting: 'true' }, text: { eventHint: 'Boost right on green for a rocket start' } },
  Fahrt: { flags: { lamps: '0', starting: 'false', tip: 'false', fore: 'true', aft: 'true', hasLast: 'true', alert: 'true', alarm: '2' }, text: { lap: '3/3', time: '12:48.888', best: '0:48.888', last: '0:58.888', foreName: 'Marlowe', foreGap: '\u200288.8 s', aftName: 'Marlowe', aftGap: '\u2002finished', kmh: '1888', boost: 'Boost empty', energy: 'Critical', message: 'Out of energy', detail: '0:48.888\u2003−12.888' } },
  Pause: { flags: { stand: 'menu', panel: 'pause', alert: 'false' }, text: {}, panel: ['<h2>Paused</h2><p>Arclight Cup, race 4 of 4</p>', 'Resume', 'Restart', 'Save and leave'] },
  Zeitfahren: { flags: { stand: 'run', panel: 'none', race: 'false', fore: 'false', aft: 'false', hasLast: 'false', alert: 'true', versus: 'behind' }, text: { mode: 'Time trial', lap: '', gap: '+88.88' } },
  'Zeit im Ziel': { flags: { stand: 'menu', panel: 'result', lamps: '0', alert: 'false', alarm: '0', done: 'true' }, text: { result: 'New record', resultGap: '88.888 s slower than your ghost', resultDetail: 'Time 2:08.888', boost: 'Boost ready', energy: 'Energy' }, rows: false, panel: ['', 'Again', 'Change glider', 'Tracks'] },
  Ziel: { flags: { race: 'true', versus: 'none' }, text: { mode: 'Lap', lap: '3/3', result: '19th place', resultGap: '88.888 s behind Marlowe, 88.888 s ahead of Marlowe', resultDetail: 'Medium\u2003Time 2:08.888\u2003Best lap 0:40.888' }, panel: ['', 'Again', 'Change glider', 'Tracks'] },
  'Ziel im Cup': { flags: {}, text: { resultDetail: '30 points\u2003Time 2:08.888\u2003Best lap 0:40.888' }, panel: ['', 'Next', 'Race again'] },
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 390, height: 750 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}/?track=saltglass&auto&rivals=19&skip=9&freeze&level=4`);
await page.waitForFunction(() => window.vibeZero?.run, null, { timeout: 60000 });
const cdp = await context.newCDPSession(page);
const bad = [];
for (const [name, [width, height, top = 0, right = 0, bottom = 0, left = 0]] of Object.entries(SIZES)) {
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } });
  await page.setViewportSize({ width, height });
  await page.waitForFunction((w) => innerWidth === w && window.vibeZero.stage.width === w && !window.vibeZero.stage.stale, width);
  await page.waitForTimeout(100);
  let least = 99; let count = 0;
  for (const [state, { flags, text, rows = true, panel }] of Object.entries(STATES)) {
    const found = await page.evaluate(({ flags, text, table, panel, safe: [T, R, B, L] }) => {
      const game = document.querySelector('#game');
      const [html = '', ...options] = panel ?? [];
      window.vibeZero.game.panel.show(flags.panel ?? game.dataset.panel, html, options.map((o) => ({ id: o, text: o })));
      Object.assign(game.dataset, flags);
      for (const [k, v] of Object.entries(text)) game.querySelector(`[data-hud='${k}']`).textContent = v;
      const word = game.querySelector('.go b');
      word.textContent = { wait: 'Start', run: 'Boost', menu: options[0] }[game.dataset.stand];
      const rows = [...game.querySelectorAll('.results g > g')];
      rows.forEach((row, i) => { row.style.display = table ? '' : 'none'; ['20', '88', 'Marlowe', '+88.888'].forEach((v, j) => { row.querySelectorAll('text')[j].textContent = i ? v : v.replace('+88.888', '2:08.888'); }); });
      const seen = (e) => { for (let n = e; n && n !== document; n = n.parentNode) { const s = getComputedStyle(n); if (s.visibility === 'hidden' && n === e) return false; if (s.display === 'none') return false; } return true; };
      const boxes = [];
      const add = (e, what, size) => { const r = e.getBoundingClientRect(); if (r.width > 0.5 && seen(e)) boxes.push({ what, size, hit: size === 0, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }); };
      for (const t of game.querySelectorAll('#hud text')) { if (!t.textContent.trim()) continue; const s = getComputedStyle(t); if (s.visibility !== 'hidden') add(t, t.textContent.trim(), Math.min(...[t, ...t.querySelectorAll('tspan:not(.way)')].map((e) => parseFloat(getComputedStyle(e).fontSize)))); }
      // Die eigene Marke gehört auf die Karte, auch gleich nach dem Drehen
      const map = game.querySelector('.road').getBoundingClientRect(); const lost = !map.width; const mark = game.querySelector('.marker').getBoundingClientRect();
      const off = Math.max(map.left - mark.left, mark.left - map.right, map.top - mark.top, mark.top - map.bottom);
      for (const n of ['.mirror', '.road', '.bed']) add(game.querySelector(n), n, 99);
      for (const n of ['.go', '.brake', '.hold', '.tracks', '.whole', '.sound', '.grip svg', '.knob', '.grip p']) add(game.querySelector(n), n, n === '.grip p' ? 12 : 0);
      for (const e of game.querySelectorAll('.choices button')) add(e, `Taste ${e.textContent}`, 0);
      for (const e of game.querySelectorAll('#panel :is(h2, p)')) { const r = document.createRange(); r.selectNodeContents(e); add(Object.assign(e, { getBoundingClientRect: () => r.getBoundingClientRect() }), e.textContent, parseFloat(getComputedStyle(e).fontSize)); }
      const out = !lost && off > 3 ? [`Marke liegt ${off.toFixed(0)} px neben der Karte`] : [];
      for (const b of boxes) {
        if (b.x0 < L - 0.5 || b.y0 < T - 0.5 || b.x1 > innerWidth - R + 0.5 || b.y1 > innerHeight - B + 0.5) out.push(`${b.what} ragt hinaus (${[b.x0, b.y0, b.x1, b.y1].map(Math.round)})`);
        if (b.size > 0 && b.size < 9.95) out.push(`${b.what} ist nur ${b.size.toFixed(1)} px groß`);
      }
      // Neben dem Lautsprecher liegt die Pause: Ein verrutschter Daumen darf sie nicht treffen
      const field = (n) => boxes.find((b) => b.what === n);
      const next = field('.hold') ?? field('.whole');
      const loud = field('.sound');
      const gap = next ? Math.max(next.x0 - loud.x1, loud.x0 - next.x1, next.y0 - loud.y1, loud.y0 - next.y1) : 12;
      if (gap < 12) out.push(`.sound liegt nur ${gap.toFixed(0)} px neben ${next.what}`);
      // Wörter in den Sechsecken: Auf Höhe der Schrift sind höchstens 84 Prozent der Breite frei
      for (const hex of game.querySelectorAll('.hex')) for (const t of hex.querySelectorAll('b, small')) {
        const [w, room] = [t.getBoundingClientRect().width, hex.getBoundingClientRect().width * 0.84];
        if (w > room) out.push(`${t.textContent} ist ${w.toFixed(0)} px breit, Platz ist für ${room.toFixed(0)}`);
      }
      const inner = (a, b) => a.what === '.knob' && b.what === '.grip svg';
      // Schrift hat oben und unten Luft: ein Fünftel Höhe darf sich überschneiden
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0); const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        const air = Math.max(1, Math.min(...[a, b].filter((c) => c.size > 0 && c.size < 99).map((c) => (c.y1 - c.y0) * 0.26)) % 1e9 || 1);
        if (w > 1 && h > air && !inner(a, b) && !inner(b, a)) out.push(`${a.what} über ${b.what} (${w.toFixed(0)}x${h.toFixed(0)})`);
      }
      const big = (n) => parseFloat(getComputedStyle(game.querySelector(n)).fontSize);
      return { out, count: boxes.length, least: Math.min(...boxes.filter((b) => b.size > 0).map((b) => b.size)), main: Math.min(big('.rank'), big('.speed')) };
    }, { flags, text, panel, table: rows, safe: [top, right, bottom, left] });
    for (const o of found.out) bad.push(`${name}, ${state}: ${o}`);
    if (found.main < 22) bad.push(`${name}: Hauptwerte nur ${found.main.toFixed(0)} px`);
    least = Math.min(least, found.least); count = Math.max(count, found.count);
    if (dir) await page.screenshot({ path: `${dir}/${name.replaceAll(' ', '-')}-${state}.png`, scale: 'css' });
  }
  const view = await page.evaluate(() => { const c = window.vibeZero.chase.camera; const t = Math.tan((62 * Math.PI) / 360) * (c.aspect < 1.6 ? (1.6 / c.aspect) ** 0.55 : 1); const { width, height } = document.querySelector('#view').getBoundingClientRect(); return { least: (2 * Math.atan(t * c.aspect) * 180) / Math.PI, now: c.fov, stretch: (width / height) / c.aspect }; });
  if (view.least < 60) bad.push(`${name}: nur ${view.least.toFixed(0)} Grad breit`);
  if (Math.abs(view.stretch - 1) > 0.01) bad.push(`${name}: Bild verzerrt um ${view.stretch.toFixed(3)}`);
  console.log(`${name}: ${count} Felder, kleinste Schrift ${least.toFixed(1)} px, waagerecht mindestens ${view.least.toFixed(0)} Grad, senkrecht jetzt ${view.now.toFixed(0)} Grad`);
}
await browser.close();
for (const e of errors) bad.push(`Fehler: ${e}`);
console.log(bad.length ? `\n${bad.length} Mängel:\n${bad.join('\n')}` : '\nAlles frei, nichts abgeschnitten.');
process.exit(bad.length ? 1 : 0);
