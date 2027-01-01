// The pictures behind the start menu, and where in each the eye goes. Written by tools/menuart.mjs from tools/menuart/pictures.json:
// change them there, not here.
import duel from './duel.webp';
import tank from './tank.webp';
import ledge from './ledge.webp';
import lance from './lance.webp';
import flight from './flight.webp';
import topple from './topple.webp';
import cliff from './cliff.webp';
import brink from './brink.webp';
import barrage from './barrage.webp';
import burst from './burst.webp';
import slope from './slope.webp';
import uphill from './uphill.webp';

export interface ArtPicture { src: string; /** Where the eye goes, as shares of width and height. */ x: number; y: number }

export const ART: readonly ArtPicture[] = [
  { src: duel, x: 0.502, y: 0.498 },
  { src: tank, x: 0.5, y: 0.5 },
  { src: ledge, x: 0.373, y: 0.367 },
  { src: lance, x: 0.54, y: 0.52 },
  { src: flight, x: 0.37, y: 0.524 },
  { src: topple, x: 0.5, y: 0.5 },
  { src: cliff, x: 0.492, y: 0.488 },
  { src: brink, x: 0.498, y: 0.557 },
  { src: barrage, x: 0.474, y: 0.569 },
  { src: burst, x: 0.409, y: 0.5 },
  { src: slope, x: 0.5, y: 0.5 },
  { src: uphill, x: 0.507, y: 0.504 },
];
