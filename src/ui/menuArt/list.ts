// The pictures behind the start menu, and where in each the eye goes. Written by tools/menuart.mjs from tools/menuart/pictures.json:
// change them there, not here.
import clash from './clash.webp';
import hover from './hover.webp';
import mast from './mast.webp';
import collapse from './collapse.webp';
import stripped from './stripped.webp';
import stall from './stall.webp';
import duel from './duel.webp';
import ledge from './ledge.webp';
import topple from './topple.webp';
import lance from './lance.webp';
import flight from './flight.webp';
import cliff from './cliff.webp';

export interface ArtPicture { src: string; /** Where the eye goes, as shares of width and height. */ x: number; y: number }

export const ART: readonly ArtPicture[] = [
  { src: clash, x: 0.379, y: 0.462 },
  { src: hover, x: 0.421, y: 0.585 },
  { src: mast, x: 0.533, y: 0.44 },
  { src: collapse, x: 0.464, y: 0.594 },
  { src: stripped, x: 0.45, y: 0.423 },
  { src: stall, x: 0.5, y: 0.45 },
  { src: duel, x: 0.502, y: 0.549 },
  { src: ledge, x: 0.373, y: 0.367 },
  { src: topple, x: 0.475, y: 0.539 },
  { src: lance, x: 0.568, y: 0.562 },
  { src: flight, x: 0.37, y: 0.524 },
  { src: cliff, x: 0.561, y: 0.509 },
];
