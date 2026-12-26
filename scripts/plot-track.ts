// Zeichnet Grundriss, Höhe, Rollwinkel und Krümmung als SVG: node scripts/plot-track.ts [saltglass|mirage|…] [ausgabe.svg]
import { mkdirSync, writeFileSync } from 'node:fs';
import './ts-resolve.mjs';
const { trackOf, ALL_WORLDS } = await import('../src/worlds/index.ts');

const world = ALL_WORLDS.find((w) => w.id === process.argv[2]) ?? ALL_WORLDS[0]!;
const track = trackOf(world);
const { points } = world.layout;
const L = track.length;
const N = 1200;
const rows = Array.from({ length: N }, (_, i) => {
  const s = (i / N) * L;
  const f = track.frameAt(s);
  return { s, f, k: track.curvatureAt(s, 10) };
});
// Der Grundriss füllt links 700 Punkte, Norden ist oben
const range = (get: (r: (typeof rows)[number]) => number) => [Math.min(...rows.map(get)), Math.max(...rows.map(get))] as const;
const [x0, x1] = range((r) => r.f.pos.x); const [z0, z1] = range((r) => r.f.pos.z);
const k = 700 / Math.max(x1 - x0, z1 - z0);
const X = (v: number) => 40 + (v - x0) * k;
const Z = (v: number) => 40 + (z1 - v) * k;
const parts: string[] = [];
const col = (s: number) => `rgb(${Math.round((s / L) * 220)},90,${Math.round(220 - (s / L) * 220)})`;
for (let i = 0; i < N; i++) {
  const a = rows[i]!; const b = rows[(i + 1) % N]!;
  parts.push(`<line x1="${X(a.f.pos.x)}" y1="${Z(a.f.pos.z)}" x2="${X(b.f.pos.x)}" y2="${Z(b.f.pos.z)}" stroke="${col(a.s)}" stroke-width="8"/>`);
}
for (let t = 0; t < points.length; t++) {
  const p = track.frameAt(track.sAtT(t)).pos;
  parts.push(`<text x="${X(p.x) + 7}" y="${Z(p.z)}" font-size="11">${t}</text>`);
}
const chart = (y0: number, label: string, get: (r: (typeof rows)[number]) => number, scale: number) => {
  const pts = rows.map((r) => `${800 + (r.s / L) * 900},${y0 - get(r) * scale}`).join(' ');
  parts.push(`<line x1="800" x2="1700" y1="${y0}" y2="${y0}" stroke="#bbb"/><polyline points="${pts}" fill="none" stroke="#c33"/><text x="800" y="${y0 - 95}" font-size="13">${label}</text>`);
};
chart(150, 'Elevation (m)', (r) => r.f.pos.y, 90 / range((r) => r.f.pos.y)[1]);
chart(350, 'Lateral curvature x250 (1.0 = R 250 m)', (r) => r.k.lateral * 250, 60);
chart(550, 'Normal curvature x250', (r) => r.k.normal * 250, 60);
chart(750, 'up.y (1 = upright)', (r) => r.f.up.y, 70);
for (let t = 0; t < points.length; t += 4) parts.push(`<text x="${800 + (track.sAtT(t) / L) * 900}" y="860" font-size="10">${t}</text>`);
const out = process.argv.slice(2).find((a) => a.endsWith('.svg')) ?? '.shots/track.svg';
mkdirSync('.shots', { recursive: true });
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="1750" height="900" style="background:#fff" font-family="sans-serif">${parts.join('')}</svg>`);
let minR = Infinity; let at = 0;
for (const r of rows) if (Math.abs(r.k.lateral) > 1 / minR) { minR = 1 / Math.abs(r.k.lateral); at = r.s; }
console.log(`${track.name}: Länge ${L.toFixed(0)} m, ${points.length} Punkte, engster Radius ${minR.toFixed(0)} m bei s=${at.toFixed(0)}`);
