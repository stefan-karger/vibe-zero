import type { SoundName, Stock } from './sounds';

/** Lautstärke der kurzen Klänge und der Dauergeräusche. Das Triebwerk liegt unter der Musik, ein Aufprall darüber. */
const SHOTS = 0.6;
const HUM = 0.31;

/** Was gerade zu hören sein soll, alles 0 bis 1, `speed` relativ zur Höchstgeschwindigkeit. */
export interface Drive {
  /** Der Gleiter ist ganz. Nach einer Explosion schweigt er. */
  alive: boolean;
  speed: number;
  throttle: number;
  boost: number;
  airborne: boolean;
  /** Windschatten. */
  draft: number;
  scraping: boolean;
  recharging: boolean;
  /** Der nächste Gegner: 0 = weit weg, 1 = direkt daneben. */
  rival: number;
  /** Seite, auf der er ist, -1 links bis 1 rechts. */
  side: number;
  /** Tonhöhe durch Annähern und Entfernen, 1 = gleich schnell. */
  doppler: number;
}

/** Lautstärke der kurzen Klänge untereinander. */
const VOLUME: Record<SoundName, number> = {
  lamp: 0.95, go: 0.85, boost: 0.75, dash: 0.7, wall: 0.85, hit: 1, land: 0.7, blast: 1, lap: 0.7, best: 0.8, finish: 0.8, warn: 1, danger: 1, pick: 0.5,
};

/** Tonhöhen im Triebwerk als Vielfache seiner Drehzahl. Die Oktave und das Pfeifen liegen leicht daneben, das macht sie lebendig. */
const HUM_PARTS = [1, 1.5, 2.01] as const;
const WHINE_PARTS = [8.03, 12.05] as const;

/**
 * Alles, was der Gleiter und die Welt an Geräuschen machen. Triebwerk, Fahrtwind, Schrammen und Aufladen klingen dauernd und
 * werden nur lauter, leiser, höher und tiefer. Die kurzen Klänge kommen fertig aus `sounds.ts`.
 */
export class Soundscape {
  private readonly context: BaseAudioContext;
  private readonly stock: Stock;
  private readonly live: () => boolean;
  private readonly limit: DynamicsCompressorNode;
  private shots: GainNode;
  private readonly hum: OscillatorNode[] = [];
  private readonly humTone: BiquadFilterNode;
  private readonly humGain: GainNode;
  private readonly whine: OscillatorNode[] = [];
  private readonly whineGain: GainNode;
  private readonly jetTone: BiquadFilterNode;
  private readonly jetGain: GainNode;
  private readonly windTone: BiquadFilterNode;
  private readonly windGain: GainNode;
  private readonly scrapeGain: GainNode;
  private readonly chargeGain: GainNode;
  private readonly rival: OscillatorNode;
  private readonly rivalTone: BiquadFilterNode;
  private readonly rivalGain: GainNode;
  private readonly rivalPan: StereoPannerNode;

  /** `live` sagt, ob gerade etwas herauskommt. */
  constructor(context: BaseAudioContext, out: AudioNode, stock: Stock, live: () => boolean = () => true) {
    this.context = context;
    this.stock = stock;
    this.live = live;
    // Hält alles zusammen unter der Grenze, ab der es verzerrt
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 6;
    limit.ratio.value = 12;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    limit.connect(out);
    this.limit = limit;
    this.shots = this.gain(SHOTS, limit);
    // Ganz unten gehört der Platz dem Bass der Musik
    const bed = this.filter('highpass', 70, 0.7, this.gain(HUM, limit));

    const hiss = context.createBufferSource();
    hiss.buffer = stock.hiss;
    hiss.loop = true;
    hiss.start();

    // Triebwerk: tiefes Brummen aus Grundton, Quinte und Oktave, darüber das Pfeifen der Turbine und der Strahl
    this.humGain = this.gain(0, bed);
    this.humTone = this.filter('lowpass', 300, 2.2, this.humGain);
    for (const [type, level] of [['sawtooth', 0.55], ['sawtooth', 0.3], ['square', 0.25]] as const) this.hum.push(this.osc(type, this.gain(level, this.humTone)));
    this.whineGain = this.gain(0, bed);
    for (const [type, level] of [['triangle', 0.6], ['sine', 0.4]] as const) this.whine.push(this.osc(type, this.gain(level, this.whineGain)));
    this.jetGain = this.gain(0, bed);
    this.jetTone = this.filter('bandpass', 400, 0.8, this.jetGain);
    this.windGain = this.gain(0, bed);
    this.windTone = this.filter('bandpass', 900, 0.5, this.windGain);
    hiss.connect(this.jetTone);
    hiss.connect(this.windTone);

    // Schrammen: Rauschen durch zwei Resonanzen wie Metall auf Beton, dazu ein Rattern
    this.scrapeGain = this.gain(0, bed);
    const rattle = this.gain(0.6, this.scrapeGain);
    const shaker = this.osc('sawtooth', this.gain(0.4, rattle.gain));
    shaker.frequency.value = 37;
    for (const [f, q] of [[1150, 5], [2900, 3]] as const) hiss.connect(this.filter('bandpass', f, q, rattle));

    // Aufladen: ein schwebender Akkord, der flimmert
    this.chargeGain = this.gain(0, bed);
    const shimmer = this.gain(0.5, this.chargeGain);
    const pulse = this.osc('sine', this.gain(0.5, shimmer.gain));
    pulse.frequency.value = 9;
    for (const [f, level] of [[329.63, 0.4], [493.88, 0.35], [659.26, 0.3], [1318.5, 0.12]] as const) this.osc('triangle', this.gain(level, shimmer)).frequency.value = f;

    this.rivalPan = context.createStereoPanner();
    this.rivalPan.connect(bed);
    this.rivalGain = this.gain(0, this.rivalPan);
    this.rivalTone = this.filter('bandpass', 700, 0.7, this.rivalGain);
    this.rival = this.osc('sawtooth', this.gain(0.7, this.rivalTone));
    hiss.connect(this.rivalTone);
  }

  /** `pan` -1 links bis 1 rechts, `rate` macht höher und kürzer. */
  play(name: SoundName, volume = 1, pan = 0, rate = 1): void {
    const buffer = this.stock.ready.get(name);
    if (!buffer || volume < 0.02 || !this.live()) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.gain(VOLUME[name] * Math.min(1, volume));
    if (pan === 0) source.connect(gain).connect(this.shots);
    else {
      const panner = this.context.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      source.connect(gain).connect(panner).connect(this.shots);
    }
    source.start();
  }

  /** Führt die Dauergeräusche nach. 30-mal in der Sekunde reicht, dazwischen gleiten sie von selbst. */
  drive(d: Drive): void {
    if (!this.live()) return;
    const on = d.alive ? 1 : 0;
    const speed = Math.min(1.5, d.speed);
    const push = Math.max(d.throttle, d.boost);
    // In der Luft fehlt die Fahrbahn als Widerstand, die Turbine dreht hoch
    const revs = 62 + 64 * speed + 10 * d.throttle + 20 * d.boost + (d.airborne ? 12 : 0);
    this.hum.forEach((o, i) => this.to(o.frequency, revs * HUM_PARTS[i]!, 0.09));
    this.to(this.humTone.frequency, 260 + 620 * speed + 420 * push + 900 * d.boost, 0.08);
    this.to(this.humGain.gain, on * (0.10 + 0.05 * speed + 0.08 * push), on ? 0.07 : 0.02);
    this.whine.forEach((o, i) => this.to(o.frequency, revs * WHINE_PARTS[i]!, 0.11));
    this.to(this.whineGain.gain, on * (0.02 + 0.045 * Math.min(1, speed) + 0.03 * d.boost), 0.1);
    this.to(this.jetTone.frequency, 380 + 760 * speed + 1100 * d.boost, 0.08);
    this.to(this.jetGain.gain, on * (0.05 + 0.20 * push + 0.55 * d.boost), 0.08);
    this.to(this.windTone.frequency, 600 + 1500 * speed + (d.airborne ? 500 : 0), 0.15);
    this.to(this.windGain.gain, on * Math.min(1.2, speed * speed) * (0.20 + 0.22 * d.draft + (d.airborne ? 0.20 : 0)), 0.12);
    this.to(this.scrapeGain.gain, on && d.scraping ? 2.6 : 0, d.scraping ? 0.015 : 0.05);
    this.to(this.chargeGain.gain, on && d.recharging ? 0.42 : 0, 0.06);
    this.to(this.rival.frequency, 78 * d.doppler, 0.06);
    this.to(this.rivalTone.frequency, 760 * d.doppler, 0.06);
    this.to(this.rivalGain.gain, 1.1 * d.rival, 0.08);
    this.to(this.rivalPan.pan, d.side, 0.06);
  }

  /** Lässt schnell verklingen, was noch nachhallt, etwa die Explosion nach R. */
  hush(): void {
    this.to(this.shots.gain, 0, 0.04);
    this.shots = this.gain(SHOTS, this.limit);
  }

  private to(param: AudioParam, value: number, lag: number): void {
    param.setTargetAtTime(value, this.context.currentTime, lag);
  }

  private gain(value: number, to?: AudioNode | AudioParam): GainNode {
    const node = this.context.createGain();
    node.gain.value = value;
    if (to instanceof AudioNode) node.connect(to);
    else if (to) node.connect(to);
    return node;
  }

  private filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode): BiquadFilterNode {
    const node = this.context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  }

  private osc(type: OscillatorType, to: AudioNode): OscillatorNode {
    const node = this.context.createOscillator();
    node.type = type;
    node.connect(to);
    node.start();
    return node;
  }
}
