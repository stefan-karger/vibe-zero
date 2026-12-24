import './style.css';
import { readConfig } from './app/config';
import { expose } from './app/debug';
import { Display } from './app/display';
import { Game } from './app/game';
import { loadGlider, loadTrack } from './app/storage';
import { Venues } from './app/venues';
import { Hud } from './game/hud';
import { InputReader } from './game/input';
import { Mixer } from './audio/mixer';
import { Stage } from './game/stage';
import { TouchPads } from './game/touch';
import { Craft } from './screens/race/craft';
import { VEHICLES, type Vehicle } from './vehicles';
import { WORLDS } from './worlds';

const config = readConfig(location.search, import.meta.env.DEV);
const root = document.querySelector<HTMLElement>('#game')!;
const box = document.querySelector<HTMLElement>('#stage')!;
const pads = new TouchPads(root);
const reader = new InputReader(pads, box);
const stage = new Stage(root, box, reader.device);
const display = new Display(document.querySelector<HTMLCanvasElement>('#view')!, config.hdr);

// Der Aufbau hält die Seite an. Vorher soll der Schriftzug zu sehen sein
await new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); setTimeout(done, 100); });

// Vor den Strecken, denn ab hier laden seine Texturen, während sie entstehen. Fehlt der vom letzten Mal oder hängt die Leitung, steht der erste bereit
const wanted = config.vehicle ?? (config.direct ? undefined : VEHICLES.find((v) => v.id === loadGlider())) ?? VEHICLES[0];
const slow = config.vehicle ? new Promise<never>(() => {}) : new Promise<Vehicle>((done) => setTimeout(() => done(VEHICLES[0]), 5000));
const vehicle = await Promise.race([Promise.resolve(wanted.form.load?.()).then(() => wanted, () => VEHICLES[0]), slow]);
const craft = new Craft(vehicle);
display.scene.add(craft.object);

const last = config.direct ? undefined : WORLDS.find((w) => w.id === loadTrack());
const venues = new Venues(display, vehicle, config, config.world ?? last ?? WORLDS[0]!);
const hud = new Hud(root, stage, venues.current.track, vehicle);
const audio = new Mixer(stage.phone);

const game = new Game({ config, vehicle, display, venues, stage, reader, pads, hud, audio, craft }, root);
await game.start();
if (import.meta.env.DEV) expose(game);
