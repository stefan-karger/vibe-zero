// Misst die Kriterien A1 bis A4 und F1 aus docs/GOALS.md an gerenderten Bildern des Gleiters (dev/ship.html).
// BASE_URL=http://127.0.0.1:5188 node scripts/score-ship.mjs
// Umriss: Jede Ansicht wird vor Weiß und vor Schwarz gerendert. Was sich dabei nicht ändert, ist Rumpf.
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const W = 1200; const H = 700; const DIST = 120; const FOV = 2.4; // fast parallele Projektion
// `glatt` ist das Heck ohne Heckflossen: Füllgrad und Breite zu Höhe beschreiben den Rumpf, nicht die dünnen Klingen darüber
const VIEWS = { heck: [180, 0], oben: [90, 89.9], front: [0, 0], seite: [90, 0], glatt: [180, 0, 0] };
const url = (angle, pitch, fins, bg) => `${base}/dev/ship.html?angle=${angle}&pitch=${pitch}&dist=${DIST}&fov=${FOV}&bg=${bg}&bloom=0&plumes=0&info=0&throttle=0.85&flossen=${fins}`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const result = {}; let shares = [];
try {
  const jobs = Object.entries(VIEWS);
  await Promise.all([0, 1].map(async () => {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => { console.log(`[pageerror] ${e.message}`); process.exitCode = 1; });
    for (let job; (job = jobs.shift());) {
      const [name, [angle, pitch, fins = 1]] = job;
      const shots = [];
      for (const bg of ['white', 'black']) {
        const open = async () => {
          await page.goto(url(angle, pitch, fins, bg), { waitUntil: 'load', timeout: 15000 });
          await page.waitForFunction(() => Number(document.body.dataset.ready) > 8, null, { timeout: 12000 });
        };
        await open().catch(open); // Speichert nebenan jemand, lädt der Dev-Server die Seite mitten im Aufruf neu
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
        const lit = new Uint8Array(n); let orange = 0;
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
          // Orange: kräftig, Farbton 15 bis 45 Grad
          if (max > 90 && s > 0.6 && max === b.data[o] && b.data[o + 1] > b.data[o + 2]) { const hue = (60 * (b.data[o + 1] - b.data[o + 2])) / (max - min); if (hue > 15 && hue < 45) orange++; }
          if (b.data[o + 2] > 200 && b.data[o + 1] > 150 && b.data[o] < b.data[o + 2] - 25) lit[i] = 1; // Glut: hell und eisblau, ein Glanzlicht auf Weiß zählt nicht
        }
        const bw = x1 - x0 + 1; const bh = y1 - y0 + 1;
        /** Zusammenhängende Gebiete ab `least` Pixeln. */
        const regions = (inside, least) => {
          const seen = new Uint8Array(n); const stack = []; const sizes = [];
          for (let s = 0; s < n; s++) {
            if (seen[s] || !inside(s)) continue;
            let size = 0; let border = false; let sx = 0; let sy = 0; let l = w; let r = 0; let t = h; let u = 0; const at = [s % w, (s / w) | 0]; stack.push(s); seen[s] = 1;
            while (stack.length) {
              const i = stack.pop(); const x = i % w; const y = (i / w) | 0; size++; sx += x; sy += y; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > u) u = y;
              if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
              for (const k of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (k >= 0 && k < n && !seen[k] && inside(k)) { seen[k] = 1; stack.push(k); }
            }
            if (size >= least) sizes.push({ size, border, at, x: sx / size, y: sy / size, wide: r - l + 1, high: u - t + 1 });
          }
          return sizes;
        };
        // Spiegelprobe: Anteil des Umrisses, der auf der anderen Seite der Mitte ein Gegenstück hat
        let twin = 0;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (hull[y * w + x] && hull[y * w + x0 + x1 - x]) twin++;
        return {
          bw, bh, fill: area / (bw * bh), sat: sat / area, shine: shine / area, area, twin: twin / area, mid: (x0 + x1) / 2, orange: orange / area,
          holes: regions((i) => !hull[i], 1).filter((r) => !r.border),
          bodies: regions((i) => hull[i] === 1, 4),
          jets: regions((i) => lit[i] === 1, 60).filter((r) => r.size > 0).sort((p, q) => q.size - p.size),
        };
      }, shots);
    }
  }));
  // Anteile der vier Lacke: dasselbe Netz von fünf Seiten, je Bildpunkt zählt der vorderste Farbplatz
  const page = await browser.newPage();
  await page.goto(`${base}/dev/ship.html?info=0`, { waitUntil: 'load', timeout: 15000 });
  shares = await page.evaluate(async (views) => {
    const { createShipModel } = await import('/src/vehicles/limelight/model.ts');
    const { geometry } = createShipModel().object.getObjectByName('hull');
    const at = geometry.attributes.position; const id = geometry.attributes.aId; const index = geometry.index.array;
    const W = 700; const SCALE = 80; const count = [0, 0, 0, 0, 0];
    for (const [angle, pitch] of views) {
      const a = (angle * Math.PI) / 180; const p = (pitch * Math.PI) / 180;
      const eye = [Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p)]; const side = [-Math.cos(a), 0, -Math.sin(a)];
      const up = [eye[1] * side[2] - eye[2] * side[1], eye[2] * side[0] - eye[0] * side[2], eye[0] * side[1] - eye[1] * side[0]];
      const dot = (d, i) => d[0] * at.getX(i) + d[1] * at.getY(i) + d[2] * at.getZ(i);
      const depth = new Float32Array(W * W).fill(-1e9); const slot = new Uint8Array(W * W).fill(255);
      for (let t = 0; t < index.length; t += 3) {
        const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
        const q = [i, j, k].map((n) => [dot(side, n) * SCALE + W / 2, dot(up, n) * SCALE + W / 2, dot(eye, n)]);
        const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]); if (Math.abs(area) < 1e-9) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]))); y <= Math.min(W - 1, Math.max(q[0][1], q[1][1], q[2][1])); y++) {
          for (let x = Math.max(0, Math.ceil(Math.min(q[0][0], q[1][0], q[2][0]))); x <= Math.min(W - 1, Math.max(q[0][0], q[1][0], q[2][0])); x++) {
            const u = ((x - q[0][0]) * (q[2][1] - q[0][1]) - (y - q[0][1]) * (q[2][0] - q[0][0])) / area; const v = ((q[1][0] - q[0][0]) * (y - q[0][1]) - (q[1][1] - q[0][1]) * (x - q[0][0])) / area;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const z = q[0][2] + u * (q[1][2] - q[0][2]) + v * (q[2][2] - q[0][2]); const o = y * W + x;
            if (z > depth[o]) { depth[o] = z; slot[o] = id.getX(i); }
          }
        }
      }
      for (const s of slot) if (s < 5) count[s]++;
    }
    const all = count[1] + count[2] + count[3] + count[4]; return count.slice(1).map((c) => (c / all) * 100);
  }, [[0, 20], [180, 24], [90, 6], [270, 6], [180, 89.9]]);
} finally { await browser.close(); }

const { glatt, ...finned } = result;
const { heck, oben, front, seite } = finned;
const all = Object.values(finned);
const total = all.reduce((s, v) => s + v.area, 0);
const mean = (k) => all.reduce((s, v) => s + v[k] * v.area, 0) / total;
let ok = true;
const row = (id, text, value, pass, goal) => { ok &&= pass; console.log(`${pass ? 'ok  ' : 'FEHL'} ${id} ${text.padEnd(34)} ${String(value).padStart(8)}   Ziel ${goal}`); };
row('A1', 'Füllgrad Heck ohne Heckflossen', glatt.fill.toFixed(3), glatt.fill >= 0.5, '>= 0,50');
row('A1', 'Füllgrad oben', oben.fill.toFixed(3), oben.fill >= 0.45, '>= 0,45');
row('A1', 'Durchblicke, alle vier Ansichten', all.reduce((s, v) => s + v.holes.length, 0), all.every((v) => v.holes.length === 0), '0');
row('A1', 'Getrennte Teile im Umriss', all.reduce((s, v) => s + v.bodies.length - 1, 0), all.every((v) => v.bodies.length === 1), '0');
row('A2', 'Breite zu Höhe ohne Heckflossen', (glatt.bw / glatt.bh).toFixed(2), glatt.bw / glatt.bh >= 2.4 && glatt.bw / glatt.bh <= 3.6, '2,4 bis 3,6');
row('A2', 'Länge zu Breite (oben)', (oben.bw / oben.bh).toFixed(2), oben.bw / oben.bh >= 1.4 && oben.bw / oben.bh <= 2.1, '1,4 bis 2,1');
[['Weiß', 30, 45], ['Schwarz', 25, 40], ['Blau', 18, 30], ['Rot', 3, 8]].forEach(([name, low, high], i) => row('F1', `Anteil am Lack: ${name}`, `${shares[i].toFixed(1)} %`, shares[i] >= low && shares[i] <= high, `${low} bis ${high} %`));
row('F1', 'Orange am Rumpf', `${(mean('orange') * 100).toFixed(2)} %`, mean('orange') < 0.002, '< 0,2 %');
row('A3', 'Glanzlichter, Anteil am Rumpf', `${(mean('shine') * 100).toFixed(1)} %`, mean('shine') >= 0.005, '>= 0,5 % (eigene Schwelle)');
// Düsen sind runde Leuchtflächen; Leuchtleisten und Glanzlichter im Glas zählen nicht.
// Jede braucht ein gleich großes Gegenstück auf der anderen Seite. Die zwei größten sind die Haupttriebwerke.
const round = heck.jets.filter((j) => j.wide / j.high > 0.7 && j.wide / j.high < 1.4 && j.size > 0.6 * j.wide * j.high);
const big = round.filter((j) => j.size > round[0].size * 0.5);
const pairs = round.filter((j) => round.some((k) => k !== j && Math.abs(k.size / j.size - 1) < 0.08 && Math.abs(k.x + j.x - 2 * heck.mid) < 5 && Math.abs(k.y - j.y) < 4));
row('A4', 'Große runde Hauptdüsen', big.length, big.length === 2, '2');
row('A4', 'Düsen ohne Spiegelbild', round.length - pairs.length, round.length === pairs.length, '0');
row('A4', 'Umriss gespiegelt gleich (Heck)', heck.twin.toFixed(3), heck.twin >= 0.98, '>= 0,98');
row('A4', 'Umriss gespiegelt gleich (Front)', front.twin.toFixed(3), front.twin >= 0.98, '>= 0,98');
console.log(`Mit Heckflossen: Füllgrad Heck ${heck.fill.toFixed(3)}, Breite zu Höhe ${(heck.bw / heck.bh).toFixed(2)}.`);
console.log(`Füllgrad front ${front.fill.toFixed(3)}, Seite ${seite.fill.toFixed(3)}. Sättigung ${Object.entries(finned).map(([k, v]) => `${k} ${v.sat.toFixed(2)}`).join(', ')}.`);
if (big.length !== 2 || pairs.length !== round.length) console.log('  Leuchtende Flächen:', heck.jets.map((j) => `${j.size} px bei (${(j.x - heck.mid).toFixed(0)}, ${j.y.toFixed(0)})`).join(', '));
for (const [k, v] of Object.entries(finned)) {
  for (const h of v.holes) console.log(`  Durchblick ${k}: ${h.size} px ab (${h.at})`);
  if (v.bodies.length > 1) console.log(`  Teile ${k}: ${v.bodies.map((b) => `${b.size} px ab (${b.at})`).join(', ')}`);
}
if (!ok) process.exitCode = 1;
