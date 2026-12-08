// Top Player HUD Cards (target for flying resource tokens), Top-Right Toolbar, and Collapsible Chat / Log Sidebar
import { useEffect, useRef, useState } from 'react';
import { VP_TO_WIN, currentP, getCharacterByColor } from '@catan/shared';
import { useStore } from '../store';
import { ChibiAvatar } from './ChibiAvatar';

export function PlayerCardsAndChat() {
  const state = useStore((s) => s.state);
  const playerId = useStore((s) => s.playerId);
  const roomId = useStore((s) => s.roomId);
  const connected = useStore((s) => s.connected);
  const night = useStore((s) => s.night);
  const toggleNight = useStore((s) => s.toggleNight);
  const setModal = useStore((s) => s.setModal);
  const leaveRoom = useStore((s) => s.leaveRoom);
  const sendChat = useStore((s) => s.sendChat);
  const toast = useStore((s) => s.toast);
  const bumpPlayer = useStore((s) => s.bumpPlayer);

  const [chatOpen, setChatOpen] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatOpen) logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state?.log.length, chatOpen]);

  if (!state || state.phase === 'lobby') return null;

  const activePlayer = currentP(state);

  const copyInvite = async () => {
    if (!roomId) return;
    const u = new URL(location.origin + location.pathname);
    u.searchParams.set('room', roomId);
    try {
      await navigator.clipboard.writeText(u.toString());
      toast(`已复制房间 ${roomId} 邀请链接`, 'success');
    } catch {
      toast(`房间码：${roomId}`);
    }
  };

  return (
    <>
      {/* Top Bar: Left = Player Roster Cards, Right = Controls */}
      <div className="pointer-events-none fixed top-3 right-3 left-3 z-20 flex flex-wrap items-start justify-between gap-2">
        {/* Player cards */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 pt-1 pl-1">
          {state.players.map((p, idx) => {
            const isActing =
              state.phase !== 'ended' &&
              (state.stage === 'discard' ? !!state.discardPending[p.id] : activePlayer?.id === p.id);
            const isMe = p.id === playerId;
            const bumped = bumpPlayer[p.id] && Date.now() - bumpPlayer[p.id] < 600;
            const vp = isMe || state.phase === 'ended' ? p.totalVP : p.publicVP;
            const ch = getCharacterByColor(p.color, idx);

            return (
              <div
                key={p.id}
                data-player-hud={p.id}
                className={`glass relative flex min-w-[176px] items-center gap-2.5 rounded-2xl px-2.5 py-2 transition-all duration-300 ${
                  isActing ? 'scale-[1.04] ring-2 ring-amber-400 shadow-xl shadow-amber-500/25' : ''
                } ${bumped ? 'bump' : ''}`}
              >
                <ChibiAvatar color={p.color} fallbackIndex={idx} active={isActing} size={42} />

                <div className="flex flex-1 flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-[88px] truncate text-xs font-bold text-white">{p.name}</span>
                      {isMe && <span className="rounded bg-sky-500/30 px-1 text-[10px] font-bold text-sky-200">我</span>}
                      {p.isBot && <span className="text-[10px] text-purple-300">🤖</span>}
                      {!p.connected && !p.isBot && (
                        <span className="rounded bg-rose-500/30 px-1 text-[10px] text-rose-200">离线</span>
                      )}
                    </div>
                    <div
                      className="flex items-center gap-0.5 rounded-lg bg-amber-400/20 px-1.5 py-0.5 text-xs font-extrabold text-amber-300"
                      title={`胜利点（目标 ${VP_TO_WIN} 分）`}
                    >
                      <span>🏆</span>
                      <span>{vp}</span>
                    </div>
                  </div>

                  <div className="mt-0.5 text-[10px] font-medium" style={{ color: ch.hairColor }}>
                    {ch.instrument} · {ch.shortName}
                  </div>

                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-300">
                    <div className="flex items-center gap-2">
                      <span title="手牌资源总数">🃏 {p.resourceCount}</span>
                      <span title="持有发展卡数">📜 {p.devCardCount}</span>
                      <span title="已出动骑士数">⚔️ {p.playedKnights}</span>
                      <span title="连续道路长度">🛣️ {p.longestRoadLength}</span>
                    </div>
                  </div>

                  {(p.hasLongestRoad || p.hasLargestArmy) && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.hasLongestRoad && (
                        <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          🛣️ 最长道路 +2
                        </span>
                      )}
                      {p.hasLargestArmy && (
                        <span className="rounded bg-rose-400/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                          ⚔️ 最大军队 +2
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Top-right utility buttons */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {state.dice && (
            <div className="glass flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold text-amber-200">
              <span>🎲</span>
              <span>
                {state.dice[0]} + {state.dice[1]} = {state.dice[0] + state.dice[1]}
              </span>
            </div>
          )}

          <button
            onClick={copyInvite}
            className="glass btn-ghost rounded-2xl px-3 py-2 text-xs"
            title="点击复制邀请链接"
          >
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
            <span className="font-mono font-bold">{roomId}</span>
            <span className="text-slate-300">🔗</span>
          </button>

          <button onClick={toggleNight} className="glass btn-ghost rounded-2xl px-3 py-2 text-xs">
            {night ? '🌙 星夜' : '☀️ 白昼'}
          </button>

          <button onClick={() => setModal('rules')} className="glass btn-ghost rounded-2xl px-3 py-2 text-xs">
            📖 造价表
          </button>

          <button
            onClick={() => setChatOpen((o) => !o)}
            className="glass btn-ghost rounded-2xl px-3 py-2 text-xs"
          >
            💬 {chatOpen ? '收起日志' : '聊天/日志'}
          </button>

          <button
            onClick={() => {
              if (confirm('确定要离开当前对局返回大厅吗？')) leaveRoom();
            }}
            className="glass btn-ghost rounded-2xl px-2.5 py-2 text-xs text-slate-300 hover:text-rose-300"
            title="离开房间"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Right Sidebar: Live Chat & System Log */}
      {chatOpen && (
        <div className="pointer-events-auto fixed top-16 right-3 bottom-28 z-20 hidden w-72 flex-col rounded-2xl sm:flex glass overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2 text-xs font-bold text-slate-200">
            <span>📜 对局播报 & 实时聊天</span>
            <span className="text-[11px] font-normal text-slate-400">
              {state.phase === 'setup' ? '开局阶段' : `第 ${state.turn} 回合`}
            </span>
          </div>

          <div className="scroll-thin flex-1 space-y-1.5 overflow-y-auto px-3 py-2.5 text-xs">
            {state.log.map((entry) => {
              const sender = entry.playerId ? state.players.find((p) => p.id === entry.playerId) : undefined;
              return (
                <div key={entry.id} className="leading-relaxed break-words">
                  {entry.kind === 'chat' && sender ? (
                    <div className="rounded-xl bg-white/8 px-2.5 py-1.5">
                      <span className="font-bold" style={{ color: sender.color }}>
                        {sender.name}：
                      </span>
                      <span className="text-white">{entry.text}</span>
                    </div>
                  ) : (
                    <div className="text-slate-300/90">• {entry.text}</div>
                  )}
                </div>
              );
            })}
            <div ref={logEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              sendChat(chatInput);
              setChatInput('');
            }}
            className="flex gap-1.5 border-t border-white/10 p-2"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="输入聊天内容..."
              maxLength={200}
              className="flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-amber-400/60"
            />
            <button type="submit" className="btn-primary px-3 py-1.5 text-xs">
              发送
            </button>
          </form>
        </div>
      )}
    </>
  );
}
