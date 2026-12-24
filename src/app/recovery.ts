import { markReload } from './storage';

/** Kommt die Grafik so lange nicht zurück, hilft nur neu laden. In Millisekunden. */
const PATIENCE = 4000;
/** Wer in dieser Zeit schon einmal neu geladen hat, lüde sonst im Kreis. */
const ONCE_PER = 60_000;

/** Ohne Grafik bliebe die Seite sonst schwarz. */
export function apologize(): void {
  const sorry = document.querySelector('.sorry') ?? document.body.appendChild(document.createElement('p'));
  sorry.className = 'sorry';
  sorry.textContent = 'This browser cannot show 3D graphics right now. It usually helps to restart or update it, or to turn on hardware acceleration in its settings.';
}

/** Handys nehmen dem Spiel die Grafik weg, wenn der Speicher knapp wird. three.js baut alles wieder auf, so lange steht das Spiel. */
export class Recovery {
  /** Gerade ist keine Grafik da. */
  lost = false;
  private timer = 0;

  /** `back` läuft, sobald sie wieder da ist. */
  constructor(canvas: HTMLCanvasElement, back: () => void) {
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; this.expect(); });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.expect();
      document.querySelector('.sorry')?.remove();
      back();
    });
    document.addEventListener('visibilitychange', () => this.expect());
  }

  private expect(): void {
    clearTimeout(this.timer);
    if (this.lost) this.timer = window.setTimeout(reload, PATIENCE);
  }
}

function reload(): void {
  if (document.hidden) return; // erst wieder, wenn jemand hinsieht
  if (Date.now() - markReload() < ONCE_PER) apologize();
  else location.reload();
}
