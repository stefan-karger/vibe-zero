import type { Plan, Spot } from './plan.ts';
import '../ts-resolve.mjs';
const { Track } = await import('../../src/track/track.ts');
const { saltglassBarrage } = await import('../../src/worlds/saltglass/layout.ts');
const { buildCity } = await import('../../src/worlds/saltglass/city/build.ts');

const track = new Track(saltglassBarrage);

/** Stadtplan: jedes Haus als kleiner Körper, dazu die tiefen und die hohen Straßen. */
export const saltglass: Plan = {
  track,
  file: 'docs/city-map.webp',
  about: 'circuit through the megacity of Saltglass',
  span: 4050,
  at: [845, -550],
  lean: 0,
  sections: [
    [2.2, 1, 'Boulevard', 'Long straight with a recharge strip'],
    [15.2, 1, 'Alley', 'The track runs sideways along a wall'],
    [21.6, 1, 'Barrel roll', 'One full turn through rings of light'],
    [27.0, 1, 'Jump', 'Gap above a deep plaza, 750 km/h or more'],
    [41.0, -1, 'Arcology', 'Full circle around the biggest building'],
    [53.0, -1, 'Descent', 'Downhill between high-rises'],
    [61.5, -1, 'Half-pipe', 'Curved road under coloured arches'],
    [68.6, -1, 'Sign wall', 'Last corner before the finish'],
  ],
  key: [['#7fefff', 'Track'], ['#a4f04a', 'Recharge strip'], ['#ffd866', 'Boost pad'], ['#ff4fc3', 'Gap'], ['#c9924a', 'Elevated road'], ['#1f3350', 'Street level']],
  backdrop({ X: x, Y, poly, mix, line, MAP, H }) {
    const X = (east: number): number => x(east, 0);
    const parts: string[] = [];
    const city = buildCity(track);

    // Tiefe Straßen: das Raster zwischen den Blöcken
    for (const r of city.roads) if (r.kind === 'tief') parts.push(`<path d="${line(r.secs.map((q) => ({ ...q.p, y: 0, x: q.p.x, z: q.p.z })))}" fill="none" stroke="#1f3350" stroke-width="5"/>`);

    // Häuser von hinten nach vorn, jedes als Körper mit zwei sichtbaren Wänden und Dach
    const rounds = new Set(city.houses.filter((h) => h.type === 'Rundbau').map((h) => `${Math.round(h.x)},${Math.round(h.z)}`));
    const near = new Map<number, number>();
    const towers = city.solids.list.filter((s) => s.kind === 'turm').map((s) => {
      if (!near.has(s.owner)) near.set(s.owner, city.nearest(s.x, s.z).d);
      return { s, d: near.get(s.owner)! };
    }).sort((a, b) => a.s.z - b.s.z || a.s.y1 - b.s.y1);
    const owners = new Map<number, number>();
    for (const { s } of towers) owners.set(s.owner, Math.max(owners.get(s.owner) ?? -Infinity, s.z + s.hz));
    towers.sort((a, b) => owners.get(a.s.owner)! - owners.get(b.s.owner)! || a.s.owner - b.s.owner || a.s.y0 - b.s.y0);
    let count = 0;
    for (const { s, d } of towers) {
      if (X(s.x) < -60 || X(s.x) > MAP + 60 || Y(s.z, 0) < -80 || Y(s.z, 0) > H + 160) continue;
      count++;
      const n = rounds.has(`${Math.round(s.x)},${Math.round(s.z)}`) ? 14 : 4;
      const ring = Array.from({ length: n }, (_, i): Spot => {
        const a = (i / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0);
        const u = n === 4 ? Math.sign(Math.cos(a)) * s.hx : Math.cos(a) * s.hx; const v = n === 4 ? Math.sign(Math.sin(a)) * s.hz : Math.sin(a) * s.hz;
        return [s.x + u * s.rx - v * s.rz, s.z + u * s.rz + v * s.rx];
      });
      const y0 = Math.max(0, s.y0); if (s.y1 <= y0) continue;
      const fade = 1 - Math.min(1, Math.max(0, d - 120) / 900) * 0.62; // was weit weg von der Strecke steht, tritt zurück
      const tall = Math.min(1, s.y1 / 420);
      const at = ([x, z]: Spot, y: number): Spot => [X(x), Y(z, y)];
      for (let i = 0; i < n; i++) {
        const a = ring[i]!; const b = ring[(i + 1) % n]!;
        const nx = b[1] - a[1]; const nz = -(b[0] - a[0]); if (nz <= 0) continue; // nur Wände, die nach vorn zeigen
        const side = 0.5 + 0.5 * (nx / Math.hypot(nx, nz));
        parts.push(`<path d="${poly([at(a, y0), at(b, y0), at(b, s.y1), at(a, s.y1)])}" fill="${mix([13, 20, 38], [58, 74, 118], fade * (0.25 + 0.6 * side))}"/>`);
      }
      parts.push(`<path d="${poly(ring.map((p) => at(p, s.y1)))}" fill="${mix([19, 29, 52], roof(tall), fade)}" stroke="${mix([22, 34, 60], [126, 152, 206], fade * 0.55)}" stroke-width=".5"/>`);
    }

    // Hochstraßen
    for (const r of city.roads) {
      if (r.kind === 'tief') continue;
      const d = line([...r.secs.map((q) => q.p), ...(r.closed ? [r.secs[0]!.p] : [])]);
      parts.push(`<path d="${d}" fill="none" stroke="#0b1222" stroke-width="8"/><path d="${d}" fill="none" stroke="#c9924a" stroke-width="3.2"/>`);
    }
    console.log(`${owners.size} Bauten, ${count} Körper im Bild`);
    return parts.join('');
  },
};

/** Farbe der Dächer, je höher, desto heller. */
function roof(t: number): number[] { return [78 + 92 * t, 102 + 62 * t, 158 + 62 * t]; }
