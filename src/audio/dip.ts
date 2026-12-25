/** Senkt einen Regler für so viele Sekunden auf `to`, etwa solange jemand spricht. Bei 0 Sekunden kommt er sofort zurück. */
export function dip(gain: AudioParam, to: number, at: number, seconds: number): void {
  gain.cancelScheduledValues(at);
  if (seconds > 0) gain.setTargetAtTime(to, at, 0.05);
  gain.setTargetAtTime(1, at + seconds, 0.2);
}
