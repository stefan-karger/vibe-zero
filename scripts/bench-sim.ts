// Kosten der Spiellogik für viele Gleiter: node scripts/bench-sim.ts [anzahl]
import './ts-resolve.mjs';
const { Track } = await import('../src/track/track.ts');
const { saltglassBarrage } = await import('../src/worlds/saltglass/layout.ts');
const { HANDLING } = await import('../src/vehicles/limelight/handling.ts');
const { ShipSim, NEUTRAL_INPUT, FIXED_DT } = await import('../src/sim/ship-sim.ts');
const { createCourse, Driver } = await import('../src/sim/driver.ts');

const count = Number(process.argv[2] ?? 20);
const track = new Track(saltglassBarrage);
const course = createCourse(track, HANDLING);
const ships = Array.from({ length: count }, () => {
  const sim = new ShipSim(track, HANDLING);
  return { sim, pilot: new Driver(sim, course, { boost: true }), input: { ...NEUTRAL_INPUT } };
});
const tick = () => { for (const s of ships) { s.sim.step(s.pilot.read(s.input)); s.sim.events.length = 0; } };
for (let i = 0; i < 1200; i++) tick(); // warmlaufen
const heap = () => process.memoryUsage().heapUsed;
const runs: number[] = [];
let grown = 0;
for (let r = 0; r < 12; r++) {
  const h0 = heap();
  const t0 = performance.now();
  for (let i = 0; i < 240; i++) tick();
  runs.push(performance.now() - t0);
  grown += Math.max(0, heap() - h0);
}
runs.sort((a, b) => a - b);
const perTick = runs[runs.length >> 1]! / 240;
console.log(`${count} Gleiter: ${(perTick * 1000).toFixed(0)} µs pro Tick, ${(perTick * 1000 / count).toFixed(2)} µs pro Gleiter, ${(perTick / FIXED_DT / 60).toFixed(2)} ms pro Bild bei 60 fps, Müll ${(grown / 12 / 240 / count).toFixed(0)} Byte pro Schritt`);
