// "Settings", for the menus of the game.

import type { AppController } from '../../app/controller';
import { h } from '../dom';
import { art } from '../game/pictures';

export const settingsButton = (ctrl: AppController): HTMLButtonElement => h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'settings' }, onclick: () => ctrl.openSettings() }, art('cog'), h('span', { text: 'Settings' }));
