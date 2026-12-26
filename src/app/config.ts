import { CHOICES, DRIVERS, type Choice } from '../game/drivers';
import { VEHICLES, type Vehicle } from '../vehicles';
import { ALL_WORLDS, type World } from '../worlds';

/** Was in der Adresse steht, etwa ?track=mirage&class=hard. Zum Teilen, für Bilder, Messungen und Prüfungen. */
export interface Config {
  /** ?track=mirage legt die Strecke fest. */
  world: World | undefined;
  /** ?glider=longshot legt den Gleiter fest. Ohne Auswahl ist es sonst der erste, damit jede Messung denselben fährt. */
  vehicle: Vehicle | undefined;
  /** Ohne Auswahl gleich in die Aufstellung. */
  direct: boolean;
  /** ?auto fährt vor, wie es geht. ?auto=calm folgt nur der Mitte und fährt in jeder Version gleich, das ist die Messfahrt. */
  auto: 'none' | 'race' | 'calm';
  /** ?rivals=7 ändert die Zahl der Gegner, 0 heißt Zeitfahren. Mit Autopilot nur auf Wunsch. */
  rivals: number;
  /** ?class=hard legt die Klasse fest. */
  choice: Choice | undefined;
  /** ?sound lässt auch den Autopiloten mit Musik fahren. */
  sound: boolean;
  /** ?level=0 hält eine Qualitätsstufe fest. */
  level: number | null;
  /** ?mirror=0 schaltet den Rückspiegel ab. */
  mirror: boolean;
  /** ?skip=20 spult so viele Sekunden vor, ?freeze hält das Bild danach an. */
  skip: number;
  freeze: boolean;
  /** ?info zeigt, was der Rechner leistet. */
  info: boolean;
  /** ?brems=1 zeigt Bremslicht und Klappen, die Simulation merkt davon nichts. */
  brake: number;
  /** Ab hier nur in der Entwicklung. ?hdr= wählt das Bildformat. */
  hdr: string | null;
  /** ?energie=18 hält den Vorrat bei 18 Prozent, &takt=1 den Puls der Warnung auf dem Gipfel, &takt=0 im Tal. */
  energy: number;
  pulse: number | null;
  /** ?knall=0.35 zeigt die Explosion nach so vielen Sekunden. */
  blast: number | null;
}

const MOST_RIVALS = 40;
const LONGEST_SKIP = 300;

export function readConfig(search: string, dev: boolean): Config {
  const query = new URLSearchParams(search);
  const text = (name: string): string | null => (dev ? query.get(name) : null);
  const number = (value: string | null): number => Number(value) || 0;
  const world = ALL_WORLDS.find((w) => w.id === query.get('track'));
  const auto = !query.has('auto') ? 'none' : query.get('auto') === 'calm' ? 'calm' : 'race';
  return {
    world, auto,
    vehicle: VEHICLES.find((v) => v.id === query.get('glider')),
    direct: world !== undefined || auto !== 'none',
    rivals: Math.min(MOST_RIVALS, Math.max(0, number(query.get('rivals') ?? (auto === 'none' ? String(DRIVERS.length) : null)))),
    choice: CHOICES.find((c) => c === query.get('class')),
    sound: query.has('sound'),
    level: query.has('level') ? Number(query.get('level')) : null,
    mirror: query.get('mirror') !== '0',
    skip: Math.min(LONGEST_SKIP, number(query.get('skip'))),
    freeze: query.has('freeze'),
    info: query.has('info'),
    brake: Math.min(1, Math.max(0, number(query.get('brems')))),
    hdr: text('hdr'),
    energy: Math.min(100, number(text('energie'))),
    pulse: text('takt') === null ? null : Number(text('takt')),
    blast: text('knall') === null ? null : Number(text('knall')),
  };
}
