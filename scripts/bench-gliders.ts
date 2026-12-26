// Vergleicht die Gleiter: Derselbe geübte Fahrer dreht mit jedem fünf Runden auf jeder Strecke. node scripts/bench-gliders.ts
import './ts-resolve.mjs';
const { trackOf, ALL_WORLDS } = await import('../src/worlds/index.ts');
const { ShipSim, NEUTRAL_INPUT, FIXED_DT } = await import('../src/sim/ship-sim.ts');
const { createCourse, Driver } = await import('../src/sim/driver.ts');

const names = ['limelight', 'parallax', 'undertow', 'longshot']; const LAPS = 5;
for (const world of ALL_WORLDS) {
  const track = trackOf(world); let base = 0;
  for (const name of names) {
    const { HANDLING } = await import(`../src/vehicles/${name}/handling.ts`);
    const course = createCourse(track, HANDLING); const row: string[] = [];
    for (const boost of [true, false]) {
      const sim = new ShipSim(track, HANDLING); const pilot = new Driver(sim, course, { boost }); const input = { ...NEUTRAL_INPUT };
      const laps: number[] = []; let walls = 0; let least = 100; let top = 0;
      for (let t = 0; t < LAPS * 90 && laps.length < LAPS && !sim.lost; t += FIXED_DT) {
        sim.step(pilot.read(input)); least = Math.min(least, sim.energy); top = Math.max(top, sim.speed);
        for (const e of sim.events) { if (e.type === 'lap') laps.push(e.time); if (e.type === 'wall') walls++; }
        sim.events.length = 0;
      }
      const mean = laps.slice(1).reduce((a, b) => a + b, 0) / Math.max(1, laps.length - 1);
      if (boost && name === 'limelight') base = mean;
      row.push(`${boost ? 'Boost' : 'ohne '} ${laps[0]?.toFixed(2) ?? '-'} / ${mean.toFixed(2)} s${boost ? ` (${((mean / base - 1) * 100).toFixed(1)} %)` : ''}, Banden ${walls}, Energie min ${least.toFixed(0)}, Spitze ${(top * 3.6).toFixed(0)}${sim.lost ? ', ABGESTÜRZT' : ''}`);
    }
    console.log(world.id.padEnd(10), name.padEnd(10), row.join(' | '));
  }
}
