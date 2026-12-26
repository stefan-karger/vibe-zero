import type { Mixer } from '../../audio/mixer';
import type { ChaseCamera } from '../../render/chase-camera';
import type { FrameLook } from '../../render/pipeline';
import type { SimEvent } from '../../sim/ship-sim';
import type { Craft } from './craft';

interface Senses { chase: ChaseCamera; audio: Mixer; craft: Craft; look: FrameLook }

/** Wie sich ein Ereignis der Fahrt anfühlt: Ruck der Kamera, Klang und rotes Aufblitzen. `impact` ist in m/s. */
export function feel(e: SimEvent, { chase, audio, craft, look }: Senses): void {
  switch (e.type) {
    case 'wall':
      chase.bump(Math.min(0.9, e.impact / 60));
      audio.play('wall', 0.3 + e.impact / 50, e.side * 0.5, 1.1 - Math.min(0.25, e.impact / 200));
      look.flash = Math.min(0.5, look.flash + e.impact / 110);
      break;
    case 'hit':
      chase.bump(Math.min(0.6, e.impact / 55));
      audio.play('hit', 0.35 + e.impact / 40, e.side * 0.6);
      look.flash = Math.min(0.4, look.flash + e.impact / 220);
      craft.roll += e.side * Math.min(0.35, e.impact / 90);
      break;
    case 'wave':
      chase.bump(0.2 + 0.8 * e.near);
      audio.play('hit', 0.3 + 0.9 * e.near, e.side * 0.6, 0.7);
      look.flash = Math.min(0.45, look.flash + 0.5 * e.near);
      craft.roll += e.side * 0.5 * e.near;
      break;
    case 'boost':
      chase.kick(1);
      audio.play('boost');
      break;
    case 'dash':
      chase.kick(0.8);
      audio.play('dash');
      break;
    case 'land':
      chase.bump(Math.min(0.6, e.impact / 130));
      audio.play('land', 0.35 + e.impact / 90);
      break;
    case 'lost':
      chase.bump(1);
      audio.play('blast');
      break;
  }
}
