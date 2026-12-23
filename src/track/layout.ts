/**
 * Streckendefinition "Saltglass Barrage": ein Rundkurs um ein Gezeitenkraftwerk.
 *
 * Die Punkte sind das Kontrollpolygon eines B-Splines, die Strecke schneidet Ecken also leicht an.
 * Einheiten: Meter, y ist die Höhe über dem Wasser. `roll` in Grad, positiv kippt nach rechts,
 * und läuft über die Runde kumulativ von 0 auf -360 (die Rolle über der Schleuse).
 */
export interface ControlPoint {
  p: readonly [number, number, number];
  roll: number;
  /** Lage der Fahrbahn als Vektor statt über `roll`. Nur so geht es auch senkrecht und über Kopf. Dann brauchen ihn alle Punkte. */
  up?: readonly [number, number, number];
  /** Fahrbahnbreite in Metern. */
  width: number;
  /** Wölbung des Querschnitts in Grad über die Breite. 0 = flach, 180 = Halbröhre. */
  curl: number;
}

export type ZoneKind = 'dash' | 'recharge' | 'gap' | 'open';

/** Ladestreifen, immer auf beiden Seiten: Auch im Gedränge ist dann eine frei. `inner` ist der Abstand von der Mitte als Anteil der halben Breite. */
export const recharge = (t0: number, t1: number, inner = 0.35): ZoneDef[] => [
  { kind: 'recharge', t0, t1, u0: -0.85, u1: -inner },
  { kind: 'recharge', t0, t1, u0: inner, u1: 0.85 },
];

/** Zonen hängen am Kontrollpunkt-Parameter t, damit sie Layoutänderungen mitmachen. */
export interface ZoneDef {
  kind: ZoneKind;
  t0: number;
  t1: number;
  /** Querlage als Anteil der halben Breite, -1 = linke Kante, 1 = rechte Kante. */
  u0?: number;
  u1?: number;
}

export interface TrackLayout {
  name: string;
  points: readonly ControlPoint[];
  rollPerLap: number;
  zones: readonly ZoneDef[];
  /** Startpunkt in Metern hinter der Ziellinie. */
  startBehindLine: number;
}

const points: ControlPoint[] = [];
let width = 40;

function pt(x: number, y: number, z: number, roll = 0, curl = 0): void {
  points.push({ p: [x, y, z], roll, width, curl });
}

/** Kreisbogen aus Kontrollpunkten. Winkel in Grad in der xz-Ebene, 0 = +x, 90 = +z. */
function arc(
  cx: number, cz: number, r: number, a0: number, a1: number, steps: number,
  y0: number, y1: number, roll: number, curl = 0,
): void {
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const a = ((a0 + (a1 - a0) * k) * Math.PI) / 180;
    pt(cx + Math.cos(a) * r, y0 + (y1 - y0) * k, cz + Math.sin(a) * r, roll, curl);
  }
}

// 0-6: Wellenbrecher, lange Startgerade Richtung +z
pt(0, 26, -300);
pt(0, 26, -120);
pt(0, 26, 60);
pt(0, 26, 240);
pt(0, 26, 420);
pt(0, 27, 600);
pt(0, 29, 760, -6);
// 7-11: überhöhte Linkskurve
arc(390, 900, 390, 180, 90, 4, 32, 44, -30);
// 12-19: Häuserschlucht, die Fahrbahn klappt an die senkrechte Hauswand
width = 38;
pt(590, 52, 1290, -58);
pt(780, 62, 1285, -86);
pt(970, 70, 1262, -90);
pt(1155, 76, 1215, -90);
pt(1330, 80, 1140, -90);
pt(1490, 82, 1035, -92);
pt(1630, 82, 905, -108);
// 19-24: Rolle über der Schleuse, zu Ende gedreht statt zurück
pt(1760, 82, 765, -150);
pt(1890, 80, 625, -205);
pt(2015, 76, 480, -262);
pt(2120, 70, 325, -318);
pt(2190, 62, 155, -352);
pt(2225, 55, -25, -360);
// 25-31: Anlauf und Sprung über das Hafenbecken
width = 44;
pt(2235, 50, -205, -360);
pt(2235, 54, -375, -360);
pt(2235, 79, -540, -360);
pt(2235, 42, -700, -360);
pt(2235, 44, -870, -360);
pt(2235, 44, -1050, -360);
pt(2235, 44, -1230, -360);
// 32-36: Kaikurve links
width = 40;
arc(1895, -1390, 340, 0, -90, 4, 44, 42, -388);
// 37-50: Destillenturm, ein Vollkreis rechts bergauf
pt(1720, 42, -1732, -368);
arc(1540, -2030, 300, 90, 450, 12, 46, 142, -330);
// 51-57: Abfahrt mit S-Kurven
pt(1370, 146, -1728, -356);
pt(1200, 140, -1690, -372);
pt(1040, 122, -1600, -384);
pt(880, 98, -1530, -352);
pt(710, 74, -1545, -334);
pt(545, 52, -1640, -340);
pt(375, 34, -1735, -368);
// 58-66: Überlaufrinne, Halbröhre
width = 46;
pt(200, 22, -1775, -372, 70);
pt(15, 16, -1775, -372, 150);
arc(-160, -1385, 385, -90, -180, 4, 15, 18, -372, 160);
pt(-548, 22, -1210, -364, 90);
// 66-71: Hafenschikane, die letzten beiden Punkte liegen schon auf der Startgeraden
width = 40;
pt(-520, 26, -1035, -378, 20);
pt(-400, 28, -890, -376);
pt(-225, 28, -795, -356);
pt(-75, 27, -695, -336);
pt(0, 26, -560, -346);
pt(0, 26, -430, -360);

export const saltglassBarrage: TrackLayout = {
  name: 'Saltglass Barrage',
  points,
  rollPerLap: -360,
  startBehindLine: 60,
  zones: [
    ...recharge(0.4, 2.4),
    ...recharge(43.5, 45.6, 0.4),
    // Schubplatten
    { kind: 'dash', t0: 4.5, t1: 4.66, u0: -0.6, u1: -0.2 },
    { kind: 'dash', t0: 12.4, t1: 12.56, u0: -0.2, u1: 0.2 },
    { kind: 'dash', t0: 25.4, t1: 25.56, u0: -0.65, u1: -0.25 },
    { kind: 'dash', t0: 25.4, t1: 25.56, u0: 0.25, u1: 0.65 },
    { kind: 'dash', t0: 37.2, t1: 37.36, u0: 0.1, u1: 0.5 },
    { kind: 'dash', t0: 52.6, t1: 52.76, u0: -0.6, u1: -0.2 },
    { kind: 'dash', t0: 58.5, t1: 58.66, u0: -0.2, u1: 0.2 },
    { kind: 'dash', t0: 65.4, t1: 65.56, u0: -0.6, u1: -0.2 },
    // Sprung über das Hafenbecken, davor und danach ohne Banden
    { kind: 'gap', t0: 26.5, t1: 27.4 },
    { kind: 'open', t0: 26.0, t1: 29.2 },
  ],
};
