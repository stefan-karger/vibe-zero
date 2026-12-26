import { Bed } from './bed';
import { dip } from './dip';
import type { SoundName } from './sounds';
import type { Stock } from './stock';

/** Lautstärke der kurzen Klänge und der Dauergeräusche. Das Triebwerk liegt unter der Musik, ein Aufprall darüber. */
const SHOTS = 0.6;
const HUM = 0.31;
/** So weit tritt die Fahrt zurück, während der Ansager spricht und wenn das Rennen vorbei ist. */
const SPOKEN = 0.5;
const DONE = 0.3;
/** Klänge der Fahrt. Alle anderen sagen dem Spieler etwas und bleiben darüber. */
const RIDE: ReadonlySet<string> = new Set(['boost', 'dash', 'wall', 'hit', 'land', 'blast', 'bang', 'pass', 'ring', 'stray', 'wake']);
/** Kanäle, in denen immer nur einer zu hören ist: der Ansager, der Gleiter, der in der Auswahl hereinrollt, und die Strecke, die sich gerade ändert. */
export type Solo = 'voice' | 'roll' | 'wake';

/** Klänge, die es nur als Aufnahme gibt. Bis ihr Paket da ist, bleibt es an ihrer Stelle still, nur für `bang` springt `blast` ein. */
type SampleName = 'bang' | 'pass' | 'ring' | 'up' | 'down'
  | 'three' | 'two' | 'one' | 'start' | 'final' | 'low' | `place-${number}` | `${'roll' | 'stray' | 'crowd' | 'wake'}-${string}`;
export type ShotName = SoundName | SampleName;

/** Was gerade zu hören sein soll, alles 0 bis 1, `speed` relativ zur Höchstgeschwindigkeit. */
export interface Drive {
  /** Der Gleiter ist ganz. Nach einer Explosion schweigt er. */
  alive: boolean;
  /** Er ist im Ziel und rollt nur noch aus. Jetzt gehört der Ton denen, die ihn dort begrüßen. */
  done: boolean;
  speed: number;
  throttle: number;
  boost: number;
  airborne: boolean;
  /** Windschatten. */
  draft: number;
  scraping: boolean;
  recharging: boolean;
  /** Er fährt über das Hindernis dieser Strecke, etwa Eis. */
  hazard: boolean;
  /** Und zwar über Glut. Die ist auch zu hören, wenn er steht. */
  hot: boolean;
  /** Der nächste Gegner: 0 = weit weg, 1 = direkt daneben. */
  rival: number;
  /** Seite, auf der er ist, -1 links bis 1 rechts. */
  side: number;
  /** Tonhöhe durch Annähern und Entfernen, 1 = gleich schnell. */
  doppler: number;
  /** Sein Gleiter. */
  kind: string;
  /** Wie weit sich die Fahrbahn zur Röhre schließt und den Schall zurückwirft. */
  hall: number;
  /** Zuschauer in der Nähe, und auf welcher Seite. */
  stands: number;
  standSide: number;
}

/** Niemand fährt. */
export const PARKED: Readonly<Drive> = {
  alive: false, done: false, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, hazard: false, hot: false,
  rival: 0, side: 0, doppler: 1, kind: '', hall: 0, stands: 0, standSide: 0,
};

/** Lautstärke der kurzen Klänge untereinander. Bei `crowd-mirage` zählt `crowd`, was hier fehlt, liegt bei 1. */
const VOLUME: Record<SoundName, number> & Partial<Record<string, number>> = {
  lamp: 0.85, go: 0.75, boost: 0.55, dash: 0.7, wall: 0.95, hit: 1.1, land: 0.8, blast: 1.2, lap: 0.65, best: 0.7, finish: 0.65, warn: 0.75, danger: 0.8, pick: 1.15,
  bang: 0.95, pass: 1.5, up: 0.55, down: 0.55, stray: 0.4, crowd: 1.7, place: 0.95, three: 0.85, two: 0.85, one: 0.85, start: 1.05, final: 0.95, low: 0.85,
};

/** Tonhöhen im Triebwerk als Vielfache seiner Drehzahl. Die Oktave und das Pfeifen liegen leicht daneben, das macht sie lebendig. */
const HUM_PARTS = [1, 1.5, 2.01] as const;
const WHINE_PARTS = [8.03, 12.05] as const;
/** Zwischen zwei Geräuschen aus der Umgebung vergehen so viele Sekunden, mindestens und höchstens. */
const STRAY = [6, 15] as const;
/** So lange muss ein anderer Gegner der nächste sein, bis er nach seinem eigenen Gleiter klingt, in Sekunden. */
const SWAP = 0.45;

/** Ein kurzer Klang, der noch läuft oder erst kommt, und wann er endet. */
interface Shot { source: AudioBufferSourceNode; gain: GainNode; ends: number }

/**
 * Alles, was der Gleiter und die Welt an Geräuschen machen. Triebwerk, Fahrtwind, Schrammen und Aufladen klingen dauernd und
 * werden nur lauter, leiser, höher und tiefer. Die kurzen Klänge kommen fertig aus dem Vorrat.
 */
export class Soundscape {
  private readonly context: BaseAudioContext;
  private readonly stock: Stock;
  private readonly live: () => boolean;
  private readonly limit: DynamicsCompressorNode;
  /** Alles, was von der Fahrt kommt. Dahinter der Regler für den Ansager. */
  private readonly ride: GainNode;
  private readonly spoken: GainNode;
  private shots: GainNode;
  /** Signale, Ansager und der Gruß im Ziel. */
  private calls: GainNode;
  private readonly hum: OscillatorNode[] = [];
  private readonly humTone: BiquadFilterNode;
  private readonly humGain: GainNode;
  private readonly whine: OscillatorNode[] = [];
  private readonly whineGain: GainNode;
  private readonly jetTone: BiquadFilterNode;
  private readonly jetGain: GainNode;
  private readonly engine: Bed;
  /** Unter Last klingt das Triebwerk heller. */
  private readonly engineTone: BiquadFilterNode;
  private readonly flame: Bed;
  private readonly windTone: BiquadFilterNode;
  private readonly wind: Bed;
  private readonly draft: Bed;
  private readonly hall: Bed;
  private readonly scrape: Bed;
  private readonly charge: Bed;
  private readonly hazard: Bed;
  private readonly rival: Bed;
  private readonly rivalHum: OscillatorNode;
  private readonly rivalPan: StereoPannerNode;
  private readonly air: Bed;
  private readonly stands: Bed;
  private readonly standPan: StereoPannerNode;
  /** Welche Strecke und welcher Gleiter gerade klingen. */
  private place = '';
  private craft = '';
  /** Zuletzt übernommener Stand des Vorrats. */
  private version = -1;
  private strayAt: number = STRAY[0];
  /** Seit wann der Boost brennt. */
  private litAt = -1;
  /** Wann der Gleiter zuletzt über Glut war und wann sie zuletzt aufgezischt hat. */
  private hotAt = -9;
  private hissAt = -9;
  /** Der nächste Gegner, und seit wann er es ist. */
  private kind = '';
  private kindAt = 0;
  private readonly solo: Record<Solo, Shot[]> = { voice: [], roll: [], wake: [] };
  /** Welche Fassung zuletzt an der Reihe war. */
  private readonly turn = new Map<string, number>();
  /** Wann sie zuletzt zu hören war. */
  private readonly heard = new Map<string, number>();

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
    this.spoken = this.gain(1, limit);
    this.ride = this.gain(1, this.spoken);
    this.shots = this.gain(SHOTS, this.ride);
    this.calls = this.gain(SHOTS, limit);
    // Ganz unten gehört der Platz dem Bass der Musik. Und wo es zischt, ermüdet ein Geräusch, das nie aufhört
    const soft = this.filter('highshelf', 2400, 0.7, this.gain(HUM, this.ride));
    soft.gain.value = -6;
    const bed = this.filter('highpass', 70, 0.7, soft);

    const hiss = context.createBufferSource();
    hiss.buffer = stock.hiss;
    hiss.loop = true;
    hiss.start();

    // Triebwerk. Ohne Aufnahme: tiefes Brummen aus Grundton, Quinte und Oktave, darüber das Pfeifen der Turbine und der Strahl
    this.engineTone = this.filter('lowpass', 900, 0.5, bed);
    this.engine = new Bed(context, this.engineTone);
    const { spare } = this.engine;
    this.engine.set(1, 0.01);
    this.humGain = this.gain(0, spare);
    this.humTone = this.filter('lowpass', 300, 2.2, this.humGain);
    for (const [type, level] of [['sawtooth', 0.55], ['sawtooth', 0.3], ['square', 0.25]] as const) this.hum.push(this.osc(type, this.gain(level, this.humTone)));
    this.whineGain = this.gain(0, spare);
    for (const [type, level] of [['triangle', 0.6], ['sine', 0.4]] as const) this.whine.push(this.osc(type, this.gain(level, this.whineGain)));
    this.flame = new Bed(context, bed);
    this.jetGain = this.gain(0, spare);
    this.jetTone = this.filter('bandpass', 400, 0.8, this.jetGain);
    hiss.connect(this.jetTone);

    this.wind = new Bed(context, bed);
    this.windTone = this.filter('bandpass', 900, 0.5, this.wind.spare);
    hiss.connect(this.windTone);
    this.draft = new Bed(context, bed);
    this.hall = new Bed(context, bed);

    // Schrammen. Ohne Aufnahme: Rauschen durch zwei Resonanzen wie Metall auf Beton, dazu ein Rattern
    this.scrape = new Bed(context, bed);
    const rattle = this.gain(0.78, this.scrape.spare);
    const shaker = this.osc('sawtooth', this.gain(0.4, rattle.gain));
    shaker.frequency.value = 37;
    for (const [f, q] of [[1150, 5], [2900, 3]] as const) hiss.connect(this.filter('bandpass', f, q, rattle));

    // Aufladen. Ohne Aufnahme: ein schwebender Akkord, der flimmert
    this.charge = new Bed(context, bed);
    const shimmer = this.gain(0.18, this.charge.spare);
    const pulse = this.osc('sine', this.gain(0.18, shimmer.gain));
    pulse.frequency.value = 9;
    for (const [f, level] of [[329.63, 0.4], [493.88, 0.35], [659.26, 0.3], [1318.5, 0.12]] as const) this.osc('triangle', this.gain(level, shimmer)).frequency.value = f;

    this.hazard = new Bed(context, bed);

    this.rivalPan = context.createStereoPanner();
    this.rivalPan.connect(bed);
    this.rival = new Bed(context, this.rivalPan);
    const rivalTone = this.filter('bandpass', 760, 0.7, this.rival.spare);
    this.rivalHum = this.osc('sawtooth', this.gain(0.7, rivalTone));
    hiss.connect(rivalTone);

    this.air = new Bed(context, bed);
    this.standPan = context.createStereoPanner();
    this.standPan.connect(bed);
    this.stands = new Bed(context, this.standPan);
  }

  /** Strecke und Gleiter, die ab jetzt zu hören sind. */
  visit(place: string): void {
    this.place = place;
    this.version = -1;
  }

  board(craft: string): void {
    this.craft = craft;
    this.version = -1;
  }

  /** Übernimmt Aufnahmen, die seit dem letzten Mal gekommen sind. */
  private adopt(): void {
    const { stock, stock: { loops } } = this;
    if (this.version === stock.version) return;
    this.version = stock.version;
    this.engine.play(loops.get(`engine-${this.craft}`));
    this.flame.play(loops.get('flame'));
    this.wind.play(loops.get('wind'));
    this.draft.play(loops.get('draft'));
    this.hall.play(loops.get('hall'));
    this.scrape.play(loops.get('scrape'));
    this.charge.play(loops.get('charge'));
    this.air.play(loops.get(`air-${this.place}`) ?? null);
    this.stands.play(loops.get(`stands-${this.place}`) ?? null);
    this.hazard.play(loops.get(`hazard-${this.place}`) ?? null);
  }

  /** `pan` -1 links bis 1 rechts, `rate` macht höher und kürzer. */
  play(name: ShotName, volume = 1, pan = 0, rate = 1): void {
    this.shoot(name, volume, pan, rate);
  }

  /**
   * Der Ansager redet sich nicht ins Wort, was er noch zu sagen hat, kommt danach. In den anderen Kanälen geht der vorige Auftritt.
   * Beginnt frühestens in `after` Sekunden. Ergebnis: in wie vielen Sekunden es losgeht und wie lange es dauert.
   */
  perform(solo: Solo, name: ShotName, after = 0): { after: number; seconds: number } | null {
    const now = this.context.currentTime;
    if (solo !== 'voice') this.quiet(solo);
    const queue = this.solo[solo] = this.solo[solo].filter(({ ends }) => ends > now);
    after = Math.max(after, (queue.at(-1)?.ends ?? 0) - now);
    const shot = this.shoot(name, 1, 0, 1, after);
    if (!shot) return null;
    queue.push(shot);
    const seconds = shot.ends - now - after;
    if (solo === 'voice') dip(this.spoken.gain, SPOKEN, now + after, seconds);
    return { after, seconds };
  }

  /** Bricht einen Auftritt ab. */
  quiet(solo: Solo): void {
    const now = this.context.currentTime;
    for (const { source, gain } of this.solo[solo].splice(0)) {
      gain.gain.setTargetAtTime(0, now, 0.04);
      source.stop(now + 0.3);
    }
    if (solo === 'voice') dip(this.spoken.gain, 1, now, 0);
  }

  private shoot(name: ShotName, volume: number, pan: number, rate: number, after = 0): Shot | null {
    const { ready } = this.stock;
    const takes = ready.get(name) ?? (name === 'bang' ? ready.get('blast') : undefined); // ohne Aufnahme knallt es bei Gegnern wie beim Spieler
    if (!takes?.length || volume < 0.02 || !this.live()) return null;
    const turn = ((this.turn.get(name) ?? Math.floor(Math.random() * takes.length)) + 1) % takes.length;
    this.turn.set(name, turn);
    const source = this.context.createBufferSource();
    source.buffer = takes[turn]!;
    // Auch dieselbe Fassung klingt nie zweimal ganz gleich
    source.playbackRate.value = takes.length > 1 ? rate * (0.95 + 0.1 * Math.random()) : rate;
    const kind = name.split('-', 1)[0]!;
    const at = this.context.currentTime + after;
    // Schlag auf Schlag wird der nächste leiser, sonst türmen sie sich
    const crowded = RIDE.has(kind) ? Math.exp(((this.heard.get(name) ?? -Infinity) - at) / 0.4) : 0;
    this.heard.set(name, at);
    const gain = this.gain((VOLUME[name] ?? VOLUME[kind] ?? 1) * Math.min(1, volume) * (1 - 0.35 * crowded));
    const out = RIDE.has(kind) ? this.shots : this.calls;
    if (pan === 0) source.connect(gain).connect(out);
    else {
      const panner = this.context.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      source.connect(gain).connect(panner).connect(out);
    }
    source.start(after ? at : 0);
    return { source, gain, ends: at + source.buffer.duration / source.playbackRate.value };
  }

  /** Führt die Dauergeräusche nach. 30-mal in der Sekunde reicht, dazwischen gleiten sie von selbst. */
  drive(d: Readonly<Drive>): void {
    if (!this.live()) return;
    this.adopt();
    const on = d.alive ? 1 : 0;
    const speed = Math.min(1.5, d.speed);
    const push = Math.max(d.throttle, d.boost);
    this.to(this.ride.gain, d.done ? DONE : 1, 0.35);
    if (this.engine.recorded) {
      // In der Luft fehlt die Fahrbahn als Widerstand, die Turbine dreht hoch
      this.engine.set(on * (0.35 + 0.30 * Math.min(1, speed) + 0.30 * push), on ? 0.07 : 0.02, 0.60 + 0.34 * speed + 0.06 * d.throttle + 0.10 * d.boost + (d.airborne ? 0.07 : 0));
      this.to(this.engineTone.frequency, 600 + 1700 * speed + 1300 * push + 2500 * d.boost, 0.08);
    } else this.hums(d, on, speed, push);
    // Der Schub setzt kräftig ein und lässt dann der Musik wieder Platz
    const now = this.context.currentTime;
    if (d.boost < 0.2) this.litAt = now;
    this.flame.set(on * (this.flame.recorded ? d.boost ** 1.5 * (0.4 + 0.6 * Math.exp(-1.6 * (now - this.litAt))) : 0), 0.06, 0.92 + 0.16 * d.boost);
    if (!this.wind.recorded) this.to(this.windTone.frequency, 600 + 1500 * speed + (d.airborne ? 500 : 0), 0.15);
    const rush = on * Math.min(1.2, speed * speed);
    this.wind.set(rush * (this.wind.recorded ? 0.38 : 0.20) * (d.airborne ? 1.7 : 1), 0.12, 0.75 + 0.35 * speed + (d.airborne ? 0.12 : 0));
    this.draft.set(rush * 1.1 * d.draft, 0.12, 0.9 + 0.3 * speed);
    this.hall.set(on * 0.9 * d.hall * Math.min(1, speed), 0.2, 0.8 + 0.3 * speed);
    this.scrape.set(on && d.scraping ? 1.6 : 0, d.scraping ? 0.015 : 0.05, 0.85 + 0.25 * speed);
    this.charge.set(on && d.recharging ? 1 : 0, 0.06);
    let danger = Math.min(2.2, 2.3 * speed);
    if (d.hot) {
      // Glut zischt beim Darüberfahren kurz auf, das warnt. Danach bleibt sie leiser und nervt nicht. Auch nicht, wer an ihrer Kante pendelt
      if (now - this.hotAt > 1) this.hissAt = now;
      this.hotAt = now;
      danger = Math.max(1, danger) * (1 + Math.exp(-5 * (now - this.hissAt)));
    }
    this.hazard.set(on && d.hazard ? danger : 0, d.hazard ? 0.03 : 0.12, 0.8 + 0.25 * speed);
    this.meet(d);
    this.air.set(0.62 * Math.max(0.16, 1 - 1.4 * speed), 0.4);
    this.stands.set(1.2 * d.stands, 0.12);
    if (d.stands > 0) this.to(this.standPan.pan, d.standSide, 0.08);
    this.stray(speed);
  }

  /** Das Triebwerk, solange seine Aufnahme fehlt. */
  private hums(d: Readonly<Drive>, on: number, speed: number, push: number): void {
    const revs = 62 + 64 * speed + 10 * d.throttle + 20 * d.boost + (d.airborne ? 12 : 0);
    this.to(this.engineTone.frequency, 12_000, 0.05);
    this.hum.forEach((o, i) => this.to(o.frequency, revs * HUM_PARTS[i]!, 0.09));
    this.to(this.humTone.frequency, 260 + 620 * speed + 420 * push + 900 * d.boost, 0.08);
    this.to(this.humGain.gain, on * (0.10 + 0.05 * speed + 0.08 * push), on ? 0.07 : 0.02);
    this.whine.forEach((o, i) => this.to(o.frequency, revs * WHINE_PARTS[i]!, 0.11));
    this.to(this.whineGain.gain, on * (0.02 + 0.045 * Math.min(1, speed) + 0.03 * d.boost), 0.1);
    this.to(this.jetTone.frequency, 380 + 760 * speed + 1100 * d.boost, 0.08);
    this.to(this.jetGain.gain, on * (0.05 + 0.20 * push + 0.55 * d.boost), 0.08);
  }

  /** Der nächste Gegner. Er klingt nach seinem eigenen Gleiter. Im Pulk wechselt der nächste dauernd, da wartet es einen Augenblick. */
  private meet(d: Readonly<Drive>): void {
    this.rival.set(d.rival, 0.08, 0.92 * d.doppler);
    if (!d.rival) return;
    const now = this.context.currentTime;
    if (d.kind !== this.kind) {
      this.kind = d.kind;
      this.kindAt = now;
    }
    if (now - this.kindAt > SWAP || d.rival < 0.1 || !this.rival.recorded) this.rival.play(this.stock.loops.get(`engine-${d.kind}`));
    if (!this.rival.recorded) this.to(this.rivalHum.frequency, 78 * d.doppler, 0.06);
    this.to(this.rivalPan.pan, d.side, 0.06);
  }

  /** Ab und zu kommt etwas vorbei: in der Stadt ein Flugauto, in der Wüste eine Böe, in der Polarnacht reißt fern das Eis, im Stahlwerk fällt der Schmiedehammer. Bei Tempo hörte es niemand. */
  private stray(speed: number): void {
    const now = this.context.currentTime;
    if (speed > 0.2 || !this.place) this.strayAt = Math.max(this.strayAt, now + STRAY[0]);
    if (now < this.strayAt) return;
    this.strayAt = now + STRAY[0] + Math.random() * (STRAY[1] - STRAY[0]);
    this.play(`stray-${this.place}`, 0.35 + 0.3 * Math.random(), 1.4 * Math.random() - 0.7, 0.92 + 0.16 * Math.random());
  }

  /** Lässt schnell verklingen, was noch nachhallt, etwa die Explosion nach R. */
  hush(): void {
    this.quiet('voice');
    this.to(this.shots.gain, 0, 0.04);
    this.to(this.calls.gain, 0, 0.04);
    this.shots = this.gain(SHOTS, this.ride);
    this.calls = this.gain(SHOTS, this.limit);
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
