import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { makeRandom } from './batch';
import { corners, dashes, frame, glyph, minis, signet, type Ctx } from './glyphs';

/**
 * Ein Texturfeld für die ganze Stadt. Die Kanäle sind Masken, keine Farben:
 * R = Leuchten in Farbe a, G = Leuchten in Farbe b, B = Grundfläche, A = warmweißes Licht.
 * So reicht ein Textur-Zugriff je Pixel, und die Farbe kommt aus den Eckpunkten.
 */
export const L = {
  Hab: 0, Ribbon: 1, Fins: 2, Tech: 3, Glass: 4, Slit: 5, Module: 6, Wall: 7,
  Wet: 8, Deck: 9, Spill: 10, Solid: 11, Under: 12, Streets: 13,
  Tide: 14, Kite: 15, Lattice: 16, Posters: 17, Glow: 18,
  Office: 19, Girder: 20, Arch: 21, BannerA: 22, BannerB: 23, Cloud: 24,
  Block: 25,
  /** Ab hier Schrift: der Shader schärft die Zeichenkanten dieser Lagen aus der Nähe. */
  Ticker: 26, Words: 27,
  /** Tafeln der Schilderwand. WallA: oben zwei hohe (2:3), unten zwei Bänder (2:1). WallB: vier quadratische. */
  WallA: 28, WallB: 29,
  /** Vier Farbarten für Auslegerschilder, je zwei Spalten mit zwei quadratischen Feldern in eigener Aufteilung. */
  Fine0: 30, Fine1: 31, Fine2: 32, Fine3: 33,
} as const;
export type LayerId = (typeof L)[keyof typeof L];
const LAYERS = 34;
const N = 512;
/** Meter je Kachel: 16 Geschosse zu 3 m. */
export const TILE = 48;


class Layer {
  readonly d: Uint8Array;
  constructor(all: Uint8Array, id: number) { this.d = all.subarray(id * N * N * 4, (id + 1) * N * N * 4); }

  /** Rechteck mit Umbruch an den Rändern. y zeigt nach oben. */
  rect(ch: number, x: number, y: number, w: number, h: number, v: number): void {
    const d = this.d; const val = Math.max(0, Math.min(255, v));
    for (let j = 0; j < h; j++) {
      const row = ((y + j) & (N - 1)) * N;
      for (let i = 0; i < w; i++) d[(row + ((x + i) & (N - 1))) * 4 + ch] = val;
    }
  }
  each(ch: number, f: (x: number, y: number, old: number) => number): void {
    const d = this.d;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4 + ch; const v = f(x, y, d[k]!);
      d[k] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  /** Weicher Lichtfleck. */
  spot(ch: number, cx: number, cy: number, rx: number, ry: number, v: number): void {
    const d = this.d;
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const q = 1 - (x / rx) ** 2 - (y / ry) ** 2;
      if (q <= 0) continue;
      const k = ((((cy + y) & (N - 1)) * N) + ((cx + x) & (N - 1))) * 4 + ch;
      d[k] = Math.min(255, d[k]! + v * q * q);
    }
  }
}

/** Weiches, kachelndes Feld 0..1 aus nx mal ny Zufallswerten. Gruppiert beleuchtete Fenster zu Inseln und Bändern. */
function field(r: () => number, nx: number, ny: number): (u: number, v: number) => number {
  const g = Array.from({ length: nx * ny }, () => r());
  return (u, v) => {
    const x = u * nx; const y = v * ny; const i = Math.floor(x); const j = Math.floor(y); const a = x - i; const b = y - j;
    const q = (p: number, o: number): number => g[(o % ny) * nx + (p % nx)]!;
    return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
  };
}

/**
 * Fassaden: überwiegend dunkel. Etwa ein Fünftel der Fenster brennt, in Inseln und Bändern,
 * und immer schwächer als die Schilder. Fenster sind Textur, nicht Blickfang.
 */
function facades(all: Uint8Array): void {
  // Wohnwaben: kleine Doppelfenster, Balkonbänder
  let l = new Layer(all, L.Hab); let r = makeRandom(11); let isle = field(r, 3, 5);
  l.rect(2, 0, 0, N, N, 150);
  for (let f = 0; f < 16; f++) {
    l.rect(2, 0, f * 32, N, 4, 225); l.rect(2, 0, f * 32 + 28, N, 4, 70);
    for (let c = 0; c < 32; c++) {
      const w = (c * 7 + f) % 5 === 0 ? 11 : 8; const x = c * 16 + 3; const y = f * 32 + 9;
      l.rect(2, x, y, w, 15, 30);
      if (r() > (isle(c / 32, f / 16) > 0.60 ? 0.72 : 0.045)) continue;
      const v = 60 + 120 * r(); const ch = r() < 0.18 ? 3 : 0;
      l.rect(ch, x + 1, y + 1, w - 2, 13, ch === 3 ? v * 0.6 : v); l.rect(ch, x + 1, y + 7, w - 2, 1, 10);
      if (r() < 0.5) l.rect(ch, x + 1, y + 1, w - 2, 6, v * 0.35);
    }
  }
  for (let i = 0; i < 30; i++) l.rect(2, (r() * N) | 0, (r() * N) | 0, 8, 10, 235);

  // Bandfenster: wenige Geschosse brennen als Band, der Rest ist dunkel
  l = new Layer(all, L.Ribbon); r = makeRandom(23); isle = field(r, 4, 16);
  l.rect(2, 0, 0, N, N, 130);
  for (let f = 0; f < 16; f++) {
    l.rect(2, 0, f * 32 + 9, N, 17, 26); l.rect(2, 0, f * 32 + 26, N, 2, 210);
    const band = f % 5 === 2 || f === 9;
    for (let c = 0; c < 64; c++) {
      const v = band ? isle(c / 64, f / 16) * 1.35 : isle(c / 64, f / 16) > 0.86 ? 0.5 : 0;
      if (v < 0.3 || r() < 0.12) continue;
      const ch = r() < 0.07 ? 3 : 0;
      for (let y = 0; y < 14; y++) l.rect(ch, c * 8 + 1, f * 32 + 10 + y, 6, 1, Math.min(190, v * (60 + 120 * (y / 14) ** 2)) * (0.75 + 0.25 * ((c * 5) % 4) / 3));
    }
    if (f % 8 === 0) l.rect(1, 0, f * 32 + 2, N, 4, 255);
  }

  // Lisenen: schmale Fenster zwischen senkrechten Rippen, ein Neonrohr je Achse
  l = new Layer(all, L.Fins); r = makeRandom(37); isle = field(r, 5, 4);
  l.each(2, (x) => (x % 16 < 3 ? 230 : x % 16 < 5 ? 140 : 40));
  for (let c = 0; c < 32; c++) for (let f = 0; f < 16; f++) {
    if (r() > (isle(c / 32, f / 16) > 0.62 ? 0.74 : 0.04)) continue;
    const ch = r() < 0.12 ? 3 : 0; const v = 55 + 115 * r();
    for (let y = 0; y < 24; y += 3) l.rect(ch, c * 16 + 6, f * 32 + 5 + y, 8, 2, v * (0.45 + 0.55 * (y / 24)) * (ch === 3 ? 0.6 : 1));
  }
  for (let f = 0; f < 16; f += 2) l.rect(2, 0, f * 32, N, 3, 190);
  l.rect(1, 249, 0, 16, N, 45); l.rect(1, 255, 0, 4, N, 255);

  // Technik: Platten, Rohre, Lüfter, einzelne Lampen
  l = new Layer(all, L.Tech); r = makeRandom(41);
  l.rect(2, 0, 0, N, N, 90);
  for (let i = 0; i < 190; i++) {
    const x = ((r() * 32) | 0) * 16; const y = ((r() * 32) | 0) * 16; const w = 16 * (1 + ((r() * 4) | 0)); const h = 16 * (1 + ((r() * 3) | 0));
    l.rect(2, x, y, w, h, 30); l.rect(2, x + 1, y + 1, w - 3, h - 3, 60 + 110 * r());
    if (r() < 0.3) for (let k = 4; k < h - 4; k += 4) l.rect(2, x + 4, y + k, w - 8, 2, 25);
  }
  for (const x of [70, 86, 102, 330, 346]) for (let k = 0; k < 11; k++) l.rect(2, x + k, 0, 1, N, 45 + 190 * Math.sin(((k + 1) / 12) * Math.PI) ** 2);
  for (let i = 0; i < 16; i++) {
    const x = (r() * N) | 0; const y = (r() * N) | 0; const ch = i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 3;
    l.spot(ch, x, y - 9, 8, 15, 50); l.rect(ch, x - 4, y, 9, 3, 200);
  }
  l.rect(1, 0, 254, N, 3, 255);

  // Glasfront: dunkles Glas mit feinem Sprossenraster, einzelne Geschosse brennen abschnittsweise
  l = new Layer(all, L.Glass); r = makeRandom(53); isle = field(r, 3, 4);
  l.rect(2, 0, 0, N, N, 42);
  const lit = Array.from({ length: 32 }, () => (r() < 0.24 ? 1 : 0));
  for (let f = 0; f < 32; f++) for (let c = 0; c < 32; c++) {
    const v = lit[f]! * Math.max(0, isle(c / 32, ((f * 7) % 32) / 32) - 0.42) * 330 * (0.75 + 0.5 * r());
    for (let y = 0; y < 16; y += 2) l.rect(0, c * 16, f * 16 + y, 16, 2, v * (0.5 + 0.5 * (y / 16)));
    if (r() < 0.012) l.rect(3, c * 16, f * 16, 16, 16, 70);
  }
  for (let k = 0; k < 32; k++) { for (const ch of [0, 3]) { l.rect(ch, k * 16, 0, 2, N, 0); l.rect(ch, 0, k * 16, N, 2, 0); } l.rect(2, k * 16, 0, 1, N, k % 4 ? 90 : 200); l.rect(2, 0, k * 16, N, 2, k % 2 ? 70 : 150); }
  l.rect(1, 0, 0, N, 4, 255);

  // Monolith: fast geschlossen, Schlitze in Gruppen
  l = new Layer(all, L.Slit); r = makeRandom(67);
  l.rect(2, 0, 0, N, N, 120);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) l.rect(2, i * 32 + 1, j * 64 + 1, 30, 62, 85 + 60 * r());
  for (let i = 0; i < 11; i++) {
    const x = 32 * ((r() * 16) | 0) + 4; const y = 32 * ((r() * 16) | 0) + 6; const n = 2 + ((r() * 6) | 0);
    for (let k = 0; k < n; k++) l.rect(r() < 0.15 ? 3 : 0, x, y + k * 12, 40, 3, 80 + 110 * r());
  }
  l.rect(1, 118, 0, 20, N, 34); l.rect(1, 126, 0, 4, N, 255);

  // Gegliederter Block: Geschossbänder, Lisenen und Fensterfelder in vier Teilungen. Auch dicht an der Strecke zählt man die Geschosse
  l = new Layer(all, L.Block); r = makeRandom(68); const glow = field(r, 4, 5);
  l.rect(2, 0, 0, N, N, 132);
  for (let c = 0; c < 8; c++) for (let f = 0; f < 16; f++) l.rect(2, c * 64, f * 32, 64, 32, 124 + 18 * r());
  const plan = [[[9, 48]], [[9, 21], [36, 21]], [[9, 12], [27, 12], [45, 12]], [[9, 32], [47, 10]]] as const; const bay = [0, 2, 1, 3, 1, 0, 2, 3];
  for (let f = 0; f < 16; f++) {
    const y = f * 32; const tall = f % 4 === 3;
    for (let c = 0; c < 8; c++) for (const [x, w] of plan[(bay[c]! + (f >> 3)) % 4]!) {
      const x0 = c * 64 + x; const y0 = y + (tall ? 6 : 9); const h = tall ? 21 : 17;
      l.rect(2, x0 - 2, y0 - 2, w + 4, h + 4, 72); l.rect(2, x0, y0, w, h, 24); l.rect(2, x0 - 2, y0 - 3, w + 4, 2, 196);
      for (let k = 12; k < w - 4; k += 12) l.rect(2, x0 + k, y0, 2, h, 84);
      if (r() > (glow((c * 64 + x) / N, f / 16) > 0.56 ? 0.62 : 0.10)) continue;
      const v = 70 + 100 * r(); const ch = r() < 0.14 ? 3 : 0;
      for (let k = 0; k < h; k++) l.rect(ch, x0, y0 + k, w, 1, v * (0.4 + 0.6 * (k / h)) * (ch === 3 ? 0.6 : 1));
      for (let k = 12; k < w - 4; k += 12) l.rect(ch, x0 + k, y0, 2, h, 8);
      if (r() < 0.5) l.rect(ch, x0, y0, w, (h * 0.45) | 0, v * 0.3);
    }
    // Geschossdecke: helle Kante, darunter Schatten. Jedes vierte Geschoss ein kräftiges Gesims
    l.rect(2, 0, y, N, tall ? 5 : 3, tall ? 236 : 205); l.rect(2, 0, y + 30, N, 2, 62);
  }
  for (let c = 0; c < 8; c++) { l.rect(2, c * 64, 0, 5, N, c % 2 ? 188 : 224); l.rect(2, c * 64 + 5, 0, 2, N, 58); for (const ch of [0, 3]) l.rect(ch, c * 64, 0, 6, N, 0); }
  l.rect(1, 128, 0, 5, N, 255);

  // Großmodule: tiefe Fächer, oben eine Lichtleiste, die nach unten ausläuft
  l = new Layer(all, L.Module); r = makeRandom(71);
  l.rect(2, 0, 0, N, N, 175);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = i * 128 + 9; const y = j * 128 + 10; const on = r() < 0.32 ? 0.5 + 0.4 * r() : 0.05;
    l.rect(2, x, y, 110, 104, 40);
    for (let k = 0; k < 104; k++) l.rect(0, x, y + k, 110, 1, on * (12 + 150 * (k / 104) ** 3));
    l.rect(0, x + 4, y + 97, 102, 5, 255 * on);
    for (let w = 0; w < 6; w++) if (r() < 0.2) l.rect(3, x + 6 + w * 17, y + 8 + 32 * ((r() * 2) | 0), 9, 11, 40 + 70 * r());
  }
  l.rect(1, 0, 0, N, 5, 255);

  // Staumauer: Blockfugen, Rinnspuren, Wandleuchten mit Lichtkegel nach unten
  l = new Layer(all, L.Wall); r = makeRandom(83);
  l.each(2, (x, y) => 128 + 26 * Math.sin(x * 0.0491) + 18 * Math.sin(x * 0.123 + 2) + 14 * Math.sin(y * 0.0245));
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const x = i * 128 + (j & 1) * 64; l.rect(2, x, j * 64, 128, 2, 50); l.rect(2, x, j * 64, 2, 64, 50);
    if (r() < 0.4) for (let k = 0; k < 40; k++) l.rect(2, x + 20 + ((r() * 60) | 0), j * 64 + 60 - k, 5, 1, 88);
  }
  for (const [x, y] of [[64, 420], [320, 420], [192, 164], [448, 164]] as const) {
    l.spot(0, x, y - 60, 46, 92, 175); l.rect(0, x - 12, y, 24, 6, 255);
  }
  l.rect(1, 0, 252, N, 4, 255);
}

/** Nahe Bauten: Betonbrüstungen, tiefe Fensterbänder, dahinter erleuchtete Büros. */
function structures(all: Uint8Array): void {
  let l = new Layer(all, L.Office); let r = makeRandom(131); const isle = field(r, 4, 8);
  l.rect(2, 0, 0, N, N, 190);
  for (let f = 0; f < 8; f++) {
    const y = f * 64;
    // Brüstung: Platten mit Fugen und Tropfnasen, unten Schatten
    for (let c = 0; c < 8; c++) { l.rect(2, c * 64, y, 63, 26, 165 + 60 * r()); for (let k = 0; k < 3; k++) l.rect(2, c * 64 + ((r() * 58) | 0), y, 3, 8 + ((r() * 16) | 0), 120); }
    l.rect(2, 0, y + 24, N, 3, 235); l.rect(2, 0, y, N, 3, 90);
    l.rect(2, 0, y + 27, N, 37, 26);
    const on = r() < 0.55;
    for (let c = 0; c < 16; c++) {
      const x = c * 32;
      if (on ? isle(c / 16, f / 8) > 0.42 : r() < 0.06) {
        const v = 95 + 80 * r(); const ch = r() < 0.12 ? 1 : 0;
        for (let k = 0; k < 32; k += 2) l.rect(ch, x + 2, y + 29 + k, 28, 2, v * (0.35 + 0.5 * (k / 32) ** 1.5));
        // Deckenleuchten, davor Möbel und Stützen als Schatten
        l.rect(ch, x + 4, y + 54, 10, 3, 235); l.rect(ch, x + 18, y + 55, 9, 2, 200);
        l.rect(ch, x + 3 + ((r() * 12) | 0), y + 28, 7 + ((r() * 9) | 0), 6 + ((r() * 8) | 0), 14);
        if (r() < 0.3) for (let k = 0; k < 24; k += 3) l.rect(ch, x + 2, y + 60 - k, 28, 1, 30);
      } else if (r() < 0.25) l.rect(2, x + 2, y + 29, 28, 32, 44);
      for (const q of [0, 1, 3]) l.rect(q, x + 30, y + 27, 3, 37, 0);
      l.rect(2, x + 30, y + 27, 3, 37, 95);
    }
  }

  // Hochstraße. v: 0 Bordwand mit Leuchten, 1/8 Glasbrüstung, 1/4 Stegblech, 1/2 bis 1 Unterseite. Eine Kachel = 32 m
  l = new Layer(all, L.Girder); r = makeRandom(137);
  l.rect(2, 0, 0, N, 64, 200); l.rect(2, 0, 58, N, 6, 245); l.rect(2, 0, 0, N, 5, 110);
  for (let i = 0; i < 8; i++) l.rect(2, i * 64, 0, 2, 64, 90);
  for (const x of [40, 296]) { l.rect(2, x - 6, 18, 60, 20, 60); l.rect(1, x, 23, 48, 9, 255); l.spot(1, x + 24, 14, 46, 14, 70); }
  l.rect(2, 0, 64, N, 64, 40); l.rect(0, 0, 66, N, 60, 78);
  for (let x = 0; x < N; x += 128) for (let y = 0; y < 44; y++) for (const o of [34, 46]) l.rect(0, x + o + Math.round(22 - Math.abs(y - 22)), 74 + y, 7, 1, 118);
  l.rect(0, 0, 66, N, 4, 170); l.rect(0, 0, 120, N, 6, 255);
  for (let x = 0; x < N; x += 128) { l.rect(0, x, 64, 6, 64, 0); l.rect(2, x, 64, 6, 64, 130); }
  for (let y = 0; y < 128; y++) l.rect(2, 0, 128 + y, N, 1, 90 + 95 * (y / 128));
  for (let i = 0; i < 16; i++) l.rect(2, i * 32, 128, i % 4 ? 2 : 6, 128, i % 4 ? 70 : 60);
  for (let i = 0; i < 26; i++) { const x = (r() * N) | 0; const h = 20 + ((r() * 70) | 0); for (let k = 0; k < h; k++) l.rect(2, x, 255 - k, 5, 1, 105 + 60 * (k / h)); }
  l.rect(2, 0, 250, N, 6, 220);
  l.rect(2, 0, 256, N, 256, 60);
  for (let i = 0; i < 8; i++) { l.rect(2, i * 64, 256, 14, 256, 150); l.rect(2, i * 64 + 14, 256, 5, 256, 26); }
  for (const y of [256, 336, 416, 496]) l.rect(2, 0, y, N, 14, 170);
  for (const [x, y] of [[96, 376], [352, 376]] as const) { l.spot(3, x, y, 40, 30, 60); l.rect(3, x - 14, y - 3, 28, 6, 190); }

  // Lichtbogen. v: 0 bis 1/2 Stirnseite, 1/2 bis 3/4 Innenseite, darüber Rücken. Jede Kachel trägt zwei Leuchten
  l = new Layer(all, L.Arch); r = makeRandom(139);
  l.rect(2, 0, 0, N, N, 95);
  for (let i = 0; i < 4; i++) { l.rect(2, i * 128, 0, 5, N, 30); l.rect(2, i * 128 + 5, 0, 3, N, 170); }
  l.rect(2, 0, 150, N, 5, 200); l.rect(2, 0, 236, N, 20, 150); l.rect(2, 0, 0, N, 14, 170);
  for (let i = 0; i < 9; i++) l.rect(2, (r() * 480) | 0, 168 + ((r() * 40) | 0), 34, 16, 45 + 90 * r());
  // Eine helle Röhre, daneben ein schwächeres Lamellenfeld. Jede zweite Leuchte ist länger
  const bar = (y: number, h: number): void => {
    l.rect(2, 0, y - 12, N, h + 24, 34);
    for (const [x, w] of [[14, 150], [184, 58], [270, 150], [440, 58]] as const) {
      for (let k = -24; k < h; k++) l.rect(0, x, y + k, w, 1, k < 0 ? 80 * (1 + k / 25) ** 2 : k < 15 ? 255 : k < 19 ? 30 : 74 - (k % 6 < 2 ? 40 : 0));
      l.rect(0, x, y + h - 3, w, 3, 190);
    }
  };
  bar(44, 58); bar(296, 52);
  for (const x of [250, 506]) l.rect(1, x, 190, 8, 26, 255);
  for (let i = 0; i < 8; i++) l.rect(2, i * 64 + 8, 392, 50, 112, 80 + 70 * r());

  // Schichtwolken: lange weiche Bänke, berechnet auf 1/4 der Größe
  l = new Layer(all, L.Cloud); r = makeRandom(149);
  const a = field(r, 3, 9); const b = field(r, 7, 26); const c = field(r, 19, 60); const M = N / 4;
  const low = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const u = x / M; const v = y / M; const q = 0.52 * a(u, v) + 0.32 * b(u, v) + 0.16 * c(u, v); low[y * M + x] = 255 * Math.max(0, Math.min(1, (q - 0.44) * 3.2)); }
  l.each(0, (x, y) => { const X = x / 4; const Y = y / 4; const i = X | 0; const j = Y | 0; const p = X - i; const q = Y - j; const at = (m: number, n: number): number => low[(n & (M - 1)) * M + (m & (M - 1))]!; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; });
}

function surfaces(all: Uint8Array): void {
  // Nasser Glanz: senkrechte Lichtschlieren, laufen nach oben und unten aus
  let l = new Layer(all, L.Wet); let r = makeRandom(97);
  l.rect(2, 0, 0, N, N, 60);
  for (const ch of [0, 1, 3]) {
    const col = new Float32Array(N);
    for (let i = 0; i < (ch === 3 ? 7 : 16); i++) {
      const c = r() * N; const w = 4 + r() * 16; const v = ch === 3 ? 20 + 40 * r() : 70 + 130 * r();
      for (let x = -40; x < 40; x++) { const k = (Math.round(c + x) + N) % N; col[k] = Math.max(col[k]!, v * Math.exp(-((x / w) ** 2))); }
    }
    l.each(ch, (x, y) => { const v = y / N; return col[x]! * Math.sin(Math.PI * Math.min(1, v * 1.02)) ** 1.6 * (0.72 + 0.28 * Math.sin(y * 0.42 + x * 0.05)); });
  }

  // Fahrdeck: u längs, v quer
  l = new Layer(all, L.Deck); r = makeRandom(101);
  l.rect(2, 0, 0, N, N, 120);
  for (let i = 0; i < 8; i++) l.rect(2, i * 64, 0, 2, N, 60);
  for (const y of [10, 494]) { l.rect(0, 0, y, N, 8, 255); l.spot(0, 0, y + 4, 511, 30, 70); }
  l.rect(1, 0, 252, N, 8, 210);
  for (const y of [130, 382]) for (let i = 0; i < 4; i++) l.rect(3, i * 128, y, 60, 5, 170);
  for (let i = 0; i < 14; i++) l.spot(i & 1 ? 0 : 1, (r() * N) | 0, 40 + ((r() * 430) | 0), 60, 7, 60);

  // Überlauf: fallendes Leuchtwasser, kachelt in beide Richtungen
  l = new Layer(all, L.Spill); r = makeRandom(103);
  l.rect(2, 0, 0, N, N, 70); l.rect(0, 0, 0, N, N, 34);
  for (let i = 0; i < 240; i++) {
    const x = (r() * N) | 0; const y = (r() * N) | 0; const len = 60 + ((r() * 190) | 0); const v = 60 + 150 * r(); const w = 2 + ((r() * 5) | 0);
    for (let k = 0; k < len; k++) {
      const q = Math.sin((k / len) * Math.PI) * v;
      for (let m = 0; m < w; m++) { const p = ((((y + k) & 511) * N) + ((x + m) & 511)) * 4; l.d[p] = Math.max(l.d[p]!, q); if (i % 6 === 0) l.d[p + 3] = Math.max(l.d[p + 3]!, q * 0.8); }
    }
  }

  // Einfarbige Viertel: links unten Grundfläche, rechts unten Farbe a, links oben Farbe b, rechts oben Pfeilband
  l = new Layer(all, L.Solid);
  l.rect(2, 0, 0, 256, 256, 200); l.rect(0, 256, 0, 256, 256, 255); l.rect(1, 0, 256, 256, 256, 255);
  for (let y = 256; y < 512; y++) for (let x = 256; x < 512; x++) if (((x + Math.abs(y - 384)) & 127) < 64) l.d[(y * N + x) * 4] = 255;

  // Leuchtkante: überall Farbe a, unabhängig von den Texturkoordinaten
  l = new Layer(all, L.Glow); l.rect(0, 0, 0, N, N, 255);

  // Unterseiten: Trägerrost mit Lichtfeldern
  l = new Layer(all, L.Under); r = makeRandom(107);
  l.rect(2, 0, 0, N, N, 95);
  for (let i = 0; i < 8; i++) { l.rect(2, i * 64, 0, 10, N, 220); l.rect(2, 0, i * 64, N, 6, 160); }
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) if ((i + j * 3) % 4 === 0) {
    l.spot(0, i * 64 + 37, j * 64 + 35, 24, 18, 90); l.rect(0, i * 64 + 18, j * 64 + 32, 38, 6, 255);
  } else if (r() < 0.2) l.rect(3, i * 64 + 32, j * 64 + 30, 10, 10, 255);
  l.rect(1, 254, 0, 4, N, 255);

  // Straßennetz in der Tiefe, 2 x 2 Blöcke. R läuft entlang x, G entlang z, B Dächer, A Laternen
  l = new Layer(all, L.Streets); r = makeRandom(109);
  for (const c of [0, 256]) {
    const main = c === 0;
    const wd = main ? 20 : 12;
    for (let k = -wd - 14; k <= wd + 14; k++) {
      const g = Math.exp(-((k / wd) ** 2)) * (main ? 105 : 70);
      for (let i = 0; i < N; i++) { const a = (((c + k) & 511) * N + i) * 4; l.d[a] = Math.max(l.d[a]!, g); const b = (i * N + ((c + k) & 511)) * 4 + 1; l.d[b] = Math.max(l.d[b]!, g); }
    }
    for (let i = 0; i < (main ? 34 : 18); i++) {
      const p = (r() * N) | 0; const lane = [-10, -4, 4, 10][(r() * 4) | 0]!; const q = (r() * N) | 0;
      l.rect(0, p, c + lane, 12, 3, 255); l.rect(1, c + lane, q, 3, 12, 255);
    }
  }
  for (let i = 0; i < 90; i++) {
    const x = 30 + ((r() * 450) | 0); const y = 30 + ((r() * 450) | 0); const w = 14 + ((r() * 50) | 0); const h = 14 + ((r() * 50) | 0);
    if (Math.abs(x + w / 2 - 256) < w / 2 + 26 || Math.abs(y + h / 2 - 256) < h / 2 + 26) continue;
    l.rect(2, x, y, w, h, 60 + 150 * r());
    if (r() < 0.5) l.rect(3, x + 4, y + 4, 5, 5, 255);
  }
}

/* ---------- Schrift ---------- */

/** Eigene Blockbuchstaben für die drei erlaubten Wörter, Raster 4 x 6 mit gekappten Ecken. */
const LETTERS: Record<string, readonly (readonly number[])[]> = {
  S: [[4, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 0, 6]],
  A: [[0, 6, 0, 2, 2, 0, 4, 2, 4, 6], [1.2, 4, 4, 4]],
  L: [[0, 0, 0, 5, 1, 6, 4, 6]],
  T: [[0, 0, 4, 0], [2, 1.1, 2, 6]],
  G: [[4, 0, 1, 0, 0, 1, 0, 5, 1, 6, 4, 6, 4, 3.2, 2.2, 3.2]],
  B: [[0, 1.2, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 1.2, 3], [0, 0, 3, 0, 3.7, 1, 3, 3]],
  R: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1.2, 3], [2.4, 3.6, 4, 6]],
  E: [[4, 0, 0, 0], [0, 1.2, 0, 5, 1, 6, 4, 6], [1.2, 3, 3.6, 3]],
  K: [[0, 0, 0, 6], [4, 0, 1.2, 3, 4, 6]],
  U: [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0]],
  N: [[0, 6, 0, 0, 4, 6, 4, 0]],
};

function word(c: Ctx, text: string, cx: number, cy: number, w: number, h: number): void {
  const n = text.length; const pitch = w / n;
  c.save(); c.lineCap = 'butt'; c.lineJoin = 'miter'; c.miterLimit = 2;
  for (let i = 0; i < n; i++) {
    c.save(); c.translate(cx - w / 2 + pitch * (i + 0.14), cy - h / 2); c.scale((pitch * 0.72) / 4, h / 6); c.lineWidth = 0.95;
    for (const p of LETTERS[text[i]!]!) { c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let k = 2; k < p.length; k += 2) c.lineTo(p[k]!, p[k + 1]!); c.stroke(); }
    c.restore();
  }
  c.restore();
}

/** Zeichnet Graustufen auf eine Leinwand und legt sie mit weichem Hof in einen Kanal. */
class Painter {
  /** Mehrere Kanäle in einem Zug beschreiben: `draw` sammelt je Kanal, was zu zeichnen ist. */
  sheet(l: Layer, halo: number, draw: (ink: (ch: number, f: (c: Ctx) => void) => void) => void): void {
    const jobs: ((c: Ctx) => void)[][] = [[], [], [], []]; draw((ch, f) => jobs[ch]!.push(f));
    jobs.forEach((list, ch) => { if (list.length) this.paint(l, ch, ch === 3 ? 0 : halo, (c) => { for (const f of list) { c.save(); f(c); c.restore(); } }); });
  }
  private readonly core: OffscreenCanvasRenderingContext2D;
  private readonly soft: OffscreenCanvasRenderingContext2D;
  constructor() {
    const make = (n: number): OffscreenCanvasRenderingContext2D => new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
    this.core = make(N); this.soft = make(N / 8);
  }
  paint(l: Layer, ch: number, halo: number, draw: (c: Ctx) => void): void {
    const c = this.core; const s = this.soft;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000'; c.fillRect(0, 0, N, N); c.fillStyle = c.strokeStyle = '#fff';
    draw(c);
    // Der Hof ist eine stark verkleinerte und wieder vergrößerte Kopie, das ersetzt einen teuren Weichzeichner.
    if (halo > 0) {
      s.imageSmoothingEnabled = c.imageSmoothingEnabled = true; s.imageSmoothingQuality = 'high';
      s.drawImage(this.core.canvas, 0, 0, N / 8, N / 8);
      c.globalCompositeOperation = 'lighten'; c.globalAlpha = halo;
      c.drawImage(this.soft.canvas, 0, 0, N, N);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    const px = c.getImageData(0, 0, N, N).data;
    const d = l.d;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const p = (y * N + x) * 4; const q = ((N - 1 - y) * N + x) * 4 + ch;
      const v = px[p]!;
      if (v > d[q]!) d[q] = v;
    }
  }
}

function signs(all: Uint8Array): void {
  const P = new Painter();
  const dark = (c: Ctx): void => { c.fillStyle = c.strokeStyle = '#000'; };
  // Auslegerschilder: 256 Punkte je Schildbreite, Felder zu 256 x 256. Jedes Feld hat eine eigene Aufteilung
  const fine = (id: number): Layer => { const l = new Layer(all, id); for (const x of [8, 264]) l.rect(2, x, 0, 240, N, 70); return l; };
  // Leuchtkasten: dunkle Zeichen auf Licht. Links Zeichen mit Nebenzeile und eingelassenes Feld, rechts großes Zeichen und Signet
  P.sheet(fine(L.Fine0), 0, (ink) => {
    ink(0, (c) => {
      c.fillRect(18, 0, 220, 512); c.fillRect(274, 0, 220, 512); dark(c);
      for (const y of [0, 256]) c.fillRect(0, y - 4, 512, 10);
      glyph(c, 2, 128, 94, 150, 0.72, 0.46); c.fillRect(38, 178, 180, 7); minis(c, 3, 4, 128, 217, 48, 46, false, 0.78);
      c.fillRect(34, 274, 188, 160); minis(c, 8, 4, 128, 473, 48, 46, false, 0.78);
      glyph(c, 5, 384, 128, 196, 0.72);
      signet(c, 1, 384, 358, 70); c.fillRect(294, 446, 180, 7); dashes(c, 2, 294, 476, 180, 16);
    });
    ink(0, (c) => glyph(c, 9, 128, 354, 134));
  });
  // Rahmenschild: Zeichen in a, Rahmen und Nebenzeilen in b
  P.sheet(fine(L.Fine1), 0.36, (ink) => {
    ink(0, (c) => { glyph(c, 0, 128, 104, 134); glyph(c, 12, 128, 384, 176); signet(c, 0, 384, 100, 80); glyph(c, 17, 384, 384, 186); c.fillRect(270, 256, 9, 256); c.fillRect(489, 256, 9, 256); });
    ink(1, (c) => {
      frame(c, 16, 12, 224, 232, 8, 24); minis(c, 1, 4, 128, 206, 42, 38);
      corners(c, 18, 268, 220, 232, 44, 9);
      c.fillRect(292, 186, 184, 6); minis(c, 11, 5, 384, 220, 38, 36); c.fillRect(270, 250, 228, 6);
    });
  });
  // Spaltenschild: Zeichen in b, schmale Nebenspalte in a. Rechts ein Datenfeld
  P.sheet(fine(L.Fine2), 0.36, (ink) => {
    ink(1, (c) => { glyph(c, 6, 104, 128, 168); glyph(c, 14, 104, 384, 168); for (let i = 0; i < 4; i++) glyph(c, 4 + i * 5, 308, 44 + i * 56, 46, 0.7, 0.5); glyph(c, 18, 384, 366, 172); c.fillRect(272, 474, 224, 9); });
    ink(0, (c) => {
      for (const y of [0, 256]) { c.fillRect(194, y + 14, 6, 228); minis(c, 5 + y / 32, 5, 222, y + 128, 46, 38, true); }
      for (let i = 0; i < 4; i++) { dashes(c, i * 2 + 1, 346, 34 + i * 56, 148, 12); dashes(c, i + 3, 346, 56 + i * 56, 96, 8); }
      c.fillRect(272, 250, 224, 6); dashes(c, 0, 272, 496, 224, 8);
    });
  });
  // Große Zeichen mit weißem Kern. Rechts ein Viererfeld mit Trennkreuz
  P.sheet(fine(L.Fine3), 0.45, (ink) => {
    const big = (c: Ctx): void => { glyph(c, 8, 128, 128, 206); glyph(c, 11, 128, 384, 206); glyph(c, 15, 384, 108, 162); for (let i = 0; i < 4; i++) glyph(c, 1 + i * 6, 326 + (i & 1) * 116, 326 + (i >> 1) * 116, 92, 0.7, 0.44); };
    ink(0, big); ink(3, (c) => { c.globalAlpha = 0.42; big(c); });
    ink(1, (c) => { for (const x of [6, 242]) c.fillRect(x, 0, 8, 512); minis(c, 9, 5, 384, 222, 40, 38); frame(c, 268, 268, 232, 232, 7, 20); c.fillRect(381, 284, 6, 200); c.fillRect(284, 381, 200, 6); });
  });
  // Tafeln der Schilderwand: 16 m breit, deshalb mit mehr Inhalt als die Ausleger
  const wallA = new Layer(all, L.WallA); const wallB = new Layer(all, L.WallB);
  for (const l of [wallA, wallB]) l.rect(2, 0, 0, N, N, 60);
  P.sheet(wallA, 0.34, (ink) => {
    ink(0, (c) => {
      frame(c, 12, 12, 232, 360, 8, 26); signet(c, 3, 128, 112, 68); for (let i = 0; i < 3; i++) glyph(c, 3 + i * 5, 66 + i * 62, 248, 54, 0.72, 0.5); dashes(c, 1, 38, 346, 180, 9);
      glyph(c, 13, 358, 92, 150); glyph(c, 7, 358, 246, 150); 
      for (let i = 0; i < 3; i++) glyph(c, 4 + i * 6, 52 + i * 76, 436, 70, 0.7, 0.44);
    });
    ink(1, (c) => {
      c.fillRect(36, 200, 184, 6); minis(c, 2, 5, 128, 306, 38, 34);
      corners(c, 266, 12, 236, 306, 40, 8); c.fillRect(442, 34, 6, 262); minis(c, 9, 6, 472, 165, 44, 34, true);
      c.fillRect(10, 390, 236, 6); c.fillRect(10, 500, 236, 6); dashes(c, 4, 14, 486, 228, 8);
      for (let i = 0; i < 2; i++) minis(c, 12 + i * 4, 3, 440, 416 + i * 44, 40, 34); dashes(c, 2, 386, 494, 112, 9);
    });
  });
  // Leuchtfelder ohne Hof, sonst hellt er die dunklen Striche auf
  P.sheet(wallA, 0, (ink) => ink(0, (c) => { c.fillRect(268, 330, 232, 44); c.fillRect(268, 396, 104, 104); dark(c); minis(c, 6, 5, 384, 352, 44, 40, false, 0.78); glyph(c, 16, 320, 448, 86, 0.74, 0.5); }));
  P.sheet(wallB, 0, (ink) => ink(0, (c) => { c.fillRect(10, 266, 236, 236); dark(c); frame(c, 24, 280, 208, 208, 7, 20); glyph(c, 8, 128, 356, 128, 0.72, 0.48); minis(c, 13, 4, 128, 454, 46, 44, false, 0.78); }));
  P.sheet(wallB, 0.34, (ink) => {
    ink(0, (c) => {
      glyph(c, 0, 128, 104, 160); for (let i = 0; i < 9; i++) glyph(c, 2 + i * 4, 312 + (i % 3) * 72, 56 + ((i / 3) | 0) * 72, 56, 0.72, 0.48);
      signet(c, 2, 336, 366, 78); minis(c, 1, 5, 470, 384, 44, 36, true);
    });
    ink(1, (c) => {
      corners(c, 14, 14, 228, 178, 36, 8); minis(c, 5, 6, 128, 224, 38, 34);
      frame(c, 266, 12, 236, 232, 7, 18); for (const q of [92, 164]) { c.fillRect(280, q, 208, 5); c.fillRect(256 + q, 26, 5, 204); }
      c.fillRect(440, 272, 6, 224); dashes(c, 3, 268, 470, 160, 10); dashes(c, 0, 268, 490, 120, 8);
    });
  });
  // Laufschriften, vier Zeilen: 0 und 2 nur große Zeichen, 1 und 3 Datenband mit Doppelzeilen
  const t = new Layer(all, L.Ticker);
  for (let k = 0; k < 4; k++) t.rect(2, 0, k * 128 + 6, N, 116, 50);
  P.sheet(t, 0.36, (ink) => {
    for (const k of [0, 2]) { ink(0, (c) => { for (let i = 0; i < 6; i++) glyph(c, k * 4 + i * 3, i * 85.33 + 42, k * 128 + 64, 72); }); ink(1, (c) => { c.fillRect(0, k * 128 + 10, 512, 6); c.fillRect(0, k * 128 + 112, 512, 6); }); }
    for (const k of [1, 3]) {
      ink(1, (c) => { for (let i = 0; i < 3; i++) glyph(c, k * 5 + i * 7, i * 170.67 + 42, k * 128 + 64, 82); });
      ink(0, (c) => { c.fillRect(0, k * 128 + 10, 512, 5); c.fillRect(0, k * 128 + 113, 512, 5); for (let i = 0; i < 3; i++) { minis(c, k + i * 4, 2, i * 170.67 + 126, k * 128 + 46, 36, 34); dashes(c, i * 2 + k, i * 170.67 + 92, k * 128 + 86, 68, 11); } });
    }
  });
  // Wörter, vier Zeilen von oben: SALTGLASS, BARRAGE, KEELBURN, Zeichenband
  const w = new Layer(all, L.Words);
  for (let k = 0; k < 4; k++) w.rect(2, 0, k * 128 + 6, N, 116, 60);
  P.paint(w, 0, 0.5, (c) => { word(c, 'SALTGLASS', 256, 64, 480, 74); word(c, 'BARRAGE', 256, 192, 470, 74); word(c, 'KEELBURN', 256, 320, 480, 74); for (let i = 0; i < 6; i++) glyph(c, 1 + i * 4, i * 80 + 56, 448, 76); });
  P.paint(w, 1, 0.4, (c) => { for (let k = 0; k < 4; k++) { c.fillRect(8, k * 128 + 10, 496, 5); c.fillRect(8, k * 128 + 113, 496, 5); } });

  // Schildwände: 2 x 2 Bilder einer kurzen Bewegung
  const cell = (c: Ctx, f: number, draw: (c: Ctx) => void): void => {
    c.save(); c.beginPath(); c.rect((f & 1) * 256 + 4, (f >> 1) * 256 + 4, 248, 248); c.clip(); c.translate((f & 1) * 256 + 128, (f >> 1) * 256 + 128); draw(c); c.restore();
  };
  const back = (l: Layer): void => { l.each(2, (x, y) => ((x & 255) < 4 || (x & 255) > 251 || (y & 255) < 4 || (y & 255) > 251 ? 220 : 45)); };
  const tide = new Layer(all, L.Tide); back(tide);
  tide.each(0, (_x, y) => 18 + 60 * (1 - (y & 255) / 255) ** 2);
  P.paint(tide, 0, 0.6, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { k.lineWidth = 7; for (let i = 0; i < 7; i++) { k.globalAlpha = 1 - i * 0.1; k.beginPath(); for (let x = -130; x <= 130; x += 6) k.lineTo(x, 70 - i * 24 + (26 - i * 3) * Math.sin(x * 0.036 + i * 0.75 + (f * Math.PI) / 2)); k.stroke(); } }); });
  P.paint(tide, 1, 0.6, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { k.lineWidth = 6; k.beginPath(); k.arc(48, -58, 34, 0.2 + f * 0.5, 5.2 + f * 0.5); k.stroke(); glyph(k, 510 + f, -78, -88, 44); }); });
  const kite = new Layer(all, L.Kite); back(kite);
  kite.each(1, (x, y) => 14 + 50 * (((x & 255) + (y & 255)) / 510) ** 2);
  P.paint(kite, 0, 0.55, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { const w1 = [104, 78, 40, 78][f]!; k.rotate(-0.25); k.beginPath(); k.moveTo(0, -98); k.lineTo(w1, -16); k.lineTo(0, 96); k.closePath(); k.fill(); k.globalAlpha = 0.45; k.beginPath(); k.moveTo(0, -98); k.lineTo(-w1, -16); k.lineTo(0, 96); k.closePath(); k.fill(); }); });
  P.paint(kite, 3, 0.4, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { const w1 = [104, 78, 40, 78][f]!; k.rotate(-0.25); k.lineWidth = 5; k.beginPath(); k.moveTo(0, -98); k.lineTo(w1, -16); k.lineTo(0, 96); k.lineTo(-w1, -16); k.closePath(); k.moveTo(0, -98); k.lineTo(0, 96); k.moveTo(-w1, -16); k.lineTo(w1, -16); k.stroke(); }); });
  const lat = new Layer(all, L.Lattice); back(lat);
  P.paint(lat, 0, 0.55, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { k.lineWidth = 6; const a = (f / 4) * (Math.PI / 2); const p = (i: number, h: number): [number, number] => [Math.cos(a + (i * Math.PI) / 2) * 92, h + Math.sin(a + (i * Math.PI) / 2) * 28]; k.beginPath(); for (let i = 0; i < 4; i++) for (const h of [-66, 0, 66]) { k.moveTo(...p(i, h)); k.lineTo(...p(i + 1, h)); if (h < 60) { k.moveTo(...p(i, h)); k.lineTo(...p(i, h + 66)); } } k.stroke(); }); });
  P.paint(lat, 1, 0.55, (c) => { for (let f = 0; f < 4; f++) cell(c, f, (k) => { const a = (f / 4) * (Math.PI / 2); for (let i = 0; i < 4; i++) for (const h of [-66, 0, 66]) { k.beginPath(); k.arc(Math.cos(a + (i * Math.PI) / 2) * 92, h + Math.sin(a + (i * Math.PI) / 2) * 28, 10, 0, 7); k.fill(); } }); });
  // Vier stehende Motive: Salzkristall, Spantenreihe, Tidenuhr, großes Zeichen
  const po = new Layer(all, L.Posters); back(po);
  P.paint(po, 0, 0.5, (c) => {
    cell(c, 0, (k) => { k.lineWidth = 8; for (let i = 0; i < 5; i++) { const q = 104 - i * 22; k.strokeRect(-q, -q + i * 8, 2 * q, 2 * q); } });
    cell(c, 1, (k) => { k.lineWidth = 9; for (let i = 0; i < 8; i++) { const h = 88 * Math.sin(((i + 1) / 9) * Math.PI); k.beginPath(); k.ellipse(-98 + i * 28, -20, 11, Math.max(6, h), 0, 0, Math.PI); k.stroke(); } });
    cell(c, 2, (k) => { k.lineWidth = 16; k.beginPath(); k.arc(0, 0, 88, 0.4, 5.1); k.stroke(); k.lineWidth = 8; k.beginPath(); k.arc(0, 0, 58, 2.2, 7.4); k.stroke(); });
    cell(c, 3, (k) => { glyph(k, 702, 0, -8, 190); });
  });
  P.paint(po, 1, 0.5, (c) => {
    cell(c, 0, (k) => { for (let i = 0; i < 3; i++) glyph(k, 800 + i, -76 + i * 76, 88, 46); });
    cell(c, 1, (k) => { k.fillRect(-112, 84, 224, 10); glyph(k, 812, 80, -80, 60); });
    cell(c, 2, (k) => { k.beginPath(); k.moveTo(0, -34); k.lineTo(24, 0); k.lineTo(0, 34); k.lineTo(-24, 0); k.fill(); });
    cell(c, 3, (k) => { k.lineWidth = 6; k.strokeRect(-112, -112, 224, 224); });
  });
}

/** Hohe Bildtafeln, zwei je Lage: Lichtgrund in Farbe a, Motiv hell, Akzente in Farbe b. Eigene, abstrakte Motive. */
function banners(all: Uint8Array): void {
  const P = new Painter();
  for (const [id, k0] of [[L.BannerA, 0], [L.BannerB, 2]] as const) {
    const l = new Layer(all, id);
    l.each(2, (x, y) => ((x & 255) < 6 || (x & 255) > 249 || y < 6 || y > 505 ? 200 : 30));
    l.each(0, (x, y) => ((x & 255) < 8 || (x & 255) > 247 || y < 8 || y > 503 ? 0 : (34 + 62 * (0.5 + 0.5 * Math.sin(y * 0.0123 + (x >> 8) * 2 + k0)) ** 2) * (y % 6 < 2 ? 0.72 : 1)));
    const side = (c: Ctx, i: number, f: (c: Ctx) => void): void => { c.save(); c.beginPath(); c.rect(i * 256 + 8, 8, 240, 496); c.clip(); c.translate(i * 256 + 128, 256); f(c); c.restore(); };
    P.paint(l, 0, 0.45, (c) => {
      if (k0 === 0) {
        // Drachen mit Schweif
        side(c, 0, (k) => { k.beginPath(); k.moveTo(0, -190); k.lineTo(78, -96); k.lineTo(0, 40); k.lineTo(0, -190); k.fill(); k.lineWidth = 7; k.beginPath(); k.moveTo(0, -190); k.lineTo(-78, -96); k.lineTo(0, 40); k.stroke(); k.beginPath(); k.moveTo(0, 40); for (let i = 0; i <= 30; i++) k.lineTo(26 * Math.sin(i * 0.42), 40 + i * 5); k.stroke(); });
        // Kiel von vorn: Spanten, die nach unten zusammenlaufen
        side(c, 1, (k) => { k.lineWidth = 9; for (let i = 0; i < 9; i++) { const w = 92 * Math.cos((i / 9) * 1.35); k.globalAlpha = 1 - i * 0.05; k.beginPath(); k.moveTo(-w, -196 + i * 30); k.quadraticCurveTo(-w * 0.7, -120 + i * 30, 0, -96 + i * 30); k.quadraticCurveTo(w * 0.7, -120 + i * 30, w, -196 + i * 30); k.stroke(); } });
      } else {
        // Tidenuhr: offene Reife um einen Kern
        side(c, 0, (k) => { for (let i = 0; i < 4; i++) { k.lineWidth = 15 - i * 3; k.beginPath(); k.arc(0, -90, 98 - i * 25, 0.5 + i * 1.1, 5.4 + i * 1.1); k.stroke(); } for (let i = 0; i < 5; i++) { k.lineWidth = 6; k.beginPath(); for (let x = -120; x <= 120; x += 8) k.lineTo(x, 70 + i * 24 + 12 * Math.sin(x * 0.045 + i * 0.9)); k.stroke(); } });
        // Drei große Flaggenzeichen
        side(c, 1, (k) => { for (let i = 0; i < 3; i++) glyph(k, 930 + i * 7, 0, -160 + i * 142, 150); });
      }
    });
    P.paint(l, 1, 0.45, (c) => {
      if (k0 === 0) {
        side(c, 0, (k) => { for (let i = 0; i < 3; i++) glyph(k, 960 + i * 3, -70 + i * 70, 214, 52); });
        side(c, 1, (k) => { k.fillRect(-100, 116, 200, 9); for (let i = 0; i < 6; i++) glyph(k, 975 + i * 3, -70 + (i % 3) * 70, 160 + ((i / 3) | 0) * 56, 46); });
      } else {
        side(c, 0, (k) => { k.beginPath(); k.moveTo(0, -116); k.lineTo(17, -90); k.lineTo(0, -64); k.lineTo(-17, -90); k.fill(); glyph(k, 991, -76, -206, 44); glyph(k, 994, 76, 210, 44); });
        side(c, 1, (k) => { k.fillRect(-108, -240, 8, 480); k.fillRect(100, -240, 8, 480); });
      }
    });
  }
}

export function createAtlas(): DataArrayTexture {
  const data = new Uint8Array(N * N * 4 * LAYERS);
  facades(data); structures(data); surfaces(data); signs(data); banners(data);
  const t = new DataArrayTexture(data, N, N, LAYERS);
  t.format = RGBAFormat; t.type = UnsignedByteType; t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}
