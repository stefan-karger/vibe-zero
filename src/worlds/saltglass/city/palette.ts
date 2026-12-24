import type { TypeName } from './types';

/** Farben der Stadt, linear. */
export type RGB = readonly [number, number, number];

export const N = {
  magenta: [1.0, 0.035, 0.40],
  pink: [1.0, 0.10, 0.62],
  violet: [0.46, 0.06, 1.0],
  cyan: [0.03, 0.62, 1.0],
  teal: [0.015, 0.56, 0.80],
  blue: [0.05, 0.20, 1.0],
  ice: [0.42, 0.72, 1.0],
  amber: [1.0, 0.44, 0.05],
  orange: [1.0, 0.24, 0.015],
  red: [1.0, 0.055, 0.02],
  warm: [1.0, 0.66, 0.34],
  /** Bürolicht: Warmweiß, wie es aus Fenstern fällt. */
  office: [1.0, 0.74, 0.46],
  /** Glasbrüstungen der Hochstraßen und Lichtbögen. */
  glass: [0.10, 0.78, 0.86],
} as const satisfies Record<string, RGB>;

export const DARK = {
  wall: [0.150, 0.155, 0.190],
  slate: [0.105, 0.130, 0.175],
  soot: [0.052, 0.056, 0.074],
  rust: [0.180, 0.155, 0.150],
  steel: [0.115, 0.132, 0.165],
  concrete: [0.215, 0.228, 0.252],
} as const satisfies Record<string, RGB>;

export interface District {
  name: string;
  t0: number;
  /** Fensterfarben, häufigste zuerst. */
  win: readonly RGB[];
  /** Neon der Schilder, der Reihe nach verteilt. */
  neon: readonly RGB[];
  /** Kantenlicht und Bauteile an der Strecke. */
  key: RGB;
  second: RGB;
  /** Straßenlicht, das die Turmfüße von unten anstrahlt. */
  street: RGB;
  /** Turmhöhe über der Fahrbahn. */
  rise: readonly [number, number];
  /** Abstand der Fassaden von der Fahrbahnkante. */
  back: readonly [number, number];
  /** Bautypen des Viertels mit ihrem Gewicht. */
  mix: Partial<Record<TypeName, number>>;
  /** Merkbau: einmal besonders groß. */
  mark: TypeName;
  /** Anteil der Türme, die dicht an dicht stehen. */
  dense: number;
  /** Körperfarben: zuerst die Leitfarbe des Viertels, dann neutrale zum Abwechseln. */
  bodies: readonly [RGB, RGB, RGB, RGB];
}

export const DISTRICTS: readonly District[] = [
  { name: 'Boulevard', t0: 0, win: [N.office, N.ice, N.warm], neon: [N.magenta, N.cyan, N.magenta, N.pink, N.red, N.magenta, N.amber],
    key: N.magenta, second: N.cyan, street: [0.55, 0.05, 0.42], rise: [90, 260], back: [9, 24],
    mix: { Stufenblock: 3, Zwillinge: 3, Torhaus: 3, Lichtschlitz: 3, Kopfbau: 2, Rundbau: 1.5 }, mark: 'Torhaus', dense: 0.85, bodies: [[0.150, 0.100, 0.160], DARK.soot, DARK.concrete, DARK.steel] },
  { name: 'Mole', t0: 6.6, win: [N.office, N.cyan, N.ice], neon: [N.magenta, N.cyan, N.pink, N.teal, N.magenta, N.violet],
    key: N.cyan, second: N.magenta, street: [0.03, 0.40, 0.55], rise: [125, 270], back: [10, 26],
    mix: { Kiel: 4, Terrassen: 3, Skelett: 3, Kristall: 2, Lichtschlitz: 2, Rundbau: 1 }, mark: 'Kiel', dense: 0.75, bodies: [[0.062, 0.130, 0.160], DARK.concrete, DARK.soot, DARK.slate] },
  { name: 'Gasse', t0: 11.4, win: [N.warm, N.office, N.amber], neon: [N.magenta, N.orange, N.pink, N.cyan, N.magenta],
    key: N.amber, second: N.cyan, street: [0.70, 0.18, 0.04], rise: [110, 300], back: [14, 30],
    mix: { Stufenblock: 3, Kopfbau: 3, Terrassen: 2, Kristall: 2, Rundbau: 1.5, Kiel: 1.5 }, mark: 'Kopfbau', dense: 0.6, bodies: [[0.205, 0.125, 0.092], DARK.soot, DARK.slate, DARK.concrete] },
  { name: 'Schleusenrolle', t0: 19.0, win: [N.ice, N.office, N.violet], neon: [N.violet, N.magenta, N.cyan, N.pink, N.magenta],
    key: N.violet, second: N.cyan, street: [0.16, 0.10, 0.75], rise: [120, 290], back: [16, 34],
    mix: { Lichtschlitz: 4, Skelett: 3, Kristall: 3, Zwillinge: 2, Rundbau: 1.5, Kopfbau: 1 }, mark: 'Lichtschlitz', dense: 0.75, bodies: [[0.092, 0.092, 0.215], DARK.steel, DARK.concrete, DARK.soot] },
  { name: 'Schleusenbecken', t0: 24.6, win: [N.office, N.ice, N.cyan], neon: [N.magenta, N.blue, N.pink, N.red, N.cyan, N.magenta],
    key: N.blue, second: N.amber, street: [0.05, 0.16, 0.80], rise: [100, 280], back: [12, 26],
    mix: { Terrassen: 4, Torhaus: 3, Rundbau: 2, Kopfbau: 2, Kiel: 2, Stufenblock: 1 }, mark: 'Terrassen', dense: 0.65, bodies: [[0.250, 0.208, 0.160], DARK.slate, DARK.soot, DARK.wall] },
  { name: 'Kai', t0: 31.4, win: [N.office, N.cyan, N.warm], neon: [N.magenta, N.teal, N.pink, N.red, N.cyan, N.magenta],
    key: N.teal, second: N.magenta, street: [0.03, 0.45, 0.50], rise: [90, 260], back: [9, 24],
    mix: { Zwillinge: 3, Kopfbau: 3, Stufenblock: 2, Terrassen: 2, Kiel: 2, Rundbau: 1 }, mark: 'Kopfbau', dense: 0.85, bodies: [[0.078, 0.165, 0.142], DARK.soot, DARK.concrete, DARK.steel] },
  { name: 'Arkologie', t0: 37.4, win: [N.warm, N.office, N.amber], neon: [N.magenta, N.amber, N.cyan, N.magenta, N.pink],
    key: N.orange, second: N.cyan, street: [0.75, 0.16, 0.05], rise: [135, 310], back: [14, 40],
    mix: { Kristall: 4, Terrassen: 3, Kopfbau: 2, Rundbau: 2, Stufenblock: 2, Torhaus: 1 }, mark: 'Kristall', dense: 0.7, bodies: [[0.235, 0.118, 0.070], DARK.slate, DARK.concrete, DARK.soot] },
  { name: 'Torstadt', t0: 50.6, win: [N.office, N.ice, N.violet], neon: [N.magenta, N.violet, N.cyan, N.magenta, N.amber],
    key: N.magenta, second: N.violet, street: [0.50, 0.05, 0.55], rise: [80, 260], back: [9, 22],
    mix: { Torhaus: 4, Lichtschlitz: 3, Kopfbau: 3, Zwillinge: 2, Terrassen: 2, Stufenblock: 1 }, mark: 'Torhaus', dense: 0.8, bodies: [[0.046, 0.048, 0.068], DARK.concrete, [0.120, 0.085, 0.150], DARK.steel] },
  { name: 'Ueberlauf', t0: 57.4, win: [N.ice, N.office, N.cyan], neon: [N.magenta, N.cyan, N.pink, N.violet, N.magenta],
    key: N.cyan, second: N.violet, street: [0.03, 0.38, 0.62], rise: [90, 260], back: [12, 26],
    mix: { Kiel: 4, Terrassen: 2, Kristall: 2, Lichtschlitz: 2, Rundbau: 1.5, Skelett: 1 }, mark: 'Kiel', dense: 0.75, bodies: [[0.225, 0.258, 0.300], DARK.slate, DARK.soot, DARK.steel] },
  { name: 'Schilderwand', t0: 65.6, win: [N.office, N.warm, N.ice], neon: [N.red, N.amber, N.magenta, N.orange, N.cyan, N.red],
    key: N.red, second: N.amber, street: [0.75, 0.10, 0.10], rise: [90, 250], back: [9, 22],
    mix: { Zwillinge: 3, Stufenblock: 3, Torhaus: 3, Kopfbau: 2, Lichtschlitz: 2, Rundbau: 1 }, mark: 'Zwillinge', dense: 0.8, bodies: [[0.180, 0.076, 0.074], DARK.soot, DARK.concrete, DARK.slate] },
];
