import { TOPOLOGY } from './hex.js';
import type { Board, HexTile, Port, PortType, Terrain } from './types.js';

export type RNG = () => number;

export function shuffle<T>(arr: T[], rng: RNG = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const TERRAINS: Terrain[] = [
  ...Array<Terrain>(4).fill('forest'),
  ...Array<Terrain>(3).fill('hills'),
  ...Array<Terrain>(4).fill('pasture'),
  ...Array<Terrain>(4).fill('fields'),
  ...Array<Terrain>(3).fill('mountains'),
  'desert',
];

const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

const PORT_TYPES: PortType[] = ['any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore'];

/** Ensures no two red numbers (6 / 8) are on adjacent hexes. */
export function isValidNumberLayout(hexes: HexTile[]): boolean {
  for (const h of hexes) {
    if (h.number !== 6 && h.number !== 8) continue;
    for (const n of TOPOLOGY.hexes[h.id].neighbors) {
      const nn = hexes[n].number;
      if (nn === 6 || nn === 8) return false;
    }
  }
  return true;
}

export function generateBoard(rng: RNG = Math.random): Board {
  const terrains = shuffle(TERRAINS, rng);
  let hexes: HexTile[] = [];
  for (let attempt = 0; attempt < 5000; attempt++) {
    const nums = shuffle(NUMBERS, rng);
    let k = 0;
    hexes = TOPOLOGY.hexes.map((h, i) => ({
      id: h.id,
      q: h.q,
      r: h.r,
      terrain: terrains[i],
      number: terrains[i] === 'desert' ? null : nums[k++],
    }));
    if (isValidNumberLayout(hexes)) break;
  }

  const portTypes = shuffle(PORT_TYPES, rng);
  const ports: Port[] = TOPOLOGY.portSlots.map((slot, i) => {
    const e = TOPOLOGY.edges[slot.edgeId];
    const type = portTypes[i];
    return { id: i, edgeId: e.id, vertices: [e.v[0], e.v[1]], type, ratio: type === 'any' ? 3 : 2 };
  });

  return { hexes, ports };
}
