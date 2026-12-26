import type { Presses } from '../game/input';

/** Ein Bildschirm des Spiels. Es ist immer genau einer zu sehen, Game.show() wechselt ihn. */
export interface Screen {
  /** Kommt ins Bild. Was er zuletzt tat, geht weiter, von vorn beginnt er nur auf Wunsch. */
  enter(): void;
  /** Nimmt weg, was über dem nächsten Bildschirm stören würde. */
  leave(): void;
  /** Rechnet ein Bild weiter. `pressed` ist, was seit dem letzten gedrückt wurde. Was er davon nicht braucht, verfällt. */
  update(dt: number, pressed: Presses): void;
  draw(dt: number): void;
  /** Eine kurze Nachricht, wenn gerade Platz dafür ist. */
  notice(text: string): void;
  /** Der Spieler fährt. Wechselt er jetzt zum Finger, behält er das Gas. */
  readonly driving: boolean;
  /** Danach richtet sich die Bildqualität: `run` wird gemessen, in `idle` ist Zeit, eine feinere Stufe zu probieren, `off` zählt nicht. */
  readonly pace: 'run' | 'idle' | 'off';
  /** Das Bild steht still, etwa in der Pause. Dann hält auch die Uhr des Spiels an. */
  readonly still?: boolean;
}
