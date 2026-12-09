// ============================================================
// HTTP + Socket.io server
// In production Express serves client/dist on the same port as Socket.io
// (no CORS needed when deployed publicly).
// ============================================================
import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import {
  PLAYER_COLORS,
  addLog,
  addPlayer,
  getCharacterByColor,
  getPlayer,
  removePlayer,
  startGame,
  updateRoomConfig,
  type GameAction,
  type RoomConfig,
} from '@catan/shared';
import { RoomManager, type Room } from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const CLIENT_DIST = process.env.CLIENT_DIST || path.resolve(__dirname, '../../client/dist');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  // same-origin in production; permissive in dev (vite proxy also works)
  cors: process.env.NODE_ENV === 'production' ? undefined : { origin: true, credentials: true },
  pingInterval: 10000,
  pingTimeout: 20000,
});
const rooms = new RoomManager(io);

app.get(['/healthz', '/api/health'], (_req, res) => {
  res.json({ ok: true, rooms: rooms.rooms.size, uptime: process.uptime() });
});

if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { index: 'index.html', maxAge: '1h' }));
  // SPA fallback (invite links like /?room=ABC123 or /room/ABC123)
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
  console.log(`[http] serving client from ${CLIENT_DIST}`);
} else {
  app.get('/', (_req, res) => {
    res.type('text').send('Catan server running. Client not built – run `npm run build` or use the Vite dev server (port 5173).');
  });
}

type Ack = (res: Record<string, unknown>) => void;
const safeAck = (ack: unknown): Ack => (typeof ack === 'function' ? (ack as Ack) : () => {});
const cleanName = (n: unknown) =>
  String(n ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 16) || '旅行者';

function bind(socket: Socket, room: Room, playerId: string) {
  socket.data.roomId = room.id;
  socket.data.playerId = playerId;
  socket.join(room.id);
  rooms.attachSocket(room, playerId, socket.id);
}

function ctx(socket: Socket): { room: Room; playerId: string } | null {
  const room = rooms.get(socket.data.roomId);
  const playerId = socket.data.playerId as string | undefined;
  if (!room || !playerId || !getPlayer(room.state, playerId)) return null;
  return { room, playerId };
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload: { name?: string }, ack) => {
    const reply = safeAck(ack);
    const room = rooms.create();
    const playerId = rooms.newPlayerId();
    const err = addPlayer(room.state, { id: playerId, name: cleanName(payload?.name), isBot: false });
    if (err) return reply({ ok: false, error: err });
    bind(socket, room, playerId);
    reply({ ok: true, roomId: room.id, playerId });
    rooms.broadcast(room);
    console.log(`[room] ${room.id} created`);
  });

  socket.on('room:join', (payload: { roomId?: string; name?: string }, ack) => {
    const reply = safeAck(ack);
    const room = rooms.get(payload?.roomId);
    if (!room) return reply({ ok: false, error: '房间不存在，请检查房间码' });
    const playerId = rooms.newPlayerId();
    const err = addPlayer(room.state, { id: playerId, name: cleanName(payload?.name), isBot: false });
    if (err) return reply({ ok: false, error: err });
    bind(socket, room, playerId);
    reply({ ok: true, roomId: room.id, playerId });
    rooms.broadcast(room);
  });

  socket.on('room:rejoin', (payload: { roomId?: string; playerId?: string; soft?: boolean }, ack) => {
    const reply = safeAck(ack);
    const room = rooms.get(payload?.roomId);
    if (!room) return reply({ ok: false, error: '房间已不存在' });
    const p = payload?.playerId ? getPlayer(room.state, payload.playerId) : undefined;
    if (!p || p.isBot) return reply({ ok: false, error: '找不到你的席位' });
    // soft rejoin (fallback session from another tab) must not hijack a live seat
    if (payload?.soft && room.sockets.has(p.id)) return reply({ ok: false, error: '该席位正在使用中' });
    bind(socket, room, p.id);
    reply({ ok: true, roomId: room.id, playerId: p.id });
    rooms.broadcast(room);
  });

  socket.on('room:leave', (_p, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: true });
    socket.leave(c.room.id);
    rooms.detachSocket(c.room, c.playerId, socket.id);
    if (c.room.state.phase === 'lobby') removePlayer(c.room.state, c.playerId);
    socket.data.roomId = undefined;
    socket.data.playerId = undefined;
    rooms.broadcast(c.room);
    reply({ ok: true });
  });

  socket.on('room:addBot', (_p, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    if (c.room.state.hostId !== c.playerId) return reply({ ok: false, error: '只有房主可以添加机器人' });
    const err = rooms.addBot(c.room);
    if (err) return reply({ ok: false, error: err });
    rooms.broadcast(c.room);
    reply({ ok: true });
  });

  socket.on('room:kick', (payload: { playerId?: string }, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    if (c.room.state.hostId !== c.playerId) return reply({ ok: false, error: '只有房主可以移除玩家' });
    if (!payload?.playerId || payload.playerId === c.playerId) return reply({ ok: false, error: '无效目标' });
    const target = getPlayer(c.room.state, payload.playerId);
    if (!target) return reply({ ok: false, error: '玩家不存在' });
    removePlayer(c.room.state, target.id);
    for (const sid of c.room.sockets.get(target.id) ?? []) io.to(sid).emit('kicked');
    c.room.sockets.delete(target.id);
    rooms.broadcast(c.room);
    reply({ ok: true });
  });

  socket.on('room:pickColor', (payload: { color?: string }, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    if (c.room.state.phase !== 'lobby') return reply({ ok: false, error: '游戏已开始，无法更换角色' });
    const targetColor = String(payload?.color ?? '');
    if (!PLAYER_COLORS.includes(targetColor)) return reply({ ok: false, error: '无效角色' });
    const me = getPlayer(c.room.state, c.playerId)!;
    if (me.color === targetColor) return reply({ ok: true });
    const holder = c.room.state.players.find((p) => p.color === targetColor);
    if (holder && !holder.isBot) return reply({ ok: false, error: '该乐队成员已被其他玩家选择' });
    if (holder && holder.isBot) {
      const oldColor = me.color;
      holder.color = oldColor;
      if (holder.name.endsWith('·AI')) {
        holder.name = `${getCharacterByColor(oldColor).name}·AI`;
      }
    }
    me.color = targetColor;
    rooms.broadcast(c.room);
    reply({ ok: true });
  });

  socket.on('room:updateConfig', (patch: Partial<RoomConfig>, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    if (c.room.state.hostId !== c.playerId) return reply({ ok: false, error: '只有房主可以调整开局参数' });
    if (c.room.state.phase !== 'lobby') return reply({ ok: false, error: '游戏开始后无法修改开局超参数' });
    updateRoomConfig(c.room.state, patch);
    rooms.broadcast(c.room);
    reply({ ok: true });
  });

  socket.on('room:start', (_p, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    if (c.room.state.hostId !== c.playerId) return reply({ ok: false, error: '只有房主可以开始游戏' });
    const err = startGame(c.room.state);
    if (err) return reply({ ok: false, error: err });
    rooms.broadcast(c.room, [{ type: 'gameStart' }]);
    reply({ ok: true });
  });

  socket.on('game:action', (action: GameAction, ack) => {
    const reply = safeAck(ack);
    const c = ctx(socket);
    if (!c) return reply({ ok: false, error: '未加入房间' });
    const res = rooms.act(c.room, c.playerId, action);
    reply(res.ok ? { ok: true } : { ok: false, error: res.error });
  });

  socket.on('chat:send', (text: unknown) => {
    const c = ctx(socket);
    if (!c) return;
    const msg = String(text ?? '').trim().slice(0, 200);
    if (!msg) return;
    addLog(c.room.state, msg, 'chat', c.playerId);
    rooms.broadcast(c.room);
  });

  socket.on('disconnect', () => {
    const c = ctx(socket);
    if (c) rooms.detachSocket(c.room, c.playerId, socket.id);
  });
});

httpServer.listen(PORT, () => {
  console.log(`🏝️  Catan server listening on http://localhost:${PORT}`);
});
