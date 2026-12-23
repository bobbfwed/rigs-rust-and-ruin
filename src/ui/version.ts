// How the version is shown to players: "0.0.01". The build's commit hash is not shown.

import { versionDisplay } from '../session/versionText';
import { h } from './dom';

export { versionDisplay };

export function versionTag(version: string): HTMLElement {
  const { text } = versionDisplay(version);
  return h('p', { class: 'version-tag', text, attrs: { 'data-version': text, 'aria-label': `Version ${text}` } });
}
