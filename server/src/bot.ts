// ============================================================
// Simple AI bot: opening placement, rolling, robber, basic building
// ============================================================
import {
  COSTS,
  RESOURCES,
  TERRAIN_RESOURCE,
  TOPOLOGY,
  canPlaceSettlement,
  countResources,
  currentP,
  emptyResources,
  getPlayer,
  hasResources,
  legalCityVertices,
  legalRoadEdges,
  legalSettlementVertices,
  pips,
  tradeRatios,
  type GameAction,
  type GameState,
  type Resource,
  type ResourceMap,
} from '@catan/shared';

type RNG = () => number;

function vertexScore(s: GameState, vid: number, pid?: string): number {
  if (!s.board) return 0;
  const v = TOPOLOGY.vertices[vid];
  let score = 0;
  const kinds = new Set<Resource>();
  for (const hid of v.hexes) {
    const hex = s.board.hexes[hid];
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    let p = pips(hex.number);
    if (hid === s.robberHex) p *= 0.4;
    score += p;
    kinds.add(res);
  }
  score += kinds.size * 1.2;
  // complement what we already produce
  if (pid) {
    const owned = new Set<Resource>();
    for (const [id, b] of Object.entries(s.buildings)) {
      if (b.owner !== pid) continue;
      for (const hid of TOPOLOGY.vertices[Number(id)].hexes) {
        const r = TERRAIN_RESOURCE[s.board.hexes[hid].terrain];
        if (r) owned.add(r);
      }
    }
    for (const k of kinds) if (!owned.has(k)) score += 1;
  }
  if (s.board.ports.some((p) => p.vertices.includes(vid))) score += 1;
  return score;
}

function bestBy<T>(items: T[], fn: (t: T) => number): T | undefined {
  let best: T | undefined;
  let bs = -Infinity;
  for (const it of items) {
    const sc = fn(it);
    if (sc > bs) {
      bs = sc;
      best = it;
    }
  }
  return best;
}

function edgeScore(s: GameState, pid: string, eid: number, rng: RNG): number {
  const e = TOPOLOGY.edges[eid];
  let best = 0;
  for (const vid of e.v) {
    const cands = [vid, ...TOPOLOGY.vertices[vid].vertices];
    for (const c of cands) {
      if (canPlaceSettlement(s, pid, c, true)) best = Math.max(best, vertexScore(s, c, pid) * (c === vid ? 1 : 0.8));
    }
  }
  return best + rng() * 0.5;
}

function missingFor(res: ResourceMap, cost: Partial<ResourceMap>): ResourceMap {
  const m = emptyResources();
  for (const r of RESOURCES) m[r] = Math.max(0, (cost[r] ?? 0) - res[r]);
  return m;
}

function chooseDiscard(res: ResourceMap, n: number): ResourceMap {
  const left = { ...res };
  const out = emptyResources();
  for (let i = 0; i < n; i++) {
    const r = bestBy(RESOURCES, (x) => left[x])!;
    left[r]--;
    out[r]++;
  }
  return out;
}

export function botAction(s: GameState, pid: string, rng: RNG = Math.random): GameAction | null {
  const me = getPlayer(s, pid);
  if (!me || s.phase === 'lobby' || s.phase === 'ended') return null;

  // respond to trade offers
  const offer = s.tradeOffer;
  if (offer && offer.from !== pid && offer.responses[pid] === 'pending') {
    const giveCnt = countResources(offer.want);
    const getCnt = countResources(offer.give);
    const can = hasResources(me.resources, offer.want);
    // accept fair or favorable deals that don't drain us
    const accept = can && getCnt >= giveCnt && countResources(me.resources) - giveCnt >= 1 && rng() < 0.75;
    return { type: 'respondTrade', accept };
  }

  if (s.stage === 'discard') {
    const n = s.discardPending[pid];
    return n ? { type: 'discard', resources: chooseDiscard(me.resources, n) } : null;
  }

  if (currentP(s).id !== pid) return null;

  switch (s.stage) {
    case 'setupSettlement': {
      const v = bestBy(legalSettlementVertices(s, pid), (vid) => vertexScore(s, vid, pid) + rng() * 0.3);
      return v === undefined ? null : { type: 'placeSettlement', vertexId: v };
    }
    case 'setupRoad':
    case 'roadBuilding': {
      const e = bestBy(legalRoadEdges(s, pid), (eid) => edgeScore(s, pid, eid, rng));
      return e === undefined ? null : { type: 'placeRoad', edgeId: e };
    }
    case 'roll': {
      const robberHurtsMe = TOPOLOGY.hexes[s.robberHex]?.vertices.some((v) => s.buildings[v]?.owner === pid);
      if (robberHurtsMe && !s.playedDevThisTurn && me.devCards.includes('knight')) return { type: 'playKnight' };
      return { type: 'rollDice' };
    }
    case 'moveRobber': {
      const cands = TOPOLOGY.hexes.filter((h) => h.id !== s.robberHex);
      const target = bestBy(cands, (h) => {
        let sc = 0;
        const hex = s.board!.hexes[h.id];
        for (const vid of h.vertices) {
          const b = s.buildings[vid];
          if (!b) continue;
          if (b.owner === pid) sc -= 20;
          else {
            const opp = getPlayer(s, b.owner)!;
            sc += (b.type === 'city' ? 2 : 1) * (pips(hex.number) + 1) + opp.publicVP * 0.5 + (opp.resourceCount > 0 ? 2 : 0);
          }
        }
        return sc + rng() * 0.5;
      })!;
      return { type: 'moveRobber', hexId: target.id };
    }
    case 'steal': {
      const v = bestBy(s.stealCandidates, (id) => getPlayer(s, id)!.resourceCount + rng());
      return v ? { type: 'steal', victimId: v } : null;
    }
    case 'main':
      return mainPhase(s, pid, rng);
  }
  return null;
}

function mainPhase(s: GameState, pid: string, rng: RNG): GameAction {
  const me = getPlayer(s, pid)!;
  const res = me.resources;

  // cancel our own stale trade offers
  if (s.tradeOffer && s.tradeOffer.from === pid) return { type: 'cancelTrade' };

  // play dev cards
  if (!s.playedDevThisTurn) {
    if (me.devCards.includes('knight') && rng() < 0.5) return { type: 'playKnight' };
    if (me.devCards.includes('yearOfPlenty')) {
      const need = missingFor(res, me.settlementsLeft < 5 && me.citiesLeft > 0 ? COSTS.city : COSTS.settlement);
      const picks = RESOURCES.filter((r) => need[r] > 0 && s.bank[r] > 0);
      const r1 = picks[0] ?? 'wheat';
      const r2 = picks[1] ?? picks[0] ?? 'ore';
      const pick = emptyResources();
      pick[r1]++;
      pick[r2]++;
      if (hasResources(s.bank, pick)) return { type: 'playYearOfPlenty', resources: [r1, r2] };
    }
    if (me.devCards.includes('roadBuilding') && me.roadsLeft >= 2 && legalSettlementVertices(s, pid).length === 0 && legalRoadEdges(s, pid).length)
      return { type: 'playRoadBuilding' };
    if (me.devCards.includes('monopoly')) {
      const r = bestBy(RESOURCES, (x) => s.players.filter((p) => p.id !== pid).length * (4 - res[x]) + rng());
      if (r && rng() < 0.6) return { type: 'playMonopoly', resource: r };
    }
  }

  // city
  if (me.citiesLeft > 0 && hasResources(res, COSTS.city)) {
    const v = bestBy(legalCityVertices(s, pid), (vid) => vertexScore(s, vid));
    if (v !== undefined) return { type: 'buildCity', vertexId: v };
  }
  // settlement
  const legalSettle = legalSettlementVertices(s, pid);
  if (me.settlementsLeft > 0 && hasResources(res, COSTS.settlement) && legalSettle.length) {
    const v = bestBy(legalSettle, (vid) => vertexScore(s, vid, pid))!;
    return { type: 'placeSettlement', vertexId: v };
  }
  // road (only when expanding is needed)
  if (me.roadsLeft > 0 && hasResources(res, COSTS.road) && legalSettle.length === 0) {
    const edges = legalRoadEdges(s, pid);
    const e = bestBy(edges, (eid) => edgeScore(s, pid, eid, rng));
    if (e !== undefined) return { type: 'placeRoad', edgeId: e };
  }
  // dev card
  if (s.devDeckCount > 0 && hasResources(res, COSTS.devCard) && (me.settlementsLeft === 0 || rng() < 0.5)) {
    return { type: 'buyDevCard' };
  }

  // bank / port trade towards a goal
  const goal =
    me.citiesLeft > 0 && legalCityVertices(s, pid).length && res.ore + res.wheat >= 3
      ? COSTS.city
      : legalSettle.length
        ? COSTS.settlement
        : COSTS.road;
  const missing = missingFor(res, goal);
  const ratios = tradeRatios(s, pid);
  const want = RESOURCES.find((r) => missing[r] > 0 && s.bank[r] > 0);
  if (want) {
    const giveR = RESOURCES.find((r) => r !== want && res[r] - (goal[r] ?? 0) >= ratios[r]);
    if (giveR) return { type: 'bankTrade', give: giveR, get: want };
  }
  return { type: 'endTurn' };
}
