import type { Run } from '../sim/ghost';

/**
 * Was sich der Browser merkt. Gesperrter Speicher (eingebettete Seite, strenger Datenschutz) wirft Fehler, dann gilt alles nur
 * für diesen Besuch. Wer einen Schlüssel umbenennt, verliert die Bestzeiten der Spieler.
 */
const TRACK = 'vibe-zero.track.v1';
const GLIDER = 'vibe-zero.glider.v1';
const CHOICE = 'vibe-zero.choice.v1';
const MODE = 'vibe-zero.mode.v1';
const CUP = 'vibe-zero.cup.v1';
const TROPHIES = 'vibe-zero.trophies.v1';
const ROCKET = 'vibe-zero.rocket';
const MUTED = 'vibe-zero.muted';
const RELOADED = 'vibe-zero.reloaded';
/** Bis 0.3.0 hieß das Spiel anders. Wer damals gefahren ist, behält seine Bestzeit. */
const FORMER: Record<string, string> = { 'vibe-zero.best.saltglass-barrage.v1': 'keelburn.best.saltglass-barrage.v1' };

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch { /* gilt dann bis zum Neuladen */ }
}

/** Zuletzt gewählte Strecke. */
export const loadTrack = (): string | null => read(TRACK);
export const saveTrack = (id: string): void => write(TRACK, id);

/** Zuletzt geflogener Gleiter. */
export const loadGlider = (): string | null => read(GLIDER);
export const saveGlider = (id: string): void => write(GLIDER, id);

/** Zuletzt gewählte Spielart. */
export const loadMode = (): string | null => read(MODE);
export const saveMode = (mode: string): void => write(MODE, mode);

/** Der angefangene Cup, siehe readCup(). Leer, wenn keiner läuft. */
export const loadCup = (): string | null => read(CUP);
export const saveCup = (cup: object | null): void => write(CUP, cup ? JSON.stringify(cup) : '');

/** Bester Platz im Cup je Klasse. */
export function loadTrophies(): Record<string, number> {
  try {
    const kept = JSON.parse(read(TROPHIES) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(kept).filter((e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) > 0));
  } catch {
    return {};
  }
}
export function saveTrophy(level: string, place: number): void {
  const kept = loadTrophies();
  if (place < (kept[level] ?? Infinity)) write(TROPHIES, JSON.stringify({ ...kept, [level]: place }));
}

/** Zuletzt gewählte Klasse. Bis 0.21.1 stand hier auch das Zeitfahren, als `solo`. */
export const loadChoice = (): string | null => read(CHOICE);
export const saveChoice = (choice: string): void => write(CHOICE, choice);

/** Bestzeit in Sekunden, 0 = noch keine. Der Schlüssel steht bei der Strecke. */
export const loadBest = (key: string): number => Number(read(key) ?? (FORMER[key] ? read(FORMER[key]) : null)) || 0;
export const saveBest = (key: string, seconds: number): void => write(key, String(seconds));

/** Beste Runde im Zeitfahren mit der ganzen Fahrt, je Strecke. Gut 1 KB je Sekunde, bei schnellen Runden 50 bis 65. */
const RUN = (world: string): string => `vibe-zero.trial.${world}.v1`;
export function saveRun(world: string, { data, ...run }: Run): void {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  write(RUN(world), JSON.stringify({ ...run, data: btoa(text) }));
}
/** Null, wenn es keine gibt oder sie nicht zu lesen ist. */
export function loadRun(world: string): Run | null {
  try {
    const { time, glider, length, data } = JSON.parse(read(RUN(world)) ?? '') as { time: unknown; glider: unknown; length: unknown; data: string };
    if (typeof time !== 'number' || typeof glider !== 'string' || typeof length !== 'number') return null;
    return { time, glider, length, data: new Float32Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer) };
  } catch {
    return null;
  }
}

/** Der Raketenstart ist schon einmal gelungen, er muss nicht mehr erklärt werden. */
export const loadRocket = (): boolean => read(ROCKET) === '1';
export const saveRocket = (): void => write(ROCKET, '1');

export const loadMuted = (): boolean => read(MUTED) === '1';
export const saveMuted = (muted: boolean): void => write(MUTED, muted ? '1' : '0');

/** Merkt sich, dass die Seite jetzt von selbst neu lädt, und sagt, wann das zuletzt geschah. Ohne Speicher heißt es: eben erst, sonst lüde sie im Kreis. */
export function markReload(): number {
  try {
    const before = Number(sessionStorage.getItem(RELOADED));
    sessionStorage.setItem(RELOADED, String(Date.now()));
    return before;
  } catch {
    return Date.now();
  }
}
