// Multiplayer Lobby: Home (nickname, create room, join by 6-char code / invite link) & Waiting Room (AI bots, invite link, chat)
import { useEffect, useMemo, useRef, useState } from 'react';
import { KESSOKU_CHARACTERS, MAX_PLAYERS, MIN_PLAYERS, getCharacterByColor } from '@catan/shared';
import { useStore } from '../store';
import { ChibiAvatar } from './ChibiAvatar';
import { HostConfigPanel } from './HostConfigPanel';

function extractInviteCode(): string {
  const params = new URLSearchParams(location.search);
  const q = params.get('room');
  if (q) return q.trim().toUpperCase().slice(0, 6);
  const m = location.pathname.match(/\/room\/([A-Za-z0-9]{4,8})/);
  return m ? m[1].toUpperCase() : '';
}

export function LobbyView() {
  const connected = useStore((s) => s.connected);
  const restoring = useStore((s) => s.restoring);
  const state = useStore((s) => s.state);
  const roomId = useStore((s) => s.roomId);
  const playerId = useStore((s) => s.playerId);
  const name = useStore((s) => s.name);
  const setName = useStore((s) => s.setName);
  const createRoom = useStore((s) => s.createRoom);
  const joinRoom = useStore((s) => s.joinRoom);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const addBot = useStore((s) => s.addBot);
  const kick = useStore((s) => s.kick);
  const pickColor = useStore((s) => s.pickColor);
  const startGame = useStore((s) => s.startGame);
  const sendChat = useStore((s) => s.sendChat);
  const night = useStore((s) => s.night);
  const toggleNight = useStore((s) => s.toggleNight);
  const audioMuted = useStore((s) => s.audioMuted);
  const toggleAudioMuted = useStore((s) => s.toggleAudioMuted);
  const toast = useStore((s) => s.toast);

  const [code, setCode] = useState(() => extractInviteCode());
  const [busy, setBusy] = useState(false);
  const [chatText, setChatText] = useState('');
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state?.log.length]);

  const inviteUrl = useMemo(() => {
    if (!roomId) return '';
    const u = new URL(location.origin + location.pathname);
    u.searchParams.set('room', roomId);
    return u.toString();
  }, [roomId]);

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast('已复制邀请链接，发给好友即可一键加入！', 'success');
    } catch {
      toast(`邀请链接：${inviteUrl}`);
    }
  };

  const copyCode = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      toast(`已复制房间码：${roomId}`, 'success');
    } catch {
      toast(`房间码：${roomId}`);
    }
  };

  const ensureName = () => {
    if (!name.trim()) {
      const generated = '开拓者' + Math.floor(100 + Math.random() * 900);
      setName(generated);
    }
  };

  // ---------------- Waiting Room ----------------
  if (roomId && state && state.phase === 'lobby') {
    const isHost = state.hostId === playerId;
    const canStart = isHost && state.players.length >= MIN_PLAYERS;

    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
        {/* Top bar */}
        <div className="pointer-events-auto flex items-center justify-between">
          <div className="glass flex items-center gap-2.5 rounded-2xl px-4 py-2">
            <span className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
            <span className="text-sm font-semibold text-slate-200">
              {connected ? '服务器已连接' : '断线重连中...'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleAudioMuted}
              className="glass btn-ghost rounded-2xl px-3.5 py-2"
              title="开启或静音《新三国》回合音效与胜利配乐"
            >
              {audioMuted ? '🔇 静音' : '🔊 音效'}
            </button>
            <button onClick={toggleNight} className="glass btn-ghost rounded-2xl px-4 py-2">
              {night ? '🌙 星夜模式' : '☀️ 白昼模式'}
            </button>
          </div>
        </div>

        {/* Host config console (desktop: floating on the left) */}
        <div className="pointer-events-none absolute top-20 left-4 z-30 hidden lg:block">
          <HostConfigPanel isHost={isHost} />
        </div>

        {/* Center waiting room card */}
        <div className="pointer-events-auto mx-auto w-full max-w-2xl">
          <div className="mb-3 flex justify-center lg:hidden">
            <HostConfigPanel isHost={isHost} />
          </div>
          <div className="glass animate-pop rounded-3xl p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="text-xs font-medium tracking-wider text-amber-300/90 uppercase">多人联机房间</div>
                <div className="mt-0.5 flex items-center gap-3">
                  <span className="font-mono text-3xl font-extrabold tracking-widest text-white">{roomId}</span>
                  <button onClick={copyCode} className="btn-ghost px-2.5 py-1 text-xs">
                    📋 复制房间码
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button onClick={copyInvite} className="btn-primary px-4 py-2.5">
                  🔗 一键复制邀请链接
                </button>
                <button onClick={leaveRoom} className="btn-ghost px-3 py-2.5 text-slate-300 hover:text-rose-300">
                  退出
                </button>
              </div>
            </div>

            {/* Kessoku Band Character Selector */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-slate-300">🎸 选择你的结束乐队形象：</span>
              <div className="flex flex-wrap items-center gap-2">
                {KESSOKU_CHARACTERS.map((ch) => {
                  const holder = state.players.find((p) => p.color === ch.color);
                  const mine = holder?.id === playerId;
                  const takenByHuman = !!holder && !holder.isBot && !mine;
                  return (
                    <button
                      key={ch.id}
                      disabled={takenByHuman}
                      onClick={() => pickColor(ch.color)}
                      className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-xs transition ${
                        mine
                          ? 'border-amber-300 bg-amber-400/20 text-white shadow'
                          : takenByHuman
                            ? 'border-white/10 bg-white/5 opacity-40 cursor-not-allowed'
                            : 'border-white/10 bg-white/8 hover:border-white/30 hover:bg-white/15 cursor-pointer'
                      }`}
                    >
                      <ChibiAvatar color={ch.color} size={26} />
                      <span className="font-bold">{ch.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Seats */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: MAX_PLAYERS }, (_, idx) => {
                const p = state.players[idx];
                if (!p) {
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-2xl border border-dashed border-white/15 bg-white/5 px-4 py-3.5 text-slate-400"
                    >
                      <span className="text-sm">空席位 #{idx + 1}（等待加入）</span>
                      {isHost && (
                        <button onClick={addBot} className="btn-ghost px-2.5 py-1 text-xs text-amber-300">
                          + AI 补位
                        </button>
                      )}
                    </div>
                  );
                }
                const ch = getCharacterByColor(p.color, idx);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-2xl border border-white/15 bg-slate-900/55 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <ChibiAvatar color={p.color} fallbackIndex={idx} size={44} />
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                          <span>{p.name}</span>
                          {p.id === playerId && (
                            <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] text-sky-300">我</span>
                          )}
                          {p.id === state.hostId && (
                            <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[10px] text-amber-300">👑 房主</span>
                          )}
                          {p.isBot && (
                            <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[10px] text-purple-200">🤖 AI</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-300">
                          <span style={{ color: ch.hairColor }} className="font-semibold">
                            {ch.name}（{ch.instrument}）
                          </span>{' '}
                          · {p.isBot ? 'AI 自动对战' : p.connected ? '在线准备中' : '离线'}
                        </div>
                      </div>
                    </div>
                    {isHost && p.id !== playerId && (
                      <button
                        onClick={() => kick(p.id)}
                        className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                        title="移出房间"
                      >
                        移除
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Lobby chat */}
            <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/45 p-3">
              <div className="scroll-thin h-24 overflow-y-auto pr-1 text-xs space-y-1">
                {state.log.map((entry) => {
                  const sender = entry.playerId ? state.players.find((p) => p.id === entry.playerId) : undefined;
                  return (
                    <div key={entry.id} className="leading-relaxed">
                      {entry.kind === 'chat' && sender ? (
                        <>
                          <span className="font-bold" style={{ color: sender.color }}>
                            {sender.name}：
                          </span>
                          <span className="text-slate-100">{entry.text}</span>
                        </>
                      ) : (
                        <span className="text-slate-400">• {entry.text}</span>
                      )}
                    </div>
                  );
                })}
                <div ref={logEndRef} />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  sendChat(chatText);
                  setChatText('');
                }}
                className="mt-2 flex gap-2"
              >
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="在房间内发送消息..."
                  maxLength={200}
                  className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-amber-400/60"
                />
                <button type="submit" className="btn-ghost px-3 py-1.5 text-xs">
                  发送
                </button>
              </form>
            </div>

            {/* Bottom actions */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                支持 2–4 人对战（当前 {state.players.length}/{MAX_PLAYERS} 人）
              </div>
              <div className="flex items-center gap-2.5">
                {isHost && state.players.length < MAX_PLAYERS && (
                  <button onClick={addBot} className="btn-ghost px-4 py-2.5">
                    🤖 添加 AI 机器人
                  </button>
                )}
                {isHost ? (
                  <button onClick={startGame} disabled={!canStart} className="btn-primary px-6 py-2.5 text-base">
                    🚀 开始游戏
                  </button>
                ) : (
                  <div className="rounded-xl bg-white/10 px-4 py-2 text-sm text-amber-200">等待房主开始游戏...</div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="text-center text-xs text-slate-300/70">
          拖动鼠标旋转 3D 沙盘 · 滚轮缩放视角
        </div>
      </div>
    );
  }

  // ---------------- Home / Create / Join ----------------
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      <div className="pointer-events-auto flex items-center justify-between">
        <div className="glass flex items-center gap-2.5 rounded-2xl px-4 py-2">
          <span className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
          <span className="text-sm font-semibold text-slate-200">
            {restoring ? '正在恢复对局...' : connected ? '联机大厅在线' : '正在连接服务器...'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleAudioMuted}
            className="glass btn-ghost rounded-2xl px-3.5 py-2"
            title="开启或静音《新三国》回合音效与胜利配乐"
          >
            {audioMuted ? '🔇 静音' : '🔊 音效'}
          </button>
          <button onClick={toggleNight} className="glass btn-ghost rounded-2xl px-4 py-2">
            {night ? '🌙 星夜模式' : '☀️ 白昼模式'}
          </button>
        </div>
      </div>

      <div className="pointer-events-auto mx-auto w-full max-w-md">
        <div className="glass animate-pop rounded-3xl p-7">
          <div className="text-center">
            <div className="inline-block rounded-full border border-amber-300/30 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-200">
              3D 多人联机桌游 · 零素材程序化沙盘
            </div>
            <h1 className="title-shimmer mt-2 text-4xl font-black tracking-tight">卡坦岛 CATAN 3D</h1>
            <p className="mt-1.5 text-xs text-slate-300">
              公网房间联机 · AI 机器人陪练 · 完整建城/交易/发展卡规则
            </p>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">你的昵称</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="输入昵称（例如：航海家麦哲伦）"
                maxLength={16}
                className="w-full rounded-xl border border-white/15 bg-slate-950/55 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 outline-none transition focus:border-amber-400"
              />
            </div>

            {code && (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                检测到邀请房间码 <span className="font-mono font-bold">{code}</span>，输入昵称即可直接加入！
              </div>
            )}

            <button
              disabled={!connected || busy}
              onClick={async () => {
                ensureName();
                setBusy(true);
                await createRoom();
                setBusy(false);
              }}
              className="btn-primary w-full py-3 text-base"
            >
              ✨ 创建新房间
            </button>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-white/10" />
              <span>或者输入 6 位房间码加入</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!code.trim()) return toast('请输入 6 位房间码', 'error');
                ensureName();
                setBusy(true);
                await joinRoom(code);
                setBusy(false);
              }}
              className="flex gap-2"
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="6 位房间码"
                maxLength={6}
                className="flex-1 rounded-xl border border-white/15 bg-slate-950/55 px-3.5 py-2.5 font-mono text-base tracking-widest text-white uppercase placeholder-slate-500 outline-none focus:border-sky-400"
              />
              <button type="submit" disabled={!connected || busy || code.length < 4} className="btn-blue px-5 py-2.5">
                加入房间
              </button>
            </form>
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-slate-300/75">
        支持断线自动重连 · 单人亦可创建房间添加 AI 机器人立即开玩
      </div>
    </div>
  );
}
