import { describe, expect, it } from 'vitest';
import { Autopilot, type AutopilotOptions } from '../src/sim/autopilot';
import { DIAPASON } from '../src/sim/params';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput, type SimEvent } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/track/layout';
import { Track } from '../src/track/track';

const track = new Track(saltglassBarrage);

function drive(sim: ShipSim, input: Partial<ShipInput>, seconds: number): SimEvent[] {
  const full = { ...NEUTRAL_INPUT, ...input };
  for (let t = 0; t < seconds; t += FIXED_DT) sim.step(full);
  return sim.events;
}

function runLaps(laps: number, options: AutopilotOptions = {}, maxSeconds = 200) {
  const sim = new ShipSim(track);
  const pilot = new Autopilot(sim, options);
  const input = { ...NEUTRAL_INPUT };
  const log = { laps: [] as number[], walls: 0, landings: [] as number[], jumps: 0, top: 0, maxU: 0, lost: '', t: 0, minUp: 1 };
  while (log.laps.length < laps && log.t < maxSeconds && !sim.lost) {
    sim.step(pilot.read(input));
    log.t += FIXED_DT;
    log.top = Math.max(log.top, sim.speed);
    log.maxU = Math.max(log.maxU, Math.abs(sim.local.u));
    log.minUp = Math.min(log.minUp, sim.normal.y);
    for (const e of sim.events) {
      if (e.type === 'lap') log.laps.push(e.time);
      if (e.type === 'wall') log.walls++;
      if (e.type === 'takeoff') log.jumps++;
      if (e.type === 'land') log.landings.push(e.impact);
      if (e.type === 'lost') log.lost = `${e.reason} bei s=${sim.local.s.toFixed(0)}`;
    }
    sim.events.length = 0;
  }
  return { sim, ...log };
}

describe('Antrieb', () => {
  it('steht ohne Eingabe still am Startpunkt', () => {
    const sim = new ShipSim(track);
    const start = sim.pos.clone();
    drive(sim, {}, 3);
    expect(sim.pos.distanceTo(start)).toBeLessThan(0.5);
  });

  it('läuft vom Start weg mit bloßem Vollgas geradeaus', () => {
    const sim = new ShipSim(track);
    drive(sim, { throttle: 1 }, 5);
    expect(Math.abs(sim.local.u)).toBeLessThan(2);
  });

  it('erreicht 90 % der Höchstgeschwindigkeit in 4 bis 8 Sekunden und bleibt darunter', () => {
    const sim = new ShipSim(track);
    let t = 0;
    while (sim.speed < DIAPASON.maxSpeed * 0.9 && t < 20) { sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); t += FIXED_DT; }
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(8);
    expect(sim.speed).toBeLessThanOrEqual(DIAPASON.maxSpeed);
  });

  it('Boost kostet Energie, hebt das Limit und klingt langsam aus', () => {
    const { sim } = runLaps(0);
    drive(sim, { throttle: 1 }, 6);
    sim.events.length = 0;
    const before = sim.speed;
    sim.energy = 60;
    sim.step({ ...NEUTRAL_INPUT, throttle: 1, boost: true });
    expect(sim.energy).toBeCloseTo(60 - DIAPASON.boostCost, 0);
    const pilot = new Autopilot(sim);
    const input = { ...NEUTRAL_INPUT };
    for (let t = 0; t < DIAPASON.boostTime; t += FIXED_DT) sim.step(pilot.read(input));
    const peak = sim.speed;
    expect(peak).toBeGreaterThan(before * 1.2);
    for (let t = 0; t < 1; t += FIXED_DT) sim.step(pilot.read(input));
    expect(sim.speed).toBeGreaterThan(DIAPASON.maxSpeed);
    expect(sim.speed).toBeLessThan(peak);
  });

  it('Boost zündet nur, wenn die Energie für die vollen Kosten reicht', () => {
    const sim = new ShipSim(track);
    sim.energy = DIAPASON.boostCost;
    sim.step({ ...NEUTRAL_INPUT, boost: true });
    expect(sim.boostLeft).toBe(0);
    sim.energy = DIAPASON.boostCost + 1;
    sim.step({ ...NEUTRAL_INPUT, boost: true });
    expect(sim.boostLeft).toBeGreaterThan(0);
    expect(sim.energy).toBeCloseTo(1, 5);
  });
});

describe('Lenkung', () => {
  /** Kurswinkel nach einer Sekunde bei 250 m/s auf der Startgeraden. */
  function turn(input: Partial<ShipInput>) {
    const sim = new ShipSim(track);
    const f = track.frameAt(300);
    track.surface(f, 0, 1, { pos: sim.pos, normal: sim.normal, lateral: f.right });
    sim.local.s = 300;
    sim.forward.copy(f.tangent);
    sim.vel.copy(f.tangent).multiplyScalar(250);
    const dir = f.tangent.clone();
    let heading = 0;
    for (let i = 0; i < 48; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1, ...input });
    heading = Math.atan2(sim.forward.dot(sim.local.frame.right), sim.forward.dot(dir));
    return { heading, slip: Math.abs(sim.slip), u: sim.local.u, speed: sim.speed };
  }

  it('lenkt symmetrisch und in die richtige Richtung', () => {
    const r = turn({ steer: 1 });
    const l = turn({ steer: -1 });
    expect(r.heading).toBeGreaterThan(0.1);
    expect(l.heading).toBeCloseTo(-r.heading, 2);
  });

  it('Seitenschub in Kurvenrichtung verengt, dagegen öffnet', () => {
    const base = turn({ steer: 1 }).heading;
    expect(turn({ steer: 1, leanRight: true }).heading).toBeGreaterThan(base * 1.1);
    expect(turn({ steer: 1, leanLeft: true }).heading).toBeLessThan(base * 0.9);
  });

  it('Seitenschub allein versetzt seitlich, fast ohne den Kurs zu ändern', () => {
    const r = turn({ leanRight: true });
    expect(r.u).toBeGreaterThan(2);
    expect(Math.abs(r.heading)).toBeLessThan(0.08);
  });

  it('Drift dreht stärker, rutscht und kostet Tempo', () => {
    const grip = turn({ steer: 1 });
    const drift = turn({ steer: 1, drift: true });
    expect(drift.heading).toBeGreaterThan(grip.heading * 1.2);
    expect(drift.slip).toBeGreaterThan(grip.slip * 1.5);
    expect(drift.speed).toBeLessThan(grip.speed);
    expect(turn({ steer: 1, leanLeft: true, leanRight: true }).heading).toBeCloseTo(drift.heading, 5);
  });
});

describe('Banden, Energie, Rücksetzen', () => {
  it('prallt ab, verliert Energie und Tempo, bleibt aber auf der Strecke', () => {
    const sim = new ShipSim(track);
    drive(sim, { throttle: 1 }, 3);
    sim.events.length = 0;
    const events = drive(sim, { throttle: 1, steer: 1 }, 1.2);
    expect(events.some((e) => e.type === 'wall')).toBe(true);
    expect(sim.energy).toBeLessThan(100);
    expect(Math.abs(sim.local.u)).toBeLessThanOrEqual(sim.local.frame.width / 2);
  });

  it('verliert bei leerer Energie und steht nach reset() wieder exakt am Start', () => {
    const sim = new ShipSim(track);
    const start = sim.pos.clone();
    for (let i = 0; i < 120 * 60 && !sim.lost; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1, steer: i % 240 < 120 ? 1 : -1 });
    expect(sim.lost).toBe(true);
    sim.reset();
    expect(sim.lost).toBe(false);
    expect(sim.pos.distanceTo(start)).toBeLessThan(1e-9);
    expect(sim.speed).toBe(0);
    expect(sim.energy).toBe(100);
  });
});

describe('Ganze Runden', () => {
  it('ist ohne Boost sauber fahrbar: Rolle, Sprung und Halbröhre ohne Bandenkontakt', () => {
    const r = runLaps(2);
    console.log('ohne Boost', { ...r, sim: undefined });
    expect(r.lost).toBe('');
    expect(r.laps).toHaveLength(2);
    expect(r.walls).toBe(0);
    expect(r.jumps).toBe(2);
    expect(r.minUp).toBeLessThan(-0.9);
  });

  it('ist mit Boost schneller', () => {
    const slow = runLaps(2);
    const fast = runLaps(2, { boost: true });
    console.log('mit Boost', { ...fast, sim: undefined });
    expect(fast.lost).toBe('');
    expect(fast.laps[1]!).toBeLessThan(slow.laps[1]!);
  });

  it('wer den Sprung zu langsam nimmt, fällt ins Becken', () => {
    const r = runLaps(1, { speedLimit: 110 });
    expect(r.lost).toMatch(/fall/);
  });

  it('ist deterministisch', () => {
    const a = runLaps(1);
    const b = runLaps(1);
    expect(a.laps).toEqual(b.laps);
    expect(a.sim.pos.toArray()).toEqual(b.sim.pos.toArray());
  });
});

/** Setzt den Gleiter mit Tempo an eine beliebige Stelle. */
function placed(s: number, u: number, speed: number): ShipSim {
  const sim = new ShipSim(track);
  const f = track.frameAt(s);
  const p = track.surface(f, u, DIAPASON.hoverHeight);
  sim.pos.copy(p.pos);
  sim.normal.copy(p.normal);
  sim.local.s = s;
  sim.local.u = u;
  sim.forward.copy(f.tangent);
  sim.vel.copy(f.tangent).multiplyScalar(speed);
  return sim;
}

describe('Keine Tempo-Exploits', () => {
  it('Schrägfahren mit Seitenschub und Gegenlenken ist nicht schneller als geradeaus', () => {
    const sim = placed(150, 0, DIAPASON.maxSpeed);
    let top = 0;
    for (let t = 0; t < 2.2; t += FIXED_DT) {
      const heading = sim.forward.dot(sim.local.frame.right);
      sim.step({ ...NEUTRAL_INPUT, throttle: 1, leanRight: true, steer: heading > -0.08 ? -1 : 1 });
      top = Math.max(top, sim.speed);
    }
    expect(top).toBeLessThanOrEqual(DIAPASON.maxSpeed * 1.002);
  });

  it('Boost in der Luft hält das Boost-Limit ein', () => {
    const gap = track.zones.find((z) => z.kind === 'gap')!;
    const sim = placed(gap.s0 - 20, 0, 380);
    let top = 0;
    while (!sim.lost && !(sim.grounded && sim.airTime > 0.1)) {
      sim.energy = 100;
      sim.step({ ...NEUTRAL_INPUT, throttle: 1, boost: true });
      top = Math.max(top, sim.speed);
    }
    expect(sim.airTime).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(DIAPASON.maxSpeed * DIAPASON.boostTopFactor * 1.03);
  });

  it('eine Schubplatte löst pro Überfahrt nur einmal aus, auch an der Kante', () => {
    const dash = track.zones.find((z) => z.kind === 'dash')!;
    for (const edge of [dash.u0, dash.u1]) {
      const sim = placed(dash.s0 - 12, (edge * track.frameAt(dash.s0).width) / 2, 278);
      for (let i = 0; i < 40; i++) sim.step({ ...NEUTRAL_INPUT, throttle: 1, leanLeft: i % 8 < 4, leanRight: i % 8 >= 4 });
      expect(sim.events.filter((e) => e.type === 'dash').length).toBeLessThanOrEqual(1);
      expect(sim.speed).toBeLessThanOrEqual(DIAPASON.maxSpeed * DIAPASON.dashTopFactor);
    }
  });
});

describe('Banden, Kante und Rundenzählung', () => {
  it('ein Streifen schützt nicht vor dem Schaden des nächsten Einschlags', () => {
    const half = track.frameAt(400).width / 2 - DIAPASON.halfWidth;
    const sim = placed(400, half + 0.1, 200);
    const right = track.frameAt(400).right;
    sim.vel.addScaledVector(right, 5);
    sim.step(NEUTRAL_INPUT);
    expect(sim.energy).toBe(100);
    sim.vel.addScaledVector(right, 90);
    for (let i = 0; i < 6; i++) sim.step(NEUTRAL_INPUT);
    expect(sim.energy).toBeLessThan(95);
  });

  it('wer die Landekante zu tief erreicht, wird nicht auf die Fahrbahn gehoben', () => {
    const gap = track.zones.find((z) => z.kind === 'gap')!;
    for (const [below, lands] of [[2, false], [-3, true]] as const) {
      const sim = placed(gap.s1 - 8, 0, 200);
      sim.step(NEUTRAL_INPUT); // über der Lücke, hebt regulär ab
      expect(sim.grounded).toBe(false);
      sim.pos.addScaledVector(sim.normal, -DIAPASON.hoverHeight - below);
      for (let i = 0; i < 60 && !sim.lost && !sim.grounded; i++) sim.step(NEUTRAL_INPUT);
      expect(sim.grounded).toBe(lands);
    }
  });

  it('Zurücksetzen über die Linie ergibt keine Runde', () => {
    const sim = new ShipSim(track);
    drive(sim, { throttle: 1 }, 2.5);
    sim.forward.negate();
    sim.vel.negate();
    drive(sim, { throttle: 1 }, 3);
    sim.forward.negate();
    sim.vel.negate();
    drive(sim, { throttle: 1 }, 4);
    expect(sim.events.some((e) => e.type === 'lap')).toBe(false);
    expect(sim.lap).toBe(1);
  });
});
