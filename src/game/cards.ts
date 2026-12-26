import type { Session } from '../app/session';
import cupPicture from '../screens/title/cards/cup.webp';
import racePicture from '../screens/title/cards/race.webp';
import timePicture from '../screens/title/cards/time.webp';
import { CUP } from './cup';
import { LEVELS, MODES, type LevelName, type Mode } from './drivers';
import { emblem, medal } from './emblem';
import type { Presses } from './input';
import { ordinal } from './words';

const NAMES = Object.keys(LEVELS) as LevelName[];
const COUNT = ['no races', 'one race', 'two races', 'three races'] as const;
const CARD: Record<Mode, { title: string; line: string; picture: string }> = {
  time: { title: 'Time trial', line: 'You against your best lap', picture: timePicture },
  cup: { title: 'Cup', line: `${CUP.name}, four tracks`, picture: cupPicture },
  race: { title: 'Race', line: 'One track, nineteen rivals', picture: racePicture },
};
const HINTS = {
  keys: [['W A S D', 'Choose'], ['Enter', 'Next'], ['Esc', 'Back']],
  pad: [['Stick', 'Choose'], ['A', 'Next'], ['B', 'Back']],
} as const;

/** Tasten mit Beschriftung darunter. Am Touchscreen braucht es keine. */
export function keyRow(list: readonly (readonly [string, string])[]): string {
  return list.map(([keys, what]) => `<span class="cap"><b>${keys.split(' ').map((k) => `<i>${k}</i>`).join('')}</b>${what}</span>`).join('');
}

/** Was nach einem Bild zu tun ist: weiter mit der Wahl, zurück zum Titel, oder es hat sich nur die Auswahl bewegt. */
export type Verdict = 'go' | 'back' | 'moved' | null;

/**
 * Drei Karten: Zeitfahren, Cup, Rennen. Unter der gewählten steht eine zweite Reihe mit den Klassen, oder bei einem angefangenen
 * Cup, ob es weitergeht. Hoch und runter wechselt die Reihe, links und rechts wählt darin.
 */
export class Cards {
  private readonly root: HTMLElement;
  private readonly session: Session;
  private readonly slots: Record<Mode, HTMLElement>;
  private readonly row: HTMLElement;
  private readonly keys: HTMLElement;
  /** In welcher Reihe links und rechts gerade wählt. */
  private hot: 'cards' | 'row' = 'cards';
  /** Trotz eines angefangenen Cups soll es ein neuer werden. */
  private fresh = false;
  /** Bei einem angefangenen Cup: weiter oder neu. */
  private again = false;
  /** Angetippt oder angeklickt seit dem letzten Bild. */
  private tapped: { mode?: Mode; option?: number; mouse: boolean } | null = null;

  constructor(root: HTMLElement, session: Session) {
    this.root = root.querySelector<HTMLElement>('#modes')!;
    this.session = session;
    this.root.innerHTML = `<div class="hand">${MODES.map((m) => `<div class="slot" data-mode="${m}"><button class="card" tabindex="-1"><span class="scene"><img src="${CARD[m].picture}" alt="" decoding="async" />${m === 'cup' ? '<span class="sign"></span>' : ''}</span><span class="words"><b>${CARD[m].title}</b><span class="line"></span></span></button></div>`).join('')}</div><div class="caps"></div>`;
    this.slots = Object.fromEntries(MODES.map((m) => [m, this.root.querySelector(`[data-mode='${m}']`)!])) as Record<Mode, HTMLElement>;
    this.keys = this.root.querySelector('.caps')!;
    this.row = document.createElement('div');
    this.row.className = 'options';
    for (const m of MODES) this.slots[m].querySelector('.card')!.addEventListener('pointerup', (e) => { this.tapped = { mode: m, mouse: (e as PointerEvent).pointerType === 'mouse' }; });
    this.row.addEventListener('pointerup', (e) => {
      const at = [...this.row.children].indexOf((e.target as Element).closest('button')!);
      if (at >= 0) this.tapped = { option: at, mouse: e.pointerType === 'mouse' };
    });
  }

  /** Teilt sie aus. Danach steht wieder die letzte Wahl vorn. */
  deal(): void {
    this.hot = 'cards';
    this.fresh = this.again = false;
    this.tapped = null;
    this.draw();
  }

  /** Weiter mit dem angefangenen Cup? */
  get resume(): boolean {
    return this.session.mode === 'cup' && this.session.raced > 0 && !this.fresh;
  }

  private get options(): readonly string[] {
    const { mode } = this.session;
    return mode === 'time' ? [] : this.resume ? ['Continue', 'New cup'] : NAMES.map((n) => LEVELS[n].name);
  }

  private get option(): number {
    return this.resume ? Number(this.again) : NAMES.indexOf(this.session.level);
  }

  private set option(at: number) {
    if (this.resume) this.again = at === 1;
    else this.session.choose(this.session.mode, NAMES[at]!);
  }

  update({ step, rise, sure, leave, back }: Presses): Verdict {
    const { tapped, session } = this;
    this.tapped = null;
    if (tapped) return this.tap(tapped);
    if (leave || back) {
      if (!this.fresh) return 'back';
      this.fresh = this.again = false;
      return this.moved();
    }
    if (sure) return this.confirm();
    if (rise) {
      const to = rise > 0 && this.options.length ? 'row' : 'cards';
      if (to === this.hot) return null;
      this.hot = to;
      return this.moved();
    }
    if (!step) return null;
    if (this.hot === 'row') {
      const to = Math.max(0, Math.min(this.options.length - 1, this.option + step));
      if (to === this.option) return null;
      this.option = to;
      return this.moved();
    }
    const to = MODES[MODES.indexOf(session.mode) + step];
    if (!to) return null;
    this.turn(to);
    return this.moved();
  }

  private tap({ mode, option, mouse }: { mode?: Mode; option?: number; mouse: boolean }): Verdict {
    if (mode) {
      // Mit der Maus gibt es keine Taste „Next“, dort geht es mit einem zweiten Klick auf die Karte weiter
      if (mode === this.session.mode) return mouse ? this.confirm() : null;
      this.turn(mode);
      return this.moved();
    }
    const resume = this.resume;
    this.hot = 'row';
    this.option = option!;
    return resume ? this.confirm() : this.moved();
  }

  private turn(mode: Mode): void {
    this.fresh = this.again = false;
    this.hot = 'cards';
    this.session.choose(mode, this.session.level);
  }

  private confirm(): Verdict {
    if (!this.resume || !this.again) return 'go';
    // Erst noch die Klasse, das ist zugleich die Rückfrage
    this.fresh = true;
    this.hot = 'row';
    return this.moved();
  }

  private moved(): Verdict {
    this.draw();
    return 'moved';
  }

  /** Hinweise für das Gerät, mit dem gerade gesteuert wird. */
  layout(device: 'keys' | 'touch' | 'pad'): void {
    this.keys.innerHTML = device === 'touch' ? '' : keyRow(HINTS[device]);
  }

  private draw(): void {
    const { session, slots, row, root } = this;
    const { mode, raced, cup, trophies } = session;
    root.dataset.hot = this.hot;
    for (const m of MODES) slots[m].classList.toggle('on', m === mode);
    const line = (m: Mode): string => {
      if (m !== 'cup' || !cup || raced === 0) return CARD[m].line;
      return this.fresh ? `Ends your cup after ${COUNT[raced]}` : `${LEVELS[cup.level].name}, ${ordinal(session.mine.place)} after ${COUNT[raced]}`;
    };
    for (const m of MODES) slots[m].querySelector('.line')!.textContent = line(m);
    slots.cup.querySelector('.sign')!.innerHTML = raced > 0 && !this.fresh ? emblem({ raced, next: raced, text: String(raced), small: '/4' }) : emblem({ place: 1 });
    const { options, option, resume } = this;
    row.innerHTML = options.map((name, i) => `<button tabindex="-1"${i === option ? ' class="on"' : ''}><span>${name}${mode === 'cup' && !resume ? medal(trophies[NAMES[i]!] ?? 0) : ''}</span></button>`).join('');
    slots[mode].append(row);
  }
}
