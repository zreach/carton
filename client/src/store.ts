import { create } from 'zustand';
import type {
  GameAction,
  GameEvent,
  GameState,
  ProductionItem,
  Resource,
  RoomConfig,
} from '@catan/shared';
import { DEV_CARD_LABEL, RESOURCE_LABEL } from '@catan/shared';
import { getAudioMuted, playTurnDeng, playVictoryGuanYu, setAudioMuted, stopVictoryGuanYu } from './audio';
import { NAME_KEY, emitAck, loadSession, saveSession, socket, type AckRes } from './net/socket';

export type BuildMode = 'none' | 'road' | 'settlement' | 'city';

export interface Flyer {
  id: number;
  resource: Resource;
  x: number;
  y: number;
  playerId: string;
  delay: number;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

export interface DiceFx {
  id: number;
  values: [number, number];
  start: number;
}

export interface ProductionFx {
  id: number;
  items: ProductionItem[];
  start: number;
}

export interface SpeechBubble {
  id: number;
  text: string;
}

interface Store {
  connected: boolean;
  restoring: boolean;
  roomId: string | null;
  playerId: string | null;
  state: GameState | null;
  name: string;
  buildMode: BuildMode;
  showHints: boolean;
  night: boolean;
  audioMuted: boolean;
  toasts: Toast[];
  flyers: Flyer[];
  dice: DiceFx | null;
  production: ProductionFx | null;
  recentBuilds: Record<string, number>;
  robberJump: { from: number; to: number; start: number } | null;
  bumpPlayer: Record<string, number>;
  speechBubbles: Record<string, SpeechBubble>;
  modal: null | 'trade' | 'yearOfPlenty' | 'monopoly' | 'rules';

  setName: (n: string) => void;
  createRoom: () => Promise<void>;
  joinRoom: (code: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  addBot: () => Promise<void>;
  kick: (pid: string) => Promise<void>;
  pickColor: (color: string) => Promise<void>;
  updateConfig: (patch: Partial<RoomConfig>) => Promise<void>;
  startGame: () => Promise<void>;
  act: (a: GameAction) => Promise<AckRes>;
  sendChat: (t: string) => void;
  setBuildMode: (m: BuildMode) => void;
  setShowHints: (v: boolean) => void;
  toggleHints: () => void;
  setModal: (m: Store['modal']) => void;
  toggleNight: () => void;
  toggleAudioMuted: () => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  addFlyers: (f: Omit<Flyer, 'id'>[]) => void;
  removeFlyer: (id: number) => void;
}

let seq = 1;

export const useStore = create<Store>((set, get) => ({
  connected: socket.connected,
  restoring: !!loadSession(),
  roomId: null,
  playerId: null,
  state: null,
  name: localStorage.getItem(NAME_KEY) || '',
  buildMode: 'none',
  showHints: false,
  night: false,
  audioMuted: getAudioMuted(),
  toasts: [],
  flyers: [],
  dice: null,
  production: null,
  recentBuilds: {},
  robberJump: null,
  bumpPlayer: {},
  speechBubbles: {},
  modal: null,

  setName: (n) => {
    localStorage.setItem(NAME_KEY, n);
    set({ name: n });
  },

  createRoom: async () => {
    const res = await emitAck('room:create', { name: get().name });
    if (!res.ok) return get().toast(res.error || '创建失败', 'error');
    enterRoom(res);
  },

  joinRoom: async (code) => {
    const res = await emitAck('room:join', { roomId: code.trim().toUpperCase(), name: get().name });
    if (!res.ok) return get().toast(res.error || '加入失败', 'error');
    enterRoom(res);
  },

  leaveRoom: async () => {
    stopVictoryGuanYu();
    lastTurnSoundKey = '';
    lastVictoryRoomId = '';
    await emitAck('room:leave');
    saveSession(null);
    set({
      roomId: null,
      playerId: null,
      state: null,
      buildMode: 'none',
      showHints: false,
      speechBubbles: {},
      modal: null,
    });
    history.replaceState(null, '', location.pathname);
  },

  addBot: async () => {
    const res = await emitAck('room:addBot');
    if (!res.ok) get().toast(res.error || '添加失败', 'error');
  },

  kick: async (pid) => {
    const res = await emitAck('room:kick', { playerId: pid });
    if (!res.ok) get().toast(res.error || '移除失败', 'error');
  },

  pickColor: async (color) => {
    const res = await emitAck('room:pickColor', { color });
    if (!res.ok) get().toast(res.error || '切换角色失败', 'error');
  },

  updateConfig: async (patch) => {
    const res = await emitAck('room:updateConfig', patch);
    if (!res.ok) get().toast(res.error || '更新参数失败', 'error');
  },

  startGame: async () => {
    const res = await emitAck('room:start');
    if (!res.ok) get().toast(res.error || '无法开始', 'error');
  },

  act: async (a) => {
    const res = await emitAck('game:action', a);
    if (!res.ok) get().toast(res.error || '操作失败', 'error');
    return res;
  },

  sendChat: (t) => {
    if (t.trim()) socket.emit('chat:send', t.trim());
  },

  setBuildMode: (m) => set({ buildMode: m, showHints: false }),
  setShowHints: (v) => set({ showHints: v }),
  toggleHints: () => set((s) => ({ showHints: !s.showHints })),
  setModal: (m) => set({ modal: m }),
  toggleNight: () => set((s) => ({ night: !s.night })),
  toggleAudioMuted: () =>
    set((s) => {
      const next = !s.audioMuted;
      setAudioMuted(next);
      return { audioMuted: next };
    }),

  toast: (text, kind = 'info') => {
    const id = seq++;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, text, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200);
  },

  addFlyers: (fs) => set((s) => ({ flyers: [...s.flyers, ...fs.map((f) => ({ ...f, id: seq++ }))] })),
  removeFlyer: (id) =>
    set((s) => {
      const f = s.flyers.find((x) => x.id === id);
      return {
        flyers: s.flyers.filter((x) => x.id !== id),
        bumpPlayer: f ? { ...s.bumpPlayer, [f.playerId]: Date.now() } : s.bumpPlayer,
      };
    }),
}));

function enterRoom(res: AckRes) {
  if (!res.roomId || !res.playerId) return;
  saveSession({ roomId: res.roomId, playerId: res.playerId });
  useStore.setState({ roomId: res.roomId, playerId: res.playerId, restoring: false });
  const url = new URL(location.href);
  url.searchParams.set('room', res.roomId);
  history.replaceState(null, '', url.toString());
}

async function tryRestore() {
  const saved = loadSession();
  if (!saved) {
    useStore.setState({ restoring: false });
    return;
  }
  const res = await emitAck('room:rejoin', { ...saved.session, soft: saved.soft });
  if (res.ok) {
    enterRoom(res);
  } else {
    if (!saved.soft) saveSession(null);
    const st = useStore.getState();
    if (st.roomId) {
      st.toast(res.error || '对局已失效', 'error');
      useStore.setState({ roomId: null, playerId: null, state: null });
    }
    useStore.setState({ restoring: false });
  }
}

// ------------------------------------------------------------
// Socket wiring
// ------------------------------------------------------------
socket.on('connect', () => {
  useStore.setState({ connected: true });
  // reconnect after refresh / network drop
  const { roomId, playerId } = useStore.getState();
  if (roomId && playerId) {
    emitAck('room:rejoin', { roomId, playerId }).then((res) => {
      if (!res.ok) {
        saveSession(null);
        useStore.setState({ roomId: null, playerId: null, state: null });
        useStore.getState().toast(res.error || '重连失败', 'error');
      }
    });
  } else {
    tryRestore();
  }
});

socket.on('disconnect', () => useStore.setState({ connected: false }));

let lastSeenLogId = 0;
let lastTurnSoundKey = '';
let lastVictoryRoomId = '';

socket.on('state', (state: GameState) => {
  const prev = useStore.getState().state;
  const patch: Partial<Store> = { state };
  // leave build mode automatically when the turn / stage changes
  if (prev && (prev.currentPlayer !== state.currentPlayer || prev.stage !== state.stage || prev.phase !== state.phase)) {
    patch.buildMode = 'none';
    patch.showHints = false;
  }
  if (!prev || prev.roomId !== state.roomId) {
    lastSeenLogId = state.log.length ? state.log[state.log.length - 1].id : 0;
  } else {
    const newChats = state.log.filter((e) => e.id > lastSeenLogId && e.kind === 'chat' && e.playerId);
    if (state.log.length) lastSeenLogId = state.log[state.log.length - 1].id;
    if (newChats.length) {
      const nextBubbles = { ...useStore.getState().speechBubbles };
      for (const entry of newChats) {
        const pid = entry.playerId!;
        const bid = entry.id;
        nextBubbles[pid] = { id: bid, text: entry.text };
        setTimeout(() => {
          useStore.setState((cur) => {
            if (cur.speechBubbles[pid]?.id !== bid) return cur;
            const copy = { ...cur.speechBubbles };
            delete copy[pid];
            return { speechBubbles: copy };
          });
        }, 5500);
      }
      patch.speechBubbles = nextBubbles;
    }
  }

  // Audio triggers:《新三国》"噔噔噔噔噔噔" on local player's turn &《关羽之歌》for everyone on victory
  if (state.phase === 'lobby') {
    lastTurnSoundKey = '';
    if (lastVictoryRoomId) {
      lastVictoryRoomId = '';
      stopVictoryGuanYu();
    }
  } else if (state.phase === 'ended') {
    if (lastVictoryRoomId !== state.roomId) {
      lastVictoryRoomId = state.roomId;
      playVictoryGuanYu();
    }
  } else if (state.phase === 'setup' || state.phase === 'playing') {
    if (lastVictoryRoomId) {
      lastVictoryRoomId = '';
      stopVictoryGuanYu();
    }
    const activePlayer = state.players[state.currentPlayer];
    const n = state.players.length;
    const turnKey =
      state.phase === 'setup'
        ? `setup:${state.roomId}:${activePlayer?.id ?? ''}:${
            n > 0 && state.currentPlayer === n - 1 ? 'turnaround' : state.setupStep
          }`
        : `play:${state.roomId}:${state.turn}:${activePlayer?.id ?? ''}`;

    if (turnKey !== lastTurnSoundKey) {
      const isReconnectMidTurn = !prev && state.phase === 'playing' && state.stage !== 'roll';
      lastTurnSoundKey = turnKey;
      const myId = useStore.getState().playerId ?? loadSession()?.session.playerId ?? null;
      if (myId && activePlayer && !activePlayer.isBot && activePlayer.id === myId && !isReconnectMidTurn) {
        playTurnDeng();
      }
    }
  }

  useStore.setState(patch);
});

socket.on('kicked', () => {
  stopVictoryGuanYu();
  lastTurnSoundKey = '';
  lastVictoryRoomId = '';
  saveSession(null);
  useStore.setState({ roomId: null, playerId: null, state: null });
  useStore.getState().toast('你已被房主移出房间', 'error');
});

socket.on('events', (events: GameEvent[]) => {
  const st = useStore.getState();
  const me = st.playerId;
  const now = performance.now();
  const nameOf = (id: string) => st.state?.players.find((p) => p.id === id)?.name ?? '玩家';
  for (const ev of events) {
    switch (ev.type) {
      case 'dice':
        useStore.setState({
          dice: { id: seq++, values: ev.dice, start: now },
          production: ev.production.length ? { id: seq++, items: ev.production, start: now + 1500 } : null,
        });
        if (ev.total === 7) setTimeout(() => st.toast('🎲 掷出 7 点！强盗出没', 'error'), 1500);
        break;
      case 'setupResources':
        useStore.setState({ production: { id: seq++, items: ev.production, start: now + 700 } });
        break;
      case 'build': {
        const key = (ev.kind === 'road' ? 'e:' : 'v:') + ev.id;
        useStore.setState((s) => ({ recentBuilds: { ...s.recentBuilds, [key]: now } }));
        break;
      }
      case 'robber':
        useStore.setState({ robberJump: { from: ev.from, to: ev.to, start: now } });
        break;
      case 'steal':
        if (ev.thief === me && ev.resource) st.toast(`你从 ${nameOf(ev.victim)} 偷到了 1 张${RESOURCE_LABEL[ev.resource]}`, 'success');
        else if (ev.victim === me && ev.resource) st.toast(`${nameOf(ev.thief)} 偷走了你 1 张${RESOURCE_LABEL[ev.resource]}`, 'error');
        break;
      case 'devCard':
        if (ev.playerId !== me && ev.card !== 'bought') st.toast(`${nameOf(ev.playerId)} 使用了「${DEV_CARD_LABEL[ev.card]}」`);
        break;
      case 'trade':
        if (ev.to === me || ev.from === me) st.toast('🤝 交易完成', 'success');
        break;
      default:
        break;
    }
  }
});
