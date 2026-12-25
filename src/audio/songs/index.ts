import neonVelocity from './neon-velocity.mp3';

/**
 * Ein Stück mit einem Vorspiel, das einmal läuft, und einer Schleife dahinter. Die Signale des Spiels klingen auf E, H und Fis,
 * sie passen also am besten zu Stücken in e-Moll oder verwandten Tonarten.
 */
export interface Song {
  title: string;
  url: string;
  /** Die Schleife, in Sekunden. Bei `to` springt sie zurück auf `from`, dort muss es gleich klingen. */
  from: number;
  to: number;
  /** Lautstärke, bei der über der Musik noch Platz für die Geräusche ist, ohne dass beides zusammen verzerrt. */
  volume: number;
}

/**
 * Die Naht ist in die Datei eingerechnet: Bei 143,34 s blendet sie in den Takt von 72,96 s über und läuft danach noch eine
 * Sekunde weiter wie dort. Gesprungen wird mitten in dieser Sekunde, wo beide Stellen gleich klingen. So stört es nicht, dass
 * manche Browser am Anfang einer MP3 ein paar Hundertstel Stille stehen lassen. Gerechnet in Abtastwerten, gerundete Sekunden
 * träfen daneben.
 */
export const NEON_VELOCITY: Song = { title: 'Neon Velocity', url: neonVelocity, from: 3_502_160 / 48_000 + 0.5, to: 6_880_292 / 48_000 + 0.5, volume: 0.72 };
