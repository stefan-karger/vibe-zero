import type { TrackLayout } from '../../track/layout';
import { closeLoop, dash, Pen, recharge } from '../../track/pen';

/**
 * Streckendefinition „Moondog Ridge“: aus dem Tal 350 m hinauf auf einen Gletschergrat, dann in drei Kehren wieder hinunter. In
 * der mittleren liegt außen Blankeis. Die letzte geht am Ende zu.
 */

/** Fahrbahnbreite in Metern, überall gleich. */
const WIDTH = 44;
/** Höhe des Tals über null. */
export const VALLEY = 40;

function draw(a: number, b: number): Pen {
  const pen = new Pen([0, VALLEY, 0], 0, WIDTH);
  pen.mark('valley');
  pen.straight(700, 0, 4);
  pen.turn(1025, -24, 0, 10);
  pen.straight(150, 0, 1);
  pen.turn(855, 24, 0, 7);
  pen.straight(420, 0, 3);
  pen.mark('climb');
  pen.turn(375, -140, 80, 32);
  pen.straight(a, 140, Math.max(2, Math.round(a / 170)));
  pen.turn(425, 55, 50, 15);
  pen.straight(260, 15, 2);
  pen.turn(395, -95, 55, 26);
  pen.mark('ridge');
  pen.straight(b, 10, Math.max(2, Math.round(b / 170)));
  pen.mark('first');
  pen.straight(500, -70, 3);
  pen.turn(290, -160, -30, 15);
  pen.mark('second');
  pen.straight(1350, -100, 8);
  pen.mark('bend');
  pen.turn(305, 140, -20, 25);
  pen.mark('third');
  pen.straight(1050, -90, 7);
  pen.turn(455, -74, -30, 19);
  pen.straight(180, 0, 1);
  pen.turn(275, -86, -10, 20);
  pen.mark('home');
  pen.straight(420, 0, 2);
  return pen;
}

const pen = closeLoop(draw);
/** Kontrollpunkte, an denen ein neuer Abschnitt beginnt: Tal, Aufstieg, Grat, drei Kehren, Auslauf. */
export const MARKS = pen.marks as Record<'valley' | 'climb' | 'ridge' | 'first' | 'second' | 'bend' | 'third' | 'home', number>;

/** Länge einer Schubplatte. */
const PLATE = 0.2;

export const moondogRidge: TrackLayout = {
  name: 'Moondog Ridge',
  points: pen.points,
  rollPerLap: 0,
  startBehindLine: 60,
  zones: [
    ...recharge(pen.past('valley', 180), pen.past('valley', 520)),
    ...recharge(pen.past('ridge', 200), pen.past('ridge', 520)),
    dash(pen.past('climb', 1650), -0.2, 0.2, PLATE),
    // Blankeis: beginnt schon auf der Geraden, damit man es kommen sieht, und liegt in der Kehre auf der ganzen äußeren Hälfte
    { kind: 'ice', t0: pen.past('second', 1165), t1: pen.past('third', 135), u0: -1, u1: 0 },
  ],
};
