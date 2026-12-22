// Misst die Kriterien A1 bis A3 aus docs/GOALS.md an gerenderten Bildern des Gleiters (dev/ship.html).
// BASE_URL=http://127.0.0.1:5188 node scripts/score-ship.mjs
// Umriss: Jede Ansicht wird vor Weiß und vor Schwarz gerendert. Was sich dabei nicht ändert, ist Rumpf.
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const W = 1200; const H = 700; const DIST = 120; const FOV = 2.4; // fast parallele Projektion
const VIEWS = { heck: [180, 0], oben: [90, 89.9], front: [0, 0], seite: [90, 0] };
const url = (angle, pitch, bg) => `${base}/dev/ship.html?angle=${angle}&pitch=${pitch}&dist=${DIST}&fov=${FOV}&bg=${bg}&bloom=0&plumes=0&info=0&throttle=0.85`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const result = {};
try {
  const jobs = Object.entries(VIEWS);
  await Promise.all([0, 1].map(async () => {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => { console.log(`[pageerror] ${e.message}`); process.exitCode = 1; });
    for (let job; (job = jobs.shift());) {
      const [name, [angle, pitch]] = job;
      const shots = [];
      for (const bg of ['white', 'black']) {
        await page.goto(url(angle, pitch, bg), { waitUntil: 'load', timeout: 15000 });
        await page.waitForFunction(() => Number(document.body.dataset.ready) > 8, null, { timeout: 12000 });
        shots.push((await page.screenshot({ timeout: 10000 })).toString('base64'));
      }
      result[name] = await page.evaluate(async ([white, black]) => {
        const read = async (b64) => {
          const image = new Image(); image.src = `data:image/png;base64,${b64}`; await image.decode();
          const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
          const g = c.getContext('2d'); g.drawImage(image, 0, 0);
          return g.getImageData(0, 0, c.width, c.height);
        };
        const a = await read(white); const b = await read(black);
        const w = a.width; const h = a.height; const n = w * h;
        const hull = new Uint8Array(n);
        let x0 = w, x1 = 0, y0 = h, y1 = 0, area = 0, sat = 0, shine = 0;
        const lit = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const o = i * 4;
          if (Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2]) > 330) continue;
          const x = i % w; const y = (i / w) | 0;
          hull[i] = 1; area++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          const max = Math.max(b.data[o], b.data[o + 1], b.data[o + 2]); const min = Math.min(b.data[o], b.data[o + 1], b.data[o + 2]);
          const s = max ? (max - min) / max : 0;
          sat += s;
          if (max > 215 && s < 0.4) shine++;
          if (min > 205) lit[i] = 1;
        }
        const bw = x1 - x0 + 1; const bh = y1 - y0 + 1;
        /** Zusammenhängende Gebiete ab `least` Pixeln. */
        const regions = (inside, least) => {
          const seen = new Uint8Array(n); const stack = []; const sizes = [];
          for (let s = 0; s < n; s++) {
            if (seen[s] || !inside(s)) continue;
            let size = 0; let border = false; const at = [s % w, (s / w) | 0]; stack.push(s); seen[s] = 1;
            while (stack.length) {
              const i = stack.pop(); const x = i % w; const y = (i / w) | 0; size++;
              if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
              for (const k of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < n && !seen[k] && inside(k)) { seen[k] = 1; stack.push(k); }
            }
            if (size >= least) sizes.push({ size, border, at });
          }
          return sizes;
        };
        return {
          bw, bh, fill: area / (bw * bh), sat: sat / area, shine: shine / area, area,
          holes: regions((i) => !hull[i], 1).filter((r) => !r.border),
          bodies: regions((i) => hull[i] === 1, 4),
          jets: regions((i) => lit[i] === 1, 400).length,
        };
      }, shots);
    }
  }));
} finally { await browser.close(); }

const { heck, oben, front, seite } = result;
const all = Object.values(result);
const total = all.reduce((s, v) => s + v.area, 0);
const mean = (k) => all.reduce((s, v) => s + v[k] * v.area, 0) / total;
let ok = true;
const row = (id, text, value, pass, goal) => { ok &&= pass; console.log(`${pass ? 'ok  ' : 'FEHL'} ${id} ${text.padEnd(34)} ${String(value).padStart(8)}   Ziel ${goal}`); };
row('A1', 'Füllgrad Heck', heck.fill.toFixed(3), heck.fill >= 0.6, '>= 0,60');
row('A1', 'Füllgrad oben', oben.fill.toFixed(3), oben.fill >= 0.58, '>= 0,58');
row('A1', 'Durchblicke, alle vier Ansichten', all.reduce((s, v) => s + v.holes.length, 0), all.every((v) => v.holes.length === 0), '0');
row('A1', 'Getrennte Teile im Umriss', all.reduce((s, v) => s + v.bodies.length - 1, 0), all.every((v) => v.bodies.length === 1), '0');
row('A2', 'Breite zu Höhe (Heck)', (heck.bw / heck.bh).toFixed(2), heck.bw / heck.bh >= 2.6 && heck.bw / heck.bh <= 3.6, '2,6 bis 3,6');
row('A2', 'Länge zu Breite (oben)', (oben.bw / oben.bh).toFixed(2), oben.bw / oben.bh >= 1.5 && oben.bw / oben.bh <= 2.1, '1,5 bis 2,1');
row('A3', 'Mittlere Sättigung', mean('sat').toFixed(3), mean('sat') >= 0.45, '>= 0,45');
row('A3', 'Glanzlichter, Anteil am Rumpf', `${(mean('shine') * 100).toFixed(1)} %`, mean('shine') >= 0.005, '>= 0,5 % (eigene Schwelle)');
row('A4', 'Leuchtende Düsen im Umriss', heck.jets, heck.jets >= 3, '>= 3');
console.log(`Füllgrad front ${front.fill.toFixed(3)}, Seite ${seite.fill.toFixed(3)}. Sättigung ${Object.entries(result).map(([k, v]) => `${k} ${v.sat.toFixed(2)}`).join(', ')}.`);
for (const [k, v] of Object.entries(result)) {
  for (const h of v.holes) console.log(`  Durchblick ${k}: ${h.size} px ab (${h.at})`);
  if (v.bodies.length > 1) console.log(`  Teile ${k}: ${v.bodies.map((b) => `${b.size} px ab (${b.at})`).join(', ')}`);
}
if (!ok) process.exitCode = 1;
