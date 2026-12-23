// The maps the host can choose. Stand-ins until the simulation brings its own list: one per way a map
// shrinks (PLAN.md 2.4). The id goes to GameRules.createMatch as MatchSetup.map.

export interface MapInfo { id: string; name: string; note: string }

export const MAPS: readonly MapInfo[] = [
  { id: 'storm', name: 'Storm', note: 'A wall of rust closes in from both sides.' },
  { id: 'crumble', name: 'Crumble', note: 'The outer ground breaks off, round after round.' },
  { id: 'flood', name: 'Flood', note: 'The water rises.' },
  { id: 'open', name: 'Open', note: 'Large, and does not shrink until late.' },
];

export function isMapId(x: unknown): x is string {
  return MAPS.some(m => m.id === x);
}

export function mapName(id: string): string {
  return MAPS.find(m => m.id === id)?.name ?? id;
}
