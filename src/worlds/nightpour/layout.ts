import type { TrackLayout } from '../../track/layout';
import { closeLoop, dash, Pen, recharge } from '../../track/pen';

/**
 * Streckendefinition „Nightpour Foundry“: einmal durch das Stahlwerk, abwechselnd eng und weit, dazwischen ein Slalom. In der ersten
 * weiten Kurve steht innen der Schachtturm, dessen Hitze von Runde zu Runde weiter auf die Bahn reicht.
 */

/** Höhe des Werks über null. */
export const YARD = 50;

function draw(a: number, b: number): Pen {
  const pen = new Pen([0, YARD, 0], 0, 62);
  pen.mark('start');
  pen.straight(620, 0, 4);
  pen.straight(330, 0, 3, { width: 32 });
  pen.mark('narrow');
  pen.turn(415, -55, 10, 12);
  pen.straight(b, 56, Math.max(2, Math.round(b / 170)));
  pen.straight(260, 0, 2, { width: 70 });
  pen.mark('tower');
  pen.turn(405, 165, 0, 14);
  pen.mark('towerEnd');
  pen.straight(260, 0, 2, { width: 34 });
  pen.mark('chute');
  pen.straight(800, -54, 5);
  pen.straight(400, 0, 3, { width: 72 });
  pen.straight(310, 0, 2);
  pen.mark('hall');
  pen.turn(325, -75, -8, 9);
  pen.straight(120, 0, 1);
  pen.turn(325, 145, -12, 23);
  pen.straight(280, 0, 2, { width: 42 });
  pen.mark('slalom');
  pen.turn(425, 45, 4, 9);
  pen.straight(200, 0, 1);
  pen.turn(405, -80, 4, 22);
  pen.straight(200, 0, 1);
  pen.turn(370, 70, 0, 20);
  pen.straight(200, 0, 1);
  pen.turn(430, -35, 0, 14);
  pen.straight(a, 0, Math.max(2, Math.round(a / 170)));
  pen.straight(260, 0, 2, { width: 66 });
  pen.mark('home');
  pen.turn(335, 80, 0, 17);
  pen.straight(240, 0, 2);
  pen.turn(325, 100, 0, 21);
  pen.straight(420, 0, 3, { width: 62 });
  return pen;
}

const pen = closeLoop(draw);
/** Kontrollpunkte, an denen ein neuer Abschnitt beginnt. */
export const MARKS = pen.marks as Record<'start' | 'narrow' | 'tower' | 'towerEnd' | 'chute' | 'hall' | 'slalom' | 'home', number>;

/** Länge einer Schubplatte. */
const PLATE = 0.2;
/** Die Hitze liegt in der ganzen weiten Kurve, rechts ist innen. */
const heat = { kind: 'heat', t0: pen.past('tower', 0), t1: pen.past('towerEnd', 250), u1: 1 } as const;

export const nightpourFoundry: TrackLayout = {
  name: 'Nightpour Foundry',
  points: pen.points,
  rollPerLap: 0,
  startBehindLine: 60,
  zones: [
    ...recharge(pen.past('start', 160), pen.past('start', 320)), // nur halb so lang wie sonst, damit die Energie vor der Hitze knapp bleibt
    ...recharge(pen.past('hall', 100), pen.past('hall', 420)),
    dash(pen.past('chute', 200), -0.2, 0.2, PLATE),
    // Das Werk erwacht: erst kalt, dann das innere Drittel, zuletzt die innere Hälfte
    { ...heat, u0: 1 / 3, stage: 1 },
    { ...heat, u0: 0, stage: 2 },
  ],
};
