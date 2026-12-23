// Zeichnet den Stadt- und Streckenplan fürs README aus denselben Daten, aus denen das Spiel die Stadt baut.
// node scripts/plot-city.ts [ausgabe.webp]   braucht Chrome und ImageMagick (magick)
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import './ts-resolve.mjs';
const { Track } = await import('../src/track/track.ts');
const { saltglassBarrage } = await import('../src/track/layout.ts');
const { buildCity } = await import('../src/render/env/build.ts');

const out = process.argv[2] ?? 'docs/stadtplan.webp';
const [W, H, MAP] = [1600, 1120, 1120];
const track = new Track(saltglassBarrage);
const city = buildCity(track);
const S = (t: number): number => track.sAtT(t);

// Kavaliersprojektion: Grundriss wie auf der Karte im Spiel, Höhen laufen nach oben
const SPAN = 4050;
const k = MAP / SPAN;
const LIFT = 0.42;
const X = (x: number): number => (x - 845) * k + MAP / 2;
const Y = (z: number, y: number): number => MAP / 2 - (z + 470) * k - y * k * LIFT;
type P = readonly [number, number];
const poly = (p: readonly P[], close = true): string => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
const mix = (a: readonly number[], b: readonly number[], t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join()})`;
const parts: string[] = [];

// Tiefe Straßen: das Raster zwischen den Blöcken
const line = (points: readonly { x: number; y: number; z: number }[]): string => poly(points.map((p) => [X(p.x), Y(p.z, p.y)]), false);
for (const r of city.roads) if (r.kind === 'tief') parts.push(`<path d="${line(r.secs.map((q) => ({ ...q.p, y: 0, x: q.p.x, z: q.p.z })))}" fill="none" stroke="#1f3350" stroke-width="5"/>`);

// Häuser von hinten nach vorn, jedes als Körper mit zwei sichtbaren Wänden und Dach
const rounds = new Set(city.houses.filter((h) => h.type === 'Rundbau').map((h) => `${Math.round(h.x)},${Math.round(h.z)}`));
const near = new Map<number, number>();
const towers = city.solids.list.filter((s) => s.kind === 'turm').map((s) => {
  if (!near.has(s.owner)) near.set(s.owner, city.nearest(s.x, s.z).d);
  return { s, d: near.get(s.owner)! };
}).sort((a, b) => b.s.z - a.s.z || a.s.y1 - b.s.y1);
const owners = new Map<number, number>();
for (const { s } of towers) owners.set(s.owner, Math.min(owners.get(s.owner) ?? Infinity, s.z - s.hz));
towers.sort((a, b) => owners.get(b.s.owner)! - owners.get(a.s.owner)! || a.s.owner - b.s.owner || a.s.y0 - b.s.y0);
let count = 0;
for (const { s, d } of towers) {
  if (X(s.x) < -60 || X(s.x) > MAP + 60 || Y(s.z, 0) < -80 || Y(s.z, 0) > H + 160) continue;
  count++;
  const n = rounds.has(`${Math.round(s.x)},${Math.round(s.z)}`) ? 14 : 4;
  const ring = Array.from({ length: n }, (_, i): P => {
    const a = (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0);
    const u = n === 4 ? Math.sign(Math.cos(a)) * s.hx : Math.cos(a) * s.hx; const v = n === 4 ? Math.sign(Math.sin(a)) * s.hz : Math.sin(a) * s.hz;
    return [s.x + u * s.rx - v * s.rz, s.z + u * s.rz + v * s.rx];
  });
  const y0 = Math.max(0, s.y0); if (s.y1 <= y0) continue;
  const fade = 1 - Math.min(1, Math.max(0, d - 120) / 900) * 0.62; // was weit weg von der Strecke steht, tritt zurück
  const tall = Math.min(1, s.y1 / 420);
  const at = ([x, z]: P, y: number): P => [X(x), Y(z, y)];
  for (let i = 0; i < n; i++) {
    const a = ring[i]!; const b = ring[(i + 1) % n]!;
    const nx = b[1] - a[1]; const nz = -(b[0] - a[0]); if (nz >= 0) continue; // nur Wände, die nach vorn zeigen
    const side = 0.5 + 0.5 * (nx / Math.hypot(nx, nz));
    parts.push(`<path d="${poly([at(a, y0), at(b, y0), at(b, s.y1), at(a, s.y1)])}" fill="${mix([13, 20, 38], [58, 74, 118], fade * (0.25 + 0.6 * side))}"/>`);
  }
  parts.push(`<path d="${poly(ring.map((p) => at(p, s.y1)))}" fill="${mix([19, 29, 52], mix3(tall), fade)}" stroke="${mix([22, 34, 60], [126, 152, 206], fade * 0.55)}" stroke-width=".5"/>`);
}
function mix3(t: number): number[] { return [78 + 92 * t, 102 + 62 * t, 158 + 62 * t]; }

// Hochstraßen
for (const r of city.roads) {
  if (r.kind === 'tief') continue;
  const d = line([...r.secs.map((q) => q.p), ...(r.closed ? [r.secs[0]!.p] : [])]);
  parts.push(`<path d="${d}" fill="none" stroke="#0b1222" stroke-width="8"/><path d="${d}" fill="none" stroke="#c9924a" stroke-width="3.2"/>`);
}

// Strecke, zuoberst und mit Schein
const step = 12; const N = Math.floor(track.length / step);
const spine = Array.from({ length: N + 1 }, (_, i) => track.frameAt((i % N) * step).pos.clone());
const piece = (from: number, to: number): string => { const a: string[] = []; const n = Math.max(2, Math.ceil((to - from) / 8)); for (let i = 0; i <= n; i++) { const p = track.frameAt(from + ((to - from) * i) / n).pos; a.push(`${X(p.x).toFixed(1)} ${Y(p.z, p.y).toFixed(1)}`); } return `M${a.join('L')}`; };
const lap = line(spine);
parts.push(`<path d="${lap}" fill="none" stroke="#04070f" stroke-width="15" stroke-linejoin="round" opacity=".75"/><path d="${lap}" fill="none" stroke="#35e0f0" stroke-width="13" opacity=".35" filter="url(#glow)"/><path d="${lap}" fill="none" stroke="#7fefff" stroke-width="7" stroke-linejoin="round"/><path d="${lap}" fill="none" stroke="#0d1a2c" stroke-width="3" stroke-linejoin="round"/>`);
for (const z of track.zones) {
  const color = { recharge: '#a4f04a', dash: '#ffd866', gap: '#ff4fc3' }[z.kind as string]; if (!color) continue;
  const [a, b] = [z.s0, z.s1]; const pad = z.kind === 'dash' ? 16 : 0;
  parts.push(`<path d="${piece(a - pad, b + pad)}" fill="none" stroke="${color}" stroke-width="8"/>`);
}
// Fahrtrichtung
for (let i = 0; i < 16; i++) {
  const s = ((i + 0.5) / 16) * track.length; const f = track.frameAt(s); const p: P = [X(f.pos.x), Y(f.pos.z, f.pos.y)]; const q = track.frameAt(s + 10).pos; const a = (Math.atan2(Y(q.z, q.y) - p[1], X(q.x) - p[0]) * 180) / Math.PI;
  parts.push(`<path d="M-4 -4.6L4.4 0L-4 4.6" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${a.toFixed(0)})" fill="none" stroke="#fff" stroke-width="2.6"/>`);
}

// Abschnitte: Nummer neben der Strecke, Erklärung in der Spalte rechts
const SECTIONS: readonly (readonly [number, number, string, string])[] = [
  [2.2, 1, 'Boulevard', 'Gerade zwischen Hochhäusern, Ladestreifen rechts'],
  [15.2, 1, 'Gasse', 'Die Strecke hängt quer an einer Hauswand'],
  [21.6, 1, 'Rolle', 'Einmal um die Längsachse durch Leuchtringe'],
  [27.0, 1, 'Sprung', 'Lücke über einem tiefen Platz, ab 750 km/h'],
  [41.0, -1, 'Arkologie', 'Vollkreis um den größten Bau der Stadt'],
  [53.0, -1, 'Abfahrt', 'Bergab zwischen Hochhäusern'],
  [61.5, -1, 'Halbröhre', 'Gewölbte Bahn unter farbigen Bögen'],
  [68.6, -1, 'Schilderwand', 'Letzte Kurve vor dem Ziel'],
];
SECTIONS.forEach(([t, side], i) => {
  const f = track.frameAt(S(t)); const q = track.frameAt(S(t) + 10).pos; const p: P = [X(f.pos.x), Y(f.pos.z, f.pos.y)]; const dx = X(q.x) - p[0]; const dy = Y(q.z, q.y) - p[1]; const l = Math.hypot(dx, dy) || 1;
  const c: P = [p[0] - (dy / l) * 34 * side, p[1] + (dx / l) * 34 * side];
  parts.push(`<path d="${poly([p, c], false)}" stroke="#fff" stroke-width="1.6"/><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="15" fill="#0a1020" stroke="#fff" stroke-width="2"/><text x="${c[0].toFixed(1)}" y="${(c[1] + 6).toFixed(1)}" class="n">${i + 1}</text>`);
});
// Start und Ziel
{
  const f = track.frameAt(0); const e = track.frameAt(10).pos; const p: P = [X(f.pos.x), Y(f.pos.z, f.pos.y)]; const a = (Math.atan2(Y(e.z, e.y) - p[1], X(e.x) - p[0]) * 180) / Math.PI;
  const cells = Array.from({ length: 12 }, (_, i) => `<rect x="${(i % 2) * 5 - 5}" y="${Math.floor(i / 2) * 5 - 15}" width="5" height="5" fill="${(i + Math.floor(i / 2)) % 2 ? '#fff' : '#10182a'}"/>`).join('');
  parts.push(`<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${a.toFixed(0)})">${cells}</g>`);
}

// Rechte Spalte
const x0 = MAP + 36; const col = W - x0 - 40; const side: string[] = [];
const text = (x: number, y: number, cls: string, t: string): void => { side.push(`<text x="${x}" y="${y}" class="${cls}">${t}</text>`); };
text(x0, 78, 'h', 'Saltglass Barrage');
text(x0, 110, 'p', `Rundkurs, ${(track.length / 1000).toFixed(1).replace('.', ',')} km durch die Megacity Saltglass`);
SECTIONS.forEach(([, , name, what], i) => {
  const y = 172 + i * 62;
  side.push(`<circle cx="${x0 + 15}" cy="${y - 2}" r="15" fill="none" stroke="#7fefff" stroke-width="1.8"/><text x="${x0 + 15}" y="${y + 4}" class="n">${i + 1}</text>`);
  text(x0 + 46, y - 3, 'b', name); text(x0 + 46, y + 18, 'p', what);
});
// Höhenprofil
const top = 760; const base = 860; const high = Math.max(...spine.map((p) => p.y));
const prof = spine.map((p, i): P => [x0 + (i / N) * col, base - (p.y / high) * (base - top)]);
text(x0, top - 34, 'b', 'Höhe der Fahrbahn'); text(x0 + col, top - 34, 'p e', `höchster Punkt ${high.toFixed(0)} m`);
side.push(`<path d="${poly([[x0, base], ...prof, [x0 + col, base]])}" fill="#35e0f0" opacity=".16"/><path d="${poly(prof, false)}" fill="none" stroke="#7fefff" stroke-width="2.4"/><path d="M${x0} ${base}H${x0 + col}" stroke="#34507a"/>`);
SECTIONS.forEach(([t], i) => { const x = x0 + (S(t) / track.length) * col; side.push(`<path d="M${x.toFixed(1)} ${base}v6" stroke="#7fefff"/>`); text(x, base + 24, 'm', String(i + 1)); });
// Zeichenerklärung
const key: readonly (readonly [string, string])[] = [['#7fefff', 'Strecke'], ['#a4f04a', 'Ladestreifen'], ['#ffd866', 'Schubplatte'], ['#ff4fc3', 'Lücke'], ['#c9924a', 'Hochstraße'], ['#1f3350', 'Straße am Boden']];
key.forEach(([c, name], i) => { const x = x0 + (i % 2) * (col / 2); const y = 948 + Math.floor(i / 2) * 32; side.push(`<path d="M${x} ${y - 5}h28" stroke="${c}" stroke-width="7"/>`); text(x + 40, y, 'p', name); });
side.push(`<path d="M${x0} ${1062}h${(500 * k).toFixed(1)}m0 -5v10M${x0} 1057v10" stroke="#fff" stroke-width="2" fill="none"/>`); text(x0 + 500 * k + 14, 1067, 'p', '500 m');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif">
<style>text{fill:#dbe9f5}.h{font-size:36px;font-weight:700;fill:#fff}.b{font-size:20px;font-weight:700;fill:#fff}.p{font-size:16px;fill:#a9bfd6}.n,.m{font-size:17px;font-weight:700;text-anchor:middle;fill:#fff}.m{font-size:14px;fill:#a9bfd6}.e{text-anchor:end}</style>
<defs><filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
<radialGradient id="rand" cx=".5" cy=".5" r=".72"><stop offset=".62" stop-color="#0a1020" stop-opacity="0"/><stop offset="1" stop-color="#0a1020"/></radialGradient><linearGradient id="kante"><stop offset="0" stop-color="#0a1020" stop-opacity="0"/><stop offset="1" stop-color="#0a1020"/></linearGradient>
<clipPath id="feld"><rect width="${MAP}" height="${H}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#0a1020"/><g clip-path="url(#feld)">${parts.join('')}</g>
<rect x="${MAP - 90}" width="91" height="${H}" fill="url(#kante)"/>${side.join('')}</svg>`;
mkdirSync('.shots', { recursive: true });
writeFileSync('.shots/stadtplan.svg', svg);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: '.shots/stadtplan.png' });
} finally { await browser.close(); }
execFileSync('magick', ['.shots/stadtplan.png', '-quality', '84', '-define', 'webp:method=6', out]);
rmSync('.shots/stadtplan.png');
console.log(`${out}: ${owners.size} Bauten, ${count} Körper im Bild, SVG ${(svg.length / 1e6).toFixed(1)} MB`);
