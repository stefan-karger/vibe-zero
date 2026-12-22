import { Vector3 } from 'three';
import { Kind, makeRandom, type Batch } from './batch';
import { C, flatSide, frame, local, v3, type Kit } from './kit';

const CREST = 124;

interface Station { s: number; p: Vector3; out: Vector3; off: number; roadY: number; low: number }

/** Das Sperrwerk hinter der Fahrbahn: Mauer, Toskonus, Schütze, Krone, Überfälle. */
export function buildDam(kit: Kit): void {
  const { track, corridor, lights } = kit;
  const s0 = kit.S(10.75); const s1 = kit.S(19.25);
  const n = Math.round((s1 - s0) / 10);
  const raw: Station[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const f = frame(track, s);
    const out = flatSide(f);
    let off = 0; let low = Infinity;
    for (const u of [-1, 1]) for (const h of [-4, 16]) {
      const p = local(f, u * (f.width / 2 + 4), h);
      low = Math.min(low, p.y);
      p.sub(f.pos);
      off = Math.max(off, p.dot(out));
    }
    raw.push({ s, p: f.pos.clone(), out, off: off + 1.6, roadY: f.pos.y, low });
  }
  // Erst das Maximum im Fenster, dann glätten: die Mauer bleibt ruhig und nie zu nah.
  const wide = raw.map((_, i) => Math.max(...raw.slice(Math.max(0, i - 3), i + 4).map((r) => r.off)));
  const st = raw.map((r, i) => {
    const w = wide.slice(Math.max(0, i - 3), i + 4);
    return { ...r, off: w.reduce((a, b) => a + b, 0) / w.length };
  });
  /** Punkt auf der Mauer: o = Meter nach außen von der Wandfläche. */
  const at = (k: Station, o: number, y: number): Vector3 => v3(k.p.x + k.out.x * (k.off + o), y, k.p.z + k.out.z * (k.off + o));

  const wallProfile: readonly (readonly [number, number])[] = [
    [-24, -3], [-15, 6], [-6, 15], [0, 25], [0, 44], [0, 78], [0, 108], [0, 116], [-3.5, 119], [-3.5, CREST + 1.4], [-2.6, CREST + 1.4], [-2.6, CREST],
    [22, CREST], [22, CREST + 1.4], [24, CREST + 1.4], [24, 98], [34, -3],
  ];
  const b = kit.batch('dam');
  b.at(null).style({ color: C.concrete, kind: Kind.Concrete });
  const glowK = [0.5, 0.42, 0.3, 0.12, 0.05, 0.05, 0.12, 0.4, 0.3, 0.2, 0.5, 0.42, 0.42, 0.2, 0.1, 0.05, 0];
  b.sheet(st.map((k) => wallProfile.map(([o, y]) => at(k, o, y))), false,
    (row, k) => glowK[k]! * (0.55 + 0.45 * Math.cos((row / 5) * Math.PI * 2)));

  // Strebepfeiler im Fuß, dazwischen Turbinenmündungen.
  for (let i = 3; i < n - 2; i += 5) {
    const k = st[i]!; const side = v3(-k.out.z, 0, k.out.x);
    const top = Math.min(46, k.low - 6);
    b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.1 });
    corridor.attempt(b, () => {
      const outline: readonly (readonly [number, number])[] = [[0.5, top], [-7, top - 5], [-17, 13], [-31, -3]];
      const pts = (l: number): Vector3[] => outline.map(([o, y]) => at(k, o, y).addScaledVector(side, l));
      const L = pts(-3.2); const R = pts(3.2);
      for (let e = 0; e < 3; e++) {
        b.quad(L[e]!, R[e]!, R[e + 1]!, L[e + 1]!);
        for (const P of [L, R]) b.quad(P[e]!, at(k, 0.5, P[e]!.y).addScaledVector(side, P === L ? -3.2 : 3.2), at(k, 0.5, P[e + 1]!.y).addScaledVector(side, P === L ? -3.2 : 3.2), P[e + 1]!);
      }
    });
    const lp = at(k, -9, top - 3);
    b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.6 }).box(lp.x, lp.y, lp.z, 0.9, 0.5, 0.9);
    lights.over(lp.x, lp.y, lp.z, C.warm, 7, 1);
  }
  for (let i = 5, c = 0; i < n - 4; i += 5, c++) {
    const k = st[i + 1]!; const side = v3(-k.out.z, 0, k.out.x);
    // Rundbogen mit Wasser oder Schütztafel.
    const ring = (o: number, r: number): Vector3[] => Array.from({ length: 13 }, (_, j) => {
      const a = (j / 12) * Math.PI * 2;
      return at(k, o, 13 + Math.sin(a) * r).addScaledVector(side, Math.cos(a) * r);
    });
    const A = ring(-3, 9.5); const B = ring(-19, 9.5); const D = ring(-19, 7.4); const E = ring(-8, 6.5);
    b.style({ color: C.steelTeal, kind: Kind.Concrete, glow: 0.12 }).sheet([A, B, D, E].reduce<Vector3[][]>((acc, r) => { r.forEach((p, j) => (acc[j] ??= []).push(p)); return acc; }, []), true);
    const open = c % 2 === 0;
    const mid = at(k, -8, 13);
    b.style({ color: open ? C.teal : C.steel, kind: open ? Kind.Lamp : Kind.Plain, glow: open ? 0.09 : 0.1 });
    for (let j = 0; j < 12; j++) b.quad(mid, E[j]!, E[j + 1]!, mid);
    const lp = at(k, -21, 13);
    if (open) {
      lights.over(lp.x, 12, lp.z, C.teal, 13, 0.65);
      const w = 6.2;
      const row = (o: number, y: number, x: number): [Vector3, Vector3] => [at(k, o, y).addScaledVector(side, -x), at(k, o, y).addScaledVector(side, x)];
      kit.falls.add([row(-14, 11, w), row(-22, 10.4, w), row(-28, 7.5, w * 1.05), row(-33, 0.2, w * 1.25)]);
    }
  }

  // Kragarme zwischen Straße und Mauer.
  for (let s = s0 + 20; s < s1 - 10; s += 26) {
    const f = frame(track, s); const i = Math.round(((s - s0) / (s1 - s0)) * n); const k = st[i]!;
    b.support = true;
    b.style({ color: C.steel, glow: 0.18 });
    for (const u of [-0.36, 0.36]) {
      const a = local(f, u * f.width, -1.2);
      const o = a.clone().sub(k.p).dot(k.out);
      if (k.off - o < 1) continue;
      const e = at(k, 1, a.y - Math.min(14, (k.off - o) * 0.4));
      corridor.attempt(b, () => b.beamV(a, e, 2.2, 1.6));
    }
    b.support = false;
  }

  // Krone: Laternen, Wärterhäuser, Portalkräne.
  const rnd = makeRandom(99);
  for (let i = 2; i < n - 1; i += 5) {
    const k = st[i]!;
    const p = at(k, -1.5, CREST); const h = at(k, -7, CREST + 11);
    b.style({ color: C.steel }).beamV(p, at(k, -1.5, CREST + 9), 0.7);
    b.beamV(at(k, -1.5, CREST + 9), h, 0.5);
    b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.9 }).box(h.x, h.y, h.z, 1.1, 0.4, 1.1);
    lights.add(h.x, h.y, h.z, C.warm, 9, 1);
    const c = at(k, 0.3, 112);
    b.style({ color: C.concreteDark, kind: Kind.Concrete, glow: 0.3 });
    const side = v3(-k.out.z, 0, k.out.x);
    for (const l of [-12, 12]) { const q = c.clone().addScaledVector(side, l); b.beam(q.x, 106, q.z, q.x - k.out.x * 2, 118, q.z - k.out.z * 2, 3, 2.4); }
  }
  for (let i = 9; i < n - 6; i += 22) {
    const k = st[i]!; const p = at(k, 11, CREST);
    b.place(p.x, CREST, p.z);
    b.aoRamp = [0, 0.6, 10, 1];
    b.style({ color: C.salt, kind: Kind.Windows, par: 0.6, glow: 0.15 }).lathe(0, 0, [[11, 0], [11, 13]], 18);
    b.style({ color: C.white }).lathe(0, 0, [[11, 13], [13, 14], [13, 15.5], [10, 15.5]], 18);
    b.style({ color: C.warm, kind: Kind.Glass, glow: 0.5 }).lathe(0, 0, [[10, 15.5], [9.2, 20], [6, 24.5], [0, 26.5]], 18, { cols: 12 });
    b.aoRamp = null;
    b.at(null);
    lights.add(p.x, CREST + 32, p.z, C.coral, 8, 1, 0.1 + rnd() * 0.8);
  }
  for (let i = 20; i < n - 6; i += 22) {
    const k = st[i]!; const side = v3(-k.out.z, 0, k.out.x);
    b.style({ color: C.terra, glow: 0.08 });
    const g = (o: number, l: number, y: number): Vector3 => at(k, o, y).addScaledVector(side, l);
    for (const l of [-9, 9]) {
      for (const o of [2, 19]) b.beamV(g(o, l, CREST), g(o < 5 ? 4 : 17, l * 0.8, CREST + 30), 1.6);
      b.beamV(g(-20, l * 0.8, CREST + 31), g(26, l * 0.8, CREST + 31), 1.8, 2.6);
    }
    for (const o of [-20, 4, 17, 26]) b.beamV(g(o, -7.2, CREST + 31), g(o, 7.2, CREST + 31), 1.6);
    b.style({ color: C.salt, kind: Kind.Windows, par: 0.7 });
    const c = g(8, 0, CREST + 35); b.box(c.x, c.y, c.z, 6, 3, 6);
    b.style({ color: C.steel }).beamV(g(-17, 0, CREST + 31), g(-17, 0, CREST + 8), 0.35);
    const l = g(-20, 0, CREST + 29.5); lights.add(l.x, l.y, l.z, C.teal, 9, 1);
  }

  // Überfälle: das Wasser schießt über die Straße hinweg und fällt davor in die Bucht.
  for (const t of [13.25, 14.2, 15.1, 16.05, 16.95]) {
    const i = Math.round(((kit.S(t) - s0) / (s1 - s0)) * n); const k = st[i]!;
    const side = v3(-k.out.z, 0, k.out.x);
    const reach = -(k.off + 22);
    const w = 8;
    const g = (o: number, l: number, y: number): Vector3 => at(k, o, y).addScaledVector(side, l);
    b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.3 });
    corridor.attempt(b, () => {
      for (const l of [-w - 1, w + 1]) b.beamV(g(2, l, CREST - 6), g(reach + 1, l, CREST - 8), 1.6, 6);
      b.beamV(g(2, 0, CREST - 9), g(reach + 1, 0, CREST - 11), w * 2 + 2, 1.4);
      b.style({ color: C.steel, glow: 0.2 });
      for (const l of [-w, w]) b.beamV(g(1, l, CREST + 20), g(reach + 4, l, CREST - 6), 0.7);
      for (const l of [-w, w]) b.beamV(g(2, l, CREST), g(1, l, CREST + 21), 1.4);
      b.style({ color: C.teal, kind: Kind.Lamp, glow: 0.3 }).beamV(g(reach + 0.6, -w, CREST - 11.8), g(reach + 0.6, w, CREST - 11.8), 0.6);
    });
    const e = g(reach, 0, CREST - 12); lights.over(e.x, e.y, e.z, C.teal, 14, 0.7);
    const row = (o: number, y: number, x: number): [Vector3, Vector3] => [g(o, -x, y), g(o, x, y)];
    kit.falls.add([row(2, CREST - 7, w), row(reach, CREST - 9, w), row(reach - 4, CREST - 14, w), row(reach - 8, CREST - 34, w), row(reach - 11.5, 60, w * 1.02), row(reach - 14, 25, w * 1.08), row(reach - 15.5, 0.2, w * 1.2)]);
    const f = g(reach - 15, 0, 3); lights.add(f.x, f.y, f.z, 0x9fd8d0, 26, 0.12);
  }

  // Beschriftung unter der Krone, liest sich in Fahrtrichtung.
  for (const t of [12.4, 15.6, 17.9]) {
    const i = Math.round(((kit.S(t) - s0) / (s1 - s0)) * n); const k = st[i]!;
    const along = v3(-k.out.z, 0, k.out.x);
    kit.signs.add(at(k, -0.5, 111.4), along.clone().multiplyScalar(30), v3(0, 3.6, 0), t === 15.6 ? 'SALTGLASS BARRAGE' : 'glyphA');
  }

  // Widerlager an beiden Enden.
  for (const [i, dir] of [[0, -1], [n, 1]] as const) {
    const k = st[i]!; const f = frame(track, k.s);
    const p = at(k, 26, 0).addScaledVector(v3(f.tangent.x, 0, f.tangent.z).normalize(), dir * 4);
    abutment(b, p.x, p.z);
    lights.add(p.x, 186, p.z, C.coral, 12, 1.2, 0.3);
    lights.streak(p.x, p.z, 120, C.warm, 16, 0.8);
  }
}

function abutment(b: Batch, x: number, z: number): void {
  b.place(x, 0, z);
  b.aoRamp = [0, 0.5, 40, 1];
  b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.12 }).lathe(0, 0, [[31, -3], [25, 20], [23, 96]], 28);
  b.style({ color: C.salt, kind: Kind.Windows, par: 0.5 }).lathe(0, 0, [[23, 96], [23, 134]], 28);
  b.style({ color: C.white, glow: 0.12 }).lathe(0, 0, [[23, 134], [28, 137], [28, 140], [20, 140]], 28);
  b.style({ color: C.warm, kind: Kind.Glass, glow: 0.55 }).lathe(0, 0, [[20, 140], [19, 149], [13, 159], [4, 165], [2.4, 166]], 28, { cols: 20 });
  b.style({ color: C.white }).lathe(0, 0, [[2.4, 166], [1.2, 174], [0.3, 185]], 8);
  b.aoRamp = null;
  b.at(null);
}
