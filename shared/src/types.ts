// ============================================================
// Shared game types (used by both server and client)
// ============================================================

export type Resource = 'wood' | 'brick' | 'sheep' | 'wheat' | 'ore';
export const RESOURCES: Resource[] = ['wood', 'brick', 'sheep', 'wheat', 'ore'];

export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert';

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'sheep',
  fields: 'wheat',
  mountains: 'ore',
  desert: null,
};

export type DevCardType = 'knight' | 'victoryPoint' | 'roadBuilding' | 'yearOfPlenty' | 'monopoly';

export type ResourceMap = Record<Resource, number>;

export type PortType = Resource | 'any';

export interface HexTile {
  id: number;
  q: number;
  r: number;
  terrain: Terrain;
  number: number | null;
}

export interface Port {
  id: number;
  edgeId: number;
  vertices: [number, number];
  type: PortType;
  ratio: 2 | 3;
}

export interface Board {
  hexes: HexTile[];
  ports: Port[];
}

export type BuildingType = 'settlement' | 'city';

export interface Building {
  owner: string;
  type: BuildingType;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  isBot: boolean;
  connected: boolean;
  /** Full resources – only filled for the receiving player (others are zeroed). */
  resources: ResourceMap;
  resourceCount: number;
  /** Playable dev cards in hand (only visible to the owner). */
  devCards: DevCardType[];
  /** Dev cards bought this turn – cannot be played until next turn. */
  newDevCards: DevCardType[];
  devCardCount: number;
  playedKnights: number;
  roadsLeft: number;
  settlementsLeft: number;
  citiesLeft: number;
  longestRoadLength: number;
  hasLongestRoad: boolean;
  hasLargestArmy: boolean;
  /** Public victory points (excludes hidden VP dev cards for opponents). */
  publicVP: number;
  /** Total VP – only accurate for yourself (or everyone once the game ended). */
  totalVP: number;
}

export type Phase = 'lobby' | 'setup' | 'playing' | 'ended';

export type Stage =
  | 'setupSettlement'
  | 'setupRoad'
  | 'roll'
  | 'discard'
  | 'moveRobber'
  | 'steal'
  | 'main'
  | 'roadBuilding';

export interface TradeOffer {
  id: number;
  from: string;
  give: ResourceMap;
  want: ResourceMap;
  /** playerId -> response */
  responses: Record<string, 'pending' | 'accepted' | 'rejected'>;
}

export interface LogEntry {
  id: number;
  ts: number;
  kind: 'system' | 'chat';
  playerId?: string;
  text: string;
}

export type AIEngineMode = 'hybrid' | 'rl' | 'heuristic';

export interface RoomConfig {
  // Match rules
  vpToWin: number; // 6..15, default 10
  discardLimit: number; // 5..12, default 7
  friendlyRobber: boolean; // protect players with <=2 public VP from robber

  // AI engine mode & RL fusion weight
  aiEngine: AIEngineMode; // 'hybrid' (RL + Catanatron search) | 'rl' (pure neural network) | 'heuristic'
  rlWeight: number; // 0..1 blend ratio of RL value network in 'hybrid' mode

  // AI strategy switches & search hyperparameters
  enablePersonaStrategy: boolean; // toggle Kessoku Band 4 distinct AI playstyles
  enablePersonaChat: boolean; // easter egg: in-character Kessoku Band chat & speech bubbles
  aiSearchDepth: number; // 1..3 plies of forward action-combo search
  aiBeamWidth: number; // 4..16 candidate branches per ply
  aiThinkDelayMs: number; // 300..2500 ms delay between bot actions
  aiRandomness: number; // 0..2 exploration noise
  aiTradeWillingness: number; // 0..1 proactive & reactive player trade propensity

  // Catanatron-style Value Function feature weights (0.2..3.0)
  weightProduction: number;
  weightDiversity: number;
  weightExpansion: number;
  weightCityDev: number;
  weightLongestArmy: number;
  weightPort: number;
  weightAggression: number;
  weightHoardPenalty: number;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  vpToWin: 10,
  discardLimit: 7,
  friendlyRobber: false,

  aiEngine: 'hybrid',
  rlWeight: 0.25,

  enablePersonaStrategy: true,
  enablePersonaChat: true,
  aiSearchDepth: 2,
  aiBeamWidth: 8,
  aiThinkDelayMs: 900,
  aiRandomness: 0.2,
  aiTradeWillingness: 0.65,

  weightProduction: 1.2,
  weightDiversity: 1.1,
  weightExpansion: 1.0,
  weightCityDev: 1.1,
  weightLongestArmy: 1.2,
  weightPort: 1.0,
  weightAggression: 1.1,
  weightHoardPenalty: 1.0,
};

export interface GameState {
  roomId: string;
  config: RoomConfig;
  phase: Phase;
  hostId: string;
  players: Player[];
  board: Board | null;
  buildings: Record<number, Building>;
  roads: Record<number, string>;
  robberHex: number;
  currentPlayer: number;
  stage: Stage;
  setupOrder: number[];
  setupStep: number;
  lastSetupVertex: number | null;
  dice: [number, number] | null;
  diceRollId: number;
  /** Server-only: remaining dev deck (sanitized to [] when sent). */
  devDeck: DevCardType[];
  devDeckCount: number;
  bank: ResourceMap;
  discardPending: Record<string, number>;
  stealCandidates: string[];
  /** Stage to return to after a knight is resolved. */
  returnStage: Stage | null;
  roadBuildingLeft: number;
  playedDevThisTurn: boolean;
  tradeOffer: TradeOffer | null;
  winner: string | null;
  turn: number;
  log: LogEntry[];
  logSeq: number;
  tradeSeq: number;
  createdAt: number;
}

// ------------------------------------------------------------
// Actions sent from client to server
// ------------------------------------------------------------
export type GameAction =
  | { type: 'placeSettlement'; vertexId: number }
  | { type: 'placeRoad'; edgeId: number }
  | { type: 'buildCity'; vertexId: number }
  | { type: 'rollDice' }
  | { type: 'discard'; resources: ResourceMap }
  | { type: 'moveRobber'; hexId: number }
  | { type: 'steal'; victimId: string }
  | { type: 'buyDevCard' }
  | { type: 'playKnight' }
  | { type: 'playRoadBuilding' }
  | { type: 'playYearOfPlenty'; resources: [Resource, Resource] }
  | { type: 'playMonopoly'; resource: Resource }
  | { type: 'bankTrade'; give: Resource; get: Resource }
  | { type: 'offerTrade'; give: ResourceMap; want: ResourceMap }
  | { type: 'respondTrade'; accept: boolean }
  | { type: 'cancelTrade' }
  | { type: 'endTurn' };

// ------------------------------------------------------------
// Events emitted for animations
// ------------------------------------------------------------
export interface ProductionItem {
  playerId: string;
  hexId: number;
  resource: Resource;
  amount: number;
}

export type GameEvent =
  | { type: 'gameStart' }
  | { type: 'dice'; dice: [number, number]; total: number; production: ProductionItem[]; playerId: string }
  | { type: 'build'; kind: 'road' | 'settlement' | 'city'; id: number; playerId: string }
  | { type: 'robber'; from: number; to: number; playerId: string }
  | { type: 'steal'; thief: string; victim: string; resource?: Resource }
  | { type: 'devCard'; playerId: string; card: DevCardType | 'bought' }
  | { type: 'trade'; from: string; to: string | 'bank' }
  | { type: 'setupResources'; production: ProductionItem[] }
  | { type: 'victory'; playerId: string };

// ------------------------------------------------------------
// Costs & constants
// ------------------------------------------------------------
export const COSTS: Record<'road' | 'settlement' | 'city' | 'devCard', Partial<ResourceMap>> = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  devCard: { sheep: 1, wheat: 1, ore: 1 },
};

export type CharacterId = 'bocchi' | 'nijika' | 'ryo' | 'kita';

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  shortName: string;
  instrument: string;
  color: string;
  hairColor: string;
  outfitColor: string;
}

export const KESSOKU_CHARACTERS: CharacterProfile[] = [
  {
    id: 'bocchi',
    name: '后藤一里',
    shortName: '波奇',
    instrument: '🎸 主音吉他',
    color: '#ec4899',
    hairColor: '#f48fb1',
    outfitColor: '#db2777',
  },
  {
    id: 'nijika',
    name: '伊地知虹夏',
    shortName: '虹夏',
    instrument: '🥁 鼓手',
    color: '#f59e0b',
    hairColor: '#fcd34d',
    outfitColor: '#d97706',
  },
  {
    id: 'ryo',
    name: '山田凉',
    shortName: '凉',
    instrument: '🎸 贝斯',
    color: '#3b82f6',
    hairColor: '#3b82f6',
    outfitColor: '#1e3a8a',
  },
  {
    id: 'kita',
    name: '喜多郁代',
    shortName: '喜多',
    instrument: '🎤 主唱吉他',
    color: '#ef4444',
    hairColor: '#ef4444',
    outfitColor: '#b91c1c',
  },
];

export const PLAYER_COLORS = KESSOKU_CHARACTERS.map((c) => c.color);
export const PLAYER_COLOR_NAMES = ['粉·波奇', '黄·虹夏', '蓝·凉', '红·喜多'];

export function getCharacterByColor(color: string, fallbackIndex = 0): CharacterProfile {
  return (
    KESSOKU_CHARACTERS.find((c) => c.color.toLowerCase() === color.toLowerCase()) ??
    KESSOKU_CHARACTERS[fallbackIndex % KESSOKU_CHARACTERS.length]
  );
}

export const VP_TO_WIN = 10;
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const BANK_RESOURCE_MAX = 19;
export const DEV_DECK_MAX = 25;

export const RESOURCE_LABEL: Record<Resource, string> = {
  wood: '木材',
  brick: '砖块',
  sheep: '羊毛',
  wheat: '小麦',
  ore: '矿石',
};

export const RESOURCE_EMOJI: Record<Resource, string> = {
  wood: '🌲',
  brick: '🧱',
  sheep: '🐑',
  wheat: '🌾',
  ore: '⛰️',
};

export const DEV_CARD_LABEL: Record<DevCardType, string> = {
  knight: '骑士',
  victoryPoint: '胜利点',
  roadBuilding: '道路建设',
  yearOfPlenty: '丰收之年',
  monopoly: '垄断',
};

export const DEV_CARD_DESC: Record<DevCardType, string> = {
  knight: '移动强盗并偷取相邻玩家 1 张资源，计入最大军队',
  victoryPoint: '隐藏的 1 点胜利点',
  roadBuilding: '免费建造 2 条道路',
  yearOfPlenty: '从银行任选 2 张资源',
  monopoly: '指定一种资源，所有对手交出该资源',
};

export const emptyResources = (): ResourceMap => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });

export const countResources = (r: ResourceMap): number =>
  r.wood + r.brick + r.sheep + r.wheat + r.ore;
