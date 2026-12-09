// ============================================================
// Catanatron-inspired Value Function + Multi-Step Forward Beam Search AI
// + Kessoku Band 4 Exclusive Persona Playstyles (togglable)
// + Proactive & Reactive Player-to-Player Trading
// ============================================================
import {
  BANK_RESOURCE_MAX,
  COSTS,
  DEFAULT_ROOM_CONFIG,
  RESOURCES,
  TERRAIN_RESOURCE,
  TOPOLOGY,
  applyAction,
  canPlaceSettlement,
  countResources,
  currentP,
  emptyResources,
  getCharacterByColor,
  getPlayer,
  hasResources,
  legalCityVertices,
  legalRobberHexes,
  legalRoadEdges,
  legalSettlementVertices,
  pips,
  sanitizeFor,
  tradeRatios,
  type CharacterId,
  type DevCardType,
  type GameAction,
  type GameState,
  type HexTile,
  type Resource,
  type ResourceMap,
  type RoomConfig,
} from '@catan/shared';
import { evaluateStateRL, rlSelectAction } from './rl/agent.js';

export type RNG = () => number;

export interface BotContext {
  /** Whether the bot is allowed to initiate a player-to-player trade offer on this step. */
  canProposeTrade?: boolean;
}

interface PersonaMultipliers {
  production: number;
  diversity: number;
  expansion: number;
  cityDev: number;
  longestArmy: number;
  port: number;
  aggression: number;
  hoardPenalty: number;
  trade: number;
  /** Minimum extra benefit required to accept an opponent's trade (0 = fair 1:1 ok, >0 = stingy). */
  tradeEdgeRequired: number;
  /** Preferred focus bias */
  preferDevOverRoad: boolean;
}

const BALANCED_PERSONA: PersonaMultipliers = {
  production: 1,
  diversity: 1,
  expansion: 1,
  cityDev: 1,
  longestArmy: 1,
  port: 1,
  aggression: 1,
  hoardPenalty: 1,
  trade: 1,
  tradeEdgeRequired: 0,
  preferDevOverRoad: false,
};

export const KESSOKU_PERSONAS: Record<CharacterId, PersonaMultipliers> = {
  // 🎸 后藤一里 (Bocchi): 社恐不爱主动找人交易，默默囤麦矿猛抽发展卡 & 骑士大军偷鸡获胜
  bocchi: {
    production: 1.05,
    diversity: 1.0,
    expansion: 0.85,
    cityDev: 1.6,
    longestArmy: 1.75,
    port: 1.15,
    aggression: 0.85,
    hoardPenalty: 1.1,
    trade: 0.15,
    tradeEdgeRequired: 0,
    preferDevOverRoad: true,
  },
  // 🥁 伊地知虹夏 (Nijika): 全能稳健队长，极致重视高概率产能、五资源均衡互补与城市升级
  nijika: {
    production: 1.45,
    diversity: 1.5,
    expansion: 1.1,
    cityDev: 1.35,
    longestArmy: 1.1,
    port: 1.05,
    aggression: 1.0,
    hoardPenalty: 1.05,
    trade: 1.1,
    tradeEdgeRequired: 0,
    preferDevOverRoad: false,
  },
  // 🎸 山田凉 (Ryo): 冷酷金融贝斯手，抢占 2:1/3:1 港口 + 交易挑剔宰客 + 紧盯市场外流资源憋垄断收割
  ryo: {
    production: 1.15,
    diversity: 0.95,
    expansion: 0.95,
    cityDev: 1.4,
    longestArmy: 1.15,
    port: 1.95,
    aggression: 1.4,
    hoardPenalty: 1.35,
    trade: 0.8,
    tradeEdgeRequired: 0.35,
    preferDevOverRoad: true,
  },
  // 🎤 喜多郁代 (Kita): 闪耀社交达人，热衷主动发起玩家间交易 + 高速铺路抢占新村位与最长道路
  kita: {
    production: 1.15,
    diversity: 1.15,
    expansion: 1.6,
    cityDev: 0.95,
    longestArmy: 1.65,
    port: 1.0,
    aggression: 1.05,
    hoardPenalty: 0.95,
    trade: 1.75,
    tradeEdgeRequired: -0.1,
    preferDevOverRoad: false,
  },
};

function getEffectiveWeights(s: GameState, pid: string) {
  const cfg: RoomConfig = s.config ?? DEFAULT_ROOM_CONFIG;
  const idx = Math.max(0, s.players.findIndex((p) => p.id === pid));
  const p = s.players[idx];
  const ch = getCharacterByColor(p?.color ?? '', idx);
  const pm = cfg.enablePersonaStrategy ? KESSOKU_PERSONAS[ch.id] : BALANCED_PERSONA;
  return {
    cfg,
    charId: ch.id,
    pm,
    wProd: cfg.weightProduction * pm.production,
    wDiv: cfg.weightDiversity * pm.diversity,
    wExp: cfg.weightExpansion * pm.expansion,
    wCityDev: cfg.weightCityDev * pm.cityDev,
    wLongArmy: cfg.weightLongestArmy * pm.longestArmy,
    wPort: cfg.weightPort * pm.port,
    wAggro: cfg.weightAggression * pm.aggression,
    wHoard: cfg.weightHoardPenalty * pm.hoardPenalty,
    tradeRate: Math.min(1, cfg.aiTradeWillingness * pm.trade),
  };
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

function playerProductionPips(s: GameState, pid: string): ResourceMap {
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
      const p: number = pips(hex.number) * (hid === s.robberHex ? 0.55 : 1);
      out[res] += mult * p;
    }
  }
  return out;
}

function vertexIntrinsicScore(
  s: GameState,
  vid: number,
  pid: string,
  w: ReturnType<typeof getEffectiveWeights>,
  curProd?: ResourceMap,
): number {
  if (!s.board) return 0;
  const prod = curProd ?? playerProductionPips(s, pid);
  const v = TOPOLOGY.vertices[vid];
  let pipScore = 0;
  const kinds = new Set<Resource>();

  for (const hid of v.hexes) {
    const hex = s.board.hexes[hid];
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    let p = pips(hex.number);
    if (hid === s.robberHex) p *= 0.55;
    // Persona resource affinity
    if (w.cfg.enablePersonaStrategy) {
      if ((w.charId === 'bocchi' || w.charId === 'ryo') && (res === 'wheat' || res === 'ore')) p *= 1.18;
      if (w.charId === 'kita' && (res === 'wood' || res === 'brick')) p *= 1.18;
    }
    pipScore += p;
    kinds.add(res);
  }

  let score = pipScore * w.wProd + kinds.size * 1.35 * w.wDiv;

  // Complementarity: missing resources get a strong boost
  for (const k of kinds) {
    if (prod[k] <= 0.01) score += 1.8 * w.wDiv;
    else if (prod[k] < 3) score += 0.6 * w.wDiv;
  }

  // Port synergy
  const port = s.board.ports.find((pt) => pt.vertices.includes(vid));
  if (port) {
    if (port.type === 'any') score += 1.3 * w.wPort;
    else {
      const strongProd = prod[port.type] >= 4 || kinds.has(port.type);
      score += (strongProd ? 2.4 : 0.9) * w.wPort;
    }
  }
  return score;
}

// ============================================================
// CATANATRON-STYLE BOARD STATE VALUE FUNCTION
// ============================================================
export function evaluateState(s: GameState, pid: string): number {
  const me = getPlayer(s, pid);
  if (!me || !s.board) return -1e9;
  const w = getEffectiveWeights(s, pid);

  // 1. Immediate win check
  if (s.winner === pid || me.totalVP >= w.cfg.vpToWin) return 100_000 + me.totalVP * 100;
  if (s.winner && s.winner !== pid) return -100_000;

  let val = 0;

  // 2. Victory points (settlements, cities, longest road, largest army, VP dev cards)
  val += me.totalVP * 115;

  // 3. Production & resource synergy
  const prod = playerProductionPips(s, pid);
  let prodTotal = 0;
  let kindsProduced = 0;
  for (const r of RESOURCES) {
    if (prod[r] > 0) {
      kindsProduced++;
      // Concave utility rewards balanced production while valuing high pips
      prodTotal += Math.sqrt(prod[r]) * 7.5 + prod[r] * 1.8;
    }
  }
  // Road synergy (wood + brick) & City/Dev synergy (wheat + ore)
  const roadPair = Math.min(prod.wood, prod.brick);
  const cityPair = Math.min(prod.wheat, prod.ore);
  val += (prodTotal + roadPair * 1.4 + cityPair * 1.8) * w.wProd;
  val += kindsProduced * 6.5 * w.wDiv;

  // 4. Cities & Development tech
  const citiesBuilt = 4 - me.citiesLeft;
  const settlementsBuilt = 5 - me.settlementsLeft;
  val += settlementsBuilt * 16 * w.wExp;
  val += citiesBuilt * 22 * w.wCityDev;

  const allDevs = [...me.devCards, ...me.newDevCards];
  for (const c of allDevs) {
    if (c === 'victoryPoint') continue; // already counted in totalVP
    if (c === 'monopoly') val += 15 * w.wCityDev;
    else if (c === 'roadBuilding' || c === 'yearOfPlenty') val += 14 * w.wCityDev;
    else if (c === 'knight') val += 11 * (w.wCityDev * 0.5 + w.wLongArmy * 0.5);
  }

  // 5. Reachable open settlement spots (0-hop ready to build, 1-hop one road away)
  const myRoadVerts = new Set<number>();
  const oppRoadVerts = new Set<number>();
  for (const [eidStr, owner] of Object.entries(s.roads)) {
    const e = TOPOLOGY.edges[Number(eidStr)];
    if (owner === pid) {
      myRoadVerts.add(e.v[0]);
      myRoadVerts.add(e.v[1]);
    } else {
      oppRoadVerts.add(e.v[0]);
      oppRoadVerts.add(e.v[1]);
    }
  }

  let bestReadySpot = 0;
  let secondReadySpot = 0;
  let bestOneHopSpot = 0;
  for (const v of TOPOLOGY.vertices) {
    if (!canPlaceSettlement(s, pid, v.id, true)) continue;
    const sc = vertexIntrinsicScore(s, v.id, pid, w, prod);
    if (myRoadVerts.has(v.id)) {
      const contested = oppRoadVerts.has(v.id) ? 1.25 : 1.0;
      const valSpot = sc * contested;
      if (valSpot > bestReadySpot) {
        secondReadySpot = bestReadySpot;
        bestReadySpot = valSpot;
      } else if (valSpot > secondReadySpot) {
        secondReadySpot = valSpot;
      }
    } else if (v.vertices.some((nv) => myRoadVerts.has(nv) && (!s.buildings[nv] || s.buildings[nv].owner === pid))) {
      if (sc > bestOneHopSpot) bestOneHopSpot = sc;
    }
  }
  val += (bestReadySpot * 1.9 + secondReadySpot * 0.8 + bestOneHopSpot * 0.75) * w.wExp;
  val += (15 - me.roadsLeft) * 2.2 * w.wExp;

  // 6. Longest Road & Largest Army race
  const opponents = s.players.filter((p) => p.id !== pid);
  const maxOppRoad = Math.max(0, ...opponents.map((p) => p.longestRoadLength));
  const maxOppKnights = Math.max(0, ...opponents.map((p) => p.playedKnights));

  const roadMargin = me.longestRoadLength - Math.max(4, maxOppRoad);
  val += (me.longestRoadLength * 3.8 + Math.max(-2, Math.min(3, roadMargin)) * 8.5) * w.wLongArmy;

  const armyMargin = me.playedKnights - Math.max(2, maxOppKnights);
  val += (me.playedKnights * 6.5 + Math.max(-2, Math.min(3, armyMargin)) * 9.5) * w.wLongArmy;

  // 7. Port ownership value
  const ratios = tradeRatios(s, pid);
  for (const r of RESOURCES) {
    if (ratios[r] === 2) val += (6 + prod[r] * 1.6) * w.wPort;
    else if (ratios[r] === 3) val += (2.2 + prod[r] * 0.35) * w.wPort;
  }

  // 8. Hand resource utility & >discardLimit 7-roll risk penalty
  const handCnt = countResources(me.resources);
  // Fractional progress toward city / settlement / devCard
  const progCity =
    me.citiesLeft > 0 && settlementsBuilt > 0
      ? (Math.min(2, me.resources.wheat) + Math.min(3, me.resources.ore)) / 5
      : 0;
  const progSettle =
    me.settlementsLeft > 0 && bestReadySpot > 0
      ? (Math.min(1, me.resources.wood) +
          Math.min(1, me.resources.brick) +
          Math.min(1, me.resources.sheep) +
          Math.min(1, me.resources.wheat)) /
        4
      : 0;
  const progDev = (Math.min(1, me.resources.sheep) + Math.min(1, me.resources.wheat) + Math.min(1, me.resources.ore)) / 3;
  val += handCnt * 1.6 + Math.max(progCity * 14, progSettle * 13, progDev * 8);

  if (handCnt > w.cfg.discardLimit) {
    const excess = handCnt - w.cfg.discardLimit;
    val -= excess * 7.5 * w.wHoard;
  }

  // 9. Opponent leader threat suppression
  let maxLeaderScore = 0;
  for (const opp of opponents) {
    const oppProd = RESOURCES.reduce((acc, r) => acc + playerProductionPips(s, opp.id)[r], 0);
    const threat = opp.publicVP * 16 + oppProd * 1.2 + opp.resourceCount * 0.9;
    if (threat > maxLeaderScore) maxLeaderScore = threat;
  }
  val -= maxLeaderScore * 0.45 * w.wAggro;

  return val;
}

/**
 * Unified board evaluator respecting `config.aiEngine` ('hybrid' | 'rl' | 'heuristic') and `config.rlWeight`:
 * - 'heuristic': 100% Catanatron feature value function (+ Kessoku persona weights if enabled)
 * - 'rl': Trained ResMLP(48->96->48+skip->1) TD(λ) Value Network (scaled to match search score units)
 * - 'hybrid': AlphaZero-style linear blend of (1 - rlWeight) * Heuristic + rlWeight * RL_Value
 */
export function evaluateBoard(s: GameState, pid: string): number {
  const cfg = s.config ?? DEFAULT_ROOM_CONFIG;
  const engine = cfg.aiEngine ?? 'hybrid';
  if (engine === 'heuristic') {
    return evaluateState(s, pid);
  }
  const rlVal = evaluateStateRL(s, pid);
  if (Math.abs(rlVal) >= 0.999) {
    return rlVal > 0 ? 100_000 : -100_000;
  }
  // Map RL V(s) in (-1, 1) onto ~(-320, +1400) scale matching heuristic VP*115 + features
  const rlScaled = (rlVal + 0.55) * 850;
  if (engine === 'rl') {
    if (!cfg.enablePersonaStrategy) return rlScaled;
    // Light 12% persona tie-breaker when persona strategy toggle is ON
    return rlScaled * 0.88 + evaluateState(s, pid) * 0.12;
  }
  const alpha = Math.max(0, Math.min(1, cfg.rlWeight ?? 0.5));
  return (1 - alpha) * evaluateState(s, pid) + alpha * rlScaled;
}

// ============================================================
// NON-CHEATING SEARCH SANDBOX & CANDIDATE ACTION GENERATOR
// ============================================================
function makeSearchState(s: GameState, pid: string): GameState {
  const clean = sanitizeFor(s, pid);
  // Populate dummy dev cards so `buyDevCard` is legal without revealing the real deck order
  clean.devDeck = Array<DevCardType>(s.devDeckCount).fill('knight');
  clean.log = [];
  // Give opponents anonymous placeholder cards matching their public `resourceCount`
  // so robber steal & monopoly heuristics work purely from public info without peeking
  for (const p of clean.players) {
    if (p.id === pid) continue;
    let rem = p.resourceCount;
    let idx = 0;
    while (rem > 0) {
      p.resources[RESOURCES[idx % 5]]++;
      rem--;
      idx++;
    }
  }
  return clean;
}

function fastClone(s: GameState): GameState {
  const c = structuredClone(s);
  c.log = [];
  return c;
}

function missingFor(res: ResourceMap, cost: Partial<ResourceMap>): ResourceMap {
  const m = emptyResources();
  for (const r of RESOURCES) m[r] = Math.max(0, (cost[r] ?? 0) - res[r]);
  return m;
}

/** Public deduction: exact number of resource `r` currently held across ALL opponents! */
export function publicOpponentHolding(s: GameState, pid: string, r: Resource): number {
  const me = getPlayer(s, pid);
  if (!me) return 0;
  return Math.max(0, BANK_RESOURCE_MAX - s.bank[r] - me.resources[r]);
}

function chooseRobberHex(s: GameState, pid: string, rng: RNG): number {
  const w = getEffectiveWeights(s, pid);
  const legal = legalRobberHexes(s, pid);
  const target = bestBy(legal, (hid) => {
    let sc = 0;
    const hex = s.board!.hexes[hid];
    const hInfo = TOPOLOGY.hexes[hid];
    const p = pips(hex.number);
    for (const vid of hInfo.vertices) {
      const b = s.buildings[vid];
      if (!b) continue;
      if (b.owner === pid) sc -= 45;
      else {
        const opp = getPlayer(s, b.owner)!;
        const mult = b.type === 'city' ? 2.2 : 1.0;
        sc += ( mult * (p + 1.5) + opp.publicVP * 1.4 * w.wAggro + (opp.resourceCount > 0 ? 3.5 : 0) );
      }
    }
    return sc + rng() * (0.4 + w.cfg.aiRandomness * 0.5);
  });
  return target ?? legal[0] ?? 0;
}

function generateMainCandidates(s: GameState, pid: string, rng: RNG): GameAction[] {
  const me = getPlayer(s, pid)!;
  const res = me.resources;
  const w = getEffectiveWeights(s, pid);
  const actions: GameAction[] = [];

  if (s.tradeOffer && s.tradeOffer.from === pid) {
    return [{ type: 'cancelTrade' }];
  }

  // 1. Upgrade City (top 3 vertices)
  if (me.citiesLeft > 0 && hasResources(res, COSTS.city)) {
    const verts = legalCityVertices(s, pid)
      .sort((a, b) => vertexIntrinsicScore(s, b, pid, w) - vertexIntrinsicScore(s, a, pid, w))
      .slice(0, 3);
    for (const vertexId of verts) actions.push({ type: 'buildCity', vertexId });
  }

  // 2. Build Settlement (top 4 vertices)
  const legalSettle = legalSettlementVertices(s, pid);
  if (me.settlementsLeft > 0 && hasResources(res, COSTS.settlement) && legalSettle.length) {
    const verts = [...legalSettle]
      .sort((a, b) => vertexIntrinsicScore(s, b, pid, w) - vertexIntrinsicScore(s, a, pid, w))
      .slice(0, 4);
    for (const vertexId of verts) actions.push({ type: 'placeSettlement', vertexId });
  }

  // 3. Build Road (smart pruning: expand when no ready settlement spot, or competing for Longest Road, or Kita!)
  if (me.roadsLeft > 0 && hasResources(res, COSTS.road)) {
    const maxOppRoad = Math.max(0, ...s.players.filter((p) => p.id !== pid).map((p) => p.longestRoadLength));
    const chasingLongest =
      me.longestRoadLength >= 3 && Math.abs(me.longestRoadLength - Math.max(4, maxOppRoad)) <= 2;
    const shouldConsiderRoad =
      legalSettle.length === 0 || chasingLongest || (w.cfg.enablePersonaStrategy && w.charId === 'kita' && legalSettle.length <= 1);
    if (shouldConsiderRoad) {
      const edges = legalRoadEdges(s, pid)
        .sort((a, b) => edgeExpansionScore(s, pid, b, w) - edgeExpansionScore(s, pid, a, w))
        .slice(0, 4);
      for (const edgeId of edges) actions.push({ type: 'placeRoad', edgeId });
    }
  }

  // 4. Buy Dev Card
  if (s.devDeckCount > 0 && hasResources(res, COSTS.devCard)) {
    actions.push({ type: 'buyDevCard' });
  }

  // 5. Play Dev Cards
  if (!s.playedDevThisTurn) {
    if (me.devCards.includes('knight')) {
      actions.push({ type: 'playKnight' });
    }
    if (me.devCards.includes('roadBuilding') && me.roadsLeft >= 1 && legalRoadEdges(s, pid).length > 0) {
      actions.push({ type: 'playRoadBuilding' });
    }
    if (me.devCards.includes('yearOfPlenty')) {
      const targetCost =
        me.citiesLeft > 0 && legalCityVertices(s, pid).length > 0 && res.wheat + res.ore >= 2
          ? COSTS.city
          : legalSettle.length > 0
            ? COSTS.settlement
            : COSTS.devCard;
      const need = missingFor(res, targetCost);
      const neededList: Resource[] = [];
      for (const r of RESOURCES) {
        for (let k = 0; k < need[r]; k++) if (s.bank[r] > k) neededList.push(r);
      }
      const r1 = neededList[0] ?? (s.bank.ore > 0 ? 'ore' : 'wheat');
      const r2 = neededList[1] ?? (s.bank.wheat > (r1 === 'wheat' ? 1 : 0) ? 'wheat' : r1);
      const testNeed = emptyResources();
      testNeed[r1]++;
      testNeed[r2]++;
      if (hasResources(s.bank, testNeed)) {
        actions.push({ type: 'playYearOfPlenty', resources: [r1, r2] });
      }
    }
    if (me.devCards.includes('monopoly')) {
      // Use exact public market scarcity! Ryo waits for >= 4 (or >= 3 late game)
      const bestR = bestBy(RESOURCES, (r) => publicOpponentHolding(s, pid, r) + (res[r] === 0 ? 0.4 : 0));
      if (bestR) {
        const gain = publicOpponentHolding(s, pid, bestR);
        const minGain = w.cfg.enablePersonaStrategy && w.charId === 'ryo' ? 4 : 3;
        if (gain >= minGain || (me.totalVP >= w.cfg.vpToWin - 2 && gain >= 2)) {
          actions.push({ type: 'playMonopoly', resource: bestR });
        }
      }
    }
  }

  // 6. Goal-directed Bank / Port Trades
  const ratios = tradeRatios(s, pid);
  const goals: Partial<ResourceMap>[] = [];
  if (me.citiesLeft > 0 && legalCityVertices(s, pid).length > 0) goals.push(COSTS.city);
  if (me.settlementsLeft > 0 && legalSettle.length > 0) goals.push(COSTS.settlement);
  if (s.devDeckCount > 0) goals.push(COSTS.devCard);
  if (me.roadsLeft > 0 && legalSettle.length === 0) goals.push(COSTS.road);
  // Also dump excess cards if above discard limit!
  const forceDump = countResources(res) > w.cfg.discardLimit;

  const addedTrades = new Set<string>();
  for (const goal of goals) {
    const miss = missingFor(res, goal);
    for (const getR of RESOURCES) {
      if ((miss[getR] <= 0 && !forceDump) || s.bank[getR] < 1) continue;
      for (const giveR of RESOURCES) {
        if (giveR === getR) continue;
        const keep = miss[getR] > 0 ? (goal[giveR] ?? 0) : 1;
        if (res[giveR] - keep >= ratios[giveR]) {
          const key = `${giveR}->${getR}`;
          if (!addedTrades.has(key)) {
            addedTrades.add(key);
            actions.push({ type: 'bankTrade', give: giveR, get: getR });
          }
        }
      }
    }
  }

  // Always include ending turn as baseline horizon
  actions.push({ type: 'endTurn' });
  void rng;
  return actions;
}

/** Resolves forced intermediate stages (like knight -> moveRobber -> steal, or roadBuilding) during search rollouts. */
function autoResolveSubStages(sim: GameState, pid: string, rng: RNG) {
  let guard = 0;
  while (sim.phase === 'playing' && sim.stage !== 'main' && sim.stage !== 'roll' && guard++ < 6) {
    if (currentP(sim).id !== pid) break;
    if (sim.stage === 'moveRobber') {
      applyAction(sim, pid, { type: 'moveRobber', hexId: chooseRobberHex(sim, pid, rng) }, rng);
    } else if (sim.stage === 'steal') {
      const v = bestBy(sim.stealCandidates, (id) => getPlayer(sim, id)?.resourceCount ?? 0);
      if (!v) break;
      applyAction(sim, pid, { type: 'steal', victimId: v }, rng);
    } else if (sim.stage === 'roadBuilding') {
      const w = getEffectiveWeights(sim, pid);
      const e = bestBy(legalRoadEdges(sim, pid), (eid) => edgeExpansionScore(sim, pid, eid, w));
      if (e === undefined) break;
      applyAction(sim, pid, { type: 'placeRoad', edgeId: e }, rng);
    } else {
      break;
    }
  }
}

interface BeamNode {
  state: GameState;
  firstAction: GameAction;
  score: number;
  ended: boolean;
}

function searchBestMainAction(s: GameState, pid: string, rng: RNG): GameAction {
  const cfg = s.config ?? DEFAULT_ROOM_CONFIG;
  const depth = Math.max(1, Math.min(3, cfg.aiSearchDepth));
  const beamWidth = Math.max(4, Math.min(16, cfg.aiBeamWidth));
  const base = makeSearchState(s, pid);

  const rootCands = generateMainCandidates(base, pid, rng);
  if (rootCands.length <= 1) return rootCands[0] ?? { type: 'endTurn' };

  let beam: BeamNode[] = [];
  for (const act of rootCands) {
    if (act.type === 'endTurn') {
      const sc = evaluateBoard(base, pid) + (rng() - 0.5) * cfg.aiRandomness * 6;
      beam.push({ state: base, firstAction: act, score: sc, ended: true });
      continue;
    }
    const sim = fastClone(base);
    const res = applyAction(sim, pid, act, rng);
    if (!res.ok) continue;
    autoResolveSubStages(sim, pid, rng);
    const sc = evaluateBoard(sim, pid) + (rng() - 0.5) * cfg.aiRandomness * 8;
    beam.push({
      state: sim,
      firstAction: act,
      score: sc,
      ended: sim.phase === 'ended' || sim.stage === 'roll' || currentP(sim).id !== pid,
    });
  }

  beam.sort((a, b) => b.score - a.score);
  beam = beam.slice(0, beamWidth);

  for (let d = 2; d <= depth; d++) {
    const nextBeam: BeamNode[] = [];
    for (const node of beam) {
      if (node.ended) {
        nextBeam.push(node);
        continue;
      }
      const cands = generateMainCandidates(node.state, pid, rng);
      for (const act of cands) {
        if (act.type === 'endTurn') {
          nextBeam.push({ ...node, score: evaluateBoard(node.state, pid), ended: true });
          continue;
        }
        const sim = fastClone(node.state);
        const res = applyAction(sim, pid, act, rng);
        if (!res.ok) continue;
        autoResolveSubStages(sim, pid, rng);
        const sc = evaluateBoard(sim, pid) + (rng() - 0.5) * cfg.aiRandomness * 5;
        nextBeam.push({
          state: sim,
          firstAction: node.firstAction,
          score: sc,
          ended: sim.phase === 'ended' || sim.stage === 'roll' || currentP(sim).id !== pid,
        });
      }
    }
    if (!nextBeam.length) break;
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
  }

  return beam[0]?.firstAction ?? { type: 'endTurn' };
}

// ============================================================
// PROACTIVE PLAYER-TO-PLAYER TRADE PROPOSAL
// ============================================================
function maybeProposePlayerTrade(s: GameState, pid: string, rng: RNG): GameAction | null {
  const me = getPlayer(s, pid)!;
  const w = getEffectiveWeights(s, pid);
  if (w.tradeRate <= 0.02 || s.tradeOffer) return null;
  // Need at least one opponent holding cards
  if (!s.players.some((p) => p.id !== pid && p.resourceCount > 0)) return null;
  if (rng() > w.tradeRate) return null;

  const res = me.resources;
  const legalSettle = legalSettlementVertices(s, pid);
  const legalCity = legalCityVertices(s, pid);

  // Don't propose trade if we can already build a city or settlement immediately
  if ((me.citiesLeft > 0 && legalCity.length > 0 && hasResources(res, COSTS.city)) ||
      (me.settlementsLeft > 0 && legalSettle.length > 0 && hasResources(res, COSTS.settlement))) {
    return null;
  }

  const targets: Partial<ResourceMap>[] = [];
  if (me.citiesLeft > 0 && legalCity.length > 0) targets.push(COSTS.city);
  if (me.settlementsLeft > 0 && legalSettle.length > 0) targets.push(COSTS.settlement);
  if (s.devDeckCount > 0) targets.push(COSTS.devCard);
  if (me.roadsLeft > 0 && legalSettle.length === 0) targets.push(COSTS.road);

  const ratios = tradeRatios(s, pid);

  for (const goal of targets) {
    const miss = missingFor(res, goal);
    const totalMiss = countResources(miss);
    if (totalMiss !== 1) continue; // Propose crisp, high-success trades when 1 card away from a build!
    const wantR = RESOURCES.find((r) => miss[r] === 1)!;
    // Only trade with players if opponents actually hold this resource in circulation
    if (publicOpponentHolding(s, pid, wantR) <= 0) continue;

    // Pick our richest surplus resource not needed for `goal` (and where we don't already have a 2:1 port)
    const surplus = RESOURCES.filter((r) => r !== wantR && res[r] - (goal[r] ?? 0) >= 1 && ratios[r] > 2)
      .sort((a, b) => res[b] - (goal[b] ?? 0) - (res[a] - (goal[a] ?? 0)));

    if (!surplus.length) continue;
    const giveR = surplus[0];
    const extra = res[giveR] - (goal[giveR] ?? 0);

    const give = emptyResources();
    const want = emptyResources();
    // Generous 2:1 player offer if sitting on lots of surplus (except stingy Ryo!)
    give[giveR] = extra >= 3 && !(w.cfg.enablePersonaStrategy && w.charId === 'ryo') ? 2 : 1;
    want[wantR] = 1;
    return { type: 'offerTrade', give, want };
  }

  return null;
}

// ============================================================
// EDGE EXPANSION & DISCARD HELPERS
// ============================================================
function edgeExpansionScore(
  s: GameState,
  pid: string,
  eid: number,
  w: ReturnType<typeof getEffectiveWeights>,
): number {
  const e = TOPOLOGY.edges[eid];
  let best = 0;
  for (const vid of e.v) {
    const cands = [vid, ...TOPOLOGY.vertices[vid].vertices];
    for (const c of cands) {
      if (canPlaceSettlement(s, pid, c, true)) {
        best = Math.max(best, vertexIntrinsicScore(s, c, pid, w) * (c === vid ? 1.0 : 0.78));
      }
    }
  }
  // Small bonus if connecting extends longest road endpoint
  const extendsChain = e.v.some((vid) =>
    TOPOLOGY.vertices[vid].edges.filter((oe) => oe !== eid && s.roads[oe] === pid).length === 1,
  );
  if (extendsChain) best += 1.8 * w.wLongArmy;
  return best;
}

function chooseSmartDiscard(s: GameState, pid: string, res: ResourceMap, n: number): ResourceMap {
  // Keep cards closest to our highest-priority build goal, discard true surplus first
  const me = getPlayer(s, pid)!;
  const goal =
    me.citiesLeft > 0 && legalCityVertices(s, pid).length > 0
      ? COSTS.city
      : legalSettlementVertices(s, pid).length > 0
        ? COSTS.settlement
        : COSTS.devCard;

  const left = { ...res };
  const out = emptyResources();
  for (let i = 0; i < n; i++) {
    const r = bestBy(RESOURCES, (x) => {
      if (left[x] <= 0) return -999;
      const surplus = left[x] - (goal[x] ?? 0);
      return surplus * 3 + left[x];
    })!;
    left[r]--;
    out[r]++;
  }
  return out;
}

// ============================================================
// PUBLIC ENTRYPOINT
// ============================================================
export function botAction(
  s: GameState,
  pid: string,
  rng: RNG = Math.random,
  ctx: BotContext = {},
): GameAction | null {
  const me = getPlayer(s, pid);
  if (!me || s.phase === 'lobby' || s.phase === 'ended') return null;
  const w = getEffectiveWeights(s, pid);

  // 1. Respond to active player trade offers using ValueFunction delta!
  const offer = s.tradeOffer;
  if (offer && offer.from !== pid && offer.responses[pid] === 'pending') {
    if (!hasResources(me.resources, offer.want) || w.tradeRate <= 0.01) {
      return { type: 'respondTrade', accept: false };
    }
    // Don't feed the imminent winner!
    const proposer = getPlayer(s, offer.from);
    if (proposer && proposer.publicVP >= w.cfg.vpToWin - 2) {
      return { type: 'respondTrade', accept: false };
    }

    const base = makeSearchState(s, pid);
    const valBefore = evaluateBoard(base, pid);
    const sim = fastClone(base);
    // Simulate swapping resources directly for me
    const simMe = getPlayer(sim, pid)!;
    for (const r of RESOURCES) {
      simMe.resources[r] += offer.give[r] - offer.want[r];
    }
    const valAfter = evaluateBoard(sim, pid);
    const delta = valAfter - valBefore;
    const threshold = w.pm.tradeEdgeRequired * 8 - (w.tradeRate - 0.5) * 4;
    const accept = delta >= threshold && rng() < Math.min(0.95, w.tradeRate + 0.25);
    return { type: 'respondTrade', accept };
  }

  // 2. Discard (> discardLimit on a 7)
  if (s.stage === 'discard') {
    const n = s.discardPending[pid];
    return n ? { type: 'discard', resources: chooseSmartDiscard(s, pid, me.resources, n) } : null;
  }

  if (currentP(s).id !== pid) return null;

  // Pure RL mode (when depth === 1 and persona strategy is OFF) can directly invoke the raw RL afterstate policy across all stages!
  if (w.cfg.aiEngine === 'rl' && !w.cfg.enablePersonaStrategy && w.cfg.aiSearchDepth <= 1 && !ctx.canProposeTrade) {
    const rlAct = rlSelectAction(s, pid, {
      temperature: Math.min(0.25, w.cfg.aiRandomness * 0.08),
      rng,
    });
    if (rlAct) return rlAct;
  }

  // 3. Turn stages
  switch (s.stage) {
    case 'setupSettlement': {
      if (w.cfg.aiEngine === 'rl') {
        const rlAct = rlSelectAction(s, pid, { temperature: Math.min(0.15, w.cfg.aiRandomness * 0.05), rng });
        if (rlAct) return rlAct;
      }
      const noise = 0.25 + w.cfg.aiRandomness * 0.6;
      const v = bestBy(legalSettlementVertices(s, pid), (vid) => vertexIntrinsicScore(s, vid, pid, w) + rng() * noise);
      return v === undefined ? null : { type: 'placeSettlement', vertexId: v };
    }
    case 'setupRoad':
    case 'roadBuilding': {
      if (w.cfg.aiEngine === 'rl') {
        const rlAct = rlSelectAction(s, pid, { temperature: Math.min(0.15, w.cfg.aiRandomness * 0.05), rng });
        if (rlAct) return rlAct;
      }
      const noise = 0.2 + w.cfg.aiRandomness * 0.5;
      const e = bestBy(legalRoadEdges(s, pid), (eid) => edgeExpansionScore(s, pid, eid, w) + rng() * noise);
      return e === undefined ? null : { type: 'placeRoad', edgeId: e };
    }
    case 'roll': {
      const robberHurtsMe = TOPOLOGY.hexes[s.robberHex]?.vertices.some((v) => s.buildings[v]?.owner === pid);
      const rushArmy = w.cfg.enablePersonaStrategy && w.charId === 'bocchi' && me.playedKnights >= 1;
      if ((robberHurtsMe || rushArmy) && !s.playedDevThisTurn && me.devCards.includes('knight')) {
        return { type: 'playKnight' };
      }
      return { type: 'rollDice' };
    }
    case 'moveRobber': {
      return { type: 'moveRobber', hexId: chooseRobberHex(s, pid, rng) };
    }
    case 'steal': {
      const v = bestBy(s.stealCandidates, (id) => {
        const opp = getPlayer(s, id)!;
        return opp.publicVP * 2 * w.wAggro + opp.resourceCount + rng();
      });
      return v ? { type: 'steal', victimId: v } : null;
    }
    case 'main': {
      if (ctx.canProposeTrade) {
        const tradeAct = maybeProposePlayerTrade(s, pid, rng);
        if (tradeAct) return tradeAct;
      }
      return searchBestMainAction(s, pid, rng);
    }
  }
  return null;
}
