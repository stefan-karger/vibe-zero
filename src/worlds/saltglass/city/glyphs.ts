export type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Ein Zeichen auf dem Raster 0 bis 4, y nach unten: Hauptstriche, dünne Nebenstriche, Rautenpunkte. */
interface Sign { main: readonly (readonly number[])[]; thin: readonly (readonly number[])[]; dots: readonly (readonly [number, number])[] }

/**
 * Peilschrift: ein erfundener Zeichensatz ohne Lautwert. Jedes Zeichen ist eine Kurslinie mit gekappten Ecken (45 Grad),
 * daneben läuft ein dünnes Echo, eine Raute markiert den Peilpunkt. Striche kreuzen und berühren sich nie:
 * Buchstaben, Kanji, Kana und Hangul leben von Kreuzungen und Anschlüssen, deshalb liest sich hier nichts als echte Schrift.
 * Die Liste ist von Hand gesetzt, nicht gewürfelt, damit kein Zeichen zufällig doch eines trifft.
 */
const SIGNS: readonly Sign[] = [
  { main: [[0, 3, 0, 1.2, 1.2, 0, 3, 0]], thin: [[1.3, 4, 2.6, 4, 4, 2.6, 4, 1.3]], dots: [[1.5, 1.5], [2.6, 2.6]] },
  { main: [[0, 0, 0, 1.5, 2.5, 4, 4, 4]], thin: [[1.5, 0, 1.5, 0.9, 3.2, 2.6, 4, 2.6]], dots: [[3.4, 0.7]] },
  { main: [[0, 2.4, 2.4, 0, 4, 1.6, 4, 3]], thin: [[0.9, 4, 0.9, 3.4, 2.4, 1.9]], dots: [[2.6, 3.5]] },
  { main: [[0, 2, 0, 1, 1, 0, 2, 0], [4, 2, 4, 3, 3, 4, 2, 4]], thin: [[2.9, 1.1, 4, 0], [0, 4, 1.1, 2.9]], dots: [[2, 2]] },
  { main: [[0, 1.3, 1.3, 0, 2.7, 1.4, 4, 0.1]], thin: [[0, 2.9, 1.3, 1.6, 2.7, 3, 4, 1.7]], dots: [[1.3, 3.6]] },
  { main: [[1.1, 0.9, 2, 0, 4, 2, 2, 4, 0, 2]], thin: [], dots: [[2, 2]] },
  { main: [[0, 0, 0, 2.6, 1.4, 4, 4, 1.4]], thin: [[1.4, 0.2, 2.6, 0.2, 3.5, 1.1]], dots: [[1.7, 1.9]] },
  { main: [[0, 0.2, 0, 1.2, 1, 2.2, 3, 2.2, 4, 1.2, 4, 0.2]], thin: [[0.4, 4, 1, 3.4, 3, 3.4, 3.6, 4]], dots: [[2, 0.8]] },
  { main: [[0, 1.4, 1.4, 0, 4, 2.6, 2.6, 4]], thin: [[0.2, 3.2, 1.4, 2, 2.3, 2.9]], dots: [[3.6, 0.4]] },
  { main: [[1.6, 0, 4, 2.4, 2.4, 4, 1, 4]], thin: [[0, 0.9, 0.6, 0.9, 2.1, 2.4]], dots: [[0.5, 2.6]] },
  { main: [[0, 0.3, 1.6, 0.3, 4, 2.7]], thin: [[0, 1.9, 1, 1.9, 3.1, 4]], dots: [[0.5, 3.5]] },
  { main: [[0, 3.2, 0, 2, 2, 0, 3.2, 0]], thin: [[4, 0.8, 4, 2, 2, 4, 0.8, 4]], dots: [[2, 2]] },
  { main: [[0, 1.1, 1.1, 0, 2.9, 0, 4, 1.1]], thin: [[0, 2.9, 1.1, 4, 2.9, 4, 4, 2.9]], dots: [[2, 2]] },
  { main: [[4, 0.8, 4, 2.4, 2.4, 4, 0.8, 4]], thin: [[2.6, 1.3, 1.3, 0, 0, 1.3, 1.3, 2.6]], dots: [] },
  { main: [[2.1, 4, 2.8, 4, 4, 2.8, 4, 1.2, 2.8, 0, 1.2, 0, 0, 1.2, 0, 1.9]], thin: [], dots: [[2.4, 1.6], [1.3, 2.7], [0.3, 3.7]] },
  { main: [[0, 2.2, 1.6, 3.8, 2.4, 3.8, 4, 2.2]], thin: [[0.7, 1.3, 2, 0, 3.3, 1.3]], dots: [[2, 2.1]] },
  { main: [[4, 2.6, 2.6, 4, 0, 1.4, 1.4, 0]], thin: [[3.8, 0.8, 2.6, 2, 1.7, 1.1]], dots: [[0.4, 3.6]] },
  { main: [[0.4, 0, 1.7, 0, 4, 2.3, 4, 3.6]], thin: [[0, 1.5, 0, 2.8, 1.2, 4, 2.6, 4]], dots: [[1.8, 2.1]] },
  { main: [[0, 1.7, 1.7, 0], [2.3, 4, 4, 2.3]], thin: [[2.5, 0.2, 3.8, 1.5], [0.2, 2.5, 1.5, 3.8]], dots: [[2, 2]] },
];
export const GLYPHS = SIGNS.length;

function diamond(c: Ctx, x: number, y: number, r: number): void { c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.fill(); }
function path(c: Ctx, p: readonly number[]): void { c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let k = 2; k < p.length; k += 2) c.lineTo(p[k]!, p[k + 1]!); c.stroke(); }

/** Großes Zeichen, Kantenlänge s, mit Haupt- und Nebenstrich. */
export function glyph(c: Ctx, id: number, x: number, y: number, s: number, main = 0.66, thin = 0.36): void {
  const g = SIGNS[id % GLYPHS]!; const u = s / 4.7;
  c.save(); c.translate(x - 2 * u, y - 2 * u); c.scale(u, u); c.lineCap = 'butt'; c.lineJoin = 'miter';
  c.lineWidth = main; for (const p of g.main) path(c, p);
  c.lineWidth = thin; for (const p of g.thin) path(c, p);
  for (const [a, b] of g.dots) diamond(c, a, b, 0.52);
  c.restore();
}

/** Nebenzeile aus n kleinen Zeichen, waagrecht oder senkrecht, Mitte bei (x, y). Beide Striche fast gleich stark, sonst flimmern sie in Fahrt. Dunkel auf Licht braucht mehr Strichstärke. */
export function minis(c: Ctx, id: number, n: number, x: number, y: number, pitch: number, s: number, down = false, bold = 0.62): void {
  for (let i = 0; i < n; i++) { const q = (i - (n - 1) / 2) * pitch; glyph(c, id + i * 7, down ? x : x + q, down ? y + q : y, s, bold, bold * 0.88); }
}

/** Rahmen mit gekappten Ecken. */
export function frame(c: Ctx, x: number, y: number, w: number, h: number, t: number, cut: number): void {
  c.lineWidth = t; c.beginPath();
  for (const [a, b] of [[x + cut, y], [x + w - cut, y], [x + w, y + cut], [x + w, y + h - cut], [x + w - cut, y + h], [x + cut, y + h], [x, y + h - cut], [x, y + cut]] as const) c.lineTo(a, b);
  c.closePath(); c.stroke();
}

/** Eckmarken: vier Winkel um ein Feld. */
export function corners(c: Ctx, x: number, y: number, w: number, h: number, len: number, t: number): void {
  c.lineWidth = t; c.lineJoin = 'miter';
  for (const [a, b, p, q] of [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]] as const) path(c, [a + len * p, b, a, b, a, b + len * q]);
}

/** Strichband: Balken verschiedener Länge in einer Zeile, wie eine Datenspur. */
export function dashes(c: Ctx, seed: number, x: number, y: number, w: number, h: number): void {
  for (let q = 0, i = seed; q < w - 6; i++) { const len = Math.min(w - q, [34, 12, 22, 12, 48, 16][i % 6]!); c.fillRect(x + q, y - h / 2, len, h); q += len + 10; }
}

/** Vier Signets für Unterzeilen und Tafeln, Radius r. Nur Formen der Welt: Kiel, Tide, Drachen, Peilring. */
export function signet(c: Ctx, kind: number, x: number, y: number, r: number): void {
  c.save(); c.translate(x, y); c.scale(r, r); c.lineCap = 'butt'; c.lineJoin = 'miter';
  if (kind === 0) {
    // Kiel von vorn: Spanten, unten enger, in der Mitte offen
    c.lineWidth = 0.17;
    for (let i = 0; i < 4; i++) { const w = 1 - i * 0.2; const y0 = -0.78 + i * 0.44; for (const q of [-1, 1]) path(c, [q * w, y0 - 0.1, q * w, y0 + 0.08, q * 0.16, y0 + 0.08 + (w - 0.16) * 0.42]); }
  } else if (kind === 1) {
    // Tide: halbe Scheibe über drei gekappten Wellen
    c.beginPath(); c.arc(0, -0.12, 0.62, Math.PI, 0); c.fill(); c.lineWidth = 0.15;
    for (let i = 0; i < 3; i++) { const h = 0.26 + i * 0.32; const w = 1 - i * 0.2; path(c, [-w, h, -w * 0.5, h, -w * 0.25, h - 0.17, w * 0.25, h - 0.17, w * 0.5, h, w, h]); }
  } else if (kind === 2) {
    // Drachen im Wind: schräg, eine Hälfte voll, die andere als Linie, der Schweif weht als gekappte Welle zur Seite
    c.save(); c.translate(0.2, -0.18); c.rotate(0.62); c.beginPath(); c.moveTo(-0.07, -0.86); c.lineTo(-0.66, -0.24); c.lineTo(-0.07, 0.62); c.fill(); c.lineWidth = 0.14;
    path(c, [0.16, -0.78, 0.66, -0.24, 0.16, 0.5]); c.restore(); c.lineWidth = 0.13; path(c, [-0.3, 0.6, -0.55, 0.85, -0.8, 0.6, -1, 0.8]); path(c, [0.1, 0.82, 0.5, 0.82, 0.68, 0.64, 0.95, 0.64]);
  } else {
    // Peilring: offener Doppelring um einen Punkt, eine Kurslinie läuft hinaus
    c.lineWidth = 0.2; c.beginPath(); c.arc(0, 0, 0.86, -0.35, 4.1); c.stroke(); c.lineWidth = 0.12; c.beginPath(); c.arc(0, 0, 0.52, 2.2, 6.6); c.stroke();
    diamond(c, 0, 0, 0.24); path(c, [0.44, -0.62, 0.86, -1]);
  }
  c.restore();
}
