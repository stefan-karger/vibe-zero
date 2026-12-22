// Misst die Welt an 12 festen Streckenpunkten gegen docs/GOALS.md, Abschnitt B.
// node scripts/score-world.mjs            Kennzahlen B1 bis B6 und Last
// node scripts/score-world.mjs --shots    Bilder nach .shots/world/
// node scripts/score-world.mjs --bench    Kosten je Abschnitt, allein laufen lassen
// Zusatz: --size 1344x756, bei --shots auch --t 0,18.5 für andere Stellen und --view "&yaw=60"
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const has = (n) => process.argv.includes(`--${n}`);
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const [w, h] = arg('size', '1344x756').split('x').map(Number);
/** Kontrollpunkt-Parameter t, je Abschnitt mindestens einer. */
const FIXED = [[1.5, 'Boulevard'], [5.5, 'Boulevard Ende'], [9, 'Mole'], [13.5, 'Gasse'], [17, 'Gasse Ende'], [21.5, 'Rolle'], [25.4, 'Sprung'], [33, 'Kai'], [41, 'Arkologie'], [53, 'Schiefe Türme'], [61, 'Halbröhre'], [68.5, 'Schilderwand']];
/** --t 0,18.5 ersetzt die festen Punkte, nur für Bilder. */
const POINTS = arg('t', '') ? arg('t', '').split(',').map((t) => [Number(t), '']) : FIXED;
const V = 1000 / 3.6;
const pct = (x) => `${(x * 100).toFixed(0)} %`.padStart(5);

/** Größte Zahl verschiedener Hochstraßen, die an einem der Streckenpunkte je mindestens 1 % der oberen Bildhälfte füllen. Eine Rampe zählt zu ihrer Autobahn. */
const roadsAtOnce = (page, points) => page.evaluate((points) => {
  const net = env.city.roads.filter((r) => r.kind !== 'tief'); const main = net.filter((r) => r.kind !== 'rampe'); const of = net.map((r) => main.findIndex((m) => m.name === (r.joins ? r.joins[1].road : r.name)));
  // Jeder Eckpunkt mit dem Merker HIGHWAY (4) gehört zur nächsten Straße. Gezählt wird, indem nur eine den Merker behält
  const parts = []; env.scene.traverse((o) => {
    const f = o.geometry?.getAttribute?.('aFx'); if (!f || !o.name.startsWith('masse')) return; const p = o.geometry.getAttribute('position'); const list = [];
    for (let i = 0; i < f.count; i++) { if (f.getW(i) !== 4) continue; let d = Infinity; let who = 0; net.forEach((r, k) => { for (const s of r.secs) { const e = Math.hypot(s.p.x - p.getX(i), s.p.z - p.getZ(i)); if (e < d) { d = e; who = of[k]; } } }); list.push([i, who]); }
    if (list.length) parts.push({ f, list });
  });
  const only = (k) => { for (const { f, list } of parts) { for (const [i, who] of list) f.setW(i, k < 0 || who === k ? 4 : 0); f.needsUpdate = true; } };
  const seen = points.map(() => 0); main.forEach((_, k) => { only(k); points.forEach((s, i) => { if (env.score(s).road >= 0.01) seen[i]++; }); }); only(-1); return Math.max(...seen);
}, points);


// Drei unabhängige Teile, damit man sie getrennt starten kann. Zeiten nur messen, wenn sonst nichts läuft.
const part = has('bench') ? 'bench' : has('shots') ? 'shots' : 'score';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text().slice(0, 200)); });
  page.on('pageerror', (e) => console.log('[Fehler]', e.message));
  // Ohne Vites Nachladekanal: sonst bricht jedes Speichern im Projekt die laufende Messung ab
  await page.route('**/@vite/client', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext = () => ({ accept() {}, dispose() {}, prune() {} }); export const updateStyle = () => {}; export const removeStyle = () => {};' }));
  await page.goto(`${base}/dev/env.html?time=3${part === 'score' ? '' : '&check=0'}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.env, null, { timeout: 60000 });
  const line = (ok, name, text) => console.log(`${ok ? 'ok    ' : 'FEHLT '} ${name}: ${text}`);

  if (part === 'bench') {
    const meta = await page.evaluate(() => ({ built: env.built, first: env.first, size: env.size() }));
    console.log(`Aufbau ${meta.built.toFixed(0)} ms, erstes Bild mit Shadern ${meta.first.toFixed(0)} ms, Bild ${meta.size}`);
    let worst = 0;
    for (const [t, name] of POINTS) {
      const r = await page.evaluate((t) => env.cost(env.sAtT(t)), t);
      worst = Math.max(worst, r.world);
      console.log(`${name.padEnd(15)} Bild ${r.full.toFixed(1)} ms, davon Umgebung ${r.world.toFixed(1)} ms`);
    }
    line(worst <= 4.5, 'Kosten der Umgebung', `höchstens ${worst.toFixed(1)} ms (bis 4,5)`);
  } else if (part === 'shots') {
    const dir = arg('t', '') ? '.shots/world/extra' : '.shots/world';
    mkdirSync(dir, { recursive: true });
    const files = [];
    for (const [t, name] of POINTS) {
      await page.evaluate(({ t, extra }) => { env.view(`t=${t}&time=3${extra}`); }, { t, extra: arg('view', '') });
      await page.waitForTimeout(70);
      const path = `${dir}/${String(t).padStart(4, '0')}-${name.replace(/[^\w]/g, '')}.png`;
      const data = await page.screenshot({ path });
      files.push([data.toString('base64'), `t ${t} ${name}`]);
    }
    // Zwei Übersichtsblätter zu je sechs Bildern
    for (let k = 0; k * 6 < files.length; k++) {
      await page.setContent(`<style>body{margin:0;background:#000;display:grid;grid-template-columns:1fr 1fr;gap:4px;font:14px sans-serif;color:#fff}div{position:relative}img{width:100%;display:block}span{position:absolute;left:6px;top:4px;text-shadow:0 0 3px #000}</style>${files.slice(k * 6, k * 6 + 6).map(([d, n]) => `<div><img src="data:image/png;base64,${d}"><span>${n}</span></div>`).join('')}`);
      await page.setViewportSize({ width: 1500, height: 1270 });
      await page.screenshot({ path: `${dir}/blatt-${k + 1}.png` });
    }
    console.log('Bilder in .shots/world/');
  } else {
    const meta = await page.evaluate(() => ({ violations: env.violations, open: env.openEnds, total: env.total, size: env.size() }));
    console.log(`${meta.total.triangles} Dreiecke in ${meta.total.meshes} Netzen, Korridorverletzungen: ${meta.violations}, Bild ${meta.size}`);
    if (meta.open.length) console.log(`Hochstraßen mit offenem Ende: ${meta.open.join(' | ')}`);
    const rows = [];
    for (const [t, name] of POINTS) {
      const r = await page.evaluate((t) => { const s = env.sAtT(t); return { s, ...env.score(s), ...env.load(s) }; }, t);
      rows.push(r);
      console.log(`${name.padEnd(15)} s ${r.s.toFixed(0).padStart(5)} | dunkel ${pct(r.dark)} leuchtend ${pct(r.vivid)} | Mag ${pct(r.magenta)} Cyan ${pct(r.cyan)} Warm ${pct(r.warm)} | Himmel ${pct(r.sky)} Hochstraße ${pct(r.road)} Rand ${r.edge.toFixed(1)} Bauten l ${pct(r.left)} r ${pct(r.right)} über ${pct(r.over)}${r.onSide ? " quer" : ""} | ${String(r.calls).padStart(2)} Aufrufe ${(r.triangles / 1000).toFixed(0)}k`);
    }
    const mean = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length;
    const vivid = mean('vivid');
    // Anteile an allen gesättigten Pixeln zusammen, nicht das Mittel der Anteile
    const share = (k) => rows.reduce((a, r) => a + r[k] * r.vivid, 0) / rows.length / vivid;
    // In der Querfahrt ist eine Bildseite Boden und die andere Himmel. Dort zählt statt der Himmelsseite, was über der Fahrbahn steht
    const towers = rows.filter((r) => (r.onSide ? Math.min(Math.max(r.left, r.right), r.over) : Math.min(r.left, r.right)) >= 0.5).length;
    // Nahe Objekte je Sekunde bei 1000 km/h, und die höchste Last an 120 Stellen der ganzen Runde
    const all = await page.evaluate((V) => {
      const L = env.track.length; const n = Math.floor(L / V); const c = Array(n).fill(0);
      for (const p of env.passers) c[Math.min(n - 1, Math.floor((p / L) * n))]++;
      let calls = 0; let tris = 0; let at = 0;
      for (let i = 0; i < 120; i++) { const l = env.load((i / 120) * L); calls = Math.max(calls, l.calls); if (l.triangles > tris) { tris = l.triangles; at = (i / 120) * L; } }
      return { mean: env.passers.length / (L / V), sorted: [...c].sort((a, b) => a - b), counts: c, calls, tris, at };
    }, V);
    console.log('');
    // Himmelsfarbe oben und am Horizont, über alle Punkte gemittelt
    const tone = (k) => { const q = rows.reduce((a, r) => a.map((x, i) => x + r[k][i]), [0, 0, 0, 0]); return q.slice(0, 3).map((x) => Math.round(x / Math.max(1, q[3]))); };
    const high = tone('high'); const low = tone('low');
    line(mean('dark') >= 0.3 && mean('dark') <= 0.7 && vivid >= 0.06 && high[2] > high[0] * 1.25 && low[0] / low[2] > (high[0] / high[2]) * 1.25, 'B1 Blaue Stunde und Neon', `dunkel ${pct(mean('dark'))} (30 bis 70), leuchtend ${pct(vivid)} (ab 6), Himmel oben rgb ${high}, am Horizont rgb ${low}`);
    const upper = [0, 1, 2].map((i) => Math.round(rows.reduce((a, r) => a + r.mean[i], 0) / rows.length));
    console.log(`       Obere Bildhälfte im Mittel rgb ${upper}, im Bild des Nutzers 67,79,92`);
    line(['magenta', 'cyan', 'warm'].every((k) => share(k) >= 0.12), 'B2 Farbwelt', `Magenta/Violett ${pct(share('magenta'))}, Cyan/Blau ${pct(share('cyan'))}, Warm ${pct(share('warm'))} (je ab 12)`);
    line(mean('sky') <= 0.45 && towers >= 9, 'B3 In der Stadt', `Himmel ${pct(mean('sky'))} der oberen Hälfte (bis 45), Bauten beidseits, quer unten und über der Fahrbahn, an ${towers} von 12 (ab 9)`);
    const roads = rows.filter((r) => r.road >= 0.03).length;
    // Nutzerwunsch: weniger Straßen. Deshalb eine Spanne statt einer Mindestzahl, und nie mehr als zwei Straßen zugleich
    const most = await roadsAtOnce(page, rows.map((r) => r.s));
    line(roads >= 2 && roads <= 5 && most <= 2, 'B4 Hochstraßen', `an ${roads} von 12 Punkten mindestens 3 % der oberen Bildhälfte (2 bis 5), höchstens ${most} Straßen zugleich (bis 2), im Mittel ${pct(mean('road'))}. Bewegung: Verkehr, Züge, Bildtafeln, Suchlichter, Blinklichter`);
    line(all.sorted[0] >= 8, 'B5 Tempo', `${all.mean.toFixed(1)} nahe Objekte/s im Mittel, schwächste Sekunde ${all.sorted[0]} (ab 8). Je Sekunde: ${all.counts.join(' ')}`);
    line(mean('edge') >= 3, 'B6 Fahrbahnrand', `Glasbande gegen Hintergrund: Kontrast im Mittel ${mean('edge').toFixed(1)}, schwächster Punkt ${Math.min(...rows.map((r) => r.edge)).toFixed(1)} (ab 3)`);
    line(all.calls <= 35 && all.tris <= 160000, 'Last der ganzen Runde', `höchstens ${all.calls} Aufrufe (bis 35), ${(all.tris / 1000).toFixed(0)}k Dreiecke (bis 160k) bei s=${all.at.toFixed(0)}`);
  }
} finally { await browser.close(); }
