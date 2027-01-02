// "Report a problem": for the settings and the menus of the game, and as a small link on the start menu. Not there where reports lead nowhere.

import type { AppController } from '../app/controller';
import { h } from './dom';
import { icon } from './icons';

const LABEL = 'Report a problem';
export const reportButton = (ctrl: AppController): HTMLButtonElement | null => (ctrl.reports ? h('button', { class: 'btn btn-quiet report-btn', attrs: { 'data-do': 'report' }, onclick: () => ctrl.openReport() }, icon('chat'), h('span', { text: LABEL })) : null);
export const reportLink = (ctrl: AppController): HTMLButtonElement | null => (ctrl.reports ? h('button', { class: 'link-btn', attrs: { 'data-menu': 'report', 'aria-label': LABEL }, onclick: () => ctrl.openReport() }, 'Report', h('span', { class: 'link-rest', text: ' a problem' })) : null);
