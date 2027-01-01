// Mute and the volume over everything, for the start menu and the game's own menu. The volume of each kind of sound is in the settings.

import { h } from './dom';
import { setVolume, sound } from './game/sound';
import { icon } from './icons';

export function soundRow(): HTMLElement {
  const face = (): { cls: string; label: string } => ({ cls: `btn ${sound.muted ? 'btn-quiet' : 'btn-cool'} mute`, label: sound.muted ? 'Sound is off' : 'Sound is on' });
  const f = face();
  // (A redraw may keep an older element than the one made here, so the row is found from the event.)
  const paint = (from: Element): void => {
    const row = from.closest('.sound-row');
    const b = row?.querySelector('.mute'), n = face();
    if (!row || !b) return;
    b.className = n.cls;
    b.setAttribute('aria-pressed', String(!sound.muted));
    b.setAttribute('aria-label', n.label);
    b.replaceChildren(icon(sound.muted ? 'muted' : 'sound'));
  };
  return h('div', { class: 'sound-row', attrs: { role: 'group', 'aria-label': 'Sound' } },
    h('button', {
      class: f.cls, attrs: { 'data-do': 'mute', 'aria-pressed': String(!sound.muted), 'aria-label': f.label },
      onclick: (e) => { sound.mute(!sound.muted); sound.ui('order'); paint(e.currentTarget as Element); },
    }, icon(sound.muted ? 'muted' : 'sound')),
    h('input', {
      type: 'range', class: 'level', value: String(Math.round(sound.level * 100)), attrs: { min: '0', max: '100', step: '5', 'aria-label': 'Volume', 'data-do': 'volume' },
      oninput: (e) => { const i = e.currentTarget as HTMLInputElement; if (sound.muted) sound.mute(false); setVolume(Number(i.value) / 100); paint(i); },
      // Let go: a sound at the new volume.
      onchange: () => sound.ui('part'),
    }));
}
