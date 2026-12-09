// ============================================================
// 48-dimensional symmetry-invariant Catan state feature extractor
// Uses ONLY public board information + viewer `pid`'s private hand (zero cheating).
// All features are scaled roughly into [-1, 1] or [0, 1] for stable MLP gradients.
// ============================================================
import {
  BANK_RESOURCE_MAX,
  COSTS,
  DEFAULT_ROOM_CONFIG,
  DEV_DECK_MAX,
  RESOURCES,
  TERRAIN_RESOURCE,
  TOPOLOGY,
  canPlaceSettlement,
  countResources,
  emptyResources,
  getPlayer,
  hasResources,
  pips,
  tradeRatios,
  type GameState,
  type HexTile,
  type Resource,
  type ResourceMap,
} from '@catan/shared';

export const RL_FEATURE_DIM = 48;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function productionPipsFor(s: GameState, pid: string): ResourceMap {
  const out = emptyResources();
  const board = s.board;
  if (!board) return out;
  for (const [vidStr, b] of Object.entries(s.buildings)) {
    if (b.owner !== pid) continue;
    const mult = b.type === 'city' ? 2 : 1;
    for (const hid of TOPOLOGY.vertices[Number(vidStr)].hexes as number[]) {
      const hex: HexTile = board.hexes[hid];
      const res: Resource | null = TERRAIN_RESOURCE[hex.terrain];
      if (!res) continue;
      const p = pips(hex.number) * (hid === s.robberHex ? 0.5 : 1);
      out[res] += mult * p;
    }
  }
  return out;
}

export function extractRLFeatures(s: GameState, pid: string, out = new Float32Array(RL_FEATURE_DIM)): Float32Array {
  out.fill(0);
  const me = getPlayer(s, pid);
  const board = s.board;
  if (!me || !board) return out;

  const cfg = s.config ?? DEFAULT_ROOM_CONFIG;
  const vpTarget = Math.max(6, cfg.vpToWin);
  const opponents = s.players.filter((p) => p.id !== pid);
  const numOpp = Math.max(1, opponents.length);

  // [0..3] Victory point race & game progress
  const maxOppVP = Math.max(0, ...opponents.map((p) => p.publicVP));
  const avgOppVP = opponents.reduce((a, p) => a + p.publicVP, 0) / numOpp;
  const totalBuildings = Object.keys(s.buildings).length;

  out[0] = clamp(me.totalVP / vpTarget, 0, 1.2);
  out[1] = clamp(maxOppVP / vpTarget, 0, 1.2);
  out[2] = clamp((me.totalVP - maxOppVP) / vpTarget, -1, 1);
  out[3] = clamp((me.totalVP - avgOppVP) / vpTarget, -1, 1);

  // [4..8] My expected production pips per resource
  const myProd = productionPipsFor(s, pid);
  let myTotalProd = 0;
  let myKinds = 0;
  for (let i = 0; i < 5; i++) {
    const r = RESOURCES[i];
    out[4 + i] = clamp(myProd[r] / 14, 0, 1.2);
    myTotalProd += myProd[r];
    if (myProd[r] > 0) myKinds++;
  }

  // [9..13] Best opponent production pips per resource
  const oppProds = opponents.map((p) => productionPipsFor(s, p.id));
  let maxOppTotalProd = 0;
  for (const op of oppProds) {
    const tot = op.wood + op.brick + op.sheep + op.wheat + op.ore;
    if (tot > maxOppTotalProd) maxOppTotalProd = tot;
  }
  for (let i = 0; i < 5; i++) {
    const r = RESOURCES[i];
    const maxR = Math.max(0, ...oppProds.map((op) => op[r]));
    out[9 + i] = clamp(maxR / 14, 0, 1.2);
  }

  // [14..17] Aggregate production advantage & pair synergies
  out[14] = clamp((myTotalProd - maxOppTotalProd) / 25, -1, 1);
  out[15] = myKinds / 5;
  out[16] = clamp(Math.min(myProd.wood, myProd.brick) / 8, 0, 1); // road synergy
  out[17] = clamp(Math.min(myProd.wheat, myProd.ore) / 8, 0, 1); // city/dev synergy

  // [18..22] My current hand per resource
  for (let i = 0; i < 5; i++) {
    const r = RESOURCES[i];
    out[18 + i] = clamp(me.resources[r] / 6, 0, 1);
  }

  // [23..28] Hand totals, 7-roll discard exposure, and immediate build affordability
  const handCnt = countResources(me.resources);
  const maxOppCards = Math.max(0, ...opponents.map((p) => p.resourceCount));
  out[23] = clamp(handCnt / 12, 0, 1);
  out[24] = clamp(Math.max(0, handCnt - cfg.discardLimit) / 6, 0, 1);
  out[25] = me.citiesLeft > 0 && hasResources(me.resources, COSTS.city) ? 1 : 0;
  out[26] = me.settlementsLeft > 0 && hasResources(me.resources, COSTS.settlement) ? 1 : 0;
  out[27] = me.roadsLeft > 0 && hasResources(me.resources, COSTS.road) ? 1 : 0;
  out[28] = s.devDeckCount > 0 && hasResources(me.resources, COSTS.devCard) ? 1 : 0;

  // [29..33] Piece inventory & unplayed development cards
  const settlementsBuilt = 5 - me.settlementsLeft;
  const citiesBuilt = 4 - me.citiesLeft;
  const roadsBuilt = 15 - me.roadsLeft;
  const actionDevs = [...me.devCards, ...me.newDevCards].filter((c) => c !== 'victoryPoint').length;
  const maxOppDevs = Math.max(0, ...opponents.map((p) => p.devCardCount));

  out[29] = settlementsBuilt / 5;
  out[30] = citiesBuilt / 4;
  out[31] = roadsBuilt / 15;
  out[32] = clamp(actionDevs / 4, 0, 1);
  out[33] = clamp((actionDevs - maxOppDevs) / 4, -1, 1);

  // [34..37] Longest Road race
  const maxOppRoad = Math.max(0, ...opponents.map((p) => p.longestRoadLength));
  out[34] = clamp(me.longestRoadLength / 10, 0, 1);
  out[35] = clamp((me.longestRoadLength - Math.max(4, maxOppRoad)) / 5, -1, 1);
  out[36] = me.hasLongestRoad ? 1 : 0;
  out[37] = opponents.some((p) => p.hasLongestRoad) ? 1 : 0;

  // [38..41] Largest Army race
  const maxOppKnights = Math.max(0, ...opponents.map((p) => p.playedKnights));
  out[38] = clamp(me.playedKnights / 6, 0, 1);
  out[39] = clamp((me.playedKnights - Math.max(2, maxOppKnights)) / 4, -1, 1);
  out[40] = me.hasLargestArmy ? 1 : 0;
  out[41] = opponents.some((p) => p.hasLargestArmy) ? 1 : 0;

  // [42..44] Port liquidity & market progression
  const ratios = tradeRatios(s, pid);
  const has3to1 = RESOURCES.some((r) => ratios[r] <= 3) ? 1 : 0;
  const num2to1 = RESOURCES.filter((r) => ratios[r] === 2).length;
  let tradeLiquidity = 0;
  for (const r of RESOURCES) tradeLiquidity += myProd[r] / ratios[r];

  out[42] = has3to1;
  out[43] = clamp(num2to1 / 3, 0, 1);
  out[44] = clamp(tradeLiquidity / 10, 0, 1);

  // [45..47] Board expansion potential & robber alignment
  const myRoadVerts = new Set<number>();
  for (const [eidStr, owner] of Object.entries(s.roads)) {
    if (owner !== pid) continue;
    const e = TOPOLOGY.edges[Number(eidStr)];
    myRoadVerts.add(e.v[0]);
    myRoadVerts.add(e.v[1]);
  }
  let readySpots = 0;
  let bestReadyPips = 0;
  let bestOneHopPips = 0;
  for (const v of TOPOLOGY.vertices) {
    if (!canPlaceSettlement(s, pid, v.id, true)) continue;
    let vpips = 0;
    for (const hid of v.hexes) {
      const hex = board.hexes[hid];
      if (TERRAIN_RESOURCE[hex.terrain]) vpips += pips(hex.number);
    }
    if (myRoadVerts.has(v.id)) {
      readySpots++;
      if (vpips > bestReadyPips) bestReadyPips = vpips;
    } else if (v.vertices.some((nv) => myRoadVerts.has(nv) && (!s.buildings[nv] || s.buildings[nv].owner === pid))) {
      if (vpips > bestOneHopPips) bestOneHopPips = vpips;
    }
  }

  let robberScore = 0;
  if (s.robberHex >= 0 && TOPOLOGY.hexes[s.robberHex]) {
    const rHex = board.hexes[s.robberHex];
    const rp = pips(rHex.number) / 5;
    for (const vid of TOPOLOGY.hexes[s.robberHex].vertices) {
      const b = s.buildings[vid];
      if (!b) continue;
      if (b.owner === pid) robberScore -= rp * (b.type === 'city' ? 1 : 0.6);
      else robberScore += rp * 0.5;
    }
  }

  out[45] = clamp(readySpots / 3, 0, 1) * 0.4 + clamp(bestReadyPips / 13, 0, 1) * 0.6;
  out[46] = clamp(bestOneHopPips / 13, 0, 1) * 0.6 + clamp(totalBuildings / 24, 0, 1) * 0.4;
  out[47] = clamp(robberScore, -1, 1) * 0.7 + clamp((handCnt - maxOppCards) / 10, -1, 1) * 0.3;

  void BANK_RESOURCE_MAX;
  void DEV_DECK_MAX;
  return out;
}
