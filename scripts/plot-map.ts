// Zeichnet die Streckenpläne fürs README aus denselben Daten, aus denen das Spiel Strecke und Umgebung baut.
// node scripts/plot-map.ts saltglass|moondog|mirage|nightpour [ausgabe.webp]   braucht Chrome und ImageMagick (magick)
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Plan, Spot } from './maps/plan.ts';
import './ts-resolve.mjs';
const { isTube } = await import('../src/track/track.ts');
const { LAPS } = await import('../src/sim/race.ts');

const world = process.argv[2] ?? '';
if (!['saltglass', 'moondog', 'mirage', 'nightpour'].includes(world)) throw new Error('node scripts/plot-map.ts saltglass|moondog|mirage|nightpour [ausgabe.webp]');
const plan = ((await import(`./maps/${world}.ts`)) as Record<string, Plan>)[world]!;
const { track, sections: SECTIONS } = plan;
const out = process.argv[3] ?? plan.file;
const [W, H, MAP] = [1600, 1120, 1120];
const S = (t: number): number => track.sAtT(t);

// Kavaliersprojektion: Grundriss wie auf der Karte im Spiel (von oben gesehen, z läuft nach unten), Höhen laufen nach oben
const k = MAP / plan.span;
const LIFT = 0.42;
const X = (x: number, y: number): number => (x - plan.at[0]) * k + MAP / 2 + y * k * plan.lean;
const Y = (z: number, y: number): number => MAP / 2 + (z - plan.at[1]) * k - y * k * LIFT;
const poly = (p: readonly Spot[], close = true): string => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
const mix = (a: readonly number[], b: readonly number[], t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join()})`;
const line = (points: readonly { x: number; y: number; z: number }[]): string => poly(points.map((p) => [X(p.x, p.y), Y(p.z, p.y)]), false);
const parts: string[] = [plan.backdrop({ k, X, Y, poly, line, mix, MAP, H })];

// Strecke, zuoberst und mit Schein
const step = 12; const N = Math.floor(track.length / step);
const spine = Array.from({ length: N + 1 }, (_, i) => track.frameAt((i % N) * step).pos.clone());
/** Dieses Stück der Strecke, um `aside` Pixel nach rechts versetzt. */
const piece = (from: number, to: number, aside = 0): string => { const a: string[] = []; const n = Math.max(2, Math.ceil((to - from) / 8)); for (let i = 0; i <= n; i++) { const { pos: p, right } = track.frameAt(from + ((to - from) * i) / n); a.push(`${(X(p.x, p.y) + right.x * aside).toFixed(1)} ${(Y(p.z, p.y) + right.z * aside).toFixed(1)}`); } return `M${a.join('L')}`; };
const lap = line(spine);
/** Dunkler Rand, Fahrbahnkanten und ihr dunkler Grund. */
const strand = (d: string, color = '#7fefff', wide = 7, glow = true): void => { parts.push(`<path d="${d}" fill="none" stroke="#04070f" stroke-width="${wide + 8}" stroke-linejoin="round" opacity=".75"/>${glow ? `<path d="${d}" fill="none" stroke="${color === '#7fefff' ? '#35e0f0' : color}" stroke-width="13" opacity=".35" filter="url(#glow)"/>` : ''}<path d="${d}" fill="none" stroke="${color}" stroke-width="${wide}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#0d1a2c" stroke-width="${wide - 4}" stroke-linejoin="round"/>`); };
/** Alles, was auf diesem Stück der Strecke liegt. */
const dress = (from: number, to: number): void => {
  for (const [a, b] of plan.open ?? []) if (a < to && b > from) strand(piece(Math.max(a, from), Math.min(b, to)), '#ff4fc3');
  for (const z of track.zones) {
    const color = { recharge: '#a4f04a', dash: '#ffd866', gap: '#ff4fc3', ice: '#ffffff', heat: '#ff4a3d' }[z.kind as string]; if (!color || z.s0 < from || z.s1 > to || (z.stage ?? LAPS - 1) < LAPS - 1) continue; // so wie in der letzten Runde
    if (z.kind === 'ice' || z.kind === 'heat') { parts.push(`<path d="${piece(z.s0, z.s1, (z.u0 + z.u1) * 2)}" fill="none" stroke="${color}" stroke-width="${(z.u1 - z.u0) * 4}"/>`); continue; } // liegt nur auf einer Hälfte
    const pad = z.kind === 'dash' ? 16 : 0;
    parts.push(`<path d="${piece(z.s0 - pad, z.s1 + pad)}" fill="none" stroke="${color}" stroke-width="8"/>`);
  }
};
strand(lap);
// Röhre: außen herum befahrbar, darum breiter
const round = spine.map((_, i) => isTube(track.frameAt((i % N) * step)));
for (let i = 0; i < N; i++) if (round[i] && !round[i - 1]) { let j = i; while (round[j + 1]) j++; strand(piece(i * step, j * step), '#7fefff', 13, false); }
for (const s of plan.rings ?? []) {
  const f = track.frameAt(s); const q = track.frameAt(s + 10).pos; const p: Spot = [X(f.pos.x, f.pos.y), Y(f.pos.z, f.pos.y)]; const a = (Math.atan2(Y(q.z, q.y) - p[1], X(q.x, q.y) - p[0]) * 180) / Math.PI;
  parts.push(`<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${a.toFixed(0)})"><path d="M0 -13V13" stroke="#04070f" stroke-width="6" opacity=".7"/><path d="M0 -12V12" stroke="#7fefff" stroke-width="3"/></g>`);
}
dress(0, track.length);
for (const [a, b] of plan.over ?? []) { strand(piece(a, b), '#7fefff', 7, false); dress(a, b); }
// Fahrtrichtung
for (let i = 0; i < 16; i++) {
  const s = ((i + 0.5) / 16) * track.length; if (plan.plain?.some(([a, b]) => s > a && s < b)) continue; const f = track.frameAt(s); const p: Spot = [X(f.pos.x, f.pos.y), Y(f.pos.z, f.pos.y)]; const q = track.frameAt(s + 10).pos; const a = (Math.atan2(Y(q.z, q.y) - p[1], X(q.x, q.y) - p[0]) * 180) / Math.PI;
  parts.push(`<path d="M-4 -4.6L4.4 0L-4 4.6" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${a.toFixed(0)})" fill="none" stroke="#fff" stroke-width="2.6"/>`);
}

// Abschnitte: Nummer neben der Strecke, Erklärung in der Spalte rechts
SECTIONS.forEach(([t, side], i) => {
  const f = track.frameAt(S(t)); const q = track.frameAt(S(t) + 10).pos; const p: Spot = [X(f.pos.x, f.pos.y), Y(f.pos.z, f.pos.y)]; const dx = X(q.x, q.y) - p[0]; const dy = Y(q.z, q.y) - p[1]; const l = Math.hypot(dx, dy) || 1;
  const c: Spot = [p[0] + (dy / l) * 34 * side, p[1] - (dx / l) * 34 * side];
  parts.push(`<path d="${poly([p, c], false)}" stroke="#fff" stroke-width="1.6"/><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="15" fill="#0a1020" stroke="#fff" stroke-width="2"/><text x="${c[0].toFixed(1)}" y="${(c[1] + 6).toFixed(1)}" class="n">${i + 1}</text>`);
});
// Start und Ziel
{
  const f = track.frameAt(0); const e = track.frameAt(10).pos; const p: Spot = [X(f.pos.x, f.pos.y), Y(f.pos.z, f.pos.y)]; const a = (Math.atan2(Y(e.z, e.y) - p[1], X(e.x, e.y) - p[0]) * 180) / Math.PI;
  const cells = Array.from({ length: 12 }, (_, i) => `<rect x="${(i % 2) * 5 - 5}" y="${Math.floor(i / 2) * 5 - 15}" width="5" height="5" fill="${(i + Math.floor(i / 2)) % 2 ? '#fff' : '#10182a'}"/>`).join('');
  parts.push(`<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${a.toFixed(0)})">${cells}</g>`);
}

// Rechte Spalte
const x0 = MAP + 36; const col = W - x0 - 40; const side: string[] = [];
const text = (x: number, y: number, cls: string, t: string): void => { side.push(`<text x="${x}" y="${y}" class="${cls}">${t}</text>`); };
text(x0, 78, 'h', track.name);
text(x0, 110, 'p', `${(track.length / 1000).toFixed(1)} km ${plan.about}`);
SECTIONS.forEach(([, , name, what], i) => {
  const y = 172 + i * 62;
  side.push(`<circle cx="${x0 + 15}" cy="${y - 2}" r="15" fill="none" stroke="#7fefff" stroke-width="1.8"/><text x="${x0 + 15}" y="${y + 4}" class="n">${i + 1}</text>`);
  text(x0 + 46, y - 3, 'b', name); text(x0 + 46, y + 18, 'p', what);
});
// Höhenprofil
const top = 760; const base = 860; const high = Math.max(...spine.map((p) => p.y));
const prof = spine.map((p, i): Spot => [x0 + (i / N) * col, base - (p.y / high) * (base - top)]);
text(x0, top - 34, 'b', 'Track elevation'); text(x0 + col, top - 34, 'p e', `highest point ${high.toFixed(0)} m`);
side.push(`<path d="${poly([[x0, base], ...prof, [x0 + col, base]])}" fill="#35e0f0" opacity=".16"/><path d="${poly(prof, false)}" fill="none" stroke="#7fefff" stroke-width="2.4"/><path d="M${x0} ${base}H${x0 + col}" stroke="#34507a"/>`);
SECTIONS.forEach(([t], i) => { const x = x0 + (S(t) / track.length) * col; side.push(`<path d="M${x.toFixed(1)} ${base}v6" stroke="#7fefff"/>`); text(x, base + 24, 'm', String(i + 1)); });
// Zeichenerklärung
plan.key.forEach(([c, name, as], i) => { const x = x0 + (i % 2) * (col / 2); const y = 948 + Math.floor(i / 2) * 32; side.push(`<path d="M${x} ${y - 5}h28" stroke="${c}" stroke-width="${as === 'pipe' ? 13 : 7}"/>${as ? `<path d="M${x} ${y - 5}h28" stroke="#0d1a2c" stroke-width="${as === 'pipe' ? 9 : 3}"/>` : ''}${as === 'pipe' ? `<path d="M${x + 7} ${y - 16}v22m14 0v-22" stroke="${c}" stroke-width="3"/>` : ''}`); text(x + 40, y, 'p', name); });
side.push(`<path d="M${x0} ${1062}h${(500 * k).toFixed(1)}m0 -5v10M${x0} 1057v10" stroke="#fff" stroke-width="2" fill="none"/>`); text(x0 + 500 * k + 14, 1067, 'p', '500 m');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif">
<style>text{fill:#dbe9f5}.h{font-size:36px;font-weight:700;fill:#fff}.b{font-size:20px;font-weight:700;fill:#fff}.p{font-size:16px;fill:#a9bfd6}.n,.m{font-size:17px;font-weight:700;text-anchor:middle;fill:#fff}.m{font-size:14px;fill:#a9bfd6}.e{text-anchor:end}</style>
<defs><filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
<radialGradient id="rand" cx=".5" cy=".5" r=".72"><stop offset=".62" stop-color="#0a1020" stop-opacity="0"/><stop offset="1" stop-color="#0a1020"/></radialGradient><linearGradient id="kante"><stop offset="0" stop-color="#0a1020" stop-opacity="0"/><stop offset="1" stop-color="#0a1020"/></linearGradient>
<clipPath id="feld"><rect width="${MAP}" height="${H}"/></clipPath></defs>
<rect width="${W}" height="${H}" fill="#0a1020"/><g clip-path="url(#feld)">${parts.join('')}</g>
<rect x="${MAP - 90}" width="91" height="${H}" fill="url(#kante)"/>${side.join('')}</svg>`;
mkdirSync('.shots', { recursive: true });
writeFileSync(`.shots/plan-${world}.svg`, svg);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: `.shots/plan-${world}.png` });
} finally { await browser.close(); }
execFileSync('magick', [`.shots/plan-${world}.png`, '-quality', '84', '-define', 'webp:method=6', out]);
rmSync(`.shots/plan-${world}.png`);
console.log(`${out}: ${(svg.length / 1e6).toFixed(1)} MB SVG`);
