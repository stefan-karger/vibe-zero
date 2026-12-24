import type { Object3D } from 'three';
import type { Hud } from '../game/hud';
import type { Stage } from '../game/stage';
import { PLAIN } from '../render/pipeline';
import { fits, fullRatio, lastLevel, measureRefresh, pickLevel, QualityGovernor } from '../render/quality';
import { MIRROR_COLUMNS } from '../render/rear-view';
import type { Config } from './config';
import type { Display } from './display';

/** So lange steht der Gleiter, bevor die nächstfeinere Stufe probiert wird, in Sekunden. */
const REST = 1.5;

interface Parts {
  config: Config;
  display: Display;
  stage: Stage;
  hud: Hud;
  /** Zeichnet das Bild, wie es gerade ist. */
  draw: () => void;
}

/** Sucht die feinste Auflösung, die flüssig läuft: misst beim Start, passt während der Fahrt an und versucht es in Pausen feiner. */
export class Tuning {
  quality = new QualityGovernor();
  /** Bildtakt des Bildschirms in ms. */
  period = 1000 / 60;
  private readonly parts: Parts;
  /** ?level hält die Stufe fest. */
  private readonly fixed: boolean;
  /**
   * Beim Laden hat der Rechner noch anderes zu tun, die erste Messung fällt leicht zu schlecht aus. Darum probiert das Spiel
   * im Stand und hinter der Abblende die nächstfeinere Stufe, etwa eine Zehntelsekunde lang, bis eine nicht mehr passt.
   */
  private climbing: boolean;
  private climbIn = REST;

  constructor(parts: Parts) {
    this.parts = parts;
    this.fixed = parts.config.level !== null;
    this.climbing = !this.fixed;
  }

  /** Misst den Bildtakt. Vor dem ersten Bild aufrufen, Zeichnen stört dabei. */
  async measure(): Promise<void> {
    this.period = await measureRefresh();
    this.quality = new QualityGovernor(this.parts.config.level ?? 0, this.period);
  }

  /** Nach jeder Änderung der Bühne oder der Stufe. */
  resize(): void {
    const { quality, fixed } = this;
    const { config, display, stage, hud } = this.parts;
    const { width, height, phone, share } = stage;
    const full = fullRatio(width, height, window.devicePixelRatio, phone);
    quality.last = lastLevel(height * full, phone ? height * 1.1 : undefined);
    if (!fixed) quality.level = Math.min(quality.level, quality.last);
    const { scale } = quality.current;
    // Gemessen ist das Rennen. Füllt der Startbildschirm das ganze Handy, bekommt er nicht mehr Bildpunkte als dieses
    const ratio = full * scale * Math.sqrt(share);
    // Was der Browser hochrechnet, wird weich. Dagegen hilft Nachschärfen, bei voller Auflösung reicht ein Hauch
    const shown = phone ? ratio / window.devicePixelRatio : scale;
    display.resize(stage, ratio, 0.25 + 0.7 * Math.min(1, (1 - shown) / 0.3), config.mirror ? hud.mirrorShape(MIRROR_COLUMNS) : null);
  }

  /**
   * Renderzeit einer Qualitätsstufe in ms je Bild, unabhängig von der Bildwiederholrate. Gemessen an mehreren
   * Bildern am Stück: Wartet man nach jedem einzelnen, taktet die Grafikkarte herunter und wirkt halb so schnell.
   * Es zählt der schnellste von mehreren Durchgängen, andere Programme können ihn nur verlangsamen.
   */
  bench(level: number, rounds = 4): number {
    const { quality } = this;
    const { display: { renderer, rear }, draw } = this.parts;
    const before = quality.level;
    quality.level = level;
    this.resize();
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const run = (count: number): number => {
      const from = performance.now();
      for (let i = 0; i < count; i++) {
        rear.due = i % 3 === 0; // der Spiegel nimmt nur in jedem dritten oder vierten Bild auf
        draw();
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // wartet auf die GPU
      return (performance.now() - from) / count;
    };
    run(4);
    const ms = Math.min(...Array.from({ length: rounds }, () => run(5)));
    quality.level = before;
    this.resize();
    return ms;
  }

  /** Lädt alles auf die Grafikkarte und wählt die erste Stufe, die in den Bildtakt passt. */
  warmUp(): void {
    const { quality } = this;
    this.compile();
    if (!this.fixed) {
      quality.level = pickLevel((level) => this.bench(level), quality.goal, quality.last);
      quality.settle();
    }
    this.resize();
  }

  /**
   * Zeichnet einmal alles, auch was gerade verdeckt, ausgeblendet oder weit weg ist. So liegen Shader, Netze
   * und Texturen vor dem Losfahren auf der Grafikkarte und nicht erst mitten in der ersten Runde.
   */
  compile(): void {
    const { display: { fx, scene }, draw } = this.parts;
    fx.prepare();
    draw();
    const before: [Object3D, boolean, boolean][] = [];
    scene.traverse((o) => {
      before.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    fx.render(PLAIN);
    for (const [o, visible, culled] of before) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }

  /** Probiert die nächstfeinere Stufe. Das ruckelt kurz, also nur im Stand oder im Dunkeln aufrufen. */
  climb(): void {
    if (!this.climbing) return;
    const { quality } = this;
    const next = quality.level - 1;
    this.climbing = next >= 0 && !quality.lowered && fits(this.bench(next, 2), next, quality.goal);
    this.climbIn = REST;
    if (!this.climbing) return;
    quality.level = next;
    quality.settle();
    this.resize();
  }

  /** Einmal je gezeigtem Bild, das `ms` gedauert hat. True, wenn das Probieren einer Stufe Zeit gekostet hat. */
  watch(ms: number, dt: number, idle: boolean): boolean {
    if (this.fixed) return false;
    this.climbIn = idle ? this.climbIn - dt : REST;
    if (this.climbing && this.climbIn < 0) {
      this.climb();
      return true;
    }
    if (this.quality.push(ms)) this.resize();
    return false;
  }
}
