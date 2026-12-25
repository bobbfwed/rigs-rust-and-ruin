// "Full screen: on / off", for the start menu and the game's own menu; only where there is such a thing.

import type { AppController } from '../app/controller';
import { h } from './dom';
import { icon } from './icons';

/** In the menu it shows what matches will do, during a match what is the case now. */
export function fullScreenButton(ctrl: AppController): HTMLButtonElement | null {
  const fs = ctrl.fullScreen;
  if (!fs?.possible) return null;
  const isOn = (): boolean => (ctrl.screen === 'menu' ? fs.wanted : fs.active), on = isOn();
  return h('button', {
    class: `btn ${on ? 'btn-cool' : 'btn-quiet'} full-screen`, attrs: { 'data-do': 'full-screen', 'aria-pressed': String(on), 'aria-label': 'Full screen' },
    onclick: () => fs.set(!isOn()),
  }, icon(on ? 'shrink' : 'expand'), h('span', { text: `Full screen: ${on ? 'on' : 'off'}` }));
}
