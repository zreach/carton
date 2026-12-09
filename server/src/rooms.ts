// ============================================================
// Room manager: authoritative game state per room, bot scheduling
// ============================================================
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import {
  KESSOKU_CHARACTERS,
  PLAYER_COLORS,
  addLog,
  addPlayer,
  applyAction,
  createGame,
  currentP,
  getCharacterByColor,
  getPlayer,
  pendingActors,
  sanitizeEvent,
  sanitizeFor,
  type GameAction,
  type GameEvent,
  type GameState,
} from '@catan/shared';
import { botAction } from './bot.js';
import { maybeEmitBotBanter } from './personaChat.js';

const BOT_NAMES = ['机器人·阿尔法', '机器人·贝塔', '机器人·伽马', '机器人·德尔塔', '机器人·艾普西隆'];
/** A disconnected human is auto-played (托管) after this many ms. */
const AFK_TAKEOVER_MS = 60_000;
const ROOM_IDLE_TTL_MS = 60 * 60_000;

export interface Room {
  id: string;
  state: GameState;
  /** playerId -> set of socket ids */
  sockets: Map<string, Set<string>>;
  disconnectedAt: Map<string, number>;
  botTimer: NodeJS.Timeout | null;
  lastActive: number;
  botFailures: number;
  /** playerId -> turn number on which this bot already proposed a player trade */
  lastBotTradeTurn: Map<string, number>;
  /** timestamp (ms) when current tradeOffer was created */
  tradeCreatedAt: number;
  /** playerId -> last timestamp (ms) this bot emitted banter chat */
  banterCooldown: Map<string, number>;
}

export class RoomManager {
  rooms = new Map<string, Room>();

  constructor(private io: Server) {
    setInterval(() => this.tick(), 3000).unref();
  }

  private newRoomId(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      const bytes = randomBytes(6);
      let id = '';
      for (const b of bytes) id += alphabet[b % alphabet.length];
      if (!this.rooms.has(id)) return id;
    }
  }

  create(): Room {
    const id = this.newRoomId();
    const room: Room = {
      id,
      state: createGame(id),
      sockets: new Map(),
      disconnectedAt: new Map(),
      botTimer: null,
      lastActive: Date.now(),
      botFailures: 0,
      lastBotTradeTurn: new Map(),
      tradeCreatedAt: 0,
      banterCooldown: new Map(),
    };
    this.rooms.set(id, room);
    return room;
  }

  get(id: string | undefined): Room | undefined {
    return id ? this.rooms.get(String(id).toUpperCase().trim()) : undefined;
  }

  newPlayerId(): string {
    return randomUUID();
  }

  addBot(room: Room): string | null {
    const usedColors = new Set(room.state.players.map((p) => p.color));
    const nextColor = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];
    const ch = getCharacterByColor(nextColor);
    const usedNames = new Set(room.state.players.map((p) => p.name));
    const preferred = `${ch.name}·AI`;
    const name = !usedNames.has(preferred)
      ? preferred
      : KESSOKU_CHARACTERS.map((c) => `${c.name}·AI`).find((n) => !usedNames.has(n)) ??
        `结束乐队·AI${room.state.players.length + 1}`;
    return addPlayer(room.state, { id: 'bot-' + randomBytes(4).toString('hex'), name, isBot: true });
  }

  attachSocket(room: Room, playerId: string, socketId: string) {
    let set = room.sockets.get(playerId);
    if (!set) room.sockets.set(playerId, (set = new Set()));
    set.add(socketId);
    room.disconnectedAt.delete(playerId);
    const p = getPlayer(room.state, playerId);
    if (p && !p.connected) {
      p.connected = true;
      if (room.state.phase !== 'lobby') addLog(room.state, `${p.name} 重新连接`);
    }
    room.lastActive = Date.now();
  }

  detachSocket(room: Room, playerId: string, socketId: string) {
    const set = room.sockets.get(playerId);
    if (!set) return;
    set.delete(socketId);
    if (set.size === 0) {
      room.sockets.delete(playerId);
      const p = getPlayer(room.state, playerId);
      if (p) {
        p.connected = false;
        room.disconnectedAt.set(playerId, Date.now());
        addLog(room.state, `${p.name} 断开连接${room.state.phase === 'lobby' ? '' : '（60 秒后由 AI 托管，重连即可恢复）'}`);
      }
      this.broadcast(room);
    }
  }

  /** Send each connected player their own sanitized view + events. */
  broadcast(room: Room, events: GameEvent[] = []) {
    room.lastActive = Date.now();
    for (const [pid, sids] of room.sockets) {
      const view = sanitizeFor(room.state, pid);
      const evs = events.map((e) => sanitizeEvent(e, pid));
      for (const sid of sids) {
        this.io.to(sid).emit('state', view);
        if (evs.length) this.io.to(sid).emit('events', evs);
      }
    }
    this.scheduleBots(room);
  }

  act(room: Room, playerId: string, action: GameAction) {
    const res = applyAction(room.state, playerId, action);
    if (res.ok) {
      if (action.type === 'offerTrade') room.tradeCreatedAt = Date.now();
      // If a human robbed a bot, let the victim bot react in chat!
      maybeEmitBotBanter(room.state, playerId, action, res.events, room.banterCooldown, () => this.broadcast(room));
      this.broadcast(room, res.events);
    }
    return res;
  }

  private isAutoPlayed(room: Room, pid: string): boolean {
    const p = getPlayer(room.state, pid);
    if (!p) return false;
    if (p.isBot) return true;
    const t = room.disconnectedAt.get(pid);
    return !p.connected && t !== undefined && Date.now() - t > AFK_TAKEOVER_MS;
  }

  /** Find the next auto-played actor that has something to do. */
  private nextBotActor(room: Room): string | null {
    const s = room.state;
    if (s.phase !== 'setup' && s.phase !== 'playing') return null;
    if (s.tradeOffer) {
      for (const [pid, r] of Object.entries(s.tradeOffer.responses)) {
        if (r === 'pending' && this.isAutoPlayed(room, pid)) return pid;
      }
      // If a bot proposed the trade and a human hasn't answered within 6.5s, let the bot cancel & continue
      const proposer = s.tradeOffer.from;
      if (this.isAutoPlayed(room, proposer)) {
        if (Date.now() - room.tradeCreatedAt >= 6500) return proposer;
        return null;
      }
      if (!this.isAutoPlayed(room, currentP(s).id)) return null;
    }
    for (const pid of pendingActors(s)) if (this.isAutoPlayed(room, pid)) return pid;
    return null;
  }

  scheduleBots(room: Room) {
    if (room.botTimer) return;
    // pause bots while no human is watching
    if (!room.state.players.some((p) => !p.isBot && p.connected)) return;
    const pid = this.nextBotActor(room);
    if (!pid) return;
    const s = room.state;
    const baseDelay = s.config?.aiThinkDelayMs ?? 900;
    let delay = baseDelay;
    if (s.stage === 'main' && s.dice) delay = Math.max(baseDelay, 1200); // let dice / production animations breathe
    if (s.phase === 'setup' && s.setupStep === 0 && s.stage === 'setupSettlement') delay = 4200; // opening animation
    if (s.tradeOffer) delay = Math.max(700, Math.round(baseDelay * 1.15));
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (!this.rooms.has(room.id)) return;
      const actor = this.nextBotActor(room);
      if (!actor) return;
      const canProposeTrade =
        room.state.stage === 'main' &&
        !room.state.tradeOffer &&
        room.lastBotTradeTurn.get(actor) !== room.state.turn;
      const action = botAction(room.state, actor, Math.random, { canProposeTrade });
      if (!action) return;
      if (action.type === 'offerTrade') {
        room.lastBotTradeTurn.set(actor, room.state.turn);
        room.tradeCreatedAt = Date.now();
      }
      let res = applyAction(room.state, actor, action);
      if (!res.ok) {
        room.botFailures++;
        // fallbacks so a bot can never stall a game
        if (room.state.stage === 'main' && currentP(room.state).id === actor) {
          res = applyAction(room.state, actor, { type: 'endTurn' });
        } else if (room.state.tradeOffer?.responses[actor] === 'pending') {
          res = applyAction(room.state, actor, { type: 'respondTrade', accept: false });
        }
        if (!res.ok) console.warn(`[bot] ${actor} failed: ${res.error}`, action);
      } else {
        maybeEmitBotBanter(
          room.state,
          actor,
          action,
          res.events,
          room.banterCooldown,
          () => this.broadcast(room),
        );
      }
      this.broadcast(room, res.ok ? res.events : []);
    }, delay);
  }

  private tick() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      const humansOnline = room.state.players.some((p) => !p.isBot && p.connected);
      if (!humansOnline && now - room.lastActive > ROOM_IDLE_TTL_MS) {
        if (room.botTimer) clearTimeout(room.botTimer);
        this.rooms.delete(room.id);
        console.log(`[room] ${room.id} expired`);
        continue;
      }
      if (humansOnline) this.scheduleBots(room);
    }
  }
}
