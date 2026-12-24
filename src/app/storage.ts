/**
 * Was sich der Browser merkt. Gesperrter Speicher (eingebettete Seite, strenger Datenschutz) wirft Fehler, dann gilt alles nur
 * für diesen Besuch. Wer einen Schlüssel umbenennt, verliert die Bestzeiten der Spieler.
 */
const TRACK = 'vibe-zero.track.v1';
const GLIDER = 'vibe-zero.glider.v1';
const CHOICE = 'vibe-zero.choice.v1';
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

/** Zuletzt gewählte Klasse oder freie Fahrt. */
export const loadChoice = (): string | null => read(CHOICE);
export const saveChoice = (choice: string): void => write(CHOICE, choice);

/** Bestzeit in Sekunden, 0 = noch keine. Der Schlüssel steht bei der Strecke. */
export const loadBest = (key: string): number => Number(read(key) ?? (FORMER[key] ? read(FORMER[key]) : null)) || 0;
export const saveBest = (key: string, seconds: number): void => write(key, String(seconds));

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
