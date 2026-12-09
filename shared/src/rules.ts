// ============================================================
// Authoritative Catan rules engine (pure TS, used by the server;
// the query helpers are also used by the client for highlighting)
// ============================================================
import { generateBoard, shuffle, type RNG } from './board.js';
import { TOPOLOGY } from './hex.js';
import {
  BANK_RESOURCE_MAX,
  COSTS,
  DEFAULT_ROOM_CONFIG,
  DEV_CARD_LABEL,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  RESOURCES,
  RESOURCE_LABEL,
  TERRAIN_RESOURCE,
  countResources,
  emptyResources,
  type DevCardType,
  type GameAction,
  type GameEvent,
  type GameState,
  type Player,
  type ProductionItem,
  type Resource,
  type ResourceMap,
  type AIEngineMode,
  type RoomConfig,
  type Stage,
} from './types.js';

export interface ActionResult {
  ok: boolean;
  error?: string;
  events: GameEvent[];
}

// ------------------------------------------------------------
// Creation / lobby
// ------------------------------------------------------------
export function createGame(roomId: string): GameState {
  return {
    roomId,
    config: { ...DEFAULT_ROOM_CONFIG },
    phase: 'lobby',
    hostId: '',
    players: [],
    board: null,
    buildings: {},
    roads: {},
    robberHex: -1,
    currentPlayer: 0,
    stage: 'setupSettlement',
    setupOrder: [],
    setupStep: 0,
    lastSetupVertex: null,
    dice: null,
    diceRollId: 0,
    devDeck: [],
    devDeckCount: 0,
    bank: {
      wood: BANK_RESOURCE_MAX,
      brick: BANK_RESOURCE_MAX,
      sheep: BANK_RESOURCE_MAX,
      wheat: BANK_RESOURCE_MAX,
      ore: BANK_RESOURCE_MAX,
    },
    discardPending: {},
    stealCandidates: [],
    returnStage: null,
    roadBuildingLeft: 0,
    playedDevThisTurn: false,
    tradeOffer: null,
    winner: null,
    turn: 0,
    log: [],
    logSeq: 0,
    tradeSeq: 0,
    createdAt: Date.now(),
  };
}

function clampNum(v: unknown, min: number, max: number, fallback: number, int = false): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const c = Math.min(max, Math.max(min, n));
  return int ? Math.round(c) : Math.round(c * 100) / 100;
}

export function updateRoomConfig(s: GameState, patch: Partial<RoomConfig>) {
  if (!patch || typeof patch !== 'object') return;
  const cur = s.config;
  const validEngines: AIEngineMode[] = ['hybrid', 'rl', 'heuristic'];
  const aiEngine: AIEngineMode =
    typeof patch.aiEngine === 'string' && validEngines.includes(patch.aiEngine as AIEngineMode)
      ? (patch.aiEngine as AIEngineMode)
      : cur.aiEngine;

  s.config = {
    vpToWin: clampNum(patch.vpToWin, 6, 15, cur.vpToWin, true),
    discardLimit: clampNum(patch.discardLimit, 5, 12, cur.discardLimit, true),
    friendlyRobber: typeof patch.friendlyRobber === 'boolean' ? patch.friendlyRobber : cur.friendlyRobber,

    aiEngine,
    rlWeight: clampNum(patch.rlWeight, 0, 1, cur.rlWeight),

    enablePersonaStrategy:
      typeof patch.enablePersonaStrategy === 'boolean' ? patch.enablePersonaStrategy : cur.enablePersonaStrategy,
    enablePersonaChat: typeof patch.enablePersonaChat === 'boolean' ? patch.enablePersonaChat : cur.enablePersonaChat,
    aiSearchDepth: clampNum(patch.aiSearchDepth, 1, 3, cur.aiSearchDepth, true),
    aiBeamWidth: clampNum(patch.aiBeamWidth, 4, 16, cur.aiBeamWidth, true),
    aiThinkDelayMs: clampNum(patch.aiThinkDelayMs, 300, 2500, cur.aiThinkDelayMs, true),
    aiRandomness: clampNum(patch.aiRandomness, 0, 2, cur.aiRandomness),
    aiTradeWillingness: clampNum(patch.aiTradeWillingness, 0, 1, cur.aiTradeWillingness),

    weightProduction: clampNum(patch.weightProduction, 0.2, 3, cur.weightProduction),
    weightDiversity: clampNum(patch.weightDiversity, 0.2, 3, cur.weightDiversity),
    weightExpansion: clampNum(patch.weightExpansion, 0.2, 3, cur.weightExpansion),
    weightCityDev: clampNum(patch.weightCityDev, 0.2, 3, cur.weightCityDev),
    weightLongestArmy: clampNum(patch.weightLongestArmy, 0.2, 3, cur.weightLongestArmy),
    weightPort: clampNum(patch.weightPort, 0.2, 3, cur.weightPort),
    weightAggression: clampNum(patch.weightAggression, 0.2, 3, cur.weightAggression),
    weightHoardPenalty: clampNum(patch.weightHoardPenalty, 0.2, 3, cur.weightHoardPenalty),
  };
}

export function legalRobberHexes(s: GameState, pid: string): number[] {
  const others = TOPOLOGY.hexes.filter((h) => h.id !== s.robberHex);
  if (!s.config.friendlyRobber) return others.map((h) => h.id);
  const filtered = others.filter((h) => {
    for (const vid of h.vertices) {
      const b = s.buildings[vid];
      if (!b || b.owner === pid) continue;
      const opp = getPlayer(s, b.owner);
      if (opp && opp.publicVP <= 2) return false;
    }
    return true;
  });
  return (filtered.length ? filtered : others).map((h) => h.id);
}

export function addLog(state: GameState, text: string, kind: 'system' | 'chat' = 'system', playerId?: string) {
  state.log.push({ id: ++state.logSeq, ts: Date.now(), kind, playerId, text });
  if (state.log.length > 200) state.log.splice(0, state.log.length - 200);
}

export function addPlayer(
  state: GameState,
  opts: { id: string; name: string; isBot: boolean },
): string | null {
  if (state.phase !== 'lobby') return '游戏已开始，无法加入';
  if (state.players.length >= MAX_PLAYERS) return '房间已满（最多 4 人）';
  const used = new Set(state.players.map((p) => p.color));
  const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
  const player: Player = {
    id: opts.id,
    name: opts.name.slice(0, 16) || '玩家',
    color,
    isBot: opts.isBot,
    connected: true,
    resources: emptyResources(),
    resourceCount: 0,
    devCards: [],
    newDevCards: [],
    devCardCount: 0,
    playedKnights: 0,
    roadsLeft: 15,
    settlementsLeft: 5,
    citiesLeft: 4,
    longestRoadLength: 0,
    hasLongestRoad: false,
    hasLargestArmy: false,
    publicVP: 0,
    totalVP: 0,
  };
  state.players.push(player);
  if (!state.hostId) state.hostId = player.id;
  addLog(state, `${player.name}${opts.isBot ? '（AI）' : ''} 加入了房间`);
  return null;
}

export function removePlayer(state: GameState, id: string) {
  const idx = state.players.findIndex((p) => p.id === id);
  if (idx < 0 || state.phase !== 'lobby') return;
  const [p] = state.players.splice(idx, 1);
  addLog(state, `${p.name} 离开了房间`);
  if (state.hostId === id) {
    const nextHuman = state.players.find((pl) => !pl.isBot);
    state.hostId = nextHuman ? nextHuman.id : '';
  }
}

export function startGame(state: GameState, rng: RNG = Math.random): string | null {
  if (state.phase !== 'lobby') return '游戏已开始';
  if (state.players.length < MIN_PLAYERS) return '至少需要 2 名玩家（可添加 AI 机器人）';
  state.board = generateBoard(rng);
  state.robberHex = state.board.hexes.find((h) => h.terrain === 'desert')!.id;
  const devDeck: DevCardType[] = [
    ...Array<DevCardType>(14).fill('knight'),
    ...Array<DevCardType>(5).fill('victoryPoint'),
    ...Array<DevCardType>(2).fill('roadBuilding'),
    ...Array<DevCardType>(2).fill('yearOfPlenty'),
    ...Array<DevCardType>(2).fill('monopoly'),
  ];
  state.devDeck = shuffle(devDeck, rng);
  state.devDeckCount = state.devDeck.length;
  // random seating order
  state.players = shuffle(state.players, rng);
  const n = state.players.length;
  const forward = Array.from({ length: n }, (_, i) => i);
  state.setupOrder = [...forward, ...[...forward].reverse()];
  state.setupStep = 0;
  state.currentPlayer = state.setupOrder[0];
  state.phase = 'setup';
  state.stage = 'setupSettlement';
  state.turn = 0;
  addLog(state, `游戏开始！开局顺序：${state.players.map((p) => p.name).join(' → ')}，随后蛇形倒序`);
  addLog(state, `轮到 ${currentP(state).name} 放置初始村庄`);
  refreshDerived(state);
  return null;
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
export const currentP = (s: GameState): Player => s.players[s.currentPlayer];
export const getPlayer = (s: GameState, id: string): Player | undefined => s.players.find((p) => p.id === id);

export function hasResources(res: ResourceMap, cost: Partial<ResourceMap>): boolean {
  return RESOURCES.every((r) => res[r] >= (cost[r] ?? 0));
}

function pay(s: GameState, p: Player, cost: Partial<ResourceMap>) {
  for (const r of RESOURCES) {
    const n = cost[r] ?? 0;
    p.resources[r] -= n;
    s.bank[r] += n;
  }
}

function fmtRes(m: Partial<ResourceMap>): string {
  return RESOURCES.filter((r) => (m[r] ?? 0) > 0)
    .map((r) => `${m[r]}${RESOURCE_LABEL[r]}`)
    .join('、');
}

export function isValidResourceMap(m: unknown): m is ResourceMap {
  if (!m || typeof m !== 'object') return false;
  return RESOURCES.every((r) => {
    const v = (m as Record<string, unknown>)[r];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99;
  });
}

// ------------------------------------------------------------
// Placement validation (shared with client)
// ------------------------------------------------------------
export function canPlaceSettlement(s: GameState, pid: string, vid: number, setup: boolean): boolean {
  const v = TOPOLOGY.vertices[vid];
  if (!v || s.buildings[vid]) return false;
  // distance rule: every adjacent vertex must be empty
  if (v.vertices.some((n) => s.buildings[n])) return false;
  if (setup) return true;
  return v.edges.some((e) => s.roads[e] === pid);
}

export function canPlaceRoad(s: GameState, pid: string, eid: number): boolean {
  const e = TOPOLOGY.edges[eid];
  if (!e || s.roads[eid] !== undefined) return false;
  if (s.phase === 'setup') {
    return s.lastSetupVertex !== null && e.v.includes(s.lastSetupVertex);
  }
  return e.v.some((vid) => {
    const b = s.buildings[vid];
    if (b && b.owner === pid) return true;
    if (b && b.owner !== pid) return false; // opponent building blocks connection
    return TOPOLOGY.vertices[vid].edges.some((oe) => oe !== eid && s.roads[oe] === pid);
  });
}

export function canBuildCity(s: GameState, pid: string, vid: number): boolean {
  const b = s.buildings[vid];
  return !!b && b.owner === pid && b.type === 'settlement';
}

export function legalSettlementVertices(s: GameState, pid: string): number[] {
  const setup = s.phase === 'setup';
  return TOPOLOGY.vertices.filter((v) => canPlaceSettlement(s, pid, v.id, setup)).map((v) => v.id);
}

export function legalRoadEdges(s: GameState, pid: string): number[] {
  return TOPOLOGY.edges.filter((e) => canPlaceRoad(s, pid, e.id)).map((e) => e.id);
}

export function legalCityVertices(s: GameState, pid: string): number[] {
  return Object.keys(s.buildings)
    .map(Number)
    .filter((vid) => canBuildCity(s, pid, vid));
}

export function tradeRatios(s: GameState, pid: string): ResourceMap {
  const ratios: ResourceMap = { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 };
  if (!s.board) return ratios;
  for (const port of s.board.ports) {
    const owns = port.vertices.some((v) => s.buildings[v]?.owner === pid);
    if (!owns) continue;
    if (port.type === 'any') {
      for (const r of RESOURCES) ratios[r] = Math.min(ratios[r], 3);
    } else {
      ratios[port.type] = 2;
    }
  }
  return ratios;
}

export function robberVictims(s: GameState, pid: string, hexId: number): string[] {
  const set = new Set<string>();
  for (const vid of TOPOLOGY.hexes[hexId].vertices) {
    const b = s.buildings[vid];
    if (b && b.owner !== pid) {
      const p = getPlayer(s, b.owner);
      if (p && countResources(p.resources) > 0) set.add(b.owner);
    }
  }
  return [...set];
}

// ------------------------------------------------------------
// Longest road / largest army / VP
// ------------------------------------------------------------
export function computeLongestRoad(s: GameState, pid: string): number {
  const visited = new Set<number>();
  const dfs = (vid: number): number => {
    let best = 0;
    for (const eid of TOPOLOGY.vertices[vid].edges) {
      if (s.roads[eid] !== pid || visited.has(eid)) continue;
      const e = TOPOLOGY.edges[eid];
      const other = e.v[0] === vid ? e.v[1] : e.v[0];
      visited.add(eid);
      const b = s.buildings[other];
      const blocked = !!b && b.owner !== pid;
      const len = 1 + (blocked ? 0 : dfs(other));
      visited.delete(eid);
      if (len > best) best = len;
    }
    return best;
  };
  let best = 0;
  const starts = new Set<number>();
  for (const [eid, owner] of Object.entries(s.roads)) {
    if (owner !== pid) continue;
    const e = TOPOLOGY.edges[Number(eid)];
    starts.add(e.v[0]);
    starts.add(e.v[1]);
  }
  for (const v of starts) best = Math.max(best, dfs(v));
  return best;
}

function updateLongestRoad(s: GameState) {
  for (const p of s.players) p.longestRoadLength = computeLongestRoad(s, p.id);
  const holder = s.players.find((p) => p.hasLongestRoad);
  const max = Math.max(0, ...s.players.map((p) => p.longestRoadLength));
  const leaders = s.players.filter((p) => p.longestRoadLength === max);
  let next: Player | undefined;
  if (holder && holder.longestRoadLength >= 5 && holder.longestRoadLength === max) next = holder;
  else if (max >= 5 && leaders.length === 1) next = leaders[0];
  else next = undefined;
  if (next !== holder) {
    for (const p of s.players) p.hasLongestRoad = p === next;
    if (next) addLog(s, `🛣️ ${next.name} 获得「最长道路」（${next.longestRoadLength} 段）`);
    else if (holder) addLog(s, `🛣️ ${holder.name} 失去了「最长道路」`);
  }
}

function updateLargestArmy(s: GameState, p: Player) {
  if (p.playedKnights < 3 || p.hasLargestArmy) return;
  const holder = s.players.find((pl) => pl.hasLargestArmy);
  if (!holder || p.playedKnights > holder.playedKnights) {
    if (holder) holder.hasLargestArmy = false;
    p.hasLargestArmy = true;
    addLog(s, `⚔️ ${p.name} 获得「最大军队」（${p.playedKnights} 名骑士）`);
  }
}

export function victoryPoints(s: GameState, pid: string, includeHidden: boolean): number {
  const p = getPlayer(s, pid);
  if (!p) return 0;
  let vp = 0;
  for (const b of Object.values(s.buildings)) {
    if (b.owner === pid) vp += b.type === 'city' ? 2 : 1;
  }
  if (p.hasLongestRoad) vp += 2;
  if (p.hasLargestArmy) vp += 2;
  if (includeHidden) {
    vp += [...p.devCards, ...p.newDevCards].filter((c) => c === 'victoryPoint').length;
  }
  return vp;
}

export function refreshDerived(s: GameState) {
  for (const p of s.players) {
    p.resourceCount = countResources(p.resources);
    p.devCardCount = p.devCards.length + p.newDevCards.length;
    p.publicVP = victoryPoints(s, p.id, false);
    p.totalVP = victoryPoints(s, p.id, true);
  }
  s.devDeckCount = s.devDeck.length;
}

function checkVictory(s: GameState, events: GameEvent[]) {
  if (s.phase !== 'playing') return;
  refreshDerived(s);
  const p = currentP(s);
  const targetVP = s.config?.vpToWin ?? 10;
  if (p.totalVP >= targetVP) {
    s.phase = 'ended';
    s.winner = p.id;
    s.tradeOffer = null;
    addLog(s, `🏆 ${p.name} 达到 ${p.totalVP} 分（目标 ${targetVP} 分），赢得了卡坦岛！`);
    events.push({ type: 'victory', playerId: p.id });
  }
}

/** Players who currently need to do something (for UI prompts / bots). */
export function pendingActors(s: GameState): string[] {
  if (s.phase === 'lobby' || s.phase === 'ended') return [];
  if (s.stage === 'discard') return Object.keys(s.discardPending);
  return [currentP(s).id];
}

// ------------------------------------------------------------
// Dice production
// ------------------------------------------------------------
function produce(s: GameState, total: number): ProductionItem[] {
  if (!s.board) return [];
  const items: ProductionItem[] = [];
  for (const hex of s.board.hexes) {
    if (hex.number !== total || hex.id === s.robberHex) continue;
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    for (const vid of TOPOLOGY.hexes[hex.id].vertices) {
      const b = s.buildings[vid];
      if (!b) continue;
      items.push({ playerId: b.owner, hexId: hex.id, resource: res, amount: b.type === 'city' ? 2 : 1 });
    }
  }
  const granted: ProductionItem[] = [];
  for (const r of RESOURCES) {
    const its = items.filter((i) => i.resource === r);
    if (!its.length) continue;
    const demand = its.reduce((a, i) => a + i.amount, 0);
    const receivers = new Set(its.map((i) => i.playerId));
    if (demand <= s.bank[r]) {
      for (const it of its) {
        getPlayer(s, it.playerId)!.resources[r] += it.amount;
        s.bank[r] -= it.amount;
        granted.push(it);
      }
    } else if (receivers.size === 1 && s.bank[r] > 0) {
      let left = s.bank[r];
      for (const it of its) {
        const amt = Math.min(left, it.amount);
        if (amt <= 0) break;
        getPlayer(s, it.playerId)!.resources[r] += amt;
        s.bank[r] -= amt;
        left -= amt;
        granted.push({ ...it, amount: amt });
      }
    } else {
      addLog(s, `银行${RESOURCE_LABEL[r]}不足，本次无人获得${RESOURCE_LABEL[r]}`);
    }
  }
  return granted;
}

function stealRandom(s: GameState, thief: Player, victim: Player, rng: RNG, events: GameEvent[]) {
  const pool: Resource[] = [];
  for (const r of RESOURCES) for (let i = 0; i < victim.resources[r]; i++) pool.push(r);
  if (!pool.length) return;
  const r = pool[Math.floor(rng() * pool.length)];
  victim.resources[r]--;
  thief.resources[r]++;
  addLog(s, `🦹 ${thief.name} 从 ${victim.name} 处偷走了 1 张资源`);
  events.push({ type: 'steal', thief: thief.id, victim: victim.id, resource: r });
}

function finishRobber(s: GameState) {
  s.stage = s.returnStage ?? 'main';
  s.returnStage = null;
  s.stealCandidates = [];
}

// ------------------------------------------------------------
// Main reducer
// ------------------------------------------------------------
export function applyAction(s: GameState, pid: string, a: GameAction, rng: RNG = Math.random): ActionResult {
  const events: GameEvent[] = [];
  const fail = (error: string): ActionResult => ({ ok: false, error, events: [] });
  if (!a || typeof a !== 'object' || typeof (a as GameAction).type !== 'string') return fail('无效操作');
  if (s.phase === 'lobby') return fail('游戏尚未开始');
  if (s.phase === 'ended') return fail('游戏已结束');
  const me = getPlayer(s, pid);
  if (!me) return fail('你不在该对局中');

  const isCurrent = currentP(s).id === pid;

  // ----- actions available to non-current players -----
  if (a.type === 'discard') {
    if (s.stage !== 'discard') return fail('当前无需弃牌');
    const need = s.discardPending[pid];
    if (!need) return fail('你无需弃牌');
    if (!isValidResourceMap(a.resources)) return fail('弃牌格式错误');
    if (countResources(a.resources) !== need) return fail(`需要弃掉 ${need} 张牌`);
    if (!hasResources(me.resources, a.resources)) return fail('资源不足');
    pay(s, me, a.resources);
    delete s.discardPending[pid];
    addLog(s, `${me.name} 弃掉了 ${need} 张牌`);
    if (Object.keys(s.discardPending).length === 0) {
      s.stage = 'moveRobber';
      addLog(s, `${currentP(s).name} 请移动强盗`);
    }
    refreshDerived(s);
    return { ok: true, events };
  }

  if (a.type === 'respondTrade') {
    const offer = s.tradeOffer;
    if (!offer) return fail('没有进行中的交易');
    if (offer.from === pid) return fail('不能回应自己的交易');
    if (offer.responses[pid] !== 'pending') return fail('你已回应过该交易');
    const from = getPlayer(s, offer.from)!;
    if (a.accept) {
      if (!hasResources(me.resources, offer.want)) return fail('你的资源不足以完成该交易');
      if (!hasResources(from.resources, offer.give)) {
        s.tradeOffer = null;
        return fail('发起方资源已不足，交易取消');
      }
      for (const r of RESOURCES) {
        from.resources[r] += offer.want[r] - offer.give[r];
        me.resources[r] += offer.give[r] - offer.want[r];
      }
      addLog(s, `🤝 ${from.name} 与 ${me.name} 完成交易：${fmtRes(offer.give)} ⇄ ${fmtRes(offer.want)}`);
      events.push({ type: 'trade', from: from.id, to: me.id });
      s.tradeOffer = null;
    } else {
      offer.responses[pid] = 'rejected';
      if (Object.values(offer.responses).every((v) => v === 'rejected')) {
        addLog(s, `所有玩家拒绝了 ${from.name} 的交易提案`);
        s.tradeOffer = null;
      }
    }
    refreshDerived(s);
    return { ok: true, events };
  }

  if (!isCurrent) return fail('还没轮到你');

  switch (a.type) {
    // ---------------- building ----------------
    case 'placeSettlement': {
      const vid = a.vertexId;
      if (s.phase === 'setup') {
        if (s.stage !== 'setupSettlement') return fail('现在应放置道路');
        if (!canPlaceSettlement(s, pid, vid, true)) return fail('此处不能建村庄（需与其他村庄至少相隔两条边）');
        s.buildings[vid] = { owner: pid, type: 'settlement' };
        me.settlementsLeft--;
        s.lastSetupVertex = vid;
        s.stage = 'setupRoad';
        events.push({ type: 'build', kind: 'settlement', id: vid, playerId: pid });
        if (s.setupStep >= s.players.length && s.board) {
          const prod: ProductionItem[] = [];
          for (const hid of TOPOLOGY.vertices[vid].hexes) {
            const res = TERRAIN_RESOURCE[s.board.hexes[hid].terrain];
            if (res && s.bank[res] > 0) {
              me.resources[res]++;
              s.bank[res]--;
              prod.push({ playerId: pid, hexId: hid, resource: res, amount: 1 });
            }
          }
          if (prod.length) {
            addLog(s, `${me.name} 获得初始资源：${fmtRes(Object.fromEntries(prod.map((p) => [p.resource, prod.filter((x) => x.resource === p.resource).length])))}`);
            events.push({ type: 'setupResources', production: prod });
          }
        }
        addLog(s, `${me.name} 放置了初始村庄`);
      } else {
        if (s.stage !== 'main') return fail('当前阶段不能建造');
        if (me.settlementsLeft <= 0) return fail('村庄已用完');
        if (!hasResources(me.resources, COSTS.settlement)) return fail('资源不足（需要 木+砖+羊+麦）');
        if (!canPlaceSettlement(s, pid, vid, false)) return fail('此处不能建村庄');
        pay(s, me, COSTS.settlement);
        s.buildings[vid] = { owner: pid, type: 'settlement' };
        me.settlementsLeft--;
        addLog(s, `🏠 ${me.name} 建造了村庄`);
        events.push({ type: 'build', kind: 'settlement', id: vid, playerId: pid });
        updateLongestRoad(s);
        checkVictory(s, events);
      }
      break;
    }
    case 'placeRoad': {
      const eid = a.edgeId;
      if (s.phase === 'setup') {
        if (s.stage !== 'setupRoad') return fail('请先放置村庄');
        if (!canPlaceRoad(s, pid, eid)) return fail('初始道路必须连接刚放置的村庄');
        s.roads[eid] = pid;
        me.roadsLeft--;
        events.push({ type: 'build', kind: 'road', id: eid, playerId: pid });
        s.setupStep++;
        s.lastSetupVertex = null;
        updateLongestRoad(s);
        if (s.setupStep >= s.setupOrder.length) {
          s.phase = 'playing';
          s.currentPlayer = s.setupOrder[0];
          s.stage = 'roll';
          s.turn = 1;
          addLog(s, `开局落子完成！${currentP(s).name} 开始第一回合，请掷骰`);
        } else {
          s.currentPlayer = s.setupOrder[s.setupStep];
          s.stage = 'setupSettlement';
          addLog(s, `轮到 ${currentP(s).name} 放置${s.setupStep >= s.players.length ? '第二座' : ''}初始村庄`);
        }
      } else {
        const free = s.stage === 'roadBuilding';
        if (s.stage !== 'main' && !free) return fail('当前阶段不能建造');
        if (me.roadsLeft <= 0) return fail('道路已用完');
        if (!free && !hasResources(me.resources, COSTS.road)) return fail('资源不足（需要 木+砖）');
        if (!canPlaceRoad(s, pid, eid)) return fail('道路必须与你的道路或建筑相连');
        if (!free) pay(s, me, COSTS.road);
        s.roads[eid] = pid;
        me.roadsLeft--;
        addLog(s, `🛤️ ${me.name} 建造了道路${free ? '（道路建设）' : ''}`);
        events.push({ type: 'build', kind: 'road', id: eid, playerId: pid });
        if (free) {
          s.roadBuildingLeft--;
          if (s.roadBuildingLeft <= 0 || me.roadsLeft <= 0 || legalRoadEdges(s, pid).length === 0) {
            s.roadBuildingLeft = 0;
            s.stage = 'main';
          }
        }
        updateLongestRoad(s);
        checkVictory(s, events);
      }
      break;
    }
    case 'buildCity': {
      if (s.phase !== 'playing' || s.stage !== 'main') return fail('当前阶段不能建造');
      if (me.citiesLeft <= 0) return fail('城市已用完');
      if (!hasResources(me.resources, COSTS.city)) return fail('资源不足（需要 2麦+3矿）');
      if (!canBuildCity(s, pid, a.vertexId)) return fail('只能将自己的村庄升级为城市');
      pay(s, me, COSTS.city);
      s.buildings[a.vertexId] = { owner: pid, type: 'city' };
      me.citiesLeft--;
      me.settlementsLeft++;
      addLog(s, `🏰 ${me.name} 将村庄升级为城市`);
      events.push({ type: 'build', kind: 'city', id: a.vertexId, playerId: pid });
      checkVictory(s, events);
      break;
    }

    // ---------------- dice & robber ----------------
    case 'rollDice': {
      if (s.phase !== 'playing' || s.stage !== 'roll') return fail('现在不能掷骰');
      const d1 = 1 + Math.floor(rng() * 6);
      const d2 = 1 + Math.floor(rng() * 6);
      const total = d1 + d2;
      s.dice = [d1, d2];
      s.diceRollId++;
      addLog(s, `🎲 ${me.name} 掷出了 ${d1} + ${d2} = ${total}`);
      let production: ProductionItem[] = [];
      if (total === 7) {
        const limit = s.config?.discardLimit ?? 7;
        s.discardPending = {};
        for (const p of s.players) {
          const c = countResources(p.resources);
          if (c > limit) s.discardPending[p.id] = Math.floor(c / 2);
        }
        s.returnStage = 'main';
        if (Object.keys(s.discardPending).length) {
          s.stage = 'discard';
          const names = Object.keys(s.discardPending).map((id) => getPlayer(s, id)!.name);
          addLog(s, `强盗出没！${names.join('、')} 手牌超过 ${limit} 张，需要弃掉一半`);
        } else {
          s.stage = 'moveRobber';
          addLog(s, `强盗出没！${me.name} 请移动强盗`);
        }
      } else {
        production = produce(s, total);
        s.stage = 'main';
      }
      events.push({ type: 'dice', dice: [d1, d2], total, production, playerId: pid });
      break;
    }
    case 'moveRobber': {
      if (s.stage !== 'moveRobber') return fail('现在不能移动强盗');
      const hid = a.hexId;
      if (!TOPOLOGY.hexes[hid]) return fail('无效地块');
      if (hid === s.robberHex) return fail('强盗必须移动到其他地块');
      if (!legalRobberHexes(s, pid).includes(hid)) return fail('友好强盗已开启：不能封锁 ≤2 分的新手玩家地块');
      const from = s.robberHex;
      s.robberHex = hid;
      events.push({ type: 'robber', from, to: hid, playerId: pid });
      addLog(s, `🦹 ${me.name} 移动了强盗`);
      const victims = robberVictims(s, pid, hid);
      if (victims.length === 0) finishRobber(s);
      else if (victims.length === 1) {
        stealRandom(s, me, getPlayer(s, victims[0])!, rng, events);
        finishRobber(s);
      } else {
        s.stage = 'steal';
        s.stealCandidates = victims;
      }
      break;
    }
    case 'steal': {
      if (s.stage !== 'steal') return fail('现在不能偷取');
      if (!s.stealCandidates.includes(a.victimId)) return fail('不能偷取该玩家');
      stealRandom(s, me, getPlayer(s, a.victimId)!, rng, events);
      finishRobber(s);
      break;
    }

    // ---------------- development cards ----------------
    case 'buyDevCard': {
      if (s.phase !== 'playing' || s.stage !== 'main') return fail('当前阶段不能购买');
      if (!s.devDeck.length) return fail('发展卡已售罄');
      if (!hasResources(me.resources, COSTS.devCard)) return fail('资源不足（需要 羊+麦+矿）');
      pay(s, me, COSTS.devCard);
      const card = s.devDeck.pop()!;
      me.newDevCards.push(card);
      addLog(s, `🃏 ${me.name} 购买了一张发展卡`);
      events.push({ type: 'devCard', playerId: pid, card: 'bought' });
      checkVictory(s, events);
      break;
    }
    case 'playKnight':
    case 'playRoadBuilding':
    case 'playYearOfPlenty':
    case 'playMonopoly': {
      const cardType: DevCardType =
        a.type === 'playKnight'
          ? 'knight'
          : a.type === 'playRoadBuilding'
            ? 'roadBuilding'
            : a.type === 'playYearOfPlenty'
              ? 'yearOfPlenty'
              : 'monopoly';
      if (s.phase !== 'playing') return fail('当前阶段不能使用发展卡');
      const allowed: Stage[] = cardType === 'knight' ? ['roll', 'main'] : ['main'];
      if (!allowed.includes(s.stage)) return fail(cardType === 'knight' ? '现在不能使用骑士卡' : '请先掷骰');
      if (s.playedDevThisTurn) return fail('每回合只能使用一张发展卡');
      const idx = me.devCards.indexOf(cardType);
      if (idx < 0) return fail(me.newDevCards.includes(cardType) ? '本回合购买的发展卡需下回合才能使用' : '你没有这张发展卡');

      if (cardType === 'roadBuilding') {
        if (me.roadsLeft <= 0 || legalRoadEdges(s, pid).length === 0) return fail('没有可建造道路的位置');
      }
      if (cardType === 'yearOfPlenty') {
        const [r1, r2] = a.type === 'playYearOfPlenty' ? a.resources : (['wood', 'wood'] as Resource[]);
        if (!RESOURCES.includes(r1) || !RESOURCES.includes(r2)) return fail('无效资源');
        const need = emptyResources();
        need[r1]++;
        need[r2]++;
        if (!hasResources(s.bank, need)) return fail('银行资源不足');
      }
      if (cardType === 'monopoly' && a.type === 'playMonopoly' && !RESOURCES.includes(a.resource)) return fail('无效资源');

      me.devCards.splice(idx, 1);
      s.playedDevThisTurn = true;
      events.push({ type: 'devCard', playerId: pid, card: cardType });
      addLog(s, `✨ ${me.name} 使用了「${DEV_CARD_LABEL[cardType]}」`);

      if (cardType === 'knight') {
        me.playedKnights++;
        updateLargestArmy(s, me);
        s.returnStage = s.stage;
        s.stage = 'moveRobber';
        checkVictory(s, events);
      } else if (cardType === 'roadBuilding') {
        s.roadBuildingLeft = Math.min(2, me.roadsLeft);
        s.stage = 'roadBuilding';
      } else if (cardType === 'yearOfPlenty' && a.type === 'playYearOfPlenty') {
        for (const r of a.resources) {
          me.resources[r]++;
          s.bank[r]--;
        }
        addLog(s, `${me.name} 从银行获得 ${fmtRes({ [a.resources[0]]: a.resources[0] === a.resources[1] ? 2 : 1, [a.resources[1]]: a.resources[0] === a.resources[1] ? 2 : 1 })}`);
      } else if (cardType === 'monopoly' && a.type === 'playMonopoly') {
        let total = 0;
        for (const p of s.players) {
          if (p.id === pid) continue;
          total += p.resources[a.resource];
          p.resources[a.resource] = 0;
        }
        me.resources[a.resource] += total;
        addLog(s, `💰 ${me.name} 垄断了${RESOURCE_LABEL[a.resource]}，共收取 ${total} 张`);
      }
      break;
    }

    // ---------------- trading ----------------
    case 'bankTrade': {
      if (s.phase !== 'playing' || s.stage !== 'main') return fail('请先掷骰');
      if (!RESOURCES.includes(a.give) || !RESOURCES.includes(a.get) || a.give === a.get) return fail('无效兑换');
      const ratio = tradeRatios(s, pid)[a.give];
      if (me.resources[a.give] < ratio) return fail(`需要 ${ratio} 张${RESOURCE_LABEL[a.give]}`);
      if (s.bank[a.get] < 1) return fail('银行该资源不足');
      me.resources[a.give] -= ratio;
      s.bank[a.give] += ratio;
      me.resources[a.get]++;
      s.bank[a.get]--;
      addLog(s, `🏦 ${me.name} 以 ${ratio}${RESOURCE_LABEL[a.give]} 兑换 1${RESOURCE_LABEL[a.get]}（${ratio}:1）`);
      events.push({ type: 'trade', from: pid, to: 'bank' });
      break;
    }
    case 'offerTrade': {
      if (s.phase !== 'playing' || s.stage !== 'main') return fail('请先掷骰');
      if (!isValidResourceMap(a.give) || !isValidResourceMap(a.want)) return fail('交易格式错误');
      if (countResources(a.give) === 0 || countResources(a.want) === 0) return fail('交易双方都需要至少 1 张牌');
      if (RESOURCES.some((r) => a.give[r] > 0 && a.want[r] > 0)) return fail('不能同时给出和索要同一种资源');
      if (!hasResources(me.resources, a.give)) return fail('你的资源不足');
      const responses: Record<string, 'pending'> = {};
      for (const p of s.players) if (p.id !== pid) responses[p.id] = 'pending';
      s.tradeOffer = { id: ++s.tradeSeq, from: pid, give: { ...a.give }, want: { ...a.want }, responses };
      addLog(s, `📢 ${me.name} 发起交易：给出 ${fmtRes(a.give)}，换取 ${fmtRes(a.want)}`);
      break;
    }
    case 'cancelTrade': {
      if (!s.tradeOffer || s.tradeOffer.from !== pid) return fail('没有可取消的交易');
      s.tradeOffer = null;
      addLog(s, `${me.name} 取消了交易提案`);
      break;
    }

    // ---------------- turn ----------------
    case 'endTurn': {
      if (s.phase !== 'playing' || s.stage !== 'main') return fail(s.stage === 'roll' ? '请先掷骰' : '请先完成当前操作');
      s.tradeOffer = null;
      me.devCards.push(...me.newDevCards);
      me.newDevCards = [];
      s.playedDevThisTurn = false;
      s.currentPlayer = (s.currentPlayer + 1) % s.players.length;
      s.stage = 'roll';
      s.turn++;
      addLog(s, `—— 第 ${s.turn} 回合：轮到 ${currentP(s).name} ——`);
      break;
    }
    default:
      return fail('未知操作');
  }

  refreshDerived(s);
  return { ok: true, events };
}

// ------------------------------------------------------------
// Hidden information
// ------------------------------------------------------------
export function sanitizeFor(s: GameState, viewerId: string): GameState {
  const c: GameState = structuredClone(s);
  c.devDeck = [];
  const reveal = s.phase === 'ended';
  for (const p of c.players) {
    if (p.id === viewerId || reveal) continue;
    p.resources = emptyResources();
    p.devCards = [];
    p.newDevCards = [];
    p.totalVP = p.publicVP;
  }
  return c;
}

export function sanitizeEvent(ev: GameEvent, viewerId: string): GameEvent {
  if (ev.type === 'steal' && ev.thief !== viewerId && ev.victim !== viewerId) {
    return { ...ev, resource: undefined };
  }
  return ev;
}
