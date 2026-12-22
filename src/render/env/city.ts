import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Object3D, type ShaderMaterial } from 'three';
import { Batch, Kind, makeRandom } from './batch';
import { C, flatSide, frame, type Kit } from './kit';

type Tone = 'white' | 'terra' | 'sand' | 'mix';
interface District { x: number; z: number; r: number; h: number; tone: Tone; density?: number }

/** Stadtviertel als Inseln: innen, außen, dahinter die Kulisse im Dunst. */
const DISTRICTS: readonly District[] = [
  { x: 430, z: 130, r: 250, h: 120, tone: 'terra' },
  { x: 560, z: 690, r: 260, h: 135, tone: 'white' },
  { x: 1090, z: 810, r: 250, h: 120, tone: 'mix' },
  { x: 1150, z: 210, r: 320, h: 230, tone: 'white' },
  { x: 1640, z: 290, r: 190, h: 120, tone: 'sand' },
  { x: 1610, z: -260, r: 230, h: 150, tone: 'white' },
  { x: 1000, z: -460, r: 280, h: 190, tone: 'mix' },
  { x: 440, z: -470, r: 250, h: 130, tone: 'white' },
  { x: 1250, z: -1090, r: 290, h: 165, tone: 'terra' },
  { x: 660, z: -1080, r: 270, h: 150, tone: 'white' },
  { x: 150, z: -1190, r: 230, h: 105, tone: 'mix' },
  { x: 1800, z: -1200, r: 250, h: 150, tone: 'mix' },
  { x: -170, z: -1390, r: 190, h: 62, tone: 'white' },
  { x: -560, z: 60, r: 210, h: 95, tone: 'white' },
  { x: -640, z: -480, r: 250, h: 140, tone: 'terra' },
  { x: -1050, z: 560, r: 230, h: 100, tone: 'mix' },
  { x: 2730, z: 210, r: 320, h: 190, tone: 'white' },
  { x: 2420, z: 900, r: 270, h: 150, tone: 'terra' },
  { x: 2790, z: -1190, r: 300, h: 180, tone: 'mix' },
  { x: 2330, z: -2110, r: 290, h: 170, tone: 'white' },
  { x: 1640, z: -2870, r: 320, h: 190, tone: 'terra' },
  { x: 820, z: -2240, r: 320, h: 180, tone: 'mix' },
  { x: 130, z: -2290, r: 300, h: 150, tone: 'white' },
  { x: -640, z: -2180, r: 300, h: 160, tone: 'terra' },
  { x: -1080, z: -1330, r: 300, h: 160, tone: 'white' },
];

const TONES: Record<Tone, readonly number[]> = {
  white: [0xffffff, 0xfff2e2, 0xf1e2cf, 0xffffff, 0xd98f70],
  terra: [0xd07a58, 0xb9654a, 0xf6dcc4, 0xe0a07e, 0xfff2e2],
  sand: [0xe2bd92, 0xf3dcbc, 0xd49b72, 0xffffff],
  mix: [0xffffff, 0xd07a58, 0xe9cba6, 0xfff2e2, 0x9dbdb6],
};

const WALL = 0xe6dccb;
const ROOF = 0xb9a588;

function wall(b: Batch, lit: number, color = WALL): Batch {
  return b.style({ color, kind: Kind.Windows, par: lit });
}

/** Große Türme, 100 m hoch gebaut und später gestreckt. */
function bigTowers(): Batch[] {
  const out: Batch[] = [];
  const add = (f: (b: Batch) => void): void => {
    const b = new Batch();
    b.aoRamp = [0, 0.45, 32, 1];
    b.glowRamp = [0, 0.28, 16, 0];
    f(b);
    out.push(b);
  };
  // Versetzte Terrassen mit begrünten Rändern.
  add((b) => {
    const r = [21, 18.5, 15.5, 12.5, 9];
    const y = [0, 24, 46, 66, 84, 100];
    r.forEach((rad, i) => {
      const a = i * 2.2; const o = i * 1.5;
      const x = Math.cos(a) * o; const z = Math.sin(a) * o;
      wall(b, 0.34).lathe(x, z, [[rad, y[i]!], [rad, y[i + 1]! - 2.4]], 16);
      b.style({ color: C.white }).lathe(x, z, [[rad, y[i + 1]! - 2.4], [rad + 2.6, y[i + 1]! - 0.6], [rad + 2.6, y[i + 1]! + 0.8]], 16);
      b.style({ color: i === 4 ? ROOF : C.green }).lathe(x, z, [[rad + 2.6, y[i + 1]! + 0.8], [0, y[i + 1]! + 0.8]], 16);
    });
  });
  // Amphorenturm mit gebrannter Kappe.
  add((b) => {
    wall(b, 0.3).lathe(0, 0, [[16, 0], [17.5, 14], [16.6, 34], [13, 58], [9.4, 76]], 18);
    b.style({ color: C.white }).lathe(0, 0, [[9.4, 76], [11.6, 78], [11.6, 80.5], [8.6, 81]], 18);
    b.style({ color: 0xc07a58 }).lathe(0, 0, [[8.6, 81], [9.2, 86], [7, 93], [2, 98.5], [0, 100]], 18);
  });
  // Drei Speichertrommeln mit Kuppeln.
  add((b) => {
    const drum = (x: number, z: number, r: number, h: number, lit: number): void => {
      wall(b, lit).lathe(x, z, [[r, 0], [r, h]], 14);
      b.style({ color: C.white }).lathe(x, z, [[r, h], [r + 1.3, h + 0.6], [r + 1.3, h + 2.4]], 14);
      b.style({ color: ROOF }).lathe(x, z, [[r + 1.3, h + 2.4], [r * 0.86, h + r * 0.42], [r * 0.45, h + r * 0.72], [0, h + r * 0.8]], 14);
    };
    drum(-6, -5, 11, 90, 0.3); drum(9, -2, 9.5, 66, 0.4); drum(-1, 9.5, 10, 45, 0.45);
  });
  // Weiches Scheibenhaus mit Rücksprüngen.
  add((b) => {
    const step = (sx: number, sz: number, y0: number, y1: number, x: number): void => {
      wall(b, 0.36).lathe(x, 0, [[1, y0], [1, y1]], 20, { sx, sz, n: 4, cols: Math.round((sx + sz) * 1.15) });
      b.style({ color: C.white }).lathe(x, 0, [[1, y1], [1.07, y1 + 0.5], [1.07, y1 + 1.8], [0, y1 + 1.8]], 20, { sx, sz, n: 4 });
    };
    step(23, 13, 0, 38, 0); step(18, 11.5, 38, 70, -3); step(11, 9.5, 70, 98.2, -7);
  });
  // Gerippte Trommel mit gläserner Kuppel.
  add((b) => {
    wall(b, 0.32).lathe(0, 0, [[18, 0], [16.5, 72]], 18);
    b.style({ color: C.white }).lathe(0, 0, [[16.5, 72], [19.5, 73], [19.5, 76], [17, 76]], 18);
    b.style({ color: C.warm, kind: Kind.Glass, glow: 0.5 }).lathe(0, 0, [[16.6, 76], [16.2, 82], [13.6, 90], [8.4, 96.5], [0, 100]], 18, { cols: 14 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      b.style({ color: 0xc58a6a }).beam(Math.cos(a) * 19, 0, Math.sin(a) * 19, Math.cos(a) * 17.6, 74, Math.sin(a) * 17.6, 2.2);
    }
  });
  // Schlanke Nadel mit Glasringen.
  add((b) => {
    wall(b, 0.26).lathe(0, 0, [[8.5, 0], [6, 30], [4.6, 72]], 12);
    b.style({ color: C.white }).lathe(0, 0, [[4.6, 72], [1.4, 90], [0.3, 100]], 8);
    for (const [y, r] of [[44, 14], [58, 11.5], [70, 9]] as const) {
      b.style({ color: C.warm, kind: Kind.Glass, glow: 0.6 }).lathe(0, 0, [[4, y - 1.5], [r, y - 0.6], [r, y + 2.4], [4, y + 3.4]], 16, { cols: 16 });
    }
  });
  return out;
}

/** Kleine Häuser in echten Maßen. */
function smallHouses(): Batch[] {
  const out: Batch[] = [];
  const add = (f: (b: Batch) => void): void => {
    const b = new Batch();
    b.aoRamp = [0, 0.5, 14, 1];
    b.glowRamp = [0, 0.32, 10, 0.02];
    f(b);
    out.push(b);
  };
  add((b) => {
    wall(b, 0.42).lathe(0, 0, [[11, 0], [11, 17]], 12);
    b.style({ color: ROOF }).lathe(0, 0, [[12.4, 17], [12.4, 18.4], [8.6, 22.5], [0, 25]], 12);
  });
  add((b) => {
    wall(b, 0.42).lathe(0, 0, [[1, 0], [1, 18]], 16, { sx: 19, sz: 11, n: 4, cols: 34 });
    b.style({ color: C.green }).lathe(0, 0, [[1.05, 18], [1.05, 19.2], [0, 19.2]], 16, { sx: 19, sz: 11, n: 4 });
    wall(b, 0.5).lathe(-5, 0, [[1, 19], [1, 27]], 12, { sx: 10, sz: 8, n: 4, cols: 20 });
    b.style({ color: ROOF }).lathe(-5, 0, [[1.06, 27], [0, 28]], 12, { sx: 10, sz: 8, n: 4 });
  });
  add((b) => {
    // Gewächshaus: liegende Tonne aus Glas.
    b.style({ color: C.warm, kind: Kind.Glass, glow: 0.42 });
    const n = 8; const L = 22; const R = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI; const c = ((i + 1) / n) * Math.PI;
      const p = [Math.cos(a) * R, Math.sin(a) * R, Math.cos(c) * R, Math.sin(c) * R] as const;
      b.quad(new Vector3(-L, p[1], p[0]), new Vector3(L, p[1], p[0]), new Vector3(L, p[3], p[2]), new Vector3(-L, p[3], p[2]), 0, i, 12, i + 1);
      for (const s of [-1, 1]) {
        const k = b.vertex(s * L, 0, 0, s, 0, 0, 0.1, 0.1);
        b.vertex(s * L, p[1], p[0], s, 0, 0, i, 2); b.vertex(s * L, p[3], p[2], s, 0, 0, i + 1, 2);
        b.tri(k, k + 1, k + 2);
      }
    }
    b.style({ color: C.concrete }).box(0, 0.6, 0, L + 1, 0.8, R + 1);
  });
  add((b) => {
    // Brennkegel.
    wall(b, 0.2).lathe(0, 0, [[9.5, 0], [9, 9], [4.4, 26]], 12);
    b.style({ color: 0xc07a58 }).lathe(0, 0, [[5.2, 26], [5.2, 28], [3.4, 31], [3.4, 27]], 12);
  });
  return out;
}

interface Slot { m: Matrix4; c: Color; x: number; z: number }

export function buildCity(kit: Kit, root: Object3D, material: ShaderMaterial): void {
  const rnd = makeRandom(4711);
  const big = bigTowers(); const small = smallHouses();
  const slots: Slot[][] = [...big, ...small].map(() => []);
  const q = new Quaternion(); const up = new Vector3(0, 1, 0);
  const pos = new Vector3(); const scl = new Vector3();
  const taken = new Map<number, [number, number, number][]>();
  const cellOf = (x: number, z: number): number => (Math.floor(x / 80) + 500) * 1000 + Math.floor(z / 80) + 500;

  const collides = (x: number, z: number, r: number): boolean => {
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) {
      for (const o of taken.get(cellOf(x + i * 80, z + k * 80)) ?? []) if (Math.hypot(o[0] - x, o[1] - z) < o[2] + r) return true;
    }
    return false;
  };

  const put = (x: number, z: number, h: number, tone: Tone, base = 5): boolean => {
    const tall = h > 42;
    const type = tall ? Math.floor(rnd() * big.length) : big.length + Math.floor(Math.pow(rnd(), 1.25) * small.length);
    const w = tall ? 0.72 + rnd() * 0.35 + Math.min(0.5, h / 420) : 0.75 + rnd() * 0.5;
    const r = (tall ? 23 : 17) * w;
    if (collides(x, z, r * 0.92)) return false;
    const y1 = tall ? base + h : base + 34 * w;
    if (!kit.corridor.freeCylinder(x, z, r * 1.25, base - 6, y1, 7)) return false;
    const cell = cellOf(x, z);
    const list = taken.get(cell);
    if (list) list.push([x, z, r * 0.92]); else taken.set(cell, [[x, z, r * 0.92]]);
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    scl.set(w, tall ? h / 100 : w * (0.8 + rnd() * 0.5), w);
    const tones = TONES[tone];
    const c = new Color(tones[Math.floor(rnd() * tones.length)]!).multiplyScalar(0.82 + rnd() * 0.18);
    slots[type]!.push({ m: new Matrix4().compose(pos.set(x, base, z), q, scl), c, x, z });
    if (tall && h > 95 && rnd() < 0.6) kit.lights.add(x, base + h + 3, z, rnd() < 0.7 ? C.coral : C.warm, 7, 1.1, 0.05 + rnd() * 0.9);
    return true;
  };

  const ground = kit.batch('ground');
  const groundOuter = kit.batch('ground-outer');
  DISTRICTS.forEach((d, di) => {
    const b = di < 13 ? ground : groundOuter;
    // Insel: Kaimauer, Kante mit Laternen, Gassenlicht.
    const n = 48;
    const wob = [rnd() * 6, rnd() * 6, rnd() * 6] as const;
    const rad = (a: number): number => d.r * (1 + 0.09 * Math.sin(a * 3 + wob[0]) + 0.05 * Math.sin(a * 5 + wob[1]));
    const ring = (k: number, y: number): Vector3[] => Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return new Vector3(d.x + Math.cos(a) * rad(a) * k, y, d.z + Math.sin(a) * rad(a) * k);
    });
    const rows = [ring(1.02, -2), ring(1, 4.2), ring(1, 5.6), ring(0.985, 5.6), ring(0.985, 5)];
    b.at(null);
    b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.05 });
    b.sheet(rows[0]!.map((_, i) => rows.map((r) => r[i]!)), true, undefined, true);
    b.style({ color: 0x8f8270, kind: Kind.Ground, glow: 0.55 });
    const inner = [ring(0.985, 5), ring(0.5, 5.02), ring(0.02, 5.02)];
    b.sheet(inner[0]!.map((_, i) => inner.map((r) => r[i]!)), true, undefined, true);
    const lamps = Math.round((d.r * 6.28) / 46);
    for (let i = 0; i < lamps; i++) {
      const a = (i / lamps) * Math.PI * 2; const r = rad(a) * 0.99;
      const x = d.x + Math.cos(a) * r; const z = d.z + Math.sin(a) * r;
      const c = i % 9 === 0 ? C.teal : C.warm;
      kit.lights.add(x, 10, z, c, 4.5, 0.8);
      if (i % 2 === 0) kit.lights.streak(x, z, 11, c, 5, 0.75);
    }
    // Häuser: innen hoch, am Rand niedrig, dazwischen einzelne Ausreißer.
    const want = Math.round((d.r * d.r * Math.PI) / 1900 * (d.density ?? 1));
    for (let i = 0; i < want * 2; i++) {
      const a = rnd() * Math.PI * 2; const k = Math.sqrt(rnd()) * 0.92;
      const rr = rad(a) * k;
      const f = Math.pow(1 - k, 0.75);
      let h = d.h * (0.2 + 0.9 * f) * (0.45 + 0.75 * rnd());
      if (rnd() < 0.1) h = d.h * (0.7 + 0.5 * rnd());
      const x = d.x + Math.cos(a) * rr; const z = d.z + Math.sin(a) * rr;
      // Unter und neben der Strecke notfalls ein niedriges Haus.
      if (!put(x, z, h, d.tone) && h > 42) put(x, z, 20, d.tone);
    }
  });

  // Einzelne Türme im Wasser dicht an der Strecke, damit ständig etwas vorbeizieht.
  const track = kit.track;
  const near = (t0: number, t1: number, step: number, sides: readonly number[], off: number, h0: number, h1: number): void => {
    for (let s = kit.S(t0); s < kit.S(t1); s += step * (0.8 + rnd() * 0.4)) {
      for (const side of sides) {
        const f = frame(track, s); const o = flatSide(f);
        const h = Math.max(30, f.pos.y) + h0 + rnd() * (h1 - h0);
        for (const extra of [0, 14, 30]) {
          const l = side * (f.width / 2 + off + extra + rnd() * 12);
          if (put(f.pos.x + o.x * l, f.pos.z + o.z * l, h, 'mix', 3)) {
            const x = f.pos.x + o.x * l; const z = f.pos.z + o.z * l;
            ground.at(null).style({ color: C.concrete, kind: Kind.Concrete, glow: 0.2 }).lathe(x, z, [[30, -2], [29, 3.2], [0, 3.2]], 18);
            kit.lights.streak(x, z, h * 0.6, C.warm, 14, 0.55);
            break;
          }
        }
      }
    }
  };
  near(0.6, 6, 150, [-1], 38, -6, 40);
  near(23.6, 25.8, 120, [-1, 1], 34, 0, 60);
  near(30.4, 36.5, 95, [-1, 1], 32, 10, 80);
  near(37, 38, 90, [-1], 34, 10, 60);
  near(51, 57.5, 105, [-1, 1], 34, -10, 60);
  near(66.5, 70.6, 100, [-1, 1], 32, -4, 60);

  // Kulisse: große, einfache Türme, die im Dunst nur noch Umriss sind.
  const far = [new Batch(), new Batch()];
  wall(far[0]!, 0.3).lathe(0, 0, [[20, 0], [22, 30], [15, 72], [11, 88], [12, 92], [0, 100]], 9);
  wall(far[1]!, 0.3).lathe(0, 0, [[1, 0], [1, 60], [0.72, 60], [0.72, 86], [0.4, 86], [0.4, 100], [0, 100]], 8, { sx: 30, sz: 20, n: 4, cols: 60 });
  const farSlots: Slot[][] = [[], []];
  for (let i = 0; i < 560; i++) {
    const a = rnd() * Math.PI * 2;
    // Zum Abendrot hin bleibt die See offen.
    const toSun = Math.cos(a - Math.atan2(0.9, -0.42));
    if (toSun > 0.72 || (toSun > 0.45 && rnd() < 0.7)) continue;
    const r = 2500 + Math.pow(rnd(), 1.3) * 2300;
    const x = 900 + Math.cos(a) * r * 0.95; const z = -500 + Math.sin(a) * r;
    const cluster = 0.5 + 0.5 * Math.sin(a * 7 + 1) * Math.sin(a * 3.1 + r * 0.0016);
    const h = 50 + 230 * cluster * (0.4 + 0.6 * rnd());
    q.setFromAxisAngle(up, rnd() * 6);
    scl.set(0.9 + rnd() * 0.9 + h / 400, h / 100, 0.9 + rnd() * 0.9 + h / 400);
    farSlots[i % 2]!.push({ m: new Matrix4().compose(pos.set(x, -1, z), q, scl), c: new Color(TONES.mix[i % 5]!), x, z });
    if (i % 3 === 0) kit.lights.add(x, h + 2, z, C.coral, 8, 0.8, rnd());
    if (i % 4 === 0) kit.lights.streak(x, z, h * 0.35, C.warm, 16, 0.6);
  }

  const mesh = (name: string, g: BufferGeometry, list: readonly Slot[]): void => {
    if (!list.length) return;
    const im = new InstancedMesh(g, material, list.length);
    im.name = name;
    im.userData.solid = true;
    list.forEach((s, i) => { im.setMatrixAt(i, s.m); im.setColorAt(i, s.c); });
    im.computeBoundingSphere();
    root.add(im);
  };
  [...big, ...small].forEach((b, i) => {
    const g = b.geometry();
    // Vier Himmelsviertel, damit das Verwerfen außerhalb des Blickfelds greift.
    for (let k = 0; k < 4; k++) {
      mesh(`turm${i}.${k}`, g, slots[i]!.filter((s) => (s.x > 1100 ? 1 : 0) + (s.z > -450 ? 2 : 0) === k));
    }
  });
  far.forEach((b, i) => mesh(`kulisse${i}`, b.geometry(), farSlots[i]!));
}
