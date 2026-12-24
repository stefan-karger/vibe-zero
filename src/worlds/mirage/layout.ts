import type { TrackLayout, ZoneDef } from '../../track/layout';
import { closeLoop, dash, Pen, recharge } from '../../track/pen';

/**
 * Streckendefinition „Mirage Meridian“: eine Acht durch die Wüste vor Neo Dubai. Start und Ziel liegen unter der Kreuzung, in der
 * einen Schleife hängt die Außenröhre, in der anderen steht der Looping.
 *
 * Gezeichnet wird mit einem Stift, der fährt und lenkt. Zwei Geraden bleiben offen und werden so lang, dass die Runde aufgeht.
 */

/** Fahrbahn der Röhre: Umfang in Metern. Der Radius ist rund 13 m. */
export const TUBE_WIDTH = 84;
/** Radius des Loopings und wie weit die Ausfahrt neben der Einfahrt liegt. */
export const LOOP = { radius: 135, aside: 56 } as const;

/** Abstand der Kontrollpunkte auf der Geraden über Start und Ziel hinweg. */
const GAP = 160;

/** Zeichnet die Runde mit den beiden offenen Längen und hört dort auf, wo sie wieder beginnen soll. */
function draw(a: number, b: number): Pen {
  const pen = new Pen([-900, 40, 0], 0, 42);
  // Start und Ziel zwischen den Türmen, dann unter der Kreuzung hindurch
  pen.straight(1660, 0, 10);
  // Rechte Schleife: hinunter ins Dünenmeer
  pen.turn(420, 100, -12, 34);
  pen.straight(60, 0, 1);
  pen.mark('dunes');
  pen.turn(520, -48, 4, 26);
  pen.straight(60, 2, 1);
  pen.turn(390, 78, 0, 32);
  // Die Fahrbahn rollt sich zur Röhre. Das Ziel liegt über 360 Grad: So schließt sie sich zügig, statt lange einen Spalt zu lassen
  pen.straight(320, 12, 4, { width: TUBE_WIDTH, curl: -385 });
  pen.mark('tubeIn');
  pen.straight(110, 6, 2);
  pen.turn(560, -62, 14, 0);
  pen.mark('tubeMid');
  pen.straight(70, 3, 1);
  pen.turn(560, 58, 8, 0);
  pen.straight(110, 4, 2);
  pen.mark('tubeOut');
  // Am Ausgang läuft die Bande langsam zusammen, wer unten fährt, wird sonst hart getroffen
  pen.straight(480, 4, 6, { width: 42, curl: 0 });
  // Kehre am Ende der Wüste, dann in weiten Bögen zurück und immer höher
  pen.turn(600, 30, 3, 20);
  pen.turn(290, 112, 13, 40);
  pen.mark('return');
  pen.straight(120, 0, 1);
  pen.turn(800, -50, 12, 22);
  pen.straight(160, 4, 1);
  pen.turn(800, 62, 8, 22);
  // Hohe Brücke ohne Banden, über die Startgerade hinweg und im Sturzflug in den Looping
  pen.mark('bridge');
  pen.straight(a, 0);
  pen.straight(340, 0, 2);
  pen.mark('dive');
  pen.straight(480, -76, 4);
  pen.straight(130, 0, 1);
  pen.mark('loopIn');
  pen.loop(LOOP.radius, LOOP.aside);
  pen.mark('loopOut');
  // Linke Schleife: zwischen den höchsten Dünen zurück zum Start
  pen.straight(240, -6, 2);
  pen.turn(300, -100, 0, 38);
  pen.straight(b, 0);
  pen.turn(560, 35, 0, 20);
  pen.turn(280, -135, 4, 42);
  pen.mark('canyon');
  pen.straight(540, 0, 4);
  pen.turn(400, -80, 4, 32);
  pen.straight(GAP, 0, 1);
  return pen;
}

const pen = closeLoop(draw);
/** Kontrollpunkte, an denen ein neuer Abschnitt beginnt. */
export const MARKS = pen.marks as Record<'dunes' | 'tubeIn' | 'tubeMid' | 'tubeOut' | 'return' | 'bridge' | 'dive' | 'loopIn' | 'loopOut' | 'canyon', number>;
const { dunes, tubeIn, tubeMid, tubeOut, bridge, dive, loopOut, canyon } = MARKS;

/** Länge einer Schubplatte. */
const PLATE = 0.2;
/** Platte quer über die Naht an der Unterseite der Röhre. Die Gegner kommen dort nicht hin. */
const below = (t: number): ZoneDef[] => [dash(t, 0.84, 1, 0.36), dash(t, -1, -0.84, 0.36)];

export const mirageMeridian: TrackLayout = {
  name: 'Mirage Meridian',
  points: pen.points,
  rollPerLap: 0,
  startBehindLine: 60,
  zones: [
    ...recharge(1.4, 3.6),
    ...recharge(canyon + 0.3, canyon + 2.9),
    dash(dunes + 4.2, -0.6, -0.2, PLATE),
    ...below(tubeIn + 3.2),
    ...below(tubeMid + 3.2),
    dash(tubeOut + 17.4, 0.1, 0.5, PLATE),
    dash(dive + 3.2, -0.6, -0.2, PLATE),
    dash(dive + 3.2, 0.2, 0.6, PLATE),
    dash(loopOut + 9.2, 0.2, 0.6, PLATE),
    // Auf der Brücke gibt es einen Rand ohne Bande. In der geschlossenen Röhre gibt es keins von beidem, das weiß die Strecke selbst
    { kind: 'open', t0: bridge + 1.5, t1: dive - 2.6 },
  ],
};
