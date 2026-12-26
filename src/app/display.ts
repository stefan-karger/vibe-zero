import { NoToneMapping, Scene, WebGLRenderer } from 'three';
import { ChaseCamera } from '../render/chase-camera';
import { Sparks, SpeedStreaks } from '../render/effects';
import { chooseHdr, Pipeline } from '../render/pipeline';
import { Ribbons } from '../render/ribbons';
import { RearView, type MirrorShape } from '../render/rear-view';
import { DRIVERS } from '../game/drivers';
import { PAINTS } from '../game/minimap';
import type { Stage } from '../game/stage';
import { apologize } from './recovery';

/** Alles, womit ein Bild entsteht, egal auf welcher Strecke: Leinwand, Szene, Kamera, Spiegel und was um die Kamera herum schwebt. */
export class Display {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly chase = new ChaseCamera();
  readonly streaks = new SpeedStreaks();
  readonly sparks = new Sparks();
  /** In den Farben der Punkte auf der Karte. */
  readonly ribbons = new Ribbons(DRIVERS.map((_, i) => PAINTS[i % PAINTS.length]!));
  readonly fx: Pipeline;
  readonly rear: RearView;

  /** `hdr` erzwingt ein Bildformat zum Prüfen. */
  constructor(canvas: HTMLCanvasElement, hdr: string | null) {
    const renderer = this.renderer = createRenderer(canvas);
    // Tonemapping und Farbraum macht der letzte Durchgang der Pipeline
    renderer.toneMapping = NoToneMapping;
    renderer.autoClear = false;
    // Die Prüfung wartet auf jeden Shader einzeln
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.scene.add(this.streaks.object, this.sparks.object, this.ribbons.object);
    chooseHdr(renderer, hdr);
    this.fx = new Pipeline(renderer, this.scene, this.chase.camera);
    this.fx.corners = 1;
    this.rear = new RearView();
  }

  /** Neue Größe oder Auflösung. `ratio` = Bildpunkte je CSS-Pixel, `sharp` = Nachschärfen, `mirror` = Lage des Spiegels, null blendet ihn aus. */
  resize({ width, height, layout }: Stage, ratio: number, sharp: number, mirror: MirrorShape | null): void {
    this.fx.sharp = sharp;
    this.fx.resize(width, height, ratio);
    this.streaks.resize(width * ratio, height * ratio);
    this.sparks.resize(height * ratio);
    this.ribbons.resize(height * ratio);
    this.rear.place(mirror, ratio);
    this.fx.shade(layout);
    this.chase.frame(width / height);
  }
}

function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  try {
    return new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false });
  } catch (problem) {
    apologize();
    throw problem;
  }
}
