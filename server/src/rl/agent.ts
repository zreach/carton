// ============================================================
// Pure RL Afterstate Policy / Value Agent
// Evaluates candidate actions across all Catan stages using V_theta(s')
// ============================================================
import {
  BANK_RESOURCE_MAX,
  COSTS,
  DEFAULT_ROOM_CONFIG,
  RESOURCES,
  applyAction,
  countResources,
  currentP,
  emptyResources,
  getPlayer,
  hasResources,
  legalCityVertices,
  legalRobberHexes,
  legalRoadEdges,
  legalSettlementVertices,
  sanitizeFor,
  tradeRatios,
  type DevCardType,
  type GameAction,
  type GameState,
  type Resource,
  type ResourceMap,
} from '@catan/shared';
import { extractRLFeatures, RL_FEATURE_DIM } from './features.js';
import { RLValueNetwork } from './network.js';
import { TRAINED_RL_WEIGHTS } from './weights.js';

let singletonNet: RLValueNetwork | null = null;

export function getTrainedRLNetwork(): RLValueNetwork {
  if (!singletonNet) {
    singletonNet = new RLValueNetwork();
    if (TRAINED_RL_WEIGHTS) {
      singletonNet.loadJSON(TRAINED_RL_WEIGHTS);
    }
  }
  return singletonNet;
}

const featBuf = new Float32Array(RL_FEATURE_DIM);

/** Evaluates a state `s` for player `pid` in [-1, 1] using the RL Value Network. */
export function evaluateStateRL(s: GameState, pid: string, net: RLValueNetwork = getTrainedRLNetwork()): number {
  const me = getPlayer(s, pid);
  if (!me || !s.board) return -1;
  const vpTarget = s.config?.vpToWin ?? 10;
  if (s.winner === pid || me.totalVP >= vpTarget) return 1.0;
  if (s.winner && s.winner !== pid) return -1.0;
  extractRLFeatures(s, pid, featBuf);
  return net.predict(featBuf);
}

function makeNonCheatingSim(s: GameState, pid: string): GameState {
  const clean = sanitizeFor(s, pid);
  clean.devDeck = Array<DevCardType>(s.devDeckCount).fill('knight');
  clean.log = [];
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

export function generateRLCandidates(s: GameState, pid: string): GameAction[] {
  const me = getPlayer(s, pid);
  if (!me) return [];

  if (s.tradeOffer && s.tradeOffer.from !== pid && s.tradeOffer.responses[pid] === 'pending') {
    const cands: GameAction[] = [{ type: 'respondTrade', accept: false }];
    if (hasResources(me.resources, s.tradeOffer.want)) {
      cands.push({ type: 'respondTrade', accept: true });
    }
    return cands;
  }

  if (s.stage === 'discard') {
    const need = s.discardPending[pid] ?? 0;
    if (need <= 0) return [];
    // Generate 2 distinct smart discard profiles for V_theta to pick between
    const mkDiscard = (preferKeepCity: boolean): ResourceMap => {
      const keep = preferKeepCity ? COSTS.city : COSTS.settlement;
      const left = { ...me.resources };
      const out = emptyResources();
      for (let i = 0; i < need; i++) {
        let bestR: Resource = 'wood';
        let bestSc = -999;
        for (const r of RESOURCES) {
          if (left[r] <= 0) continue;
          const sc = (left[r] - (keep[r] ?? 0)) * 3 + left[r];
          if (sc > bestSc) {
            bestSc = sc;
            bestR = r;
          }
        }
        left[bestR]--;
        out[bestR]++;
      }
      return out;
    };
    return [
      { type: 'discard', resources: mkDiscard(true) },
      { type: 'discard', resources: mkDiscard(false) },
    ];
  }

  if (currentP(s).id !== pid) return [];

  switch (s.stage) {
    case 'setupSettlement':
      return legalSettlementVertices(s, pid).map((vertexId) => ({ type: 'placeSettlement', vertexId }));
    case 'setupRoad':
    case 'roadBuilding':
      return legalRoadEdges(s, pid).map((edgeId) => ({ type: 'placeRoad', edgeId }));
    case 'roll': {
      const cands: GameAction[] = [{ type: 'rollDice' }];
      if (!s.playedDevThisTurn && me.devCards.includes('knight')) {
        cands.push({ type: 'playKnight' });
      }
      return cands;
    }
    case 'moveRobber':
      return legalRobberHexes(s, pid).map((hexId) => ({ type: 'moveRobber', hexId }));
    case 'steal':
      return s.stealCandidates.map((victimId) => ({ type: 'steal', victimId }));
    case 'main': {
      if (s.tradeOffer && s.tradeOffer.from === pid) return [{ type: 'cancelTrade' }];
      const res = me.resources;
      const cands: GameAction[] = [];

      if (me.citiesLeft > 0 && hasResources(res, COSTS.city)) {
        for (const vertexId of legalCityVertices(s, pid)) cands.push({ type: 'buildCity', vertexId });
      }
      const settleVerts = legalSettlementVertices(s, pid);
      if (me.settlementsLeft > 0 && hasResources(res, COSTS.settlement)) {
        for (const vertexId of settleVerts) cands.push({ type: 'placeSettlement', vertexId });
      }
      if (me.roadsLeft > 0 && hasResources(res, COSTS.road) && settleVerts.length <= 1) {
        const roadEdges = legalRoadEdges(s, pid);
        // Cap road branching to 8 to keep per-step RL rollout ultra-fast
        for (const edgeId of roadEdges.slice(0, 8)) cands.push({ type: 'placeRoad', edgeId });
      }
      if (s.devDeckCount > 0 && hasResources(res, COSTS.devCard)) {
        cands.push({ type: 'buyDevCard' });
      }
      if (!s.playedDevThisTurn) {
        if (me.devCards.includes('knight')) cands.push({ type: 'playKnight' });
        if (me.devCards.includes('roadBuilding') && me.roadsLeft > 0 && legalRoadEdges(s, pid).length > 0) {
          cands.push({ type: 'playRoadBuilding' });
        }
        if (me.devCards.includes('yearOfPlenty')) {
          const pairs: [Resource, Resource][] = [
            ['wheat', 'ore'],
            ['wood', 'brick'],
            ['ore', 'ore'],
            ['sheep', 'wheat'],
          ];
          for (const [r1, r2] of pairs) {
            const need = emptyResources();
            need[r1]++;
            need[r2]++;
            if (hasResources(s.bank, need)) {
              cands.push({ type: 'playYearOfPlenty', resources: [r1, r2] });
              break;
            }
          }
        }
        if (me.devCards.includes('monopoly')) {
          let bestR: Resource = 'wheat';
          let bestOut = -1;
          for (const r of RESOURCES) {
            const outCnt = BANK_RESOURCE_MAX - s.bank[r] - res[r];
            if (outCnt > bestOut) {
              bestOut = outCnt;
              bestR = r;
            }
          }
          if (bestOut >= 3) cands.push({ type: 'playMonopoly', resource: bestR });
        }
      }

      // Goal-directed bank/port trades
      const ratios = tradeRatios(s, pid);
      const goals = [COSTS.city, COSTS.settlement, COSTS.devCard, COSTS.road];
      const forceDump = countResources(res) > (s.config?.discardLimit ?? DEFAULT_ROOM_CONFIG.discardLimit);
      const seen = new Set<string>();
      for (const g of goals) {
        const miss = missingFor(res, g);
        for (const getR of RESOURCES) {
          if ((miss[getR] <= 0 && !forceDump) || s.bank[getR] < 1) continue;
          for (const giveR of RESOURCES) {
            if (giveR === getR) continue;
            const keep = miss[getR] > 0 ? (g[giveR] ?? 0) : 1;
            if (res[giveR] - keep >= ratios[giveR]) {
              const k = `${giveR}:${getR}`;
              if (!seen.has(k)) {
                seen.add(k);
                cands.push({ type: 'bankTrade', give: giveR, get: getR });
              }
            }
          }
        }
      }

      cands.push({ type: 'endTurn' });
      return cands;
    }
  }
  return [];
}

/**
 * Pure RL policy selector: evaluates every legal candidate action's afterstate via V_theta(s')
 * and picks via greedy argmax (or Boltzmann softmax / epsilon exploration during training).
 */
export function rlSelectAction(
  s: GameState,
  pid: string,
  opts: {
    net?: RLValueNetwork;
    epsilon?: number;
    temperature?: number;
    rng?: () => number;
  } = {},
): GameAction | null {
  const net = opts.net ?? getTrainedRLNetwork();
  const rng = opts.rng ?? Math.random;
  const eps = opts.epsilon ?? 0;
  const temp = opts.temperature ?? 0;

  const base = makeNonCheatingSim(s, pid);
  const cands = generateRLCandidates(base, pid);
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];

  if (eps > 0 && rng() < eps) {
    return cands[Math.floor(rng() * cands.length)];
  }

  const baseVal = evaluateStateRL(base, pid, net);
  const scores = new Float64Array(cands.length);
  let maxScore = -Infinity;
  let bestIdx = 0;

  for (let i = 0; i < cands.length; i++) {
    const act = cands[i];
    let sc: number;
    if (act.type === 'endTurn') {
      sc = baseVal - 0.004; // tiny nudge to prefer productive free actions before ending turn
    } else if (act.type === 'rollDice') {
      sc = baseVal;
    } else if (act.type === 'respondTrade') {
      if (!act.accept) {
        sc = baseVal;
      } else {
        const sim = fastClone(base);
        const simMe = getPlayer(sim, pid)!;
        const offer = base.tradeOffer!;
        for (const r of RESOURCES) simMe.resources[r] += offer.give[r] - offer.want[r];
        sc = evaluateStateRL(sim, pid, net);
      }
    } else {
      const sim = fastClone(base);
      const res = applyAction(sim, pid, act, rng);
      if (!res.ok) {
        sc = -999;
      } else {
        // Resolve immediate sub-step (e.g. knight -> moveRobber) with 1 greedy step
        if (sim.phase === 'playing' && sim.stage === 'moveRobber' && currentP(sim).id === pid) {
          const rHexes = legalRobberHexes(sim, pid);
          let bestH = rHexes[0];
          let bestHV = -999;
          for (const hid of rHexes) {
            const s2 = fastClone(sim);
            if (applyAction(s2, pid, { type: 'moveRobber', hexId: hid }, rng).ok) {
              const v = evaluateStateRL(s2, pid, net);
              if (v > bestHV) {
                bestHV = v;
                bestH = hid;
              }
            }
          }
          sc = bestHV;
          void bestH;
        } else {
          sc = evaluateStateRL(sim, pid, net);
        }
      }
    }
    scores[i] = sc;
    if (sc > maxScore) {
      maxScore = sc;
      bestIdx = i;
    }
  }

  if (temp <= 0.005) {
    return cands[bestIdx];
  }

  // Boltzmann softmax sampling over top actions
  let sumExp = 0;
  const probs = new Float64Array(cands.length);
  for (let i = 0; i < cands.length; i++) {
    if (scores[i] < -100) {
      probs[i] = 0;
      continue;
    }
    const e = Math.exp(Math.max(-20, (scores[i] - maxScore) / temp));
    probs[i] = e;
    sumExp += e;
  }
  if (sumExp <= 0) return cands[bestIdx];
  let pick = rng() * sumExp;
  for (let i = 0; i < cands.length; i++) {
    pick -= probs[i];
    if (pick <= 0) return cands[i];
  }
  return cands[bestIdx];
}
