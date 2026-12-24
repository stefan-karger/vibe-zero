import type { TrackLayout } from '../../track/layout';
import { dash, Plot, recharge } from '../../track/pen';

/**
 * Streckendefinition „Saltglass Barrage“: ein Rundkurs durch die Megastadt Saltglass.
 *
 * Neigungen zählen über die Runde weiter, von 0 bis -360: Nach der Häuserschlucht rollt die Fahrbahn einmal ganz herum.
 */
const plot = new Plot(40);

// 0-6: Wellenbrecher, lange Startgerade Richtung +z
plot.at(0, 26, -300);
plot.at(0, 26, -120);
plot.at(0, 26, 60);
plot.at(0, 26, 240);
plot.at(0, 26, 420);
plot.at(0, 27, 600);
plot.at(0, 29, 760, -6);
// 7-11: überhöhte Linkskurve
plot.arc(390, 900, 390, 180, 90, 4, 32, 44, -30);
// 12-19: Häuserschlucht, die Fahrbahn klappt an die senkrechte Hauswand
plot.width = 38;
plot.at(590, 52, 1290, -58);
plot.at(780, 62, 1285, -86);
plot.at(970, 70, 1262, -90);
plot.at(1155, 76, 1215, -90);
plot.at(1330, 80, 1140, -90);
plot.at(1490, 82, 1035, -92);
plot.at(1630, 82, 905, -108);
// 19-24: Rolle über der Schleuse, zu Ende gedreht statt zurück
plot.at(1760, 82, 765, -150);
plot.at(1890, 80, 625, -205);
plot.at(2015, 76, 480, -262);
plot.at(2120, 70, 325, -318);
plot.at(2190, 62, 155, -352);
plot.at(2225, 55, -25, -360);
// 25-31: Anlauf und Sprung über das Hafenbecken
plot.width = 44;
plot.at(2235, 50, -205, -360);
plot.at(2235, 54, -375, -360);
plot.at(2235, 79, -540, -360);
plot.at(2235, 42, -700, -360);
plot.at(2235, 44, -870, -360);
plot.at(2235, 44, -1050, -360);
plot.at(2235, 44, -1230, -360);
// 32-36: Kaikurve links
plot.width = 40;
plot.arc(1895, -1390, 340, 0, -90, 4, 44, 42, -388);
// 37-50: Destillenturm, ein Vollkreis rechts bergauf
plot.at(1720, 42, -1732, -368);
plot.arc(1540, -2030, 300, 90, 450, 12, 46, 142, -330);
// 51-57: Abfahrt mit S-Kurven
plot.at(1370, 146, -1728, -356);
plot.at(1200, 140, -1690, -372);
plot.at(1040, 122, -1600, -384);
plot.at(880, 98, -1530, -352);
plot.at(710, 74, -1545, -334);
plot.at(545, 52, -1640, -340);
plot.at(375, 34, -1735, -368);
// 58-66: Überlaufrinne, Halbröhre
plot.width = 46;
plot.at(200, 22, -1775, -372, 70);
plot.at(15, 16, -1775, -372, 150);
plot.arc(-160, -1385, 385, -90, -180, 4, 15, 18, -372, 160);
plot.at(-548, 22, -1210, -364, 90);
// 66-71: Hafenschikane, die letzten beiden Punkte liegen schon auf der Startgeraden
plot.width = 40;
plot.at(-520, 26, -1035, -378, 20);
plot.at(-400, 28, -890, -376);
plot.at(-225, 28, -795, -356);
plot.at(-75, 27, -695, -336);
plot.at(0, 26, -560, -346);
plot.at(0, 26, -430, -360);

/** Leuchtbögen über der Halbröhre: von und bis als Kontrollpunkt, Abstand in Metern. Sie spiegeln sich in der gewölbten Fahrbahn. */
export const ARCHES = { from: 57.9, to: 65.6, every: 43 } as const;

/** Länge einer Schubplatte. */
const PLATE = 0.16;

export const saltglassBarrage: TrackLayout = {
  name: 'Saltglass Barrage',
  points: plot.points,
  rollPerLap: -360,
  startBehindLine: 60,
  zones: [
    ...recharge(0.4, 2.4),
    ...recharge(43.5, 45.6, 0.4),
    dash(4.5, -0.6, -0.2, PLATE),
    dash(12.4, -0.2, 0.2, PLATE),
    dash(25.4, -0.65, -0.25, PLATE),
    dash(25.4, 0.25, 0.65, PLATE),
    dash(37.2, 0.1, 0.5, PLATE),
    dash(52.6, -0.6, -0.2, PLATE),
    dash(58.5, -0.2, 0.2, PLATE),
    dash(65.4, -0.6, -0.2, PLATE),
    // Sprung über das Hafenbecken, davor und danach ohne Banden
    { kind: 'gap', t0: 26.5, t1: 27.4 },
    { kind: 'open', t0: 26.0, t1: 29.2 },
  ],
};
