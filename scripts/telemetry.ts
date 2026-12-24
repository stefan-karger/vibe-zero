// Fährt die Strecke headless ab und druckt Fahrwerte: node scripts/telemetry.ts
import './ts-resolve.mjs';
const { Track } = await import('../src/track/track.ts');
const { saltglassBarrage } = await import('../src/worlds/saltglass/layout.ts');
const { HANDLING } = await import('../src/vehicles/limelight/handling.ts');
const { ShipSim, NEUTRAL_INPUT, FIXED_DT } = await import('../src/sim/ship-sim.ts');
const { Autopilot } = await import('../src/sim/autopilot.ts');

const track = new Track(saltglassBarrage);

function run(label: string, laps: number, options: { boost?: boolean; speedLimit?: number }, verbose = false) {
  const sim = new ShipSim(track, HANDLING);
  const pilot = new Autopilot(sim, options);
  const input = { ...NEUTRAL_INPUT };
  const n = saltglassBarrage.points.length;
  const marks = Array.from({ length: n }, (_, t) => track.sAtT(t));
  const rows: Record<string, number>[] = [];
  let bucket = { v: 0, vMin: 1e9, u: 0, steer: 0, slip: 0, hMin: 9, hMax: 0, c: 0 };
  let at = 0; let out = ''; let t = 0; let air = '';
  const times: number[] = [];
  while (times.length < laps && t < 200 && !sim.lost) {
    sim.step(pilot.read(input)); t += FIXED_DT;
    for (const e of sim.events) {
      if (e.type === 'lap') times.push(e.time);
      if (e.type === 'land') air += ` ${e.airTime.toFixed(2)}s/${e.impact.toFixed(0)}m/s@${sim.local.s.toFixed(0)}`;
      if (e.type === 'wall') out += ` Bande@${sim.local.s.toFixed(0)}(${e.impact.toFixed(0)})`;
      if (e.type === 'lost') out += ` VERLOREN:${e.reason}@${sim.local.s.toFixed(0)}`;
    }
    sim.events.length = 0;
    if (verbose && times.length === laps - 1) {
      let k = 0; while (k + 1 < n && marks[k + 1]! <= sim.local.s) k++;
      if (k !== at) { if (bucket.c) rows.push({ t: at, vMax: +(bucket.v * 3.6).toFixed(0), vMin: +(bucket.vMin * 3.6).toFixed(0), maxU: +bucket.u.toFixed(1), steer: +bucket.steer.toFixed(2), slip: +bucket.slip.toFixed(0), hMin: +bucket.hMin.toFixed(2), hMax: +bucket.hMax.toFixed(2) }); at = k; bucket = { v: 0, vMin: 1e9, u: 0, steer: 0, slip: 0, hMin: 9, hMax: 0, c: 0 }; }
      bucket.c++; bucket.v = Math.max(bucket.v, sim.speed); bucket.vMin = Math.min(bucket.vMin, sim.speed);
      bucket.u = Math.max(bucket.u, Math.abs(sim.local.u)); bucket.steer = Math.max(bucket.steer, Math.abs(sim.steer));
      bucket.slip = Math.max(bucket.slip, Math.abs(sim.slip));
      if (sim.grounded) { bucket.hMin = Math.min(bucket.hMin, sim.hover); bucket.hMax = Math.max(bucket.hMax, sim.hover); }
    }
  }
  console.log(`${label}: Runden ${times.map((x) => x.toFixed(2)).join(' / ')} | Luft${air} | Energie ${sim.energy.toFixed(0)}${out}`);
  if (verbose) console.table(rows.filter((_, i) => i % 2 === 0));
}

run('Vollgas', 2, {});
run('Boost  ', 3, { boost: true }, true);
for (const kmh of [600, 700, 725, 750, 800, 900]) run(`Limit ${kmh}`, 1, { speedLimit: kmh / 3.6 });

const sim = new ShipSim(track, HANDLING);
const marks = [100, 300, 500, 700, 800, 900, 950, 990];
let t = 0; const acc: string[] = [];
while (marks.length && t < 15) { sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); t += FIXED_DT; if (sim.speed * 3.6 >= marks[0]!) acc.push(`${marks.shift()}: ${t.toFixed(2)}s`); }
console.log('Beschleunigung', acc.join('  '));
