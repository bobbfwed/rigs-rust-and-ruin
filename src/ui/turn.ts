// The cover over the whole page while a phone or tablet is held upright: everything here is made for a screen held sideways. Where the browser lets a page turn the
// screen, one tap does it; else it asks for it. (style: app.css, which alone decides when it is seen.)

import type { FullScreen } from '../app/fullScreen';
import { h } from './dom';

export function turnCover(full: FullScreen | undefined): HTMLElement {
  return h('div', { class: 'turn-cover', attrs: { role: 'dialog', 'aria-label': 'Turn your phone sideways' } },
    h('div', { class: 'turn-phone', attrs: { 'aria-hidden': 'true' } }),
    h('p', { text: 'Turn your phone sideways' }),
    full?.canTurn ? h('button', { class: 'btn btn-warm btn-xl', attrs: { 'data-do': 'turn' }, onclick: () => full.turn() }, 'Turn the screen for me') : null);
}
