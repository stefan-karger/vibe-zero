import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Object3D, type ShaderMaterial } from 'three';
import { Batch, Kind, makeRandom } from './batch';
import { C, flatSide, frame, local, v3, type Kit } from './kit';

const TAU = Math.PI * 2;

/** Destillenturm in der Mitte des Vollkreises. */
export function buildTower(kit: Kit): void {
  const X = 1540; const Z = -2030;
  const { lights, corridor } = kit;
  const b = kit.batch('destille');
  b.place(X, 0, Z);
  // Rumpf: konkaver Kegel, oben eine Laterne aus Glas.
  const body: [number, number][] = [[104, 14], [80, 26], [62, 48], [50, 78], [42, 116], [36, 160], [32, 210], [30, 262]];
  b.aoRamp = [0, 0.5, 60, 1];
  b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.14 }).lathe(0, 0, [[128, -3], [124, 7], [118, 7], [116, 14], [80, 14]], 56);
  b.glowRamp = [14, 0.34, 130, 0.05];
  b.style({ color: C.salt, kind: Kind.Windows, par: 0.42 }).lathe(0, 0, body, 48, { cols: 72 });
  b.glowRamp = null; b.aoRamp = null;
  b.style({ color: C.white, glow: 0.16 }).lathe(0, 0, [[30, 262], [46, 272], [48, 276], [48, 280], [40, 280]], 40);
  b.style({ color: C.warm, kind: Kind.Glass, glow: 0.7 }).lathe(0, 0, [[40, 280], [42, 292], [38, 308], [27, 322], [12, 331], [6, 333]], 40, { cols: 30 });
  b.style({ color: C.terra }).lathe(0, 0, [[6, 333], [8, 337], [3, 344], [1.4, 380], [0.3, 424]], 12);
  for (const [y, r] of [[352, 7], [366, 5], [380, 3.6]] as const) b.style({ color: C.coral, kind: Kind.Lamp, glow: 0.35 }).lathe(0, 0, [[r, y], [r, y + 1.2]], 14);
  lights.add(X, 426, Z, C.coral, 22, 1.3, 0.2);
  lights.streak(X, Z, 230, C.warm, 34, 0.9);

  const radiusAt = (y: number): number => {
    for (let i = 1; i < body.length; i++) if (y <= body[i]![1]) {
      const [r0, y0] = body[i - 1]!; const [r1, y1] = body[i]!;
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
    return 30;
  };
  // Verdampferringe aus Glas, nach oben enger.
  const rings: readonly (readonly [number, number])[] = [[52, 158], [88, 140], [124, 122], [160, 104], [196, 86], [232, 68]];
  rings.forEach(([y, r], i) => {
    b.style({ color: i % 2 ? 0xffc98a : C.warm, kind: Kind.Glass, glow: 0.62 });
    b.lathe(0, 0, [[r - 17, y - 1], [r - 8, y - 5.5], [r + 1, y - 4.5], [r + 5, y], [r + 1, y + 5], [r - 8, y + 7], [r - 17, y + 2]], 64, { cols: Math.round(r * 0.9) });
    b.style({ color: C.white, glow: 0.3 }).lathe(0, 0, [[r + 5, y - 0.9], [r + 6.4, y - 0.9], [r + 6.4, y + 0.9], [r + 5, y + 0.9]], 64);
    b.style({ color: C.steelTeal, glow: 0.12 });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + i * 0.13; const c = Math.cos(a); const s = Math.sin(a); const q = radiusAt(y + 14) - 1; const q2 = radiusAt(Math.max(14, y - 16)) - 1;
      b.beam(c * q, y + 13, s * q, c * (r - 15), y + 1, s * (r - 15), 1.6);
      b.beam(c * q2, y - 16, s * q2, c * (r - 12), y - 4, s * (r - 12), 2, 3);
      if (k % 3 === 0) lights.add(X + c * (r + 7), y, Z + s * (r + 7), C.warm, 10, 0.8);
    }
  });
  // Steigrohre und zwei Wendelrohre.
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * TAU + 0.08; const c = Math.cos(a); const s = Math.sin(a);
    const path = [14, 30, 55, 90, 140, 200, 258].map((y) => v3(c * (radiusAt(y) + 2.6), y, s * (radiusAt(y) + 2.6)));
    b.style({ color: k % 4 === 0 ? C.terra : k % 4 === 2 ? 0x5a8a86 : C.sand, glow: 0.06 }).tube(path, k % 4 === 0 ? 2.2 : 1.4, 6);
  }
  for (const off of [0, Math.PI]) {
    const path = Array.from({ length: 90 }, (_, i) => { const y = 24 + i * 2.6; const a = off + i * 0.16; const r = radiusAt(y) + 6; return v3(Math.cos(a) * r, y, Math.sin(a) * r); });
    b.style({ color: C.terra, glow: 0.14 }).tube(path, 1.9, 6);
  }
  b.at(null);

  // Verdunstungsbecken und Kondensatoren im Kreis.
  const pool = kit.batch('becken');
  const tint = [0xc0777c, 0x4a9a94, 0xe6d6c4, 0xc98a5a, 0x2f6f78];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU + 0.1; const r = 196 + (k % 2) * 22; const R = 31;
    const x = X + Math.cos(a) * r; const z = Z + Math.sin(a) * r;
    pool.place(x, 0, z);
    pool.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.24 }).lathe(0, 0, [[R + 2, -2], [R + 1.4, 4], [R, 4], [R, 2.8]], 28);
    if (k % 4 === 1) {
      pool.style({ color: C.warm, kind: Kind.Glass, glow: 0.42 }).lathe(0, 0, [[R - 3, 3], [R - 4.5, 10], [R - 11, 17], [9, 22], [0, 23]], 24, { cols: 24 });
    } else {
      pool.style({ color: tint[k % 5]!, glow: 0.2 }).lathe(0, 0, [[R, 2.8], [0, 2.8]], 28);
      pool.style({ color: C.white, glow: 0.2 }).lathe(0, 0, [[3, 2.8], [3, 9], [0, 11]], 10);
    }
    lights.over(x, 13, z, k % 3 ? C.warm : C.teal, 7, 0.7);
  }
  // Speichen vom Turm zur Fahrbahn.
  const t = kit.batch('speichen');
  t.support = true;
  for (let k = 0; k < 24; k++) {
    const f = frame(kit.track, kit.S(38.2 + (k / 24) * 11.9));
    const e = local(f, 0, -2);
    const d = v3(e.x - X, 0, e.z - Z); const len = d.length(); d.divideScalar(len);
    const y0 = Math.max(12, e.y - 34);
    const r0 = Math.max(radiusAt(y0) - 2, 30);
    const p = v3(X + d.x * r0, y0, Z + d.z * r0);
    corridor.attempt(t, () => {
      t.style({ color: C.steelTeal, glow: 0.12 }).beamV(p, e, 2.4, 4);
      const q = p.clone().lerp(e, 0.55); t.beam(q.x, q.y - 1, q.z, q.x, -2, q.z, 3, 3);
    });
  }
  t.support = false;
}

/** Containerschiff, Bug in +x, Wasserlinie y = 0. Höhe unter 44 m. */
function shipGeometry(seed: number): Batch {
  const rnd = makeRandom(seed);
  const b = new Batch();
  const st: readonly (readonly [number, number, number])[] = [[-122, 13, 13], [-112, 17, 13], [60, 17, 13], [92, 14, 14], [112, 7, 16], [124, 0.6, 18]];
  const side = (g: number): Vector3[][] => st.map(([x, w, y]) => [v3(x + (y - 13) * -1.2, -3, g * w * 0.8), v3(x, 3, g * w * 0.96), v3(x, y, g * w)]);
  b.style({ color: 0x27545a, glow: 0.05 }).sheet(side(1), true); b.sheet(side(-1));
  for (const g of [-1, 1]) b.style({ color: C.terra }).beam(-112, 11.6, g * 17, 60, 11.6, g * 17, 0.5, 1.2);
  b.style({ color: C.concreteDark, glow: 0.2 }).sheet(st.map(([x, w, y]) => [v3(x, y - 0.6, -w), v3(x, y - 0.6, w)]));
  b.quad(v3(-122, -3, -11), v3(-122, -3, 11), v3(-122, 13, 13), v3(-122, 13, -13));
  for (let i = 0; i < 11; i++) {
    const x = -74 + i * 14.4;
    if (i === 3) continue;
    const h = i > 9 ? 2 : 3 + Math.floor(rnd() * 5);
    b.style({ color: 0xffffff, kind: Kind.Containers, ao: 0.95 }).box(x, 13 + h * 1.35, 0, 6.4, h * 1.35, i > 9 ? 10 : 15.6, 12.8, 2.7, 2.6);
  }
  b.style({ color: C.white, kind: Kind.Windows, par: 0.7, glow: 0.1 }).box(-96, 26, 0, 7, 13, 14);
  b.style({ color: C.white }).box(-94, 40, 0, 6, 1.2, 17);
  b.style({ color: C.terra }).box(-111, 24, 0, 5, 11, 6);
  b.style({ color: C.steel }).beam(-96, 40, 0, -96, 43.5, 0, 0.8);
  b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.7 });
  for (const x of [-100, 30, 100]) for (const g of [-1, 1]) b.box(x, 15.6, g * (x > 90 ? 9 : 16.2), 0.7, 0.5, 0.4);
  b.style({ color: C.coral, kind: Kind.Lamp, glow: 0.6 }).box(-96, 43.6, 0, 0.7, 0.5, 0.7);
  return b;
}

function crane(b: Batch, x: number, z: number, yaw: number, tint: number): void {
  b.place(x, 0, z, yaw);
  b.aoRamp = [6, 0.6, 26, 1];
  b.style({ color: tint, glow: 0.1 });
  for (const l of [-13, 13]) {
    for (const a of [-14, 14]) b.beam(a, 6, l, a * 0.85, 58, l * 0.9, 2.2);
    b.beam(-14, 26, l, 14, 26, l, 2, 2.6);
    b.beam(-13, 27, l, 12, 56, l * 0.9, 1.1);
  }
  for (const a of [-13, 13]) b.beam(a, 44, -12, a, 44, 12, 1.8);
  for (const l of [-4, 4]) {
    b.beam(-38, 60, l, 74, 60, l, 1.6, 2.8);
    b.beam(4, 84, l * 0.6, 58, 61, l, 0.5); b.beam(4, 84, l * 0.6, 30, 61, l, 0.5); b.beam(4, 84, l * 0.6, -34, 61, l, 0.5);
    b.beam(10, 60, l, 4, 85, l * 0.6, 1.4); b.beam(-10, 60, l, 4, 85, l * 0.6, 1.4);
  }
  for (let i = 0; i < 9; i++) b.beam(-38 + i * 14, 60, -4, -38 + i * 14, 60, 4, 0.8);
  b.style({ color: C.salt, kind: Kind.Windows, par: 0.7 }).box(-20, 65, 0, 9, 3.6, 5);
  b.style({ color: C.steel }).beam(40, 58, 0, 40, 30, 0, 0.5);
  b.style({ color: tint }).box(40, 29, 0, 3, 0.8, 6);
  b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.8 });
  for (const a of [-30, 0, 30, 60]) b.box(a, 58, 0, 1.6, 0.3, 1);
  b.aoRamp = null;
  b.at(null);
}

export interface Harbour { update(time: number): void }

/** Schleusenbecken unter dem Sprung, Kais, Kräne, Frachter, dazu Kähne am Wellenbrecher. */
export function buildHarbour(kit: Kit, root: Object3D, material: ShaderMaterial): Harbour {
  const { lights, corridor } = kit;
  const rnd = makeRandom(77);
  const b = kit.batch('hafen').at(null);
  const X = 2235;
  const quay = (x0: number, x1: number, z0: number, z1: number): void => {
    const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2; const hx = (x1 - x0) / 2; const hz = (z1 - z0) / 2;
    b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.12 }).box(cx, 1.5, cz, hx, 4.5, hz);
    b.style({ color: 0x8c8274, kind: Kind.Ground, glow: 0.6 }).box(cx, 6.1, cz, hx - 1, 0.3, hz - 1);
    for (let i = 0; i < 12; i++) {
      const x = x0 + ((i + 0.5) / 12) * (x1 - x0);
      for (const z of [z0 + 2, z1 - 2]) lights.over(x, 13, z, i % 5 ? C.warm : C.teal, 6, 0.8);
    }
    for (let i = 0; i < 26; i++) {
      const x = x0 + 14 + rnd() * (x1 - x0 - 28); const z = z0 + 12 + rnd() * (z1 - z0 - 24);
      const h = 1 + Math.floor(rnd() * 4);
      corridor.attempt(b, () => { b.style({ color: 0xffffff, kind: Kind.Containers }).box(x, 6.4 + h * 1.35, z, 6.2 * 2, h * 1.35, 2.6 * 2, 12.4, 2.7, 2.6); });
    }
  };
  quay(X - 260, X + 260, -430, -300);
  quay(X - 260, X + 260, -1030, -900);
  for (const [x, z, yaw, c] of [
    [X - 200, -408, 1, C.terra], [X - 110, -408, 1, 0x4d8c88], [X + 95, -408, 1, C.terra], [X + 190, -408, 1, 0x4d8c88],
    [X - 185, -922, -1, 0x4d8c88], [X - 90, -922, -1, C.terra], [X + 110, -922, -1, 0x4d8c88], [X + 205, -922, -1, C.terra],
  ] as const) {
    if (corridor.attempt(b, () => crane(b, x, z, yaw * Math.PI / 2, c))) {
      lights.add(x, 87, z, C.coral, 8, 1, 0.1 + rnd() * 0.8);
      lights.over(x, 57, z - yaw * 40, C.warm, 10, 0.9);
      lights.over(x, 57, z, C.warm, 9, 0.8);
    }
    b.at(null); b.aoRamp = null;
  }
  // Schleusenkammer unter der Rolle: Mauern, Stemmtore, wartender Frachter.
  const lock = kit.batch('schleuse');
  const f0 = frame(kit.track, kit.S(19.4)); const f1 = frame(kit.track, kit.S(22.6));
  const dir = f1.pos.clone().sub(f0.pos).setY(0); const len = dir.length(); dir.divideScalar(len);
  const o = v3(-dir.z, 0, dir.x);
  const P = (l: number, a: number, y: number): Vector3 => v3(f0.pos.x + dir.x * l + o.x * a, y, f0.pos.z + dir.z * l + o.z * a);
  for (const side of [-1, 1]) {
    lock.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.16 });
    const prof = (l: number): Vector3[] => [P(l, side * 27, -3), P(l, side * 27, 15), P(l, side * 27.8, 15), P(l, side * 27.8, 13.6), P(l, side * 40, 13.6), P(l, side * 46, -3)];
    lock.sheet(Array.from({ length: 24 }, (_, i) => prof(-20 + (i / 23) * (len + 40))), side < 0, (i, k) => (k <= 1 ? 0.3 + 0.25 * Math.cos(i * 2) : 0.2));
    for (let l = 0; l <= len; l += 52) {
      const p = P(l, side * 33, 13.6);
      lock.style({ color: C.steel }).beam(p.x, 13, p.z, p.x, 25, p.z, 0.7);
      lights.over(p.x, 26, p.z, C.warm, 7, 0.9);
      const w = P(l, side * 26.6, 9); lights.add(w.x, w.y, w.z, C.teal, 5, 0.6);
    }
  }
  for (const l of [-14, len * 0.5, len + 14]) {
    for (const side of [-1, 1]) {
      lock.style({ color: C.steelTeal, kind: Kind.Concrete, glow: 0.2 }).beamV(P(l, side * 27, 7), P(l + 9, 0, 7), 3, 18);
      const p = P(l, side * 36, 0);
      lock.aoRamp = [12, 0.6, 24, 1];
      lock.style({ color: C.salt, kind: Kind.Windows, par: 0.6 }).lathe(p.x, p.z, [[7, 13], [6.4, 32]], 14);
      lock.aoRamp = null;
      lock.style({ color: C.terra }).lathe(p.x, p.z, [[8, 32], [7.6, 34], [0, 40]], 14);
    }
  }

  // Frachter: drei fahren langsam unter dem Sprung, einer liegt in der Schleuse.
  const ship = shipGeometry(5).geometry();
  const im = new InstancedMesh(ship, material, 5);
  // Farbe je Instanz auch hier, damit alle Instanznetze dasselbe Shaderprogramm teilen.
  const white = new Color(1, 1, 1);
  for (let i = 0; i < 5; i++) im.setColorAt(i, white);
  im.name = 'frachter'; im.userData.solid = true; im.frustumCulled = false;
  const m = new Matrix4(); const q = new Quaternion(); const up = new Vector3(0, 1, 0); const pos = new Vector3(); const one = new Vector3(1, 1, 1);
  const lane: readonly (readonly [number, number, number, number])[] = [[X - 60, -540, 0, 0], [X + 90, -665, Math.PI, 1.8], [X - 130, -790, 0, 3.4]];
  const set = (time: number): void => {
    for (let i = 0; i < 3; i++) {
      const [x, z, yaw, ph] = lane[i]!;
      m.compose(pos.set(x + Math.sin(time * 0.018 + ph) * 110, Math.sin(time * 0.5 + ph) * 0.3, z), q.setFromAxisAngle(up, yaw), one);
      im.setMatrixAt(i, m);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  const yawLock = Math.atan2(-dir.z, dir.x);
  const lp = P(len * 0.24, 0, 0);
  im.setMatrixAt(3, m.compose(pos.set(lp.x, 0, lp.z), q.setFromAxisAngle(up, yawLock), one));
  im.setMatrixAt(4, m.compose(pos.set(-360, 0, 1150), q.setFromAxisAngle(up, 2.2), one));
  set(0);
  root.add(im);

  // Wellenbrecher unter der Startgeraden.
  const mole = kit.batch('mole').at(null);
  mole.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.12 });
  const prof = [[-24, -3], [-15, 6.5], [-12, 6.5], [-12, 9.4], [-10.6, 9.4], [-10.6, 8.4], [10.6, 8.4], [10.6, 9.4], [12, 9.4], [12, 6.5], [15, 6.5], [24, -3]] as const;
  mole.sheet(Array.from({ length: 56 }, (_, i) => prof.map(([x, y]) => v3(x, y, -250 + i * 19))), true, (i, k) => (k > 3 && k < 7 ? 0.5 + 0.3 * Math.cos(i * 1.6) : 0.1));
  mole.lathe(0, 795, [[30, -3], [22, 9], [0, 9]], 28); mole.lathe(0, -250, [[28, -3], [20, 8.6], [0, 8.6]], 24);
  // Wellenbrecherblöcke
  const rock = new Batch();
  rock.style({ color: 0x8b8578, kind: Kind.Concrete }).lathe(0, 0, [[0.4, -2.4], [3.1, -1.2], [2.5, 1.6], [0.3, 2.6]], 5);
  const rocks = new InstancedMesh(rock.geometry(), material, 720);
  rocks.name = 'bloecke';
  const e = new Vector3();
  for (let i = 0; i < 720; i++) {
    const side = i % 2 ? 1 : -1; const r = rnd();
    pos.set(side * (17 + r * 11), 5.6 - r * 8.2, -250 + rnd() * 1050);
    q.setFromAxisAngle(e.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), rnd() * 6);
    const k = 0.7 + rnd() * 0.75;
    rocks.setColorAt(i, white);
    rocks.setMatrixAt(i, m.compose(pos, q, one.clone().multiplyScalar(k)));
  }
  rocks.userData.solid = true;
  rocks.computeBoundingSphere();
  root.add(rocks);

  // Baken beidseits, gebändert.
  for (let i = 0; i < 9; i++) {
    const z = -190 + i * 125; const side = i % 2 ? 1 : -1; const x = side * 41;
    corridor.attempt(mole, () => {
      mole.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.2 }).lathe(x, z, [[7, -2], [5.6, 5], [0, 5.5]], 12);
      for (let k = 0; k < 5; k++) { const y = 5 + k * 9; const r = 2.6 - k * 0.32; mole.style({ color: k % 2 ? C.white : C.terra, glow: 0.12 }).lathe(x, z, [[r, y], [r - 0.32, y + 9]], 10); }
      mole.style({ color: C.steel }).lathe(x, z, [[1, 50], [3, 50.6], [3, 51.4], [1.6, 51.4]], 10);
      mole.style({ color: C.warm, kind: Kind.Lamp, glow: 0.8 }).lathe(x, z, [[1.5, 51.4], [1.5, 54.4]], 8);
      mole.style({ color: C.terra }).lathe(x, z, [[2.2, 54.4], [0, 57]], 10);
    });
    lights.over(x, 53, z, C.warm, 15, 1.1);
  }
  // Kähne mit Salzkegeln und Laternen.
  const barge = (x: number, z: number, yaw: number, kind: number): void => {
    corridor.attempt(mole, () => {
      mole.place(x, 0, z, yaw);
      mole.style({ color: kind % 2 ? 0x355d5c : 0x6f3a2c, glow: 0.12 }).lathe(0, 0, [[0.92, -1.5], [1, 3.6], [0.96, 3.6], [0.96, 2.8], [0, 2.8]], 16, { sx: 27, sz: 7.5, n: 5 });
      if (kind % 3 === 0) for (const a of [-13, -1, 11]) mole.style({ color: C.white, glow: 0.2 }).lathe(a, 0, [[5.6, 2.8], [1, 7.4], [0, 7.7]], 10);
      else if (kind % 3 === 1) mole.style({ color: 0xffffff, kind: Kind.Containers }).box(-3, 5.5, 0, 12.4, 2.7, 5.2, 12.4, 2.7, 2.6);
      else mole.style({ color: C.warm, kind: Kind.Glass, glow: 0.4 }).lathe(-3, 0, [[1, 2.8], [0.9, 7], [0.5, 9], [0, 9.4]], 14, { sx: 15, sz: 5.4, n: 3, cols: 16 });
      mole.style({ color: C.salt, kind: Kind.Windows, par: 0.8 }).box(20, 6, 0, 3, 3.2, 3);
      mole.style({ color: C.steel }).beam(20, 9, 0, 20, 17, 0, 0.4);
    });
    mole.at(null);
    lights.over(x + Math.cos(yaw) * 20, 17.5, z - Math.sin(yaw) * 20, C.warm, 6, 0.9);
  };
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    barge(side * (62 + rnd() * 26), -230 + i * 62 + rnd() * 20, Math.PI / 2 + (rnd() - 0.5) * 0.25, i);
  }
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU; const r = 200 + rnd() * 900;
    const x = 0 + Math.cos(a) * r * 0.9; const z = 1500 + Math.sin(a) * r * 0.5;
    if (corridor.freeCylinder(x, z, 30, 0, 12)) barge(x, z, rnd() * 6, i);
  }
  // Leuchtturm draußen vor der Mole, im Abendrot.
  mole.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.15 }).lathe(-330, 1640, [[70, -3], [54, 6], [0, 9]], 24);
  mole.style({ color: C.salt, kind: Kind.Windows, par: 0.2 }).lathe(-330, 1640, [[15, 6], [9, 40], [7, 92]], 18);
  mole.style({ color: C.terra }).lathe(-330, 1640, [[7, 92], [12, 95], [12, 98], [6, 98]], 18);
  mole.style({ color: C.warm, kind: Kind.Lamp, glow: 0.6 }).lathe(-330, 1640, [[5, 98], [5, 107]], 14);
  mole.style({ color: C.terra }).lathe(-330, 1640, [[7.5, 107], [4, 113], [0, 118]], 14);
  lights.over(-330, 102, 1640, C.warm, 34, 1.4);

  return { update: set };
}

/** Überlaufrinne: Betonwiege um die Halbröhre, Durchlassbögen, Wehre. */
export function buildSpillway(kit: Kit): void {
  const { track, corridor, lights, S } = kit;
  const b = kit.batch('rinne').at(null);
  const s0 = S(57.9); const s1 = S(65.15);
  // Wiege unter der Bahn.
  const rows: Vector3[][] = [];
  for (let s = s0; s <= s1; s += 12) {
    const f = frame(track, s);
    const w = f.width / 2 + 1.5;
    const row: Vector3[] = [];
    for (let i = 0; i <= 10; i++) row.push(track.surface(f, -w + (2 * w * i) / 10, i === 0 || i === 10 ? -4.6 : -5).pos);
    rows.push(row);
  }
  b.support = true;
  b.style({ color: C.concrete, kind: Kind.Concrete }).sheet(rows, true, (i, k) => (k < 2 || k > 8 ? 0.25 : 0.05) + 0.1 * Math.cos(i * 1.05));
  b.support = false;

  const arch = (s: number, depth: number, color: number, lamp: number, fins: boolean): void => {
    const f = frame(track, s);
    if (f.curl < 1.15) return;
    corridor.attempt(b, () => {
      const cy = 17.5; const R0 = 31; const R1 = 36.5; const N = 24;
      const a0 = -0.42; const a1 = Math.PI + 0.42;
      const p = (r: number, i: number, l: number): Vector3 => { const a = a0 + ((a1 - a0) * i) / N; return local(f, Math.cos(a) * r, cy + Math.sin(a) * r, l); };
      b.style({ color, kind: Kind.Concrete, glow: 0.1 });
      b.sheet(Array.from({ length: N + 1 }, (_, i) => [p(R0, i, -depth), p(R1, i, -depth), p(R1, i, depth), p(R0, i, depth), p(R0, i, -depth)]), true, (i, k) => (k >= 3 || k === 0 ? 0.42 - 0.3 * Math.abs(i / N - 0.5) : 0.06));
      b.style({ color: lamp, kind: Kind.Lamp, glow: 0.34 });
      b.sheet(Array.from({ length: N - 3 }, (_, i) => [p(R0 - 0.3, i + 2, -0.35), p(R0 - 0.3, i + 2, 0.35)]));
      const o = flatSide(f);
      for (const side of [-1, 1]) {
        const foot = local(f, side * 33, 5);
        b.style({ color, kind: Kind.Concrete, glow: 0.12 }).beam(foot.x, foot.y + 2, foot.z, foot.x + o.x * side * 5, -3, foot.z + o.z * side * 5, depth * 1.7, 8);
        if (fins) b.beamV(local(f, side * 27, 45, 0), local(f, side * 41, 20, 0), 2.4, 4);
        const g = local(f, side * 29.6, 12); lights.add(g.x, g.y, g.z, lamp, 8, 0.8);
        lights.streak(foot.x + o.x * side * 8, foot.z + o.z * side * 8, 14, lamp, 6, 0.6);
      }
    });
  };
  const galleryA = S(60.4); const galleryB = S(61.7);
  let k = 0;
  for (let s = S(58.05); s < S(64.95); s += 74, k++) if (s < galleryA - 40 || s > galleryB + 40) arch(s, 4.5, k % 2 ? 0xb9836a : C.concrete, k % 2 ? C.teal : C.amber, true);
  for (let s = galleryA; s <= galleryB; s += 25) arch(s, 3.4, C.concrete, C.amber, false);

  // Lange Wehrmauer außen, Wasser stürzt neben der Bahn herab; innen flache Stufen.
  const weir = (t0: number, t1: number, side: number, dist: number, h: number, power: number): void => {
    const line: Vector3[] = []; const drop: Vector3[] = []; const wall: Vector3[][] = [];
    let i = 0;
    for (let s = S(t0); s <= S(t1); s += 14, i++) {
      const f = frame(track, s); const o = flatSide(f).multiplyScalar(side);
      const at = (d: number, y: number): Vector3 => v3(f.pos.x + o.x * d, y, f.pos.z + o.z * d);
      wall.push([at(dist, -3), at(dist + 5, h * 0.55), at(dist + 7, h), at(dist + 8, h + 1), at(dist + 20, h + 1), at(dist + 22, h - 4), at(dist + 24, -3)]);
      line.push(at(dist + 7, h + 1.6)); drop.push(at(dist - 5, 0.2));
      if (i % 5 === 2) {
        const p = at(dist + 11, h);
        b.style({ color: C.concreteDark, kind: Kind.Concrete, glow: 0.2 });
        corridor.attempt(b, () => {
          b.beam(at(dist + 1, 0).x, h * 0.4, at(dist + 1, 0).z, at(dist + 9, 0).x, h + 7, at(dist + 9, 0).z, 4, 5);
          b.style({ color: C.steel }).beam(p.x, h, p.z, p.x, h + 13, p.z, 0.7);
          lights.over(p.x, h + 13.5, p.z, C.warm, 8, 1);
        });
      }
    }
    b.style({ color: C.concrete, kind: Kind.Concrete });
    if (corridor.attempt(b, () => b.sheet(wall, side > 0, (_, kk) => (kk < 3 ? 0.22 : 0.12)))) kit.falls.curtain(line, drop, power);
  };
  weir(58.3, 60.2, 1, 48, 26, 0.95);
  weir(60.6, 64.6, 1, 50, 30, 0.95);
  weir(59, 60.6, -1, 46, 12, 0.7);
  weir(63, 65, -1, 46, 14, 0.7);
}

/** Niedrige Dämme zwischen den Inseln und gefesselte Glasballons. */
export function buildLinks(kit: Kit): void {
  const { corridor, lights } = kit;
  const b = kit.batch('daemme').at(null);
  const link = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(len / 44);
    corridor.attempt(b, () => {
      b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.4 }).beam(x0, 8, z0, x1, 8, z1, 11, 1.8);
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n; const z = z0 + ((z1 - z0) * i) / n;
        b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.15 }).lathe(x, z, [[4.4, -2], [2.6, 3], [5, 7.4]], 8);
        lights.over(x, 13, z, C.warm, 5, 0.75);
      }
    });
  };
  link(620, 330, 930, 260); link(740, 860, 880, 830); link(620, 480, 520, 340); link(1390, 110, 1500, -40); link(1200, -60, 1080, -230);
  link(780, -470, 660, -470); link(1180, 640, 1160, 500); link(1060, -720, 1140, -840); link(890, -1060, 1000, -1080); link(440, -700, 560, -850);
  link(330, -1170, 430, -1130); link(1510, -1130, 1590, -1160); link(1440, 260, 1480, 270); link(400, -240, 420, -130); link(1330, -330, 1240, -400);

  const rnd = makeRandom(5);
  const spots = [[260, 420], [250, -150], [830, 480], [880, 1000], [1430, 620], [1350, -650], [1980, 60], [820, -760], [380, -900], [-300, 380], [-330, -350], [1960, -950], [980, -1400], [420, -1420], [2480, -30], [1250, 980]] as const;
  for (const [x, z] of spots) {
    const y = 95 + rnd() * 90; const r = 9 + rnd() * 6;
    if (!corridor.freeCylinder(x, z, r + 2, 0, y + r * 2, 8)) continue;
    b.style({ color: C.steel }).beam(x, 0, z, x, y - r, z, 0.35);
    b.style({ color: C.warm, kind: Kind.Glass, glow: 0.5 });
    b.lathe(x, z, Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * Math.PI; return [Math.max(0, Math.cos(a) * r), y + Math.sin(a) * r * 1.15] as const; }), 14, { cols: 10 });
    b.style({ color: C.terra }).lathe(x, z, [[r * 0.4, y - r * 1.3], [r * 1.02, y - r * 0.1], [r * 1.02, y + r * 0.1]], 14);
    lights.over(x, y, z, C.warm, r * 2.2, 0.55);
  }
}
