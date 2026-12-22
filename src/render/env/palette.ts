/** Farben der Stadt, linear. Koralle und Seegrün gehören allein der Fahrbahn. */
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
} as const satisfies Record<string, RGB>;

export const DARK = {
  wall: [0.040, 0.038, 0.066],
  slate: [0.030, 0.042, 0.066],
  soot: [0.022, 0.020, 0.032],
  rust: [0.060, 0.034, 0.034],
  steel: [0.055, 0.060, 0.085],
  concrete: [0.150, 0.125, 0.120],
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
}

export const DISTRICTS: readonly District[] = [
  { name: 'Boulevard', t0: 0, win: [N.violet, N.pink, N.ice], neon: [N.magenta, N.cyan, N.magenta, N.violet, N.red, N.cyan, N.amber],
    key: N.magenta, second: N.cyan, street: [0.55, 0.05, 0.42], rise: [90, 260], back: [9, 24] },
  { name: 'Mole', t0: 6.6, win: [N.teal, N.ice, N.cyan], neon: [N.teal, N.magenta, N.cyan, N.teal, N.red, N.violet],
    key: N.cyan, second: N.magenta, street: [0.03, 0.40, 0.55], rise: [125, 270], back: [10, 26] },
  { name: 'Damm', t0: 11.4, win: [N.amber, N.warm, N.orange], neon: [N.orange, N.red, N.amber, N.cyan, N.magenta],
    key: N.amber, second: N.cyan, street: [0.70, 0.18, 0.04], rise: [110, 300], back: [58, 90] },
  { name: 'Schleusenrolle', t0: 19.0, win: [N.blue, N.violet, N.ice], neon: [N.violet, N.cyan, N.magenta, N.blue, N.red],
    key: N.violet, second: N.cyan, street: [0.16, 0.10, 0.75], rise: [120, 290], back: [16, 34] },
  { name: 'Schleusenbecken', t0: 24.6, win: [N.blue, N.ice, N.cyan], neon: [N.blue, N.magenta, N.ice, N.red, N.cyan, N.amber],
    key: N.blue, second: N.amber, street: [0.05, 0.16, 0.80], rise: [100, 280], back: [12, 26] },
  { name: 'Kai', t0: 31.4, win: [N.teal, N.cyan, N.warm], neon: [N.teal, N.magenta, N.teal, N.red, N.cyan, N.amber],
    key: N.teal, second: N.magenta, street: [0.03, 0.45, 0.50], rise: [90, 260], back: [9, 24] },
  { name: 'Arkologie', t0: 37.4, win: [N.amber, N.orange, N.warm], neon: [N.red, N.amber, N.cyan, N.orange, N.magenta],
    key: N.orange, second: N.cyan, street: [0.75, 0.16, 0.05], rise: [135, 310], back: [14, 40] },
  { name: 'Schiefe Tuerme', t0: 50.6, win: [N.violet, N.pink, N.violet], neon: [N.magenta, N.violet, N.cyan, N.magenta, N.amber],
    key: N.magenta, second: N.violet, street: [0.50, 0.05, 0.55], rise: [80, 260], back: [9, 22] },
  { name: 'Ueberlauf', t0: 57.4, win: [N.cyan, N.blue, N.ice], neon: [N.cyan, N.blue, N.magenta, N.teal, N.red],
    key: N.cyan, second: N.violet, street: [0.03, 0.38, 0.62], rise: [90, 260], back: [12, 26] },
  { name: 'Schilderwand', t0: 65.6, win: [N.red, N.amber, N.pink], neon: [N.red, N.amber, N.magenta, N.orange, N.cyan, N.red],
    key: N.red, second: N.amber, street: [0.75, 0.10, 0.10], rise: [90, 250], back: [9, 22] },
];
