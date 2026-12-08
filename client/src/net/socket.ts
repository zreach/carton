import { io, type Socket } from 'socket.io-client';

// Same-origin connection: in dev Vite proxies /socket.io to the server,
// in production Express serves the client and Socket.io on one port.
export const socket: Socket = io({
  autoConnect: true,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 800,
  reconnectionDelayMax: 4000,
});

export interface AckRes {
  ok: boolean;
  error?: string;
  roomId?: string;
  playerId?: string;
}

export function emitAck(event: string, payload?: unknown, timeoutMs = 8000): Promise<AckRes> {
  return new Promise((resolve) => {
    socket.timeout(timeoutMs).emit(event, payload, (err: Error | null, res: AckRes) => {
      if (err) resolve({ ok: false, error: '网络超时，请稍后重试' });
      else resolve(res ?? { ok: false, error: '无响应' });
    });
  });
}

// Sessions ({roomId, playerId}) are persisted in localStorage so a refresh or a
// network drop restores the seat. Each tab keeps its own entry (keyed by a
// per-tab id in sessionStorage) so two tabs of the same browser can be two
// different players; `last` is a soft fallback after the browser was closed.
const SESSIONS_KEY = 'catan3d.sessions';
const TAB_KEY = 'catan3d.tab';

export interface Session {
  roomId: string;
  playerId: string;
}

type SessionMap = Record<string, Session>;

function tabId(): string {
  let id = sessionStorage.getItem(TAB_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(TAB_KEY, id);
  }
  return id;
}

function readMap(): SessionMap {
  try {
    return JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') as SessionMap;
  } catch {
    return {};
  }
}

export function loadSession(): { session: Session; soft: boolean } | null {
  const map = readMap();
  const own = map[tabId()];
  if (own) return { session: own, soft: false };
  if (map.last) return { session: map.last, soft: true };
  return null;
}

export function saveSession(s: Session | null) {
  const map = readMap();
  const id = tabId();
  if (s) {
    map[id] = s;
    map.last = s;
  } else {
    const old = map[id];
    delete map[id];
    if (old && map.last && map.last.playerId === old.playerId) delete map.last;
  }
  // keep the map small
  const keys = Object.keys(map).filter((k) => k !== 'last');
  if (keys.length > 12) for (const k of keys.slice(0, keys.length - 12)) delete map[k];
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(map));
}

export const NAME_KEY = 'catan3d.name';
