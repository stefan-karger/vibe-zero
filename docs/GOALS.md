# Goals

How this game is measured. Every topic is worth 100 points and is judged by two independent reviews. **A topic is done when both give at least 90 points and no knockout criterion is violated.** Where possible a script does the measuring, the rest is judgement based on fixed test pictures.

The benchmark is a genre, the futuristic high-speed glider on an arcade console of the early 2000s, not a particular game. Vibe Zero is its own work: if something gets too close to a well-known original, that is a defect and not a bonus.

## A. Glider

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| A1 | One continuous hull with firmly attached engine pods | Silhouette fill ratio within its rectangle: rear ≥ 0.50 (measured without tail fins), top ≥ 0.45; no loose parts, no gap between hull and pods at the rear, no engines on struts | 15 |
| A2 | Wide and flat, looks fast standing still | Width to height 2.4 to 3.6 (measured without tail fins); length to width 1.4 to 2.1; judgement | 15 |
| A3 | Paint with character: large angular colour areas, metal on edges and engines, panel seams, race number | Colour shares as in F1; visible highlights; judgement | 15 |
| A4 | A rear view with punch | Two large round main engines, strictly symmetrical; small extra nozzles only in mirrored pairs; judged at throttle and boost | 15 |
| A5 | Readable at a glance | At a width of 96 px you can tell front, rear and roll | 10 |
| A6 | Blind test: a person without prior knowledge names the genre | Says futuristic high-speed glider, not a particular game | 10 |
| A7 | Craftsmanship | No holes, no flicker, clean edges, moving parts | 10 |
| A8 | True to the design | A straight blade at the front, no fork, central glass canopy, two strong pods, dark mechanical spine | 10 |
| Knockout | Original | Shape, colours, number and name cannot be confused with any known vehicle, nothing traced | – |

## B. World

Measured as the average over 12 fixed camera positions.

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| B1 | Blue hour and neon | Dark pixels (brightness < 0.25) 30 to 70%; bright and saturated ≥ 6%; sky visible as a gradient from slate blue to a warm horizon | 10 |
| B2 | Palette | Magenta/violet, cyan/blue and warm tones ≥ 12% each of the saturated pixels | 10 |
| B3 | You drive through the city, not past it | Open sky ≤ 45% of the upper half; buildings on both sides of the road at ≥ 9 of 12 positions. Where the road lies on its side, what stands above it counts instead of the sky side | 15 |
| B4 | Layers and movement | Elevated roads in the upper half (≥ 3%) at 2 to 5 of 12 positions, never more than two roads at once; ≥ 4 kinds of movement | 15 |
| B5 | Speed | ≥ 8 nearby objects per second at 1000 km/h; judgement | 10 |
| B6 | The track stays readable | Road edge against surroundings: contrast ≥ 3:1; corners visible ≥ 1.2 s ahead | 15 |
| B7 | Coherent impression | Judgement: glider, track, city and HUD belong together | 10 |
| B8 | True to the design | Glass walls with arrows, light strips along their base, wet asphalt, arches of light, HUD with frame, energy segments, boost display and map | 15 |
| Knockout | Original | No copied track, city or signage, no real brands | – |

## C. Performance

Test machine: Intel UHD 630, i5-9500. Canvas 1920x1080, `node scripts/perf.mjs`, no vsync limit, one full autopilot lap. Internal resolution at least 1344x756 (70%), otherwise the run does not count. The rivals are a load test: full physics, their own controls and rendering, close around the camera.

Frame cost means game code plus time on the graphics card per frame, added up. That is stricter than reality because both run at the same time. Without vsync, the mere interval between two frames is only good for the average: Chrome queues frames, and the waiting looks like stutter. The run with vsync (`--vsync`) shows whether anything really stutters. Nothing else may use the machine while measuring.

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| C1 | Solo above 100 fps | Average ≥ 100 fps in every twelfth of the track | 30 |
| C2 | Solo is even | Frame cost p99 ≤ 14 ms | 10 |
| C3 | 19 rivals never below 30 fps | No frame above 33.3 ms; with vsync no missed frame in the whole lap | 30 |
| C4 | 19 rivals run smoothly | Average ≥ 60 fps | 10 |
| C5 | Game logic for 20 gliders | ≤ 1.5 ms per frame at 60 fps | 10 |
| C6 | No garbage | No memory growth from the game loop, no garbage collection hang | 5 |
| C7 | No hang at the start | First moving frame up to second 2: no frame above 50 ms | 5 |

Partial points: linear down to half of the target, zero below that.

## D. Low energy warning

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| D1 | Catches the eye at once | From 25% energy visible in two places at the same time: in the HUD and on the glider. Someone without prior knowledge names it first or second in a still at the peak of the pulse; it stays readable at the low point | 25 |
| D2 | Unambiguous | Says what is missing. Can be told apart in four stills: full braking, hard wall hit, 20% energy, 8% energy while braking | 15 |
| D3 | Escalates | Clearly more urgent below 10% than at 25% | 10 |
| D4 | Does not get in the way | Road and next corner stay readable; soft pulse up to 2.2 Hz, no large red areas | 15 |
| D5 | Comes and goes cleanly | Ends as soon as you recharge, does not flicker at the threshold, gone after a restart | 10 |
| D6 | Belongs to the rest | Shapes and colours of the existing HUD, not a sticker | 15 |
| D7 | Performance | No extra draw call, no extra work without a warning, no measurable drop in `perf.mjs` | 10 |

## E. Explosion at zero energy

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| E1 | Recognisable at once as the glider exploding | Already in the frame at 0.08 s; the glider is gone after that | 20 |
| E2 | Power in phases | Flash, shock wave, debris and embers fade one after another, checked at 0.08, 0.35 and 0.9 s | 20 |
| E3 | Fits the neon world | Colours and style of the other effects, light falls on the road | 15 |
| E4 | Camera and sequence | Camera glides to a halt, fade-out after 1.25 s at the earliest, back at the start after 2 s at the latest, R works any time | 15 |
| E5 | Clean restart | Nothing is left behind, the glider is complete | 10 |
| E6 | Performance | Shaders loaded in advance, no missed frame with vsync when first triggered, invisible and free without an explosion | 10 |
| E7 | Only when it is over | At zero energy or after a fall (section L), never otherwise; a test triggers the explosion through real wall damage | 10 |

## F. Paint in white, black, blue and red

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| F1 | Colour distribution | Share of the painted areas, without glass, carbon, metal and engines: white 30 to 45%, black 25 to 40%, blue 18 to 30%, red 3 to 8%; no orange. Measured by `score-ship.mjs` | 20 |
| F2 | The stance of an endurance racer | Large clear areas of white against black, blue in angular fields, red only as an accent | 20 |
| F3 | Readable at speed | Stands out from road and sky at 12 points of the track; at 96 px you can tell front, rear and roll | 15 |
| F4 | Craftsmanship | Clean edges, no shimmer, clear coat, carbon and metal easy to tell apart | 15 |
| F5 | Belongs to the rest | Map marker, help and icon match the new colours; white paint does not blow out | 10 |
| F6 | Rivals look different | No rival resembles the player | 10 |
| F7 | Original in the blind test | Nobody names a known game vehicle | 10 |
| Knockout | No brands | No logos, lettering or stripe sequences of any manufacturer, the three colours never side by side as a slanted group of three, no pixel mosaic | – |

## G. Race

Frame rate is a knockout for all race topics: at most 3% less than the last version with `?rivals=19` at the same resolution, measured alternately; with vsync no frame missed because of the game; game logic for 20 gliders at most 0.25 ms per frame.

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| G1 | Fair start | Lights easy to read, 4 s at most, nobody moves before green, original design | 20 |
| G2 | The rules are right | Positions, laps, finish and times to the thousandth, retired gliders last; proven by tests without a browser | 20 |
| G3 | No tricks | Rivals drive with the same physics; a fall costs time, speed and energy, and the pause counts towards the lap time | 15 |
| G4 | HUD | Position and lap readable at once, results easy to understand, rivals on the map, nothing cluttered | 20 |
| G5 | Quick to the grid | Any key, card, track, glider, throttle; at the finish one press races again, R does it at any time | 15 |
| G6 | Clean restart | Nothing is left over from the last race, no errors (`node scripts/e2e-race.mjs`) | 10 |
| Knockout | No rubber band | No rival adapts its speed to the player or is moved, except after its own fall | – |

## H. Driving skill of the rivals

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| H1 | Fast | Flying lap of the best driver alone ≤ 39.5 s (41.3 s with the old autopilot) | 25 |
| H2 | Clean | Ten laps without a fall, at most one wall contact per lap, energy never below 8; also on an offset line and at other speeds | 20 |
| H3 | Boosts and recharges sensibly | Boost only on a clear road; recharge strips when energy is low | 20 |
| H4 | Looks natural | Smooth lines, no jitter; strafe never shorter than 0.3 s | 20 |
| H5 | Same rules | Same physics, same costs, only inputs a human has | 15 |

## I. Reacting to each other

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| I1 | No passing through | Deepest overlap of two gliders ≤ 0.3 m and shorter than 0.1 s, also while boosting, in the half-pipe, on the wall and in the air | 20 |
| I2 | Fair contacts | Same on the left and right, no sticking, no catapult, no constant damage; a hit costs 8% speed at most | 20 |
| I3 | Getting past | If someone stands or crawls in the way, at least 95% get past; faster ones overtake slower ones | 20 |
| I4 | Slipstream | Noticeable, visible, not overpowering; alone on the track the physics stay bit-identical | 15 |
| I5 | Start without a pile-up | In five runs the field gets through the first corner in good order, nobody retires there | 15 |
| I6 | Collisions are visible | Flash, sparks, a jolt to camera and glider, not intrusive | 10 |

## J. Styles and classes

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| J1 | Styles can be told apart | Times, boosts, contacts, mistakes and slipstream per style measurably different over at least ten races; not always the same winner, better drivers in front more often | 25 |
| J2 | Classes fit | Times of the best rival at least 5 s apart; a simulated beginner reaches the podium on Easy, a strong driver has to fight on Hard | 25 |
| J3 | Exciting without tricks | Positions 1 to 10 within 10 s after three laps, no rubber band | 20 |
| J4 | Recognisable | Names and colours in the results and subtly during the race, no real people or brands | 15 |
| J5 | Easy to choose | On the card before the race, by keyboard, gamepad, mouse and touch, saved automatically, explained in the README | 15 |

## K. Phone

Knockout: everything stays the same on desktop, no forced rotation, nothing is missing on the phone.

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| P1.1 | Portrait | `score-phone.mjs`: from 360×640 to 430×860 and on tablets nothing sticks out, nothing overlaps, at least 60 degrees horizontally | 35 |
| P1.2 | Landscape | The same from 640×300 to 932×400, camera cut-outs and home bar stay clear | 30 |
| P1.3 | Readable | No text below 10 pixels, position and speed at least 22 | 20 |
| P1.4 | Rotating while driving | Fits in less than 0.5 s, the race goes on | 15 |
| P2.1 | Drivable | `e2e-touch.mjs`: one lap with fingers only, no fall, under 50 s; strafe, drift, brake, boost while steering, pause and restart proven | 30 |
| P2.2 | Detection | Phones show touch controls, desktops show keys; the last input used wins | 25 |
| P2.3 | Thumb-friendly | Buttons at least 48 pixels, boost at least 72, at least 12 between them; glider and centre of the road stay clear | 20 |
| P2.4 | The browser stays out of the way | No scrolling, zooming or selecting; nothing gets stuck after a call or a tab change | 15 |
| P2.5 | Matches the look | Lines and hexagons instead of boxes, explained in one sentence | 10 |
| P3.1 | Smooth | Three times the pixel density, CPU throttled 4×, 19 rivals, portrait and landscape: median 60 fps, p95 ≤ 25 ms | 45 |
| P3.2 | No extra effort | The controls cost no layout work per frame, desktops stay just as fast | 20 |
| P3.3 | Robust | Lost graphics, tab change, address bar, missing full screen, missing HDR formats | 20 |
| P3.4 | Home screen | Icon, full screen without the browser bar, explained in the README | 15 |

## L. Crash after flying off the track

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| L1 | Hits what is really there | No glider flies through a pillar, a building, an elevated road or the front of the landing deck (`tests/city.test.ts`) | 25 |
| L2 | Every fall ends with a bang | Nobody freezes in mid-air or simply vanishes: whoever hits nothing explodes in free fall, 2.5 s after take-off at the latest | 20 |
| L3 | Easy to see | The camera backs away from the impact, the explosion is in the frame and the camera does not get stuck inside a building | 20 |
| L4 | Quick to go on | Fade-out after 1 s at the earliest, back in the race after 1.5 s, R works any time | 15 |
| L5 | Same rules for everyone | Rivals crash and explode the same way; no successful jump changes | 10 |
| L6 | Performance | No measurable drop against the last version, no missed frame at the first crash | 10 |

## M. Sound effects

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| M1 | Every event can be heard | Lights, boost, boost pad, wall, rival, landing, explosion, lap, warning: at least 7 dB above music and engine in one third of an octave | 25 |
| M2 | The right sound at the right moment | `node scripts/e2e-sound.mjs` triggers each event and listens | 20 |
| M3 | The engine tells you what you are doing | Pitch follows speed, louder with throttle and boost, different in the air, silent after an explosion | 15 |
| M4 | Nothing hurts or annoys | No clipping together with the music, no clicks, the engine stays at or below the level of the music | 15 |
| M5 | One switch | M or the speaker turns everything off and on, the browser remembers it, silence while the tab is hidden | 10 |
| M6 | Performance | Everything loads in the background, at most 3 MB per race; no measurable drop against the last version, no missed frame when a sound starts | 15 |
| Knockout | Original | Only recordings made for this game, nothing that resembles the sounds of a particular game | – |

## N. Second track: Mirage Meridian, Neo Dubai

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| N1 | A world of its own | Dunes and sky; towers only around start, finish and loop, more than half of the lap is over 700 m away from any building; no scenery from the first track, a different time of day | 20 |
| N2 | A drive of its own | A pipe you race around on the outside and a loop, both drivable at any speed. The closed pipe has no edge anywhere: down on the right means up again on the left, without a stop. A layout that cannot be mistaken for the first one (`tests/mirage.test.ts`) | 15 |
| N3 | Nothing in the way, nothing floating | No tower, pillar, ring or dune touches the path of a glider or the camera, every pillar stands under its own road and in the sand (`tests/desert.test.ts`) | 20 |
| N4 | Believable at second glance | Every tower has its own design, shadows fall where the sun puts them, no jagged edges, no repetition, every small part has a purpose | 20 |
| N5 | The first track stays untouched | Pixel comparison with the last version: no difference, apart from the second recharge strip on the other side of the road (wanted, on both tracks) | 10 |
| N6 | Performance | On average not slower than the first track, phone at 60 fps with 19 rivals, loads just as fast | 15 |
| Knockout | Original | No replica of a real building, no brands | – |

## O. Choosing a track

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| O1 | A view that makes you want to race | The camera stands in free air beside the track and looks at a landmark of it, at least 300 m of road are in clear sight, rivals drive past (`tests/worlds.test.ts`) | 25 |
| O2 | Only what matters | Name in the centre, slightly towards the top, the place smaller below it, the map from the race at the bottom right; no display from the race, nothing overlaps, readable on both worlds and in every layout | 25 |
| O3 | Works without explanation | Keyboard, gamepad, mouse and touch can switch, confirm and come back; holding the throttle to confirm does not start the race; the last track is remembered (`node scripts/e2e-choose.mjs`) | 20 |
| O4 | Quick and clean | The name changes at once, a new world stands within 2 s on a desktop, a known one within 0.5 s; the picture is identical to loading the track directly; memory does not grow | 20 |
| O5 | Costs nothing elsewhere | Cheaper to draw than the race, only one world in memory while racing, race and controls unchanged | 10 |

## Q. Four gliders

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| Q1 | Four characters | Each can be told apart by its outline alone, from behind and from far away, and by its colour on the map (`tests/vehicles.test.ts`) | 20 |
| Q2 | One workshop | The same style and level of detail: 50 to 85% of the surface is flat, crisp edges, 6000 to 8500 triangles for the player, no loose paint, numbers readable and symmetric exhausts | 20 |
| Q3 | Fair, but different | A practised driver laps every track within 2% in any glider (`node scripts/bench-gliders.ts`), each one is the best at something, the bars come from the real values | 20 |
| Q4 | Choosing one | Name, trait and four bars, readable on both tracks and in every layout; keyboard, gamepad, mouse and touch; a prepared glider stands within 1.5 s; the last one is remembered (`node scripts/e2e-glider.mjs`) | 20 |
| Q5 | Performance | At most 3% fewer frames with 19 mixed rivals than the last version, one glider in memory on a phone, no hang when switching | 20 |
| Knockout | Original | No glider can be mistaken for one from another game or film, no brands | – |

## R. Time trial

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| R1 | A ghost that really is your run | Same path, same bank, same boosts, same glider, same time to the hundredth, on both tracks and after a reload (`tests/ghost.test.ts`) | 25 |
| R2 | Easy to see, never in the way | Recognisable as your own glider as a ghost up to 60 m ahead, a trail beyond that; it fades when you fly through it and hides neither the road nor the next corner | 20 |
| R3 | You always know where you stand | Gap in time at the same place on the track, right to 0.05 s, readable in passing, the ghost on the map, a clear verdict at the finish | 20 |
| R4 | A real start and a real finish | Same lights and announcer as in a race, one lap from a standing start, only standing starts are compared with each other, R is a new attempt at once (`node scripts/e2e-ghost.mjs`) | 20 |
| R5 | Costs nothing | Race with 19 rivals at most 3% fewer frames than the last version, no missed frame in the time trial, less than 100 KB in the browser for each track | 15 |
| Knockout | Fair | Only a faster run replaces the ghost, only your own runs count, nothing about the ghost changes how you drive | – |

## S. Cup, start and pause

| No. | Criterion | Measurement | Points |
| --- | --- | --- | --- |
| S1 | Three cards, one glance | Time trial, cup and race can be told apart without reading the small line, nothing moves inside a card, everything works with keys, gamepad, mouse and touch | 20 |
| S2 | Points that keep the cup open | Two second places are worth a first and a third, two third places a second and a fourth; a tie is explained on screen (`tests/session.test.ts`) | 15 |
| S3 | Nothing is ever lost | A cup survives a reload after every race, a race can be repeated without limit, a new cup asks before it ends an old one (`node scripts/e2e-cup.mjs`) | 20 |
| S4 | A ceremony worth driving for | First in front, second to the left, third to the right, whoever they are; the arch glows in the metal of the player; any key skips the way there | 15 |
| S5 | Rocket start | Lamps and green in one steady beat; window from 0.2 s before to 0.3 s after green, too early costs 0.75 s; rivals follow the same rule; no more than a fifth more contacts in the first six seconds | 15 |
| S6 | Pause | The race stands still to the thousandth, also after a call or a tab change, and counts down before it goes on (`node scripts/e2e-race.mjs`) | 15 |
| Knockout | Performance | At most 3% fewer frames than the last version, light ribbons included | – |
