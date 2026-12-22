import { Vector3 } from 'three';
import { Kind, makeRandom, type Batch } from './batch';
import { C, flatSide, frame, frameMatrix, local, rounded, v3, type Kit } from './kit';
import type { SignId } from './materials';

/** Alles, was im Takt von 60 bis 150 m an der Strecke steht. */
export function buildTrackside(kit: Kit): void {
  const { track, corridor, lights, S } = kit;
  const rnd = makeRandom(1234);
  const chunk = (s: number): Batch => kit.batch(`strecke${Math.floor(track.wrap(s) / 1000)}`);
  const L = track.length;
  const inRange = (s: number, t0: number, t1: number): boolean => s >= S(t0) && s <= S(t1);
  const spillway = (s: number): boolean => inRange(s, 57.6, 65.4);
  const dam = (s: number): boolean => inRange(s, 10.9, 19.2);
  const rolling = (s: number): boolean => inRange(s, 19.2, 23.4);
  const open = (s: number): boolean => inRange(s, 26.1, 30.2);

  // --- Stützen bis ins Wasser -------------------------------------------------
  for (let s = 24; s < L; s += 72) {
    const f = frame(track, s);
    if (f.up.y < 0.72 || dam(s) || rolling(s) || corridor.inGap(s, 24)) continue;
    const b = chunk(s).at(null);
    b.support = true;
    const o = flatSide(f);
    const sp = spillway(s);
    const topH = sp ? -5.6 : -2.2;
    const hw = f.width * 0.34;
    const l = local(f, -hw, topH); const r = local(f, hw, topH); const c = local(f, 0, topH - 1.2);
    const x = f.pos.x; const z = f.pos.z;
    const base = x > -20 && x < 20 && z > -240 && z < 790 ? 8 : -2;
    const neck = Math.max(base + 4, Math.min(l.y, r.y) - 13);
    const ok = corridor.attempt(b, () => {
      b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.1 });
      b.beamV(l, r, 4.2, 2.6);
      b.beam(x, neck, z, l.x, l.y - 0.6, l.z, 3.6, 3);
      b.beam(x, neck, z, r.x, r.y - 0.6, r.z, 3.6, 3);
      b.aoRamp = [base, 0.55, base + 16, 1];
      b.glowRamp = [base, 0.45, base + 14, 0.03];
      const yaw = Math.atan2(o.x, o.z);
      b.place(x, 0, z, yaw);
      b.lathe(0, 0, [[4.6, base], [3.1, base + 5], [2.7, neck - 6], [4.2, neck + 1], [0, neck + 1.4]], 12, { sx: 1, sz: 1.5 });
      b.glowRamp = null; b.aoRamp = null;
      b.at(null);
    });
    b.glowRamp = null; b.aoRamp = null; b.at(null);
    if (!ok) {
      // Unter einer anderen Ebene: Ausleger zu zwei Pfeilern neben der Strecke.
      for (const side of [-1, 1]) {
        const e = c.clone().addScaledVector(o, side * 44);
        corridor.attempt(b, () => {
          b.style({ color: C.steel, glow: 0.12 }).beamV(c, e, 2.4, 3.4);
          b.style({ color: C.concrete, kind: Kind.Concrete }).beam(e.x, e.y + 3, e.z, e.x, -2, e.z, 4.5, 4.5);
        });
      }
    } else if (base < 0) {
      b.style({ color: C.teal, kind: Kind.Lamp, glow: 0.12 }).lathe(x, z, [[5.4, 3.2], [5.4, 4.0]], 12, { sx: 1.2, sz: 1.2 });
      lights.streak(x, z, 7, C.teal, 6, 0.35);
    }
    b.support = false;
  }

  // --- Peitschenmasten, wechselseitig ------------------------------------------
  const mast = (s: number, side: number): void => {
    const f = frame(track, s);
    const b = chunk(s).at(null);
    const e = f.width / 2 + 5.4;
    const curl = f.curl > 0.9;
    b.support = true;
    const ok = corridor.attempt(b, () => {
      b.style({ color: C.steelTeal, glow: 0.2 });
      const root = curl ? track.surface(f, side * (f.width / 2 - 1), -5.5).pos : local(f, side * f.width * 0.42, -1.6);
      const foot = curl ? local(f, side * 30, 6) : local(f, side * (e + 0.4), -3.4);
      b.beamV(root, foot, 1.5, 1.1);
      const y0 = curl ? 6 : -3.4; const a = curl ? 30 : e + 0.4;
      const path = [local(f, side * a, y0), local(f, side * (a + 1.6), y0 + 9), local(f, side * (a + 0.6), y0 + 18), local(f, side * (a - 3.5), y0 + 23.2), local(f, side * (a - 8), y0 + 24.6)];
      b.tube(...rounded(path, [0.75, 0.6, 0.48, 0.38, 0.3]), 6);
      b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.8 }).beamV(local(f, side * (a - 3.5), y0 + 22.8), local(f, side * (a - 8), y0 + 24.2), 0.9, 0.35);
      const p = local(f, side * (a - 6.5), y0 + 23.6);
      lights.add(p.x, p.y, p.z, C.warm, 7, 0.9);
      if (f.up.y > 0.7 && f.pos.y < 60) lights.streak(p.x, p.z, p.y, C.warm, 3.5, 0.6);
    });
    b.support = false;
    if (!ok) return;
  };
  let k = 0;
  for (let s = 40; s < L; s += 58, k++) {
    if (open(s) || rolling(s) || dam(s)) continue;
    mast(s, k % 2 ? 1 : -1);
  }

  // --- Tore quer über die Strecke ----------------------------------------------
  /** Zwei Stoßzähne, die sich über der Bahn fast berühren. */
  const ribs = (s: number, tint: number = C.salt): void => {
    const f = frame(track, s); const b = chunk(s).at(null);
    const w = f.width / 2;
    b.support = true;
    corridor.attempt(b, () => {
      for (const side of [-1, 1]) {
        b.style({ color: tint, glow: 0.1 });
        const path = ([[0.3, -3.4], [w + 5, -6.5], [w + 11, -2], [w + 13, 7], [w + 9.5, 16], [w * 0.62 + 1, 22.8], [w * 0.3, 25.6], [2.4, 26.2]] as const).map(([a, h]) => local(f, side * a, h));
        b.tube(...rounded(path, [1.6, 1.9, 2.3, 2.2, 1.8, 1.25, 0.8, 0.25]), 8);
        b.style({ color: C.amber, kind: Kind.Lamp, glow: 0.42 });
        b.tube(...rounded([local(f, side * (w + 10.4), 6), local(f, side * (w + 7.4), 15.2), local(f, side * (w * 0.62 + 0.4), 21.3), local(f, side * w * 0.3, 24.5)], [0.24, 0.24, 0.24, 0.2], 4), 4);
      }
      const p = local(f, 0, 25.6); lights.add(p.x, p.y, p.z, C.amber, 7, 0.8);
    });
    b.support = false;
  };

  /** Fachwerkbrücke mit Schild. */
  const gantry = (s: number, sign: SignId | null, legs = true): void => {
    const f = frame(track, s); const b = chunk(s).at(null);
    const w = f.width / 2 + 7.5;
    b.support = true;
    corridor.attempt(b, () => {
      b.style({ color: C.steelTeal, glow: 0.16 });
      for (const l of [-1.8, 1.8]) {
        for (const h of [19.2, 24]) b.beamV(local(f, -w, h, l), local(f, w, h, l), 0.6);
        for (const side of [-1, 1]) {
          b.beamV(local(f, side * w, legs ? -5 : -3, l), local(f, side * w, 25, l), 1.1);
          b.beamV(local(f, side * w, -4.4, l), local(f, side * f.width * 0.3, -1.6, l), 1.0);
        }
        const n = 8;
        for (let i = 0; i < n; i++) {
          const a = -w + (2 * w * i) / n; const c = -w + (2 * w * (i + 1)) / n;
          b.beamV(local(f, a, i % 2 ? 24 : 19.2, l), local(f, c, i % 2 ? 19.2 : 24, l), 0.32);
        }
      }
      b.style({ color: C.warm, kind: Kind.Lamp, glow: 0.7 });
      for (const a of [-0.62, 0, 0.62]) {
        const p = local(f, a * w, 18.7); b.beamV(local(f, a * w - 1.6, 18.8), local(f, a * w + 1.6, 18.8), 0.6, 0.3);
        lights.add(p.x, p.y, p.z, C.warm, 6, 0.7);
      }
      if (sign) {
        const half = sign === 'chevron' || sign.startsWith('glyph') ? 19 : 18;
        kit.signs.add(local(f, 0, 24.6, -2.6), f.right.clone().multiplyScalar(half), f.up.clone().multiplyScalar(half / 8 * 1.08), sign);
        b.style({ color: C.steel });
        b.beamV(local(f, -half, 24.6, -2.2), local(f, half, 24.6, -2.2), 0.5, 5.2);
      }
    });
    b.support = false;
  };

  /** Verglaster Steg zwischen zwei Türmen. */
  const skywalk = (s: number, skew: number, h: number): void => {
    const f = frame(track, s); const b = chunk(s).at(null);
    const o = flatSide(f); const t = v3(-o.z, 0, o.x);
    const dir = o.clone().addScaledVector(t, skew).normalize();
    const mid = f.pos.clone(); mid.y += h;
    const reach = 52;
    corridor.attempt(b, () => {
      const p = mid.clone().addScaledVector(dir, -reach); const q = mid.clone().addScaledVector(dir, reach);
      const m = mid.clone(); m.y += 2.6;
      b.style({ color: C.warm, kind: Kind.Glass, glow: 0.45 }).tube([p, p.clone().lerp(m, 0.5).setY(mid.y + 2), m, q.clone().lerp(m, 0.5).setY(mid.y + 2), q], 3.3, 8, 3);
      b.style({ color: C.salt, glow: 0.25 }).beam(p.x, p.y - 3.3, p.z, m.x, m.y - 3.5, m.z, 4, 0.8);
      b.beam(m.x, m.y - 3.5, m.z, q.x, q.y - 3.3, q.z, 4, 0.8);
      for (const e of [p, q]) {
        b.aoRamp = [0, 0.5, 30, 1];
        const top = mid.y + 14 + rnd() * 26;
        b.style({ color: rnd() < 0.5 ? C.salt : 0xd58a68, kind: Kind.Windows, par: 0.4 }).lathe(e.x, e.z, [[10, -2], [9, top]], 16);
        b.style({ color: C.white }).lathe(e.x, e.z, [[9, top], [11, top + 1], [11, top + 2.6], [7, top + 5], [0, top + 7]], 16);
        b.aoRamp = null;
        lights.add(e.x, top + 9, e.z, C.coral, 6, 0.9, rnd());
      }
    });
    b.aoRamp = null;
  };

  // Start und Wellenbrecher
  gantry(34, 'KEELBURN');
  for (const s of [170, 300, 430, 560, 690, 820, 950]) ribs(s);
  gantry(1062, 'chevron');
  for (const s of [1180, 1300, 1420, 1540]) ribs(s, 0xd98b68);
  gantry(1655, 'BARRAGE');
  // Mauer: örtliches System, die Beine stehen an der Wand.
  [2080, 2215, 2330, 2520, 2660, 2790, 2985, 3090, 3175, 3255].forEach((s, i) => gantry(s, i % 3 === 1 ? 'glyphB' : i % 3 === 2 ? 'chevron' : null, false));

  // Rolle: Reifen, die sich mit der Fahrbahn drehen, an je zwei Pylonen.
  for (let s = S(19.0), i = 0; s < S(23.6); s += 82, i++) {
    const f = frame(track, s); const b = chunk(s);
    const c = local(f, 0, 6);
    b.support = true;
    corridor.attempt(b, () => {
      b.at(frameMatrix(f));
      const R = 29; const N = 28;
      b.style({ color: i % 2 ? C.salt : 0xc8755a, glow: 0.12 });
      const ring = (r: number, z: number): Vector3[] => Array.from({ length: N + 1 }, (_, j) => v3(Math.cos((j / N) * Math.PI * 2) * r, 6 + Math.sin((j / N) * Math.PI * 2) * r, z));
      const rings = [ring(R, -2), ring(R + 3.4, -1.2), ring(R + 3.4, 1.2), ring(R, 2), ring(R, -2)];
      b.sheet(rings[0]!.map((_, j) => rings.map((r) => r[j]!)), true, undefined, true);
      b.style({ color: i % 2 ? C.amber : C.teal, kind: Kind.Lamp, glow: 0.3 });
      const li = [ring(R - 0.25, -0.3), ring(R - 0.25, 0.3)];
      b.sheet(li[0]!.map((_, j) => li.map((r) => r[j]!)));
      b.style({ color: C.steel, glow: 0.1 });
      for (const u of [-9, 9]) b.beam(u, -1.4, 0, u * 1.25, 6 - 27.6, 0, 1.4, 2);
      b.at(null);
      const o = flatSide(f);
      for (const side of [-1, 1]) {
        const x = c.x + o.x * side * 33; const z = c.z + o.z * side * 33;
        b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.08 });
        b.beam(x + o.x * side * 9, -2, z + o.z * side * 9, x, c.y + 8, z, 5, 4);
        b.lathe(x + o.x * side * 9, z + o.z * side * 9, [[7, -2], [6, 5], [0, 5.5]], 12);
        lights.over(x, c.y + 9, z, i % 2 ? C.amber : C.teal, 8, 0.8);
      }
    });
    b.support = false; b.at(null);
  }

  // Sprung: Leuchtpylone aus dem Wasser, neben und zwischen den Fahrrinnen der Frachter.
  [-385, -480, -603, -728, -850, -945, -1030].forEach((z, i) => {
    const b = kit.batch('hafen').at(null);
    for (const side of [-1, 1]) {
      const x = 2235 + side * 37;
      corridor.attempt(b, () => {
        const top = 92;
        b.style({ color: C.concrete, kind: Kind.Concrete, glow: 0.2 }).lathe(x, z, [[6, -2], [4.4, 6], [0, 6.5]], 12);
        b.style({ color: i % 2 ? 0xc8755a : C.salt, glow: 0.14 }).tube(...rounded([v3(x, 4, z), v3(x + side * 5, 40, z), v3(x + side * 4, 74, z), v3(x - side * 1, top, z)], [2.6, 2, 1.5, 0.5]), 8);
        b.style({ color: i % 2 ? C.amber : C.teal, kind: Kind.Lamp, glow: 0.5 }).tube(...rounded([v3(x + side * 1.4, 58, z), v3(x + side * 1.9, 74, z), v3(x - side * 1.6, top - 2, z)], [0.35, 0.35, 0.3]), 4);
        lights.over(x - side, top, z, i % 2 ? C.amber : C.teal, 8, 0.9);
      });
    }
  });

  // Anlauf, Kaikurve
  ribs(S(23.9)); gantry(S(24.6), 'SALTGLASS'); ribs(S(25.3), 0xd98b68); gantry(S(25.95), 'chevron');
  gantry(S(30.5), 'glyphB'); skywalk(S(31.1), 0.25, 27); ribs(S(31.8)); ribs(S(32.5)); ribs(S(33.2)); skywalk(S(34.1), -0.2, 30); gantry(S(35), 'BARRAGE'); skywalk(S(35.9), 0.3, 26); ribs(S(36.6), 0xd98b68); gantry(S(37.4), 'glyphA');
  // Rund um den Turm
  for (let i = 0; i < 11; i++) { const s = S(38.9 + i); if (i % 3 === 2) gantry(s, 'chevron'); else ribs(s, i % 3 ? C.salt : 0xd98b68); }
  for (let i = 0; i < 9; i++) ribs(S(39.55 + i * 1.15), C.salt);
  // Abfahrt
  [50.6, 51.2].forEach((t) => ribs(S(t))); skywalk(S(51.8), 0.3, 27); gantry(S(52.4), 'KEELBURN'); ribs(S(53), 0xd98b68); skywalk(S(53.6), -0.35, 26); ribs(S(54.2)); gantry(S(54.8), 'chevron'); ribs(S(55.4)); skywalk(S(56), 0.2, 28); ribs(S(56.6), 0xd98b68); gantry(S(57.3), 'glyphC');
  // Hafenschikane
  gantry(S(65.9), 'SALTGLASS'); ribs(S(66.5)); skywalk(S(67), 0.3, 27); ribs(S(67.5), 0xd98b68); gantry(S(68), 'chevron'); skywalk(S(68.5), -0.3, 28); ribs(S(69)); ribs(S(69.5)); gantry(S(70), 'glyphB'); ribs(S(70.5), 0xd98b68);

  // --- Leitungen mit Positionslichtern neben der Bahn, beidseits ----------------
  for (const side of [-1, 1]) {
    let path: Vector3[] = []; let b: Batch | null = null;
    const flush = (): void => {
      if (b && path.length > 1) {
        const bb = b; const p = path;
        bb.support = true;
        corridor.attempt(bb, () => { bb.at(null).style({ color: side > 0 ? C.steelTeal : 0x9c5a42, glow: 0.14 }).tube(p, 0.7, 5); });
        bb.support = false;
      }
      path = [];
    };
    for (let s = 0; s <= L; s += 16) {
      const f = frame(track, s);
      const skip = open(s) || spillway(s) || rolling(s) || dam(s);
      if (skip || path.length > 14) { const last = path[path.length - 1]; flush(); if (!skip && last) path.push(last); }
      if (skip) continue;
      if (!path.length) b = chunk(s);
      path.push(local(f, side * (f.width / 2 + 7), -4.6));
      if ((s / 16) % 2 === 0) {
        const c = local(f, side * (f.width / 2 + 7), -2.4);
        const bb = chunk(s);
        corridor.attempt(bb, () => {
          bb.at(null).style({ color: C.steel }).beamV(local(f, side * (f.width / 2 + 7), -4.6), c, 0.8);
          bb.style({ color: side > 0 ? C.teal : C.amber, kind: Kind.Lamp, glow: 0.5 }).beamV(c, local(f, side * (f.width / 2 + 7), -1.4), 0.9);
        });
        lights.add(c.x, c.y, c.z, side > 0 ? C.teal : C.amber, 3, 0.5);
      }
    }
    flush();
  }

}
