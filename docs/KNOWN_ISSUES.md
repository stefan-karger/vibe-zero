# Known issues

Weak spots and ideas that are deliberately left open. "Visible" means you notice it while driving. The criteria are in [GOALS.md](GOALS.md).

## Glider

| Item | Visible | What it would take | Why not now |
| --- | --- | --- | --- |
| Engine flames look stiff in normal flight | slightly | Let length and edge flicker a little without losing the calm cone shape | Small, will be done along the way |
| The lane line merges with the engine flame in corners | clearly | Darken the line close to the glider or tint the flame a stronger blue | Needs a change in the road shader |
| Hull as one single mesh | slightly | Real transitions instead of bodies stuck into each other | Affects paint, textures and fill ratio, uncertain result |
| More rivets, fine mechanics, wear | no | More parts, finer textures | About one pixel in a race, makes the glider look busy |
| Dark canopy glass | no | Tint the glass heavily | Hides the cockpit displays |
| Rear wing instead of the two fins | clearly | One wide blade between the engine pods, as on touring cars | Three designs were built and compared, the fins stay |

## City and track

| Item | Visible | What it would take | Why not now |
| --- | --- | --- | --- |
| No warning arrows before two blind crests | slightly | Arrow boards like in the other corners | Comes with the next round of signs |
| The right side at the end of the alley is bare | slightly | One or two tall buildings in the middle distance, nothing close to the track | An earlier version looked cluttered there |
| Lap time in front of very bright signs | slightly | Stronger dark outline around the digits | Only happens in one place |
| Haze and traffic in the canyons | open | Warm haze from below, traffic on several deep levels | Costs frames per second |
| More boost pads on the road | clearly | More `dash` zones in `src/worlds/saltglass/layout.ts` | There are already eight. More would change lap times and handling. |
| Arrows in the walls in the distance | slightly | Fewer but wider arrows far away (`line()` in `track-mesh.ts`) | May flicker. The fade-out is intentional. |
| Edge contrast in the half-pipe and the arcology | slightly | Dark strip at the rail, brighter edge | The 3:1 goal is met. More cyan would drown the other colours. |
| Buildings that seem to overlap | slightly | Move the final tower and the monorail | Just perspective, nothing intersects |

## Choosing a track

| Item | Visible | What it would take | Why not now |
| --- | --- | --- | --- |
| Rivals look tiny on Saltglass Barrage and Nightpour Foundry, and for about a second at a time there is none in sight | slightly | A camera spot closer to the road | From there you no longer see the city or the furnace |

## Performance

| Item | Visible | Finding | Why not now |
| --- | --- | --- | --- |
| Hang of about 750 ms shortly after the start, only without vsync | no | 3 of 4 starts. With vsync at most 20.6 ms per frame in 6 starts | Chrome probably queues frames, invisible in normal use |
| Uneven frame cost | no | p99 around 25 ms without vsync, 13.6 to 14.1 ms with it | Without vsync you mostly measure how Chrome queues frames |

## Phone

| Item | Visible | What it would take | Why not now |
| --- | --- | --- | --- |
| Not measured on a real device yet | open | Try an iPhone and a basic Android phone, above all for heat and frame rate after ten minutes | Checked on an emulated phone with a throttled processor, but with the graphics chip of a laptop. `?info` shows what a device can do |
| Vibration only for boost and strafe, only on Android | slightly | Also for walls and collisions | iPhones do not allow it for websites, and too much of it is annoying |
| Steering by tilting | no | Read the motion sensor | Needs a permission on iPhones, and therefore a menu |

## Good to know

- **Rivals:** they drive simplified versions of the four gliders without brake lights, and their detail levels switch abruptly. You hardly notice while driving.
- **Baked textures:** they fit exactly one hull shape. After any change to the shape, `tools/blender/bake-ship.mjs` has to run for the Limelight, `tools/blender/gliders/build.mjs --bake` for the others.
- **Facades:** they look blotchy up close (about 9 cm per pixel). Details appear from about 400 m (`FINE_RANGE` in `kit.ts`).
- **Ledges and balcony rings:** the clearance test ignores them, so a ledge can run through a sign.
