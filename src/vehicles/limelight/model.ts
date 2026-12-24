import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, type BufferGeometry } from 'three';
import { BAKE, type Form, type Jet, type Joint, type Level } from '../shared/form';
import { clamp01, curve, mix, range, smooth, type P2, type P3 } from '../shared/math';
import { charts, cross, dist, FAR, Shell, sub, unit, type Plan, type Rim, type Station, type Tri } from '../shared/shell';
import { BAND, BASE, BRAKE, CARBON, DARK, GLASS, HEAT_CORE, HEAT_EDGE, HEAT_MID, HEAT_WALL, HOVER, LAMP, MAIN, METAL, skin, STEEL, TRIM, VOID, type Skin } from '../shared/skins';

/*
 * "Limelight": die Form ist streng symmetrisch, nur die Lackierung ist geteilt. Ein schlanker Rumpf mit langer facettierter Glaskanzel, hinten zwei
 * schwere Triebwerksgondeln, die über breite Schultern fest mit ihm verwachsen sind. Vorn endet er in einer
 * geraden Schneide: Vor der Kanzel löst sich je eine scharfe, gepfeilte Vorderkante aus der Bugflanke, läuft in einer Linie
 * bis zur Außenecke der Gondel und teilt als Trennblech ihren Einlauf. Hinter der Kanzel liegt ein dunkler Maschinenrücken.
 *
 * Jeder Körper ist ein Zug aus wenigen ebenen Flächen mit schmalen Fasen, die das Licht fangen.
 * Große Farbfelder werden als Vielecke in die Dreiecke geschnitten: scharf in jeder Auflösung.
 * Fugen, Beschriftung und Gebrauchsspuren stehen in einer einzigen gezeichneten Textur.
 */

// ---------------------------------------------------------------- Oberflächen

/** Gleicher Lack wie BASE und MAIN, nur zum Wiederfinden beim Lackieren. */
const WING: Skin = { ...BASE };
const NECK: Skin = { ...MAIN };
const DECK: Skin = { ...MAIN };
/** Heckflossen: gleicher Lack, matter, sonst spiegelt die steile Innenseite nur die Leuchtbanden. */
const FIN_SKIN = skin([1, 1, 1], 0.13, 3.2, 1);
const FIN_TRIM = skin([1, 1, 1], 0.11, 3.2, 3);
/** Gebürstetes Blech am Heck: heller, breiter Glanz, damit es auch gegen den dunklen Schacht und die Bahn steht. */
const BRUSHED = skin([0.52, 0.53, 0.56], 0.66, 4);
const SHEET = skin([0.31, 0.32, 0.345], 0.60, 4);
/** Stirn der Schneide: matt, sonst spiegelt die schmale Fläche nur die Bahn. */
const EDGE = skin([0.140, 0.145, 0.165], 0.03, 4.5);
/** Anlassfarben von kalt (Wurzel) nach heiß (Mündung): grau, strohgelb, purpur, blau. */
const TEMPER: readonly (readonly [number, P3])[] = [[2.98, METAL.rgb], [3.12, [0.36, 0.27, 0.15]], [3.26, [0.27, 0.13, 0.12]], [3.38, [0.12, 0.11, 0.27]], [3.50, [0.10, 0.19, 0.33]]];
function temper(z: number): P3 {
  let i = 0; while (i < TEMPER.length - 2 && z > TEMPER[i + 1]![0]) i++;
  const [z0, a] = TEMPER[i]!; const [z1, b] = TEMPER[i + 1]!; const t = clamp01((z - z0) / (z1 - z0));
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}
/** Düsenlamellen: Metall, das nach hinten anläuft. Die Farbe kommt aus `temper`. */
const HOT: Skin = { ...METAL, at: (p) => temper(p[2]) };
/** Farbplätze des Spielers: 1 Weiß, 2 Schwarz, 3 Kobaltblau, 4 Rot. Blau und Rot berühren sich nirgends. */
const PAINT: readonly P3[] = [[0.84, 0.85, 0.87], [0.018, 0.020, 0.025], [0.002, 0.150, 0.600], [0.62, 0.012, 0.018]];
const BLUE = skin([1, 1, 1], 0.22, 1.5, 3);
const RED = skin([1, 1, 1], 0.19, 1.7, 4);
const FIN_BLUE = skin([1, 1, 1], 0.15, 3.0, 3);

// ---------------------------------------------------------------- Zeichnung: Fugen, Schrift, Gebrauchsspuren

/** Startnummer des Spielers. Die Gegner tragen keine. */
export const RACE_NUMBER = '25';
/** Aufteilung der Textur in Pixeln: oben die Draufsicht, darunter die rechte und die linke Seitenansicht. */
const MAP = { w: 1024, h: 2048, top: 222, side: 138, right: 1650, left: 1850, x: 2.3, z: 3.85, y: 0.85 } as const;
type Mapping = 0 | 1 | 2 | 3;
/** 0 keine Zeichnung, 1 Draufsicht, 2 rechte Seite, 3 linke Seite. */
function mapping(t: Tri): Mapping {
  if (t.skin.glow || t.skin === VOID || t.skin === STEEL || t.skin === BRUSHED || t.skin === SHEET || t.skin === CARBON || t.skin === DARK || t.skin === HOT || t.skin === FIN_SKIN || t.skin === FIN_TRIM || t.skin === FIN_BLUE) return 0;
  const x = t.v[0].n[0] + t.v[1].n[0] + t.v[2].n[0]; const y = t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1];
  return y > 1.2 ? 1 : t.skin === METAL ? 0 : x > 1.1 ? 2 : x < -1.1 ? 3 : 0;
}
function mapPoint(at: Mapping, p: P3): P2 {
  if (at === 0) return [0.5, 1646 / MAP.h];
  if (at === 1) return [((p[0] + MAP.x) * MAP.top) / MAP.w, ((p[2] + MAP.z) * MAP.top) / MAP.h];
  return [((at === 2 ? MAP.z - p[2] : p[2] + MAP.z) * MAP.side) / MAP.w, ((at === 2 ? MAP.right : MAP.left) + (MAP.y - p[1]) * MAP.side) / MAP.h];
}

/** Eigene eckige Ziffern: Striche auf einem Raster von 4 x 6. Die 2 hat eine Schräge, damit sie nicht wie eine gespiegelte 5 aussieht. */
const GLYPHS: Record<string, string> = { 2: '0,0 4,0 4,2.5 0,4.6 0,6 4,6', 5: '4,0 0,0 0,2.7 4,2.7 4,6 0,6' };

let drawing: CanvasTexture | null = null;
/** Rot: 0,5 neutral, darunter Fuge, darüber blankes Metall. Nur für den Spieler: Grün graue Trennlinien und technische Zeichen, Blau die Nummer. 
 * `grooves`: nur Fugen fürs Backen. Die gemalten Schatten würden dort als Rillen gelesen. */
function drawingTexture(grooves = false): CanvasTexture {
  if (drawing && !grooves) return drawing;
  const canvas = document.createElement('canvas'); canvas.width = MAP.w; canvas.height = MAP.h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, MAP.w, MAP.h);
  g.lineJoin = 'miter'; g.lineCap = 'butt';
  const SEAM = 'rgb(72,0,0)'; const DEEP = 'rgb(34,0,0)'; const MARK = 'rgb(128,220,0)'; const OWN = 'rgb(128,0,255)';
  const path = (pts: readonly P2[], close = false): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  /** Ziffern, um die Mitte herum gesetzt. */
  const digits = (text: string, x: number, y: number, h: number, wide: number, bold: number): void => {
    const u = h / 6; const step = 5.7 * u * wide;
    g.save(); g.translate(x, y); g.translate((-text.length * step + 1.7 * u * wide) / 2, -h / 2);
    g.strokeStyle = OWN; g.lineWidth = h * bold;
    for (const ch of text) {
      path((GLYPHS[ch] ?? '').split(' ').map((p): P2 => { const [a, b] = p.split(','); return [Number(a) * u * wide, Number(b) * u]; })); g.stroke();
      g.translate(step, 0);
    }
    g.restore();
  };

  // Draufsicht, in Metern; `both` zeichnet gespiegelt mit
  const at = (x: number, z: number): P2 => [(x + MAP.x) * MAP.top, (z + MAP.z) * MAP.top];
  const both = (pts: readonly P2[], width = 2.2, color = SEAM): void => {
    g.strokeStyle = color; g.lineWidth = width;
    for (const s of [1, -1]) { path(pts.map(([x, z]) => at(x * s, z))); g.stroke(); }
  };
  const slot = (x: number, z: number, w: number, l: number, color = SEAM): void => {
    g.fillStyle = color;
    for (const s of [1, -1]) { const [a, b] = at(x * s, z); g.fillRect(a - (w * MAP.top) / 2, b, w * MAP.top, l * MAP.top); }
  };
  const line = (pts: readonly P2[], width: number, color: string): void => { g.strokeStyle = color; g.lineWidth = width; path(pts.map(([x, z]) => at(x, z))); g.stroke(); };
  // Fugen nur dort, wo man Bleche trennen würde: quer um den Bug, vom Kanzelrahmen zum Flügel, über den Sattel, vor und hinter der Gondelhaut
  both([[0, -2.66], [0.6, -2.66]]); both([[0.42, -0.89], [0.74, -0.70], [0.88, -0.70]]); both([[0.42, 0.19], [0.76, 0.36]]); both([[0.50, 1.90], [0.98, 1.90]]);
  both([[0.88, 0.80], [2.0, 0.90]]); both([[0.98, 2.60], [1.95, 2.60]]);
  // Flügel: Holm längs, dazu die Nasenleiste, an der auch das rote Feld endet
  both([[0.74, -1.98], [0.88, -0.70], [0.98, 0.45]]); both(EDGE_STRIP); both([[0.88, -0.70], [1.17, -0.70]]);
  // Einlauflippe und die Stöße der Farbfelder: das rechte Feld beginnt hinter der Lippe, das linke endet vor der Nummer
  both([[0.7, LIP(0.7)], [2.2, LIP(2.2)]]);
  if (!grooves) { line([[0.7, 0.95], [2.2, 1.40]], 2.2, SEAM); line([[-0.7, 1.86], [-2.2, 1.40]], 2.2, SEAM); }
  // Je Seite eine Luke auf Bug und Flügel, Lüftungsschlitze auf Flügel und Düsenkragen, ein versenkter Lufteinlass
  const hatch = (x: number, z: number, w: number, l: number, cut = 0.035): void => both([[x - w + cut, z - l], [x + w - cut, z - l], [x + w, z - l + cut], [x + w, z + l - cut], [x + w - cut, z + l], [x - w + cut, z + l], [x - w, z + l - cut], [x - w, z - l + cut], [x - w + cut, z - l]], 2);
  hatch(1.05, -0.46, 0.075, 0.13); hatch(0.20, -2.40, 0.08, 0.11, 0.02);
  for (let i = 0; i < 5; i++) slot(1.12, -0.145 + i * 0.045, 0.14, 0.020);
  for (const x of [1.20, 1.40, 1.60]) slot(x, 2.70, 0.05, 0.12, DEEP);
  g.fillStyle = DEEP; for (const k of [1, -1]) { path([[0.955, -1.24], [0.985, -1.02], [0.925, -1.02]].map(([x, z]) => at(x! * k, z!)), true); g.fill(); }
  // Nieten entlang Holm und Nasenleiste
  const rivets = (a: P2, b: P2, n: number): void => { g.fillStyle = SEAM; for (const k of [1, -1]) for (let i = 0; i <= n; i++) { const [x, y] = at(mix(a[0], b[0], i / n) * k, mix(a[1], b[1], i / n)); g.beginPath(); g.arc(x, y, 1.7, 0, 7); g.fill(); } };
  rivets([0.775, -1.92], [0.90, -0.78], 11); rivets([0.91, -0.62], [1.01, 0.38], 10); rivets([1.03, -0.91], [1.60, 0.27], 13); rivets([0.10, -2.70], [0.42, -2.70], 4);
  // Schatten in den Kehlen zwischen den Körpern
  if (!grooves) for (const [w, a] of [[34, 0.16], [22, 0.18], [12, 0.22]] as const) {
    const shade = `rgba(20,0,0,${a})`;
    both([[0.82, 0.5], [0.83, 0.9], [0.81, 2.2], [0.66, 3.2]], w, shade); both([[0.90, 0.2], [0.87, 1.0], [0.85, 1.7], [0.89, 3.1]], w, shade);
    both([[0.18, -1.9], [0.33, -1.4], [0.45, -0.6], [0.46, 0.2], [0.40, 0.9], [0.55, 1.3], [0.57, 2.6], [0.50, 3.2]], w * 0.7, shade);
  }
  // Nummer, dazu Trennlinie zwischen Weiß und Schwarz auf dem Bug und ein paar technische Zeichen ohne Text
  for (const k of [1, -1]) digits(RACE_NUMBER, ...at(1.40 * k, 2.17), 0.57 * MAP.top, 0.61, 0.13);
  line(NOSE_LINE, 4, MARK);
  g.fillStyle = MARK;
  for (const k of [1, -1]) {
    path([[0.50, -1.70], [0.56, -1.70], [0.53, -1.64]].map(([x, z]) => at(x! * k, z!)), true); g.fill(); // Pfeil zum Haubenriegel
    for (const i of [0, 1, 2]) { const [x, y] = at(1.05 * k, -0.29 + i * 0.035); g.fillRect(x - 11, y, 22, 2.5); } // Strichmarke an der Luke
  }
  // Seitenansichten
  for (const [side, top] of [[1, MAP.right], [-1, MAP.left]] as const) {
    const to = (z: number, y: number): P2 => [(side > 0 ? MAP.z - z : z + MAP.z) * MAP.side, top + (MAP.y - y) * MAP.side];
    const seam = (...pts: P2[]): void => { g.strokeStyle = SEAM; g.lineWidth = 1.6; path(pts.map(([z, y]) => to(z, y))); g.stroke(); };
    seam([0.90, 0.45], [0.90, -0.45]); seam([2.6, 0.45], [2.6, -0.45]); seam([-2.66, 0.3], [-2.66, -0.5]);
    if (!grooves) { const z = side > 0 ? 1.32 : 1.46; seam([z, 0.1], [z - 0.20, -0.5]); }
  }
  drawing = new CanvasTexture(canvas);
  drawing.flipY = false; drawing.colorSpace = NoColorSpace; drawing.anisotropy = 4;
  drawing.minFilter = LinearMipmapLinearFilter; drawing.magFilter = LinearFilter;
  return drawing;
}

// ---------------------------------------------------------------- Rumpfform

/** Grenze zwischen Weiß und Schwarz auf dem Bug (x, z): schräg von rechts vorn zur linken Kante der Kanzel. */
const NOSE_LINE: readonly P2[] = [[0.24, -4], [-0.16, -1.94]];
/** Rotes Feld an der Vorderkante, innen begrenzt (x, z). */
const EDGE_STRIP: readonly P2[] = [[1.05, -2.0], [1.05, -0.96], [1.72, 0.44]];
/** Hinterkante der Einlauflippe. */
const LIP = (x: number): number => 0.36 + (x - 0.7) * 0.067;

const TAIL = 3.22;
/** Rumpfquerschnitt rechts: Kiel, breiteste Stelle, Schulter, Deckkante. Je Zeile: z, x und y der vier Ecken. */
type Rows = readonly (readonly number[])[];
/** Nase des Spielers: ein Meißel mit gerader Schneide. */
const CHISEL: Rows = [
  [-3.70, 0.135, -0.350, 0.200, -0.318, 0.190, -0.268, 0.135, -0.250],
  [-3.40, 0.205, -0.385, 0.305, -0.285, 0.262, -0.180, 0.170, -0.150],
  [-2.90, 0.280, -0.425, 0.440, -0.228, 0.375, -0.066, 0.250, -0.004],
];
/** Nase der Gegner: läuft spitz zu. */
const SPIKE: Rows = [
  [-3.80, 0.030, -0.335, 0.050, -0.308, 0.040, -0.284, 0.024, -0.274],
  [-3.40, 0.165, -0.385, 0.265, -0.280, 0.222, -0.188, 0.150, -0.150],
  [-2.90, 0.265, -0.425, 0.430, -0.228, 0.365, -0.072, 0.258, -0.010],
];
const BODY: Rows = [
  [-2.30, 0.34, -0.45, 0.56, -0.18, 0.48, 0.03, 0.345, 0.11],
  [-1.20, 0.39, -0.49, 0.67, -0.12, 0.575, 0.17, 0.41, 0.25],
  [0.0, 0.46, -0.50, 0.78, -0.07, 0.675, 0.27, 0.475, 0.345],
  [1.1, 0.50, -0.50, 0.82, -0.04, 0.71, 0.33, 0.52, 0.41],
  [2.2, 0.48, -0.47, 0.80, -0.02, 0.68, 0.34, 0.50, 0.42],
  [TAIL, 0.40, -0.38, 0.62, -0.03, 0.55, 0.27, 0.42, 0.345],
];
const lines = (nose: Rows): ((z: number) => number)[] => range(1, 8, 7).map((c) => curve([...nose, ...BODY].map((r): P2 => [r[0]!, r[c]!])));
const PLAYER_HULL = lines(CHISEL); const FLEET_HULL = lines(SPIKE);
/** Der Rumpf, an dem gerade gebaut wird. buildShip stellt um. */
let hullAt = PLAYER_HULL;
const half = (z: number): P2[] => [0, 2, 4, 6].map((c): P2 => [hullAt[c]!(z), hullAt[c + 1]!(z)]);
/** Höhe des Decks auf der Mittellinie. */
const deckY = (z: number): number => hullAt[7]!(z);

/** Ganzer Ring aus der rechten Hälfte, gegen den Uhrzeigersinn von hinten gesehen, unten beginnend. */
const whole = (right: readonly P2[], z: number): P3[] => [...right.map(([x, y]): P3 => [x, y, z]), ...[...right].reverse().map(([x, y]): P3 => [-x, y, z])];

const pick = <T>(level: Level, ...of: readonly T[]): T => of[Math.min(level, of.length - 1)]!;

/** Wie weit die Stirn der Schneide hinter ihrer Oberkante liegt: Ecken schräg gekappt, nach unten leicht unterschnitten. */
const cutBack = (x: number, y: number): number => Math.max(0, x - 0.135) + Math.max(0, -0.25 - y) * 0.3;
/** Rumpfring des Spielers. Zur Schneide hin rücken seine Ecken auf ihren eigenen Rumpfkanten nach hinten, so bleibt der Umriss glatt. */
const cutRing = (z: number): P3[] => {
  const right = [0, 2, 4, 6].map((c): P3 => {
    const far = 1 - smooth(CHISEL[0]![0]!, -2.9, z); let q = z;
    for (let i = 0; i < 12; i++) q = z + far * cutBack(hullAt[c]!(q), hullAt[c + 1]!(q));
    return [hullAt[c]!(q), hullAt[c + 1]!(q), q];
  });
  return [...right, ...[...right].reverse().map(([x, y, q]): P3 => [-x, y, q])];
};

function buildFuselage(s: Shell, level: Level): void {
  const NOSE = (level === 0 ? CHISEL : SPIKE)[0]![0]!;
  const zs = pick<number[]>(level, [NOSE, -3.54, -3.3, -3.1, -2.7, -2.3, -1.75, -1.2, -0.6, 0, 0.55, 1.1, 1.65, 2.2, 2.75, TAIL], [NOSE, -3.4, -2.9, -2.3, -1.2, 0, 1.1, 2.2, TAIL], [NOSE, -3.2, -2.3, -1.2, 1.1, TAIL], [NOSE, -2.6, 0, TAIL]);
  const e = s.loft(zs.map((z) => (level === 0 ? cutRing(z) : whole(half(z), z))), (k) => {
    if (k === 7) return DARK;
    if (k === 0 || k === 6) return DARK;
    return k === 1 || k === 5 ? BASE : MAIN;
  }, { bevel: pick(level, 0.026, 0.055, 0) });
  s.cap(e.last, METAL);
  // Stirn der Schneide: drei ebene Flächen. Im Ring liegen je Ecke zwei Punkte, 15, 0 bis 6 rechts und 7 bis 14 links
  if (level > 0) s.cap(e.first, DARK, true);
  else for (const face of [[15, 6, 7, 14], [15, 0, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13, 14]]) s.cap([...face, face[0]!].map((i) => e.first[i]!), EDGE, true);

  // Kragen um das Glas, dann die Kanzel selbst: fünf ebene Scheiben je Abschnitt
  const cab = (z: number, grow: number): P3[] => {
    const w = cabHalf(z) + grow; const h = cabRise(z); const y = deckY(z);
    return whole([[w, y - 0.10], [w * 0.90, y + h * 0.48], [w * 0.47, y + h]], z);
  };
  const glass = pick<number[]>(level, [-1.85, -1.45, -1.0, -0.94, -0.35, 0.1, 0.48, 0.55, 0.95, 1.02, 1.42], [-1.85, -1.0, -0.94, -0.2, 0.48, 0.55, 0.95, 1.02, 1.42], [-1.85, -0.9, -0.1, 1.02, 1.42], [-1.85, -0.2, 1.42]);
  const frame = (r: number): boolean => { const a = glass[r]!; return a === -1.0 || a === 0.48 || a === 0.95; };
  const shut = s.loft(glass.map((z) => cab(z, 0)), (k, r) => (k === 5 ? null : level < 2 && frame(r) ? METAL : GLASS), { bevel: pick(level, 0.016, 0.016, 0) });
  s.cap(shut.last, METAL);
  if (level < 2) {
    const zc = pick<number[]>(level, [-2.02, -1.85, -1.4, -0.8, -0.2, 0.4, 1.0, 1.44], [-2.02, -1.0, -0.2, 0.6, 1.44]);
    const e2 = s.loft(zc.map((z) => { const w = cabHalf(z) + 0.055; const y = deckY(z); const h = smooth(-2.02, -1.6, z); return whole([[w + 0.03, y - 0.12], [w + 0.03, y + 0.012 * h], [w - 0.052, y + 0.088 * h]], z); }), (k) => (k === 5 ? null : METAL), { bevel: 0.014 });
    s.cap(e2.last, METAL);
  }
}
const cabHalf = curve([[-2.02, 0.07], [-1.85, 0.12], [-1.35, 0.255], [-0.6, 0.365], [0.1, 0.385], [0.8, 0.335], [1.44, 0.235]]);
const cabRise = curve([[-2.02, 0.0], [-1.85, 0.025], [-1.35, 0.13], [-0.6, 0.275], [-0.1, 0.330], [0.45, 0.335], [1.0, 0.275], [1.44, 0.17]]);

/** Maschinenrücken: zwei lackierte Holme, dazwischen Aggregate, Rohre und Rippen. */
function buildSpine(s: Shell, level: Level): void {
  const d = (z: number): number => deckY(z);
  // Holme: beginnen flach an der Kanzel und laufen als zwei Klingen über das Heck hinaus
  const rail = new Shell();
  const rise = curve([[0.75, -0.03], [1.5, 0.10], [2.6, 0.15], [2.9, 0.13], [3.40, -0.07]]);
  const zs = pick<number[]>(level, [0.75, 1.1, 1.5, 2.0, 2.6, 2.9, 3.15, 3.40], [0.75, 1.5, 2.6, 2.9, 3.40], [0.75, 1.5, 2.8, 3.40], [0.75, 2.2, 3.40]);
  const e = rail.loft(zs.map((z): P3[] => {
    const y = d(Math.min(z, TAIL)); const h = rise(z); const t = smooth(2.8, 3.4, z) * 0.10; const i = mix(0.42, 0.225, smooth(0.75, 1.5, z)); const o = 0.53 - t;
    return [[o + 0.03, y - 0.16, z], [o, y + h * 0.72, z], [o - 0.09, y + h, z], [i + 0.03, y + h, z], [i, y - 0.05, z], [i + 0.05, y - 0.16, z]];
  }), (k) => (k === 5 ? DARK : k === 4 || k === 3 ? METAL : BASE), { bevel: pick(level, 0.045, 0.045, 0) });
  rail.cap(e.last, METAL);
  s.mirrored(rail);
  if (level > 1) return;
  // Nacken: führt die Kanzellinie weiter und fällt dann in den Schacht ab
  const neck = s.loft([[1.36, 0.215, 0.175], [1.52, 0.205, 0.180], [1.70, 0.165, 0.140], [1.78, 0.150, 0.075]].map(([z, w, h]) => whole([[w!, d(z!) - 0.06], [w! * 0.94, d(z!) + h! * 0.55], [w! * 0.52, d(z!) + h!]], z!)), (k) => (k === 5 ? null : NECK), { bevel: pick(level, 0.018, 0.018) });
  s.cap(neck.last, DARK);
  if (level === 1) {
    s.box(-0.13, 0.13, d(2) - 0.05, d(2) + 0.10, 1.86, 2.18, METAL, 0.04); s.box(-0.055, 0.055, d(2.4) - 0.05, d(2.4) + 0.06, 2.22, 2.66, HOVER, 0.01);
    s.box(-0.14, 0.14, d(2.8) - 0.05, d(2.8) + 0.09, 2.70, 3.12, METAL, 0.05, DARK); return;
  }
  /** Liegender Zylinder längs, mit Deckeln. */
  const drum = (to: Shell, x: number, y: number, r: number, z0: number, z1: number, paint: Skin, ends: Skin, n = 10): void => {
    const e = to.loft([z0, z0 + r * 0.3, z1 - r * 0.3, z1].map((z, i) => circle(x, y, z, i % 3 ? r : r * 0.72, n).slice(0, n)), () => paint, { crease: [1, 2] });
    to.cap(e.first, ends, true).cap(e.last, ends);
  };
  const gear = new Shell();
  // Druckspeicher mit Schellen
  drum(gear, 0.098, d(2) + 0.045, 0.052, 1.84, 2.18, STEEL, DARK);
  for (const z of [1.92, 2.08]) gear.box(0.034, 0.162, d(2) - 0.05, d(2) + 0.108, z, z + 0.028, DARK, 0.012);
  // Kühlrippen, in der Mitte offen über dem glühenden Kern; jede zweite höher
  for (let i = 0; i < 6; i++) { const z = 2.25 + i * 0.072; gear.box(0.052, i % 2 ? 0.135 : 0.165, d(z) - 0.05, d(z) + (i % 2 ? 0.075 : 0.112), z, z + 0.030, i % 2 ? DARK : METAL, 0.012, i % 2 ? METAL : STEEL); }
  // Seitliche Kästen und Ventile hinter den Rippen
  gear.box(0.112, 0.178, d(2.8) - 0.05, d(2.8) + 0.070, 2.70, 2.88, DARK, 0.016, METAL);
  gear.box(0.125, 0.165, d(2.8) + 0.06, d(2.8) + 0.092, 2.75, 2.80, STEEL, 0.008);
  gear.box(0.03, 0.10, d(1.95) - 0.05, d(1.95) + 0.03, 1.79, 1.835, METAL, 0.008);
  s.mirrored(gear);
  s.box(-0.030, 0.030, d(2) - 0.05, d(2) + 0.085, 1.82, 2.20, METAL, 0.02, DARK);
  s.box(-0.018, 0.018, d(2) + 0.08, d(2) + 0.125, 1.96, 2.02, STEEL, 0.008);
  s.box(-0.055, 0.055, d(2.4) - 0.05, d(2.4) + 0.050, 2.22, 2.68, HOVER, 0.01);
  // Stehender Lader, dahinter der abgestufte Abschlussblock
  const lader = [[-0.04, 0.100], [0.085, 0.100], [0.105, 0.082], [0.105, 0.050], [0.085, 0.040]].map(([y, r]) => circle(0, 0, 0, r!, 14).slice(0, 14).map(([x, q]): P3 => [x, d(2.8) + y!, 2.79 - q]));
  s.cap(s.loft(lader, (_, r) => (r === 3 ? DARK : r === 2 ? STEEL : METAL), { crease: [1, 2, 3] }).last, VOID);
  s.box(-0.160, 0.160, d(3) - 0.06, d(3) + 0.055, 2.92, 3.19, METAL, 0.03, DARK);
  for (let i = 0; i < 3; i++) s.box(-0.125, 0.125, d(3) + 0.04, d(3) + 0.105 - i * 0.012, 2.95 + i * 0.075, 2.985 + i * 0.075, METAL, 0.012, STEEL);
  const pipe = new Shell();
  const tube = (z: number, x: number, y: number): P3[] => range(0, 5, 5).map((i): P3 => { const a = (i / 6) * Math.PI * 2; return [x + Math.cos(a) * 0.026, y + Math.sin(a) * 0.026, z]; });
  pipe.loft([[1.66, 0.12], [1.80, 0.185], [2.15, 0.19], [2.7, 0.19], [2.86, 0.13]].map(([z, x]) => tube(z!, x!, d(z!) + 0.045)), () => STEEL, { bevel: 0.008 });
  // Zwei dünnere Leitungen springen vom Nacken über die Druckspeicher zum Lader
  const hose = [[1.74, 0.060, 0.050], [1.84, 0.066, 0.118], [2.10, 0.050, 0.128], [2.24, 0.036, 0.100], [2.60, 0.036, 0.090], [2.72, 0.060, 0.050]] as const;
  pipe.loft(hose.map(([z, x, y]) => range(0, 4, 4).map((i): P3 => { const a = (i / 5) * Math.PI * 2; return [x + Math.cos(a) * 0.014, d(z) + y + Math.sin(a) * 0.014, z]; })), () => STEEL, { bevel: 0.005 });
  s.mirrored(pipe);
}

// ---------------------------------------------------------------- Gondeln

const NX = 1.40;
/** Schacht vorn, Düse hinten. */
const MOUTH = 0.30;
const POD_END = 2.94;
const POD: readonly P2[] = [[-0.28, -0.44], [0.26, -0.44], [0.53, -0.21], [0.575, 0.07], [0.36, 0.345], [-0.37, 0.425], [-0.54, 0.24], [-0.54, -0.22]];
const podX = curve([[MOUTH, 0.84], [0.8, 1.01], [1.5, 1.09], [2.2, 1.06], [POD_END, 0.89]]);
const podY = curve([[MOUTH, 0.85], [0.8, 1.03], [1.5, 1.12], [2.2, 1.11], [POD_END, 1.0]]);
/** Ecke k der rechten Gondel bei z. Das Maul ist schräg angeschnitten: Oberkante und Innenseite stehen vor. */
function pod(k: number, z: number, inset = 0): P3 {
  const [px, py] = POD[k]!; const x = px * podX(z) * (1 - inset); const y = py * podY(z) * (1 - inset);
  const rake = (0.36 * y - 0.30 * x) * (1 - smooth(MOUTH, 1.3, z));
  return [NX + x, y, z - rake];
}
const podRing = (z: number, inset = 0): P3[] => POD.map((_, k) => pod(k, z, inset));

const EXIT = 3.50;
const HEARTH = 3.0;
const POD_JET: Jet = { x: NX, y: -0.02, r: 0.335, exit: EXIT, hearth: HEARTH };
/** Zwei große Triebwerke, immer gespiegelt. */
const JETS: readonly Jet[] = [{ ...POD_JET, x: -NX }, POD_JET];

function buildPod(s: Shell, level: Level): void {
  const zs = pick<number[]>(level, [MOUTH, 0.5, 0.9, 1.3, 1.75, 2.2, 2.62, POD_END], [MOUTH, 0.8, 1.5, 2.2, 2.62, POD_END], [MOUTH, 0.9, 1.6, 2.62, POD_END], [MOUTH, 1.6, POD_END]);
  // Ein Zug: vom Verdichter durch den Trichter nach vorn, um die Lippe herum und außen nach hinten
  const flat = (z: number, k: number): P3[] => POD.map(([x, y]): P3 => [NX + x * k, y * k, z]);
  const inner = level < 3 ? [flat(1.15, 0.62), podRing(MOUTH, 0.10).map(([x, y, z]): P3 => [x, y, z + 0.03])] : [];
  const skip = inner.length;
  const e = s.loft([...inner, ...zs.map((z) => podRing(z))], (k, row) => {
    const r = row - skip;
    if (r < -1) return DARK;
    if (r < 0) return METAL;
    const z = zs[r]!;
    if (level < 3 && z >= 2.6) return METAL;
    return k === 7 || k === 0 || k === 1 ? DARK : k === 5 || k === 6 ? DECK : BASE;
  }, { bevel: pick(level, 0.10, 0.10, 0), crease: skip ? [1, 2] : [], ao: (p) => (level === 3 ? 1 : mix(0.4, 1, Math.hypot(p[0] - NX, p[1]) < 0.40 ? smooth(1.1, 0.2, p[2]) : 1)) });
  s.cap(e.last, DARK);
  s.cap(e.first, VOID, true);
  if (level < 2) {
    // Verdichter mit leuchtendem Ring; das Trennblech davor ist der Auslauf des Flügels
    const n = pick(level, 20, 12);
    s.patch([circle(NX, 0, 1.10, 0.17, n), circle(NX, 0, 1.10, 0.205, n)], HOVER);
    s.patch([circle(NX, 0, 0.92, 0.012, n), circle(NX, 0, 1.12, 0.17, n)], METAL);
  }
  buildNozzle(s, POD_JET, level);
}

const circle = (x: number, y: number, z: number, r: number, n: number): P3[] => range(0, n, n).map((i): P3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; });

/** Runde Schubdüse aus zwölf Lamellen um einen glühenden Schlund. */
function buildNozzle(s: Shell, j: Jet, level: Level): void {
  if (level === 3) { s.patch([circle(j.x, j.y, 2.9, 0.44, 8), circle(j.x, j.y, EXIT, 0.38, 8)], HOT); s.fan(circle(j.x, j.y, EXIT, 0.38, 8), [j.x, j.y, EXIT - 0.1], HEAT_MID); return; }
  const n = 12;
  // Ring je Lamelle: Anfang, Ende, zwei Punkte in der Fuge
  const petals = (z: number, r: number, deep: number): P3[] => Array.from({ length: n }, (_, i) => [[0.10, 0], [0.90, 0], [0.93, 1], [1.07, 1]].map(([t, g]): P3 => {
    const a = ((i + t!) / n) * Math.PI * 2; const q = r - g! * deep;
    return [j.x + Math.cos(a) * q, j.y + Math.sin(a) * q, z];
  })).flat();
  if (level < 2) {
    s.loft([circle(j.x, j.y, 2.84, 0.475, 24).slice(0, 24), circle(j.x, j.y, 3.0, 0.47, 24).slice(0, 24), circle(j.x, j.y, 3.03, 0.45, 24).slice(0, 24)], () => METAL, {});
    s.patch([circle(j.x, j.y, 3.03, 0.45, 24), circle(j.x, j.y, 3.03, 0.345, 24)], VOID); // nur ein Ring: dahinter liegt die Glut
    const rows = [petals(2.98, 0.415, 0.05), petals(3.10, 0.452, 0.05), petals(3.30, 0.436, 0.045), petals(EXIT, 0.378, 0.035)];
    s.loft(rows, (k) => (k % 4 === 0 ? HOT : k % 4 === 2 ? VOID : DARK), {});
    s.loft([petals(EXIT - 0.02, 0.352, 0.012), petals(EXIT, 0.378, 0.035)], () => HOT);
  } else s.patch([circle(j.x, j.y, 2.9, 0.46, 12), circle(j.x, j.y, 3.15, 0.45, 12), circle(j.x, j.y, EXIT, 0.378, 12), circle(j.x, j.y, EXIT, 0.352, 12)], HOT);
  // Schlund: von innen gesehen, hell am Grund
  const m = pick(level, 26, 20, 12);
  const deep = (p: P3): number => mix(1, 0.04, Math.sqrt(smooth(HEARTH, EXIT - 0.10, p[2])));
  s.patch([[EXIT - 0.02, 0.354], [mix(HEARTH, EXIT, 0.5), 0.345], [mix(HEARTH, EXIT, 0.2), 0.338], [HEARTH, 0.335]].map(([z, q]) => circle(j.x, j.y, z!, q!, m)), HEAT_WALL, deep);
  s.patch([circle(j.x, j.y, HEARTH, 0.335, m), circle(j.x, j.y, HEARTH, 0.29, m)], HEAT_EDGE);
  s.patch([circle(j.x, j.y, HEARTH, 0.29, m), circle(j.x, j.y, HEARTH, 0.21, m)], HEAT_MID, (p) => (Math.hypot(p[0] - j.x, p[1] - j.y) > 0.25 ? 0.55 : 1));
  s.fan(circle(j.x, j.y, HEARTH, 0.21, m), [j.x, j.y, HEARTH - 0.04], HEAT_CORE, (p) => (Math.hypot(p[0] - j.x, p[1] - j.y) > 0.1 ? 0.85 : 1));
}

/**
 * Verkleidung zwischen Rumpf und Gondel: ein durchgehender Sattel, der auf der Rumpfschulter beginnt, flach
 * durchhängt und oben auf der Gondel ausläuft. Vorn taucht er in Flügelhöhe aus der Haut auf.
 */
function buildShoulder(s: Shell, level: Level): void {
  const width = curve([[-0.75, 0.60], [-0.2, 0.80], [0.3, 0.92], [1.0, 0.94], [1.5, 1.12], [3.08, 1.10]]);
  const low = curve([[-0.75, -0.02], [-0.2, 0.09], [0.2, 0.165], [0.5, 0.20], [3.08, 0.20]]);
  const reach = curve([[-0.75, 0.60], [-0.2, 0.79], [0.25, 0.94], [0.7, 0.97], [1.2, 1.00], [2.5, 1.01], [3.08, 0.96]]);
  const up = curve([[-0.35, 0], [0.90, 1], [2.45, 1], [3.08, 0]]);
  const zs = pick<number[]>(level, [-0.75, -0.2, 0.2, 0.5, 0.85, 1.4, 2.1, 2.7, 3.08], [-0.75, -0.2, 0.4, 0.85, 1.6, 2.5, 3.08], [-0.75, 0.3, 1.0, 2.5, 3.08], [-0.75, 1.0, 3.08]);
  const cols = pick<number[]>(level, [1, 0.64, 0.28], [1, 0.45], [1, 0.45], [1]);
  const e = s.loft(zs.map((z): P3[] => {
    const w = width(z); const h = up(z); const xo = reach(z); const xi = 0.60;
    const a = pod(5, Math.max(z, 0.5)); const b = pod(6, Math.max(z, 0.5)); // Innenflanke der Gondel, daran läuft der Sattel aus
    const yo = mix(low(z) - 0.02, mix(b[1], a[1], clamp01((xo - b[0]) / (a[0] - b[0]))) - 0.005, h);
    const yi = mix(low(z) + 0.02, hullAt[5]!(z) - 0.004, h);
    return [[0.2, -0.43, z], [w - 0.16, -0.43, z], [w, -0.12, z], ...cols.map((t): P3 => [mix(xi, xo, t), mix(yi, yo, t * t) - 0.040 * h * Math.sin(Math.PI * t), z]), [0.2, yi, z]];
  }), (k) => (k === 3 + cols.length ? null : k < 2 ? DARK : k === 2 ? BASE : DECK), { bevel: pick(level, 0.06, 0.05, 0), matt: (k, r) => k === 3 && zs[r]! > 0.8 }); // unter der Gondel ohne Glanz: Er stand als helle Haarlinie in der Kehle
  const mid: P3 = [0.72, -0.14, 3.08];
  const inner = e.last.map((p): P3 => { const l = dist(p, mid); const t = Math.min(0.055 / l, 0.5); return [mix(p[0], mid[0], t), mix(p[1], mid[1], t), p[2]]; });
  s.patch([e.last, inner], BASE).cap(inner, STEEL);
  if (level < 2) buildBridge(s);
}

/** Heckschräge zwischen Mitte und Gondel: nimmt Neigung und Unterkante des Heckspiegels auf, zwei Rippen tragen hinüber. */
function buildBridge(s: Shell): void {
  const y0 = 0.125; const y1 = -0.290; const z0 = 3.075; const z1 = 3.235;
  const inner = (y: number): number => mix(0.34, 0.52, (y - y1) / (y0 - y1)); const outer = (y: number): number => mix(0.985, 0.925, (y - y1) / (y0 - y1));
  const at = (y: number, z: number): Station => [y, z, inner(y), outer(y)];
  s.bar([at(y0 + 0.03, z0 - 0.02), at(y0, z0 + 0.015), at(y1, z1), at(y1 - 0.045, z1), at(-0.42, z0 - 0.02)], (i) => (i === 1 ? SHEET : i === 3 ? METAL : BRUSHED), METAL);
  for (const [x, slant] of [[0.680, 0.30], [0.850, 0.12]] as const) {
    const rib = (y: number, z: number): Station => [y, z, x + slant * (y + 0.08) - 0.030, x + slant * (y + 0.08) + 0.030];
    s.bar([rib(y0 + 0.02, z0), rib(y0 - 0.02, z0 + 0.076), rib(y1 + 0.02, z1 + 0.036), rib(y1 - 0.03, z1 + 0.036), rib(y1 - 0.045, z1 - 0.02)], () => BRUSHED, METAL);
  }
}

// ---------------------------------------------------------------- Flossen

/** Löst sich vor der Kanzel aus der Bugflanke und trifft die vordere Außenecke der Gondel. */
const wingLead = curve([[0.42, -2.70], [0.50, -2.55], [0.60, -2.34], [0.76, -1.98], [1.00, -1.47], [1.34, -0.77], [1.62, -0.18], [1.87, 0.34]]);
const wingTrail = curve([[0.42, 0.70], [1.05, 0.70], [1.42, 0.62], [1.87, 0.52]]);
const wingTop = curve([[0.42, 0.165], [0.92, 0.135], [1.38, 0.090], [1.70, 0.045], [1.87, 0.030]]);
/**
 * Flügel in einem Stück mit dem Rumpf: Die Oberseite steigt in einer Hohlkehle bis auf die Rumpfschulter,
 * die Vorderkante steigt in einer Linie von der Bugflanke bis zur Ecke der Gondel, die Hinterkante verschwindet als Trennblech im Einlauf.
 */
function buildWing(s: Shell, level: Level): void {
  const xs = pick<number[]>(level, [0.42, 0.50, 0.60, 0.70, 0.80, 0.94, 1.10, 1.28, 1.46, 1.62, 1.76, 1.87], [0.42, 0.60, 0.80, 1.10, 1.50, 1.87], [0.42, 0.74, 1.34, 1.87], [0.42, 0.90, 1.87]);
  const fine = level < 2;
  const e = s.loft(xs.map((x): P3[] => {
    const a = wingLead(x); const b = wingTrail(x); const c = b - a; const t = wingTop(x); const lip = Math.min(0.20, c * 0.2);
    const root = (z: number): number => { const q = clamp01((x - hullAt[4]!(z) + 0.02) / 0.62); return (1 - q) * (1 - q) * (1 - q); };
    const rise = mix(hullAt[3]!(a) + 0.02, 0.045, smooth(0.42, 1.87, x));
    const edge = (z: number): P3 => [x, rise, z];
    const over = (z: number, h: number): P3 => [x, mix(rise + t * h, Math.max(rise + t * h, hullAt[5]!(z) - 0.012 - 0.06 * (1 - smooth(-2.3, -1.4, z))), root(z)), z];
    const under = (z: number, h: number): P3 => { const q = clamp01((x - 0.42) / 0.75); return [x, mix(rise - t * 0.85 * h, -0.34, (1 - q) * (1 - q)), z]; };
    return [edge(a), over(a + lip, 0.58), ...(fine ? [over(a + c * 0.34, 1), over(a + c * 0.68, 0.94)] : [over(a + c * 0.5, 1)]), over(b - lip, 0.42), edge(b), under(b - lip, 0.42), ...(fine ? [under(a + c * 0.5, 1)] : []), under(a + lip, 0.58)];
  }), (k) => { const back = fine ? 4 : 3; return k === back ? METAL : k < back ? WING : DARK; }, { bevel: pick(level, 0.035, 0.035, 0) });
  s.cap(e.last, METAL);
}

/**
 * Aufrechte Heckflosse, eine hohe schlanke Klinge knapp außen neben der Startnummer. Lange
 * schräge Vorderkante, gepfeilte Hinterkante, gekappte Spitze. Höhen zählen ab der Oberkante der Gondel.
 */
const FIN = { h: 1.14, chop: 0.07, root: 2.82, back: 3.08, inset: 0.02 } as const;
const FIN_LEAN = Math.tan((12.5 * Math.PI) / 180);
const finLead = curve([[0, 1.54], [0.05, 1.68], [0.15, 1.84], [FIN.h - FIN.chop, 2.65], [FIN.h, 2.76]]);
const finBack = (h: number): number => mix(FIN.root, FIN.back, h / FIN.h) - Math.max(0, h - FIN.h + FIN.chop) * 0.8;
function buildFin(s: Shell, level: Level): void {
  // Fuß aus dunklem Metall, folgt der Gondelkante und steckt mit der Unterseite in ihr
  if (level < 2) {
    const zs = pick(level, [1.50, 1.66, 2.1, 2.5, FIN.root + 0.05], [1.50, 1.66, 2.3, FIN.root + 0.05]);
    const foot = s.loft(zs.map((z, i): P3[] => {
      const [px, y] = pod(4, z); const x = px - FIN.inset; const w = i ? 1 : 0.15; const up = i ? 0.016 : -0.10;
      return [[x - 0.054 * w, y - 0.16, z], [x - 0.010 * w, y - 0.20, z], [x + 0.050 * w, y - (i ? 0.045 : 0.13), z], [x + 0.036 * w, y + up, z], [x - 0.036 * w, y + up + 0.006, z], [x - 0.050 * w, y - (i ? 0.010 : 0.12), z]];
    }), () => METAL, { bevel: pick(level, 0.010, 0) });
    s.cap(foot.last, METAL);
  }
  const hs = pick<number[]>(level, [0, 0.05, 0.15, 0.50, FIN.h - FIN.chop, FIN.h], [0, 0.05, 0.15, FIN.h - FIN.chop, FIN.h], [0, 0.15, FIN.h - FIN.chop, FIN.h], [0.05, FIN.h]);
  const first = s.tris.length;
  const e = s.loft(hs.map((h): P3[] => {
    const t = h / FIN.h; const a = finLead(h); const b = finBack(h); const w = mix(0.042, 0.020, t);
    const at = (z: number, side: number): P3 => {
      const [x, y] = pod(4, mix(z, 2.35, 0.6)); const rise = h + 0.12 * t * (z - b); // Spitze fällt nach vorn ab
      return [x - FIN.inset + rise * FIN_LEAN + side * w, y + rise, z];
    };
    const c = b - a; const lip = Math.min(0.08, c * 0.25); const tail = Math.min(0.06, c * 0.2);
    return level < 2
      ? [at(a, 0), at(a + lip, -1), at(b - tail, -1), at(b, -0.6), at(b, 0.6), at(b - tail, 1), at(a + lip, 1)]
      : [at(a, 0), at(b - c * 0.3, -1), at(b, 0), at(b - c * 0.3, 1)];
  }), (k) => (level < 2 ? (k === 3 ? DARK : FIN_SKIN) : k === 1 || k === 2 ? (level < 3 ? DARK : FIN_SKIN) : FIN_SKIN), { bevel: pick(level, 0.010, 0) });
  // Die fast senkrechten Flanken bekämen kaum Himmelslicht: Normalen aufrichten, damit ihr Lack von hinten leuchtet
  for (const t of s.tris.slice(first)) for (const v of t.v) if (Math.abs(v.n[0]) > 0.5) v.n = unit([v.n[0], v.n[0] > 0 ? 0.35 : 0.6, v.n[2]]);
  s.cap(e.last, level < 2 ? METAL : FIN_SKIN);
}

/** Wie weit der Lack der Gondelflanke auf die Kante herüberläuft, als Anteil ihrer Oberseite. */
const HEM = curve([[0.95, 0.30], [1.3, 0.42], [1.6, 0.27], [2.1, 0.20], [2.5, 0.17], [2.76, 0]]);
/**
 * Farbkante auf der Oberseite der Gondelkante. Die Haut der Gondel taucht dort fast parallel ein und schnitt eine gezackte Linie:
 * Jetzt liegt der Farbwechsel als gerade Linie knapp daneben auf der glatten Fläche.
 */
function skirt(t: Tri, own: boolean): Rim | undefined {
  // Beim Spieler ist die Kante schwarz wie die linke Flanke, nur rechts läuft das Blau herauf
  if (t.skin !== (own ? BASE : MAIN) || (own && t.v.some(({ p }) => p[0] < 0 || p[2] < 1.315)) || t.v.some(({ p }) => p[1] < -0.02) || t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.9) return undefined;
  const d = t.v.map(({ p }): P2 => [Math.max(-FAR, Math.min(FAR, ((0.125 - p[1]) / 0.138 - HEM(p[2])) * 0.17)), FAR]);
  return { to: own ? BLUE : BASE, d: [d[0]!, d[1]!, d[2]!] };
}
/** Kante außen an der Gondel: beginnt flach in der Flanke, wird nach hinten breiter und endet vor der Düse. */
function buildChine(s: Shell, level: Level): void {
  const reach = curve([[0.95, -0.03], [1.5, 0.030], [2.35, 0.075], [2.72, 0.085], [2.92, 0.02]]);
  const zs = pick<number[]>(level, [0.95, 1.3, 1.7, 2.1, 2.5, 2.76, 2.92], [0.95, 1.6, 2.74, 2.92], [0.95, 2.4, 2.92]);
  const e = s.loft(zs.map((z): P3[] => { const w = NX + 0.575 * podX(z); const x = w + reach(z); const h = 0.022; return [[w - 0.06, -0.20, z], [x, -0.035 - h, z], [x, -0.035 + h, z], [w - 0.06, 0.125, z]]; }),
    (k) => (k === 3 ? null : k === 0 ? DARK : k === 1 ? (level ? BAND : METAL) : MAIN), { bevel: pick(level, 0.010, 0) });
  s.cap(e.last, METAL);
}

// ---------------------------------------------------------------- Bremsklappen

/** Umriss der rechten Klappe von oben (x, z), Scharnier vorn. Sie wird aus der Deckhaut geschnitten und liegt deshalb bündig. */
const FLAP_PLAN: readonly P2[] = [[1.14, 0.92], [1.65, 0.92], [1.655, 1.46], [1.60, 1.52], [1.19, 1.52], [1.135, 1.46]];
const FLAP_OPEN = (52 * Math.PI) / 180;
/** Stößel: Fußpunkt hinter dem Scharnier, Tiefe der Achse unter der Haut, Länge. Der Kopf gleitet auf der Innenseite. */
const STRUT = { foot: 0.13, deep: 0.052, long: 0.33 } as const;
/** Drehachse und Drehpunkte rechts, beim Bau aus der Deckhaut abgelesen. */
const joint: { axis: P3; hinge: P3; foot: P3 } = { axis: [-1, 0, 0], hinge: [0, 0, 0], foot: [0, 0, 0] };

function buildBrakeFlap(s: Shell): void {
  const skinAbove = s.tris.filter((t) => t.v[0].n[1] > 0.6);
  /** Höhe der Deckhaut über einem Punkt des Grundrisses. */
  const deck = (x: number, z: number): number => {
    let y = -1;
    for (const { v: [a, b, c] } of skinAbove) {
      const [ax, az, bx, bz] = [b.p[0] - a.p[0], b.p[2] - a.p[2], c.p[0] - a.p[0], c.p[2] - a.p[2]]; const d = ax * bz - az * bx;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - a.p[0]) * bz - (z - a.p[2]) * bx) / d; const w = (ax * (z - a.p[2]) - az * (x - a.p[0])) / d;
      if (u > -1e-6 && w > -1e-6 && u + w < 1 + 1e-6) y = Math.max(y, a.p[1] + u * (b.p[1] - a.p[1]) + w * (c.p[1] - a.p[1]));
    }
    return y;
  };
  const middle: P2 = [1.395, 1.22];
  const ring = (inset: number, drop: number): P3[] => {
    const r = FLAP_PLAN.map(([x, z]): P3 => { const px = x + Math.sign(middle[0] - x) * inset; const pz = z + Math.sign(middle[1] - z) * inset; return [px, deck(px, pz) - drop, pz]; });
    return [...r, r[0]!];
  };
  const sides = (to: Shell, a: readonly P3[], b: readonly P3[], paint: Skin, flap: number): void => { for (let i = 0; i + 1 < a.length; i++) to.patch([[a[i]!, a[i + 1]!], [b[i]!, b[i + 1]!]], paint, 1, flap); };
  // Klappe: Kanten und Innenseite. Oben schließt die Haut selbst ab, die paintHull ausschneidet
  const lid = new Shell(); const under = ring(0.012, 0.030); const inner = (t: Tri): boolean => t.skin !== BRUSHED;
  // Die Wände beginnen 2 mm unter der Haut: Genau auf der Schnittkante gewinnen sie sonst einzelne Bildpunkte, schwarz im hellen Lack
  sides(lid, ring(0.002, 0.002), under, BRUSHED, 2);
  lid.cap(under, METAL, false, 1, 2);
  lid.stamp(1, -1, [[1.185, 0.96], [1.605, 0.96], [1.605, 1.48], [1.185, 1.48]], CARBON, inner);
  lid.stamp(1, -1, [[1.185, 1.40], [1.605, 1.40], [1.605, 1.465], [1.185, 1.465]], BRAKE, inner);
  s.add(lid);
  // Mulde darunter
  const rim = [...ring(-0.002, 0.002)].reverse(); const floor = [...ring(0.004, 0.085)].reverse();
  sides(s, rim, floor, METAL, 0); s.cap(floor, CARBON);
  // Achsen im Raum der Klappe: u quer, n nach oben, e nach hinten
  const [a, b] = [ring(0, 0)[0]!, ring(0, 0)[1]!]; const o: P3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const u = unit(sub(b, a)); const c = sub([middle[0], deck(middle[0], 1.52), 1.52], o); const k = c[0] * u[0] + c[1] * u[1] + c[2] * u[2];
  const e = unit([c[0] - u[0] * k, c[1] - u[1] * k, c[2] - u[2] * k]); const n = cross(e, u);
  const at = (x: number, y: number, z: number): P3 => [0, 1, 2].map((i) => o[i]! + u[i]! * x + n[i]! * y + e[i]! * z) as unknown as P3;
  joint.axis = [-u[0], -u[1], -u[2]]; joint.hinge = o; joint.foot = at(0, -STRUT.deep, STRUT.foot);
  // Ein Stößel mit Gabelkopf, der Fuß sitzt in der Mulde
  const bar = (z0: number, z1: number, w: number, y0: number, y1: number, paint: Skin, flap: number): void => {
    const f = s.loft([z0, z1].map((z) => [at(-w, y0, z), at(w, y0, z), at(w, y1, z), at(-w, y1, z)]), () => paint, { flap });
    s.cap(f.first, paint, true, 1, flap).cap(f.last, paint, false, 1, flap);
  };
  const tip = STRUT.foot + STRUT.long;
  bar(STRUT.foot - 0.02, tip - 0.02, 0.024, -0.072, -0.034, BRUSHED, 4);
  bar(tip - 0.045, tip + 0.025, 0.050, -0.074, -0.032, METAL, 4);
  bar(STRUT.foot - 0.045, STRUT.foot + 0.045, 0.055, -0.095, -0.060, METAL, 0);
}

/** Winkel des Stößels, bei dem sein Kopf auf der Innenseite der um `open` geöffneten Klappe liegt. */
const strutAngle = (open: number): number => open + Math.asin((STRUT.foot * Math.sin(open) + STRUT.deep * Math.cos(open) - STRUT.deep) / STRUT.long);

// ---------------------------------------------------------------- Lackierung

type Only = (t: Tri) => boolean;
type Field = (poly: readonly P2[], paint: Skin, only: Only) => void;
const midX = (t: Tri): number => (t.v[0].p[0] + t.v[1].p[0] + t.v[2].p[0]) / 3;
const midZ = (t: Tri): number => (t.v[0].p[2] + t.v[1].p[2] + t.v[2].p[2]) / 3;
/** Farbfeld von oben gesehen, auf beiden Seiten gleich. */
const mirroredField = (s: Shell): Field => (poly, paint, only) => { s.stamp(1, 1, poly, paint, only).stamp(1, 1, poly.map(([x, z]) => [-x, z] as const), paint, only); };
/** Punkt auf der Seitenansicht der Heckflosse: Höhe über der Gondel und Abstand hinter der Vorderkante. */
const FIN_FOOT = pod(4, 2.3)[1];
const FIN_SLOPE = (finLead(0.9) - finLead(0.2)) / 0.7;
const onFin = (h: number, off: number): P2 => [finLead(0.2) + (h - 0.2) * FIN_SLOPE + off, FIN_FOOT + h];
function finField(s: Shell, poly: readonly P2[], paint: Skin): void {
  for (const k of [1, -1]) for (const side of [1, -1]) s.stamp(0, k, poly, paint, (t) => t.skin === FIN_SKIN && t.v.every((v) => v.p[0] * side > 0));
}

/** Der Spieler: links Weiß, rechts Schwarz, dazu Blau in kantigen Feldern und Rot als Akzent. */
function paintPlayer(s: Shell): void {
  const both = mirroredField(s);
  const one = (poly: readonly P2[], paint: Skin, only: Only): void => { s.stamp(1, 1, poly, paint, only); };
  const all = (paint: Skin, only: Only): void => { for (const t of s.tris) if (only(t)) t.skin = paint; };
  const wing = new Set(s.tris.filter((t) => t.skin === WING).map((t) => t.chart));
  const necks = new Set(s.tris.filter((t) => t.skin === NECK).map((t) => t.chart));
  const ledge = new Set(s.tris.filter((t) => t.skin === MAIN && Math.abs(midX(t)) > 1.8).map((t) => t.chart)); // Kante außen an der Gondel
  const lacquer: Only = (t) => t.skin.slot > 0 && t.skin !== FIN_SKIN && t.flap === 0;
  const dark: Only = (t) => midX(t) > 0 || necks.has(t.chart) || ledge.has(t.chart);
  const onWing: Only = (t) => lacquer(t) && wing.has(t.chart);
  const nose: Only = (t) => lacquer(t) && !onWing(t) && midZ(t) < -1.0 && t.v.every((v) => Math.abs(v.p[0]) < 0.72);
  const skins = new Set(s.tris.filter((t) => lacquer(t) && !wing.has(t.chart) && !ledge.has(t.chart) && t.v.some((v) => Math.abs(v.p[0]) > 1.2)).map((t) => t.chart)); // Haut der Gondeln
  const pods: Only = (t) => lacquer(t) && skins.has(t.chart) && t.v.every((v) => v.p[2] > -0.1 && v.p[2] < 2.7);
  /** Steile Außenwand der Gondel; die schräge Bahn darüber färben schon die Felder von oben. */
  const wall = (side: number): Only => (t) => pods(t) && midX(t) * side > NX && t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.9;
  const side = (k: number): Only => (t) => pods(t) && midX(t) * k > 0;

  // Grund: links Weiß, rechts Schwarz. Der schmale Nacken hinter der Kanzel ist ganz schwarz, die Grenze verschwindet unter dem Glas
  all(BASE, (t) => lacquer(t) && dark(t)); all(MAIN, (t) => lacquer(t) && !dark(t));
  const [front, back] = NOSE_LINE as readonly [P2, P2];
  one([[-0.8, -4], front, back, [-0.8, back[1]]], MAIN, nose); one([front, [0.8, -4], [0.8, back[1]], back], BASE, nose);
  one([[-0.8, back[1]], [0, back[1]], [0, -0.5], [-0.8, -0.5]], MAIN, nose); one([[0, back[1]], [0.8, back[1]], [0.8, -0.5], [0, -0.5]], BASE, nose); // ab hier unter dem Kanzelrahmen
  // Rot: Vorderkanten und Einlauflippen
  both([...EDGE_STRIP, [2.3, 0.44], [2.3, -2.0]], RED, onWing);
  // Die Stirn der Vorderkante steht zu steil für das Feld von oben: von der Seite färben, vom selben Punkt an
  for (const k of [1, -1]) s.stamp(0, k, [[-1.37, 1], [-1.37, -1], [1, -1], [1, 1]], RED, (t) => onWing(t) && midX(t) * k > 0 && t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.25);
  // Rechte Gondel: Blau hinter schwarzem Kragen. Linke: weißer Kragen, blaues Feld, Schwarz unter der Nummer
  one([[0.7, 0.95], [2.2, 1.40], [2.2, 2.8], [0.7, 2.8]], BLUE, side(1)); s.stamp(0, 1, [[1.353, 0.2], [1.12, -0.5], [2.8, -0.5], [2.8, 0.2]], BLUE, wall(1));
  // Die Kante daneben in einem Schnitt quer durch, sonst springt die Grenze an ihren Fasen
  for (const [axis, cut] of [[1, [[1.6, 1.32], [2.4, 1.32], [2.4, 2.6], [1.6, 2.6]]], [0, [[1.32, -0.5], [2.6, -0.5], [2.6, 0.5], [1.32, 0.5]]]] as const) s.stamp(axis, 1, cut, BLUE, (t) => lacquer(t) && ledge.has(t.chart) && midX(t) > 0);
  one([[-0.7, 0.784], [-2.2, 0.918], [-2.2, 1.40], [-0.7, 1.86]], BLUE, side(-1)); s.stamp(0, -1, [[0.888, 0.2], [0.90, -0.5], [1.26, -0.5], [1.493, 0.2]], BLUE, wall(-1));
  one([[-0.7, 1.86], [-2.2, 1.40], [-2.2, 2.8], [-0.7, 2.8]], BASE, side(-1)); s.stamp(0, -1, [[1.493, 0.2], [1.26, -0.5], [2.8, -0.5], [2.8, 0.2]], BASE, wall(-1));
  both([[0.7, -0.2], [2.2, -0.2], [2.2, LIP(2.2)], [0.7, LIP(0.7)]], RED, pods);
  // Heckflossen: Blau hinter einer weißen Vorderkante
  finField(s, [onFin(-0.1, 0.20), onFin(1.4, 0.20), [4, FIN_FOOT + 1.4], [4, FIN_FOOT - 0.1]], FIN_BLUE);
  // Die Bremsklappe ist ein Stück der Gondelhaut: gleicher Lack, gleiche Textur, nur beweglich
  s.stamp(1, 1, FLAP_PLAN, null, pods, 2).stamp(1, 1, FLAP_PLAN.map(([x, z]) => [-x, z] as const), null, pods, 1);
}

/** Die Gegner: Hauptfarbe vorn und außen, Grundfarbe am Bug und unter dem Heck, dazwischen helle Winkel. */
function paintFleet(s: Shell, level: Level): void {
  const both = mirroredField(s);
  const painted: Only = (t) => t.skin === MAIN || t.skin === BASE || t.skin === TRIM;
  const nose: Only = (t) => painted(t) && Math.abs(midX(t)) < 0.62;
  both([[-0.01, -4], [0.7, -4], [0.7, -1.72], [-0.01, -2.18]], BASE, nose);
  both([[-0.01, -4], [0.7, -4], [0.7, -3.02], [-0.01, -3.46]], MAIN, nose);
  if (level < 3) both([[-0.01, -2.18], [0.7, -1.72], [0.7, -1.56], [-0.01, -2.02]], TRIM, nose);
  // Flügel: Hauptfarbe an der Vorderkante, helle Schräge, innen die Grundfarbe des Rumpfs
  const wing: Only = (t) => t.skin === WING;
  both([[0.90, -2.2], [0.90, -1.25], [1.60, 0.44], [2.3, 0.44], [2.3, -2.2]], MAIN, wing);
  if (level < 2) both([[0.90, -1.25], [1.60, 0.44], [1.42, 0.44], [0.72, -1.25]], TRIM, wing);
  // Die Schulter taucht in der Grundfarbe aus dem Flügel auf und wechselt erst am Einlauf
  both([[-0.01, -0.9], [1.2, -0.9], [1.2, 0.52], [-0.01, 0.10]], BASE, (t) => t.skin === DECK && t.v.every((v) => v.p[1] > 0 || Math.abs(v.p[0]) < 0.95));
  // Gondeln: vorn Hauptfarbe, heller Winkel, dahinter die Grundfarbe
  const pods: Only = (t) => painted(t) && t.v.some((v) => Math.abs(v.p[0]) > 0.97) && Math.abs(midX(t)) > 0.84 && t.v.every((v) => v.p[2] > -0.1 && v.p[2] < 2.7);
  const flanks = (poly: readonly P2[], paint: Skin): void => { s.stamp(0, 1, poly, paint, pods).stamp(0, -1, poly, paint, pods); };
  both([[0.7, -0.2], [2.2, -0.2], [2.2, 0.75], [1.40, 1.62], [0.7, 1.62]], MAIN, pods);
  flanks([[-0.2, 0.5], [-0.2, -0.5], [0.56, -0.5], [0.96, 0.5]], MAIN);
  if (level < 3) {
    both([[0.7, 1.62], [1.40, 1.62], [1.40, 1.80], [0.7, 1.80]], TRIM, pods); both([[1.40, 1.62], [2.2, 0.75], [2.2, 0.93], [1.40, 1.80]], TRIM, pods);
    flanks([[0.96, 0.5], [0.56, -0.5], [0.74, -0.5], [1.14, 0.5]], TRIM);
    finField(s, [onFin(-0.1, 0.10), onFin(1.4, 0.10), onFin(1.4, 0.24), onFin(-0.1, 0.24)], FIN_TRIM);
  }
}

/** Für alle gleich: Maschinenrücken zwischen den Holmen, Positionslichter, Schwebefeld. */
function paintLights(s: Shell, level: Level): void {
  const lacquer: Only = (t) => t.skin.slot > 0 && !t.skin.glow;
  s.stamp(1, 1, [[-0.30, 1.36], [0.30, 1.36], [0.30, 3.6], [-0.30, 3.6]], DARK, (t) => lacquer(t) && t.v[0].n[1] > 0.9 && t.v.every((v) => v.p[1] < 0.43 && Math.abs(v.p[0]) < 0.7));
  const top = FIN_FOOT + FIN.h;
  for (const k of [1, -1]) {
    s.stamp(0, k, [[-3.36, -0.252], [-3.02, -0.205], [-2.96, -0.176], [-3.36, -0.226]], LAMP, (t) => lacquer(t) && Math.abs(midX(t)) < 0.62);
    if (level < 2) s.stamp(2, 1, [[k * 1.6, top - 0.27], [k * 2.4, top - 0.27], [k * 2.4, top - 0.09], [k * 1.6, top - 0.09]], LAMP, (t) => t.skin === DARK && t.v[0].n[2] > 0.6 && t.v.every((v) => v.p[1] > 0.3 && Math.abs(v.p[0]) > 1.6));
  }
  const under: Only = (t) => t.skin === DARK && t.v.every((v) => v.p[1] < -0.35);
  s.stamp(1, -1, [[-0.09, -2.2], [0.09, -2.2], [0.09, 2.6], [-0.09, 2.6]], HOVER, under);
  for (const k of [1, -1]) s.stamp(1, -1, [[k * 1.24, 0.9], [k * 1.52, 0.9], [k * 1.52, 2.4], [k * 1.24, 2.4]], HOVER, under);
}

/**
 * Heckspiegel: Der Rumpf läuft in einem nach unten verjüngten Trapez aus, dessen Fläche sich nach oben neigt.
 * Darin drei breite helle Lamellen vor dunklem Schacht, darüber das Bremslicht.
 */
function buildTail(s: Shell): void {
  const low = -0.335; const top = 0.012;
  const lean = (y: number): number => mix(3.46, 3.32, (y - low) / (top - low));
  const ring = (right: readonly P2[], z: (y: number) => number): P3[] => whole(right, 0).map(([x, y]): P3 => [x, y, z(y)]);
  const body = s.loft([ring([[0.385, -0.372], [0.602, -0.045], [0.560, 0.012]], () => 3.14), ring([[0.275, low], [0.480, -0.035], [0.440, top]], lean)], (k) => (k === 1 || k === 4 ? BASE : METAL), { bevel: 0.022 });
  const shaft = body.last.map(([x, y]): P3 => { const v = mix(y, -0.170, 0.22); return [x * 0.80, v, lean(v) - 0.012]; });
  const deep = shaft.map(([x, y]): P3 => [x, y, 3.24]);
  s.patch([body.last, shaft], METAL).patch([shaft, deep], DARK).cap(deep, VOID);
  // Lamellen: Die obere schließt an den Rahmen an, die untere läuft in ihn aus. Dazwischen bleiben zwei dunkle Bänder,
  // breit genug für die Verfolgerkamera: Schmale Schlitze zerfallen dort in Punkte.
  const wide = (y: number): number => mix(0.215, 0.385, clamp01((y + 0.305) / 0.27));
  for (const [upper, lower] of [[-0.018, -0.084], [-0.128, -0.190], [-0.238, -0.306]] as const) {
    const z = lean(lower) - 0.020; const at = (v: number, d: number): Station => [v, z + d, -wide(v), wide(v)];
    s.bar([at(upper, -0.046), at(lower, 0), at(lower - 0.004, -0.06)], () => BRUSHED);
  }
  // Senkrechte Leuchten folgen den schrägen Flanken
  const side = new Shell(); const lamp = (x: number, y: number): P3 => [x, y, lean(y) + 0.006];
  side.patch([[lamp(0.248, -0.288), lamp(0.283, -0.288)], [lamp(0.405, -0.052), lamp(0.440, -0.052)]], LAMP);
  s.mirrored(side);
  // Bremslicht: eine einzige Fläche über die ganze Breite, zum Verfolger geneigt, in dunkler Fassung
  const band = (y: number, z: number, w: number): Station => [y, z, -w, w];
  s.bar([band(0.142, 3.17, 0.425), band(0.136, 3.235, 0.425), band(0.012, 3.295, 0.445)], () => DARK, DARK);
  s.bar([band(0.126, 3.225, 0.405), band(0.124, 3.252, 0.405), band(0.026, 3.300, 0.420), band(0.020, 3.285, 0.420)], (i) => (i === 1 ? BRAKE : DARK), DARK);
  // Darüber laufen zwei gleiche Lamellen zwischen den Holmen zum Rücken hinauf
  const step = (y: number, z: number): Station => [y, z, -0.215, 0.215];
  s.bar([step(0.335, 3.14), step(0.315, 3.17), step(0.155, 3.28), step(0.135, 3.28), step(0.135, 3.16)], () => DARK, DARK);
  for (const [y, z] of [[0.247, 3.258], [0.150, 3.318]] as const) {
    const at = (v: number, d: number): Station => [v, z + d, -0.200, 0.200];
    s.bar([at(y + 0.056, -0.052), at(y, 0), at(y - 0.004, -0.06)], () => BRUSHED, METAL);
  }
}

// ---------------------------------------------------------------- Zusammenbau


/** Stufe 0 = Spieler, 1 bis 3 = Flotte nah, mittel, fern. Ohne `fins` fehlen nur die Heckflossen, die Texturen passen weiter.
 * `apart` zieht Klappe, Stößel und Mulde fürs Backen auseinander: Geschlossen lägen sie einander im Schatten. */
function buildShip(level: Level, fins = true, apart = false): BufferGeometry {
  charts.next = 0; hullAt = level === 0 ? PLAYER_HULL : FLEET_HULL;
  const hull = new Shell(); const right = new Shell();
  buildFuselage(hull, level);
  buildSpine(hull, level);
  buildShoulder(right, level);
  buildPod(right, level);
  buildWing(right, level);
  const edge = charts.next; buildChine(right, level); const edged = charts.next;
  const from = charts.next; buildFin(right, level); const to = charts.next;
  const lid = charts.next; if (level === 0) buildBrakeFlap(right); const end = charts.next;
  if (level < 2) buildTail(hull);
  // Klappe 1 links, 2 rechts
  hull.mirrored(right, (f) => (f ? f - 1 : 0));
  if (level === 0) paintPlayer(hull); else paintFleet(hull, level);
  if (level < 3) paintLights(hull, level);
  if (level < 2) hull.seal().outline((t) => (t.chart >= edge && t.chart < edged ? skirt(t, level === 0) : undefined));
  return hull.geometry(BAKE[level], PLAN, REACH, (t) => !fins && t.chart >= from && t.chart < to,
    (t) => (apart && t.chart >= lid && t.chart < end ? (t.flap === 0 ? 8 : t.flap < 3 ? 4 : 12) : 0));
}

/** Alles, was tools/blender/bake-ship.mjs zum Backen braucht. Im Spiel ruft das niemand auf. */
export function shipBakeSource(level: Level): { size: number; soot: Record<string, number>[]; drawing: string; index: number[]; attributes: Record<string, number[]> } {
  const g = buildShip(level, true, true);
  // Carbon hat keine Fugen: Fürs Backen zeigt es auf die leere Stelle der Zeichnung
  const plan = g.attributes.aMap!; const surf = g.attributes.aSurf!; const [u, v] = mapPoint(0, [0, 0, 0]);
  for (let i = 0; i < plan.count; i++) if (surf.getZ(i) > 0.5) plan.setXY(i, u, v);
  const attributes = Object.fromEntries(['position', 'normal', 'aBake', 'aMap', 'aId', 'aColor'].map((k) => [k, Array.from(g.attributes[k]!.array)]));
  return { size: BAKE[level], soot: [{ x: NX, y: -0.02, sx: 1, sy: 1, near: 0.50, far: 0.80, from: 2.45, to: 3.40 }], drawing: (drawingTexture(true).image as HTMLCanvasElement).toDataURL(), index: Array.from(g.index!.array), attributes };
}

/** Umkreis in Metern. */
const REACH = 4.4;
const PLAN: Plan = { of: mapping, at: (view, p) => mapPoint(view as Mapping, p) };

const JOINTS: readonly Joint[] = [
  { get axis() { return joint.axis; }, get hinge() { return joint.hinge; }, angle: (brake) => FLAP_OPEN * brake },
  { get axis() { return joint.axis; }, get hinge() { return joint.foot; }, angle: (brake) => strutAngle(FLAP_OPEN * brake) },
];

/** Der Aufbau dauert bis zu 200 ms, darum nur einmal je Stufe. */
const built: BufferGeometry[] = [];

/** Die Bilder backt tools/blender/bake-ship.mjs. Sie gelten nur für genau diese Form: Nach jeder Änderung am Netz neu backen. */
export const FORM: Form = {
  name: 'Limelight',
  jets: JETS,
  reach: REACH,
  paint: PAINT,
  seat: [0, 0, 0],
  mesh: (level) => built[level] ??= buildShip(level),
  joints: () => JOINTS,
  drawing: () => { const value = drawingTexture(); return { value, dispose: () => value.dispose() }; },
  shades: [new URL('./player-shade.webp', import.meta.url).href, new URL('./near-shade.webp', import.meta.url).href, new URL('./middle-shade.webp', import.meta.url).href],
  relief: new URL('./player-relief.webp', import.meta.url).href,
};

/** Nur zum Messen (dev/ship.html?flossen=0): ohne die Heckflossen. */
export const FINLESS: Form = { ...FORM, mesh: (level) => buildShip(level, false) };
