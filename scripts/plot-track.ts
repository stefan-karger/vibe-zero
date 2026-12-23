// Zeichnet Grundriss, Höhe, Rollwinkel und Krümmung als SVG: node scripts/plot-track.ts [ausgabe.svg]
import { mkdirSync, writeFileSync } from 'node:fs';
import './ts-resolve.mjs';
const { Track } = await import('../src/track/track.ts');
const { saltglassBarrage } = await import('../src/track/layout.ts');

const track = new Track(saltglassBarrage);
const L = track.length;
const N = 1200;
const rows = Array.from({ length: N }, (_, i) => {
  const s = (i / N) * L;
  const f = track.frameAt(s);
  return { s, f, k: track.curvatureAt(s, 10) };
});
const X = (v: number) => 40 + (v + 700) * 0.24;
const Z = (v: number) => 40 + (1400 - v) * 0.24;
const parts: string[] = [];
const col = (s: number) => `rgb(${Math.round((s / L) * 220)},90,${Math.round(220 - (s / L) * 220)})`;
for (let i = 0; i < N; i++) {
  const a = rows[i]!; const b = rows[(i + 1) % N]!;
  parts.push(`<line x1="${X(a.f.pos.x)}" y1="${Z(a.f.pos.z)}" x2="${X(b.f.pos.x)}" y2="${Z(b.f.pos.z)}" stroke="${col(a.s)}" stroke-width="8"/>`);
}
for (let t = 0; t < saltglassBarrage.points.length; t++) {
  const p = track.frameAt(track.sAtT(t)).pos;
  parts.push(`<text x="${X(p.x) + 7}" y="${Z(p.z)}" font-size="11">${t}</text>`);
}
const chart = (y0: number, label: string, get: (r: (typeof rows)[number]) => number, scale: number) => {
  const pts = rows.map((r) => `${800 + (r.s / L) * 900},${y0 - get(r) * scale}`).join(' ');
  parts.push(`<line x1="800" x2="1700" y1="${y0}" y2="${y0}" stroke="#bbb"/><polyline points="${pts}" fill="none" stroke="#c33"/><text x="800" y="${y0 - 95}" font-size="13">${label}</text>`);
};
chart(150, 'Elevation (m)', (r) => r.f.pos.y, 0.6);
chart(350, 'Lateral curvature x250 (1.0 = R 250 m)', (r) => r.k.lateral * 250, 60);
chart(550, 'Normal curvature x250', (r) => r.k.normal * 250, 60);
chart(750, 'up.y (1 = upright)', (r) => r.f.up.y, 70);
for (let t = 0; t < saltglassBarrage.points.length; t += 4) parts.push(`<text x="${800 + (track.sAtT(t) / L) * 900}" y="860" font-size="10">${t}</text>`);
const out = process.argv[2] ?? '.shots/track.svg';
mkdirSync('.shots', { recursive: true });
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="1750" height="900" style="background:#fff" font-family="sans-serif">${parts.join('')}</svg>`);
let minR = Infinity; let at = 0;
for (const r of rows) if (Math.abs(r.k.lateral) > 1 / minR) { minR = 1 / Math.abs(r.k.lateral); at = r.s; }
console.log(`Länge ${L.toFixed(0)} m, ${saltglassBarrage.points.length} Punkte, engster Radius ${minR.toFixed(0)} m bei s=${at.toFixed(0)}`);
