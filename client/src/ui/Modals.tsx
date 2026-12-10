// All game dialogs: Discard (>7 on 7), Steal target, Bank/Port & Player Trade, Year of Plenty, Monopoly, Rules, Victory screen
import { useEffect, useMemo, useState } from 'react';
import {
  BANK_RESOURCE_MAX,
  DEFAULT_ROOM_CONFIG,
  RESOURCES,
  RESOURCE_EMOJI,
  RESOURCE_LABEL,
  VP_TO_WIN,
  countResources,
  currentP,
  emptyResources,
  getPlayer,
  tradeRatios,
  type Resource,
  type ResourceMap,
} from '@catan/shared';
import { useStore } from '../store';
import { ChibiAvatar } from './ChibiAvatar';

export function GameModals() {
  const state = useStore((s) => s.state);
  const playerId = useStore((s) => s.playerId);
  const modal = useStore((s) => s.modal);
  const setModal = useStore((s) => s.setModal);
  const act = useStore((s) => s.act);
  const leaveRoom = useStore((s) => s.leaveRoom);

  if (!state || state.phase === 'lobby') return null;

  const me = playerId ? getPlayer(state, playerId) : undefined;
  const isMyTurn = !!me && currentP(state)?.id === me.id;
  const discardNeed = me && state.stage === 'discard' ? state.discardPending[me.id] ?? 0 : 0;

  return (
    <>
      {me && discardNeed > 0 && (
        <DiscardDialog
          need={discardNeed}
          hand={me.resources}
          onConfirm={(resources) => act({ type: 'discard', resources })}
        />
      )}

      {me && isMyTurn && state.stage === 'steal' && state.stealCandidates.length > 0 && (
        <StealDialog
          candidates={state.stealCandidates.map((id) => getPlayer(state, id)!).filter(Boolean)}
          onPick={(victimId) => act({ type: 'steal', victimId })}
        />
      )}

      {me && modal === 'trade' && (
        <TradeDialog
          hand={me.resources}
          bank={state.bank}
          ratios={tradeRatios(state, me.id)}
          onClose={() => setModal(null)}
          onBankTrade={(give, get) => act({ type: 'bankTrade', give, get })}
          onPlayerOffer={async (give, want) => {
            const res = await act({ type: 'offerTrade', give, want });
            if (res.ok) setModal(null);
          }}
        />
      )}

      {me && modal === 'yearOfPlenty' && (
        <YearOfPlentyDialog
          bank={state.bank}
          onClose={() => setModal(null)}
          onConfirm={async (r1, r2) => {
            const res = await act({ type: 'playYearOfPlenty', resources: [r1, r2] });
            if (res.ok) setModal(null);
          }}
        />
      )}

      {me && modal === 'monopoly' && (
        <MonopolyDialog
          bank={state.bank}
          hand={me.resources}
          onClose={() => setModal(null)}
          onConfirm={async (resource) => {
            const res = await act({ type: 'playMonopoly', resource });
            if (res.ok) setModal(null);
          }}
        />
      )}

      {modal === 'rules' && <RulesDialog onClose={() => setModal(null)} />}

      {state.phase === 'ended' && <VictoryOverlay onLeave={leaveRoom} />}
    </>
  );
}

// ------------------------------------------------------------
// 1. Mandatory Discard (>7 cards on roll of 7)
// ------------------------------------------------------------
function DiscardDialog({
  need,
  hand,
  onConfirm,
}: {
  need: number;
  hand: ResourceMap;
  onConfirm: (r: ResourceMap) => void;
}) {
  const [pick, setPick] = useState<ResourceMap>(emptyResources);
  const limit = useStore((s) => s.state?.config?.discardLimit ?? 7);
  const selected = countResources(pick);

  useEffect(() => {
    setPick(emptyResources());
  }, [need]);

  const adjust = (r: Resource, delta: number) => {
    setPick((prev) => {
      const next = prev[r] + delta;
      if (next < 0 || next > hand[r]) return prev;
      if (delta > 0 && countResources(prev) >= need) return prev;
      return { ...prev, [r]: next };
    });
  };

  const autoFill = () => {
    const rem = { ...hand };
    const out = emptyResources();
    for (let i = 0; i < need; i++) {
      const best = [...RESOURCES].sort((a, b) => rem[b] - rem[a])[0];
      if (rem[best] <= 0) break;
      rem[best]--;
      out[best]++;
    }
    setPick(out);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="glass animate-pop w-full max-w-md rounded-3xl border border-rose-400/50 p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-rose-200">🦹 强盗出没！请弃掉 {need} 张手牌</h3>
          <button onClick={autoFill} className="btn-ghost px-2.5 py-1 text-xs text-amber-200">
            自动选择
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-300">
          掷出 7 点时手牌超过 {limit} 张需弃掉一半（已选 <span className="font-bold text-white">{selected}</span> / {need}）
        </p>

        <div className="mt-4 space-y-2">
          {RESOURCES.map((r) => (
            <div key={r} className="flex items-center justify-between rounded-xl bg-white/6 px-3.5 py-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-lg">{RESOURCE_EMOJI[r]}</span>
                <span className="font-semibold text-white">{RESOURCE_LABEL[r]}</span>
                <span className="text-xs text-slate-400">（持有 {hand[r]}）</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={pick[r] <= 0}
                  onClick={() => adjust(r, -1)}
                  className="btn-ghost h-7 w-7 rounded-lg p-0 text-base"
                >
                  −
                </button>
                <span className="w-6 text-center text-sm font-black text-amber-300">{pick[r]}</span>
                <button
                  disabled={pick[r] >= hand[r] || selected >= need}
                  onClick={() => adjust(r, 1)}
                  className="btn-ghost h-7 w-7 rounded-lg p-0 text-base"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          disabled={selected !== need}
          onClick={() => onConfirm(pick)}
          className="btn-primary mt-5 w-full py-2.5 text-sm"
        >
          确认弃牌（{selected}/{need}）
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 2. Steal Victim Picker
// ------------------------------------------------------------
function StealDialog({
  candidates,
  onPick,
}: {
  candidates: { id: string; name: string; color: string; resourceCount: number }[];
  onPick: (id: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
      <div className="glass animate-pop w-full max-w-sm rounded-3xl border border-purple-400/50 p-6">
        <h3 className="text-lg font-extrabold text-purple-200">🦹 选择偷取目标</h3>
        <p className="mt-1 text-xs text-slate-300">从该地块相邻的一名对手处随机抽取 1 张资源牌：</p>
        <div className="mt-4 space-y-2">
          {candidates.map((p) => (
            <button
              key={p.id}
              onClick={() => onPick(p.id)}
              className="flex w-full items-center justify-between rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-left transition hover:border-purple-400 hover:bg-purple-500/20"
            >
              <div className="flex items-center gap-2.5">
                <ChibiAvatar color={p.color} size={34} />
                <span className="font-bold text-white">{p.name}</span>
              </div>
              <span className="text-xs text-amber-200">🃏 手牌 {p.resourceCount} 张</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 3. Trade Dialog (Bank / Port 4:1/3:1/2:1 + Player-to-Player Offer)
// ------------------------------------------------------------
function TradeDialog({
  hand,
  bank,
  ratios,
  onClose,
  onBankTrade,
  onPlayerOffer,
}: {
  hand: ResourceMap;
  bank: ResourceMap;
  ratios: ResourceMap;
  onClose: () => void;
  onBankTrade: (give: Resource, get: Resource) => void;
  onPlayerOffer: (give: ResourceMap, want: ResourceMap) => void;
}) {
  const [tab, setTab] = useState<'bank' | 'player'>('bank');
  const [bankGive, setBankGive] = useState<Resource>('wood');
  const [bankGet, setBankGet] = useState<Resource>('brick');

  const [give, setGive] = useState<ResourceMap>(emptyResources);
  const [want, setWant] = useState<ResourceMap>(emptyResources);

  const canBank =
    bankGive !== bankGet && hand[bankGive] >= ratios[bankGive] && bank[bankGet] >= 1;

  const canOffer =
    countResources(give) > 0 &&
    countResources(want) > 0 &&
    !RESOURCES.some((r) => give[r] > 0 && want[r] > 0);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="glass animate-pop w-full max-w-lg rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => setTab('bank')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'bank' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              🏦 银行 / 港口兑换
            </button>
            <button
              onClick={() => setTab('player')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'player' ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              🤝 向玩家发起交易
            </button>
          </div>
          <button onClick={onClose} className="btn-ghost px-2.5 py-1 text-xs">
            ✕
          </button>
        </div>

        {tab === 'bank' ? (
          <div className="mt-5 space-y-4">
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-300">
                1. 选择要支付的资源（自动应用你占领的 3:1 / 2:1 港口汇率）
              </div>
              <div className="grid grid-cols-5 gap-2">
                {RESOURCES.map((r) => {
                  const ratio = ratios[r];
                  const enough = hand[r] >= ratio;
                  const active = bankGive === r;
                  return (
                    <button
                      key={r}
                      onClick={() => {
                        setBankGive(r);
                        if (bankGet === r) setBankGet(RESOURCES.find((x) => x !== r)!);
                      }}
                      className={`flex flex-col items-center rounded-2xl border p-2.5 transition ${
                        active
                          ? 'border-amber-400 bg-amber-400/20 ring-2 ring-amber-400/50'
                          : 'border-white/10 bg-white/5 hover:bg-white/10'
                      } ${!enough ? 'opacity-50' : ''}`}
                    >
                      <span className="text-xl">{RESOURCE_EMOJI[r]}</span>
                      <span className="mt-1 text-xs font-bold text-white">{RESOURCE_LABEL[r]}</span>
                      <span className="text-[11px] text-slate-300">持有 {hand[r]}</span>
                      <span
                        className={`mt-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          ratio < 4 ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-slate-200'
                        }`}
                      >
                        {ratio}:1
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-slate-300">2. 选择想换取的 1 张资源</div>
              <div className="grid grid-cols-5 gap-2">
                {RESOURCES.map((r) => {
                  const disabled = r === bankGive || bank[r] < 1;
                  const active = bankGet === r;
                  return (
                    <button
                      key={r}
                      disabled={disabled}
                      onClick={() => setBankGet(r)}
                      className={`flex flex-col items-center rounded-2xl border p-2.5 transition ${
                        active && !disabled
                          ? 'border-emerald-400 bg-emerald-400/20 ring-2 ring-emerald-400/50'
                          : 'border-white/10 bg-white/5 hover:bg-white/10'
                      } ${disabled ? 'opacity-35 cursor-not-allowed' : ''}`}
                    >
                      <span className="text-xl">{RESOURCE_EMOJI[r]}</span>
                      <span className="mt-1 text-xs font-bold text-white">{RESOURCE_LABEL[r]}</span>
                      <span className="font-mono text-[10px] text-slate-300">
                        市场 {bank[r]}/{BANK_RESOURCE_MAX}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              disabled={!canBank}
              onClick={() => onBankTrade(bankGive, bankGet)}
              className="btn-primary w-full py-3 text-sm"
            >
              {canBank
                ? `确认用 ${ratios[bankGive]} ${RESOURCE_LABEL[bankGive]} 兑换 1 ${RESOURCE_LABEL[bankGet]}`
                : `你的${RESOURCE_LABEL[bankGive]}不足 ${ratios[bankGive]} 张`}
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div>
              <div className="mb-2 text-xs font-semibold text-emerald-300">我给出的资源（上限为当前手牌）</div>
              <div className="grid grid-cols-5 gap-2">
                {RESOURCES.map((r) => (
                  <div key={r} className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/5 p-2">
                    <span className="text-lg">{RESOURCE_EMOJI[r]}</span>
                    <span className="text-[11px] font-semibold text-white">{RESOURCE_LABEL[r]}</span>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        disabled={give[r] <= 0}
                        onClick={() => setGive((g) => ({ ...g, [r]: Math.max(0, g[r] - 1) }))}
                        className="btn-ghost h-6 w-6 rounded-lg p-0 text-xs"
                      >
                        −
                      </button>
                      <span className="w-4 text-center text-sm font-black text-emerald-300">{give[r]}</span>
                      <button
                        disabled={give[r] >= hand[r]}
                        onClick={() => {
                          setGive((g) => ({ ...g, [r]: Math.min(hand[r], g[r] + 1) }));
                          setWant((w) => ({ ...w, [r]: 0 }));
                        }}
                        className="btn-ghost h-6 w-6 rounded-lg p-0 text-xs"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">我想要的资源</div>
              <div className="grid grid-cols-5 gap-2">
                {RESOURCES.map((r) => (
                  <div key={r} className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/5 p-2">
                    <span className="text-lg">{RESOURCE_EMOJI[r]}</span>
                    <span className="text-[11px] font-semibold text-white">{RESOURCE_LABEL[r]}</span>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <button
                        disabled={want[r] <= 0}
                        onClick={() => setWant((w) => ({ ...w, [r]: Math.max(0, w[r] - 1) }))}
                        className="btn-ghost h-6 w-6 rounded-lg p-0 text-xs"
                      >
                        −
                      </button>
                      <span className="w-4 text-center text-sm font-black text-amber-300">{want[r]}</span>
                      <button
                        onClick={() => {
                          setWant((w) => ({ ...w, [r]: Math.min(9, w[r] + 1) }));
                          setGive((g) => ({ ...g, [r]: 0 }));
                        }}
                        className="btn-ghost h-6 w-6 rounded-lg p-0 text-xs"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              disabled={!canOffer}
              onClick={() => onPlayerOffer(give, want)}
              className="btn-blue w-full py-3 text-sm"
            >
              📢 发起实时交易提案（所有对手可点击接受或拒绝）
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 4. Year of Plenty & Monopoly Dev Card Modals
// ------------------------------------------------------------
function YearOfPlentyDialog({
  bank,
  onClose,
  onConfirm,
}: {
  bank: ResourceMap;
  onClose: () => void;
  onConfirm: (r1: Resource, r2: Resource) => void;
}) {
  const [picks, setPicks] = useState<Resource[]>([]);

  const add = (r: Resource) => {
    if (picks.length >= 2) return;
    const used = picks.filter((x) => x === r).length;
    if (bank[r] <= used) return;
    setPicks([...picks, r]);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
      <div className="glass animate-pop w-full max-w-md rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-amber-200">🌟 丰收之年：从银行任选 2 张资源</h3>
          <button onClick={onClose} className="btn-ghost px-2.5 py-1 text-xs">
            ✕
          </button>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-2">
          {RESOURCES.map((r) => (
            <button
              key={r}
              onClick={() => add(r)}
              disabled={picks.length >= 2 || bank[r] <= picks.filter((x) => x === r).length}
              className="flex flex-col items-center rounded-2xl border border-white/15 bg-white/8 p-2.5 transition hover:border-amber-400 disabled:opacity-40"
            >
              <span className="text-xl">{RESOURCE_EMOJI[r]}</span>
              <span className="mt-1 text-xs font-bold">{RESOURCE_LABEL[r]}</span>
              <span className="font-mono text-[10px] text-slate-300">
                {bank[r]}/{BANK_RESOURCE_MAX}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-white/6 px-3.5 py-2.5 text-xs">
          <span>
            已选：
            {picks.length
              ? picks.map((r, i) => (
                  <span key={i} className="ml-1.5 font-bold text-amber-300">
                    {RESOURCE_EMOJI[r]} {RESOURCE_LABEL[r]}
                  </span>
                ))
              : '（请点击上方资源）'}
          </span>
          {picks.length > 0 && (
            <button onClick={() => setPicks([])} className="text-slate-300 hover:text-white">
              重选
            </button>
          )}
        </div>

        <button
          disabled={picks.length !== 2}
          onClick={() => onConfirm(picks[0], picks[1])}
          className="btn-primary mt-4 w-full py-2.5 text-sm"
        >
          确认领取 2 张资源
        </button>
      </div>
    </div>
  );
}

function MonopolyDialog({
  bank,
  hand,
  onClose,
  onConfirm,
}: {
  bank: ResourceMap;
  hand: ResourceMap;
  onClose: () => void;
  onConfirm: (r: Resource) => void;
}) {
  const [selected, setSelected] = useState<Resource>('wheat');
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4">
      <div className="glass animate-pop w-full max-w-md rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-amber-200">💰 垄断：指定一种资源全部收归己有</h3>
          <button onClick={onClose} className="btn-ghost px-2.5 py-1 text-xs">
            ✕
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-300">所有其他玩家必须交出他们手中全部该类型的资源牌：</p>

        <div className="mt-4 grid grid-cols-5 gap-2">
          {RESOURCES.map((r) => {
            const oppHolding = Math.max(0, BANK_RESOURCE_MAX - bank[r] - hand[r]);
            return (
              <button
                key={r}
                onClick={() => setSelected(r)}
                className={`flex flex-col items-center rounded-2xl border p-2.5 transition ${
                  selected === r
                    ? 'border-amber-400 bg-amber-400/25 ring-2 ring-amber-400/60'
                    : 'border-white/15 bg-white/8 hover:bg-white/15'
                }`}
              >
                <span className="text-2xl">{RESOURCE_EMOJI[r]}</span>
                <span className="mt-1 text-xs font-bold">{RESOURCE_LABEL[r]}</span>
                <span className="mt-0.5 font-mono text-[10px] text-slate-300">
                  市场 {bank[r]}/{BANK_RESOURCE_MAX}
                </span>
                <span className="text-[10px] font-bold text-emerald-300">外流 {oppHolding} 张</span>
              </button>
            );
          })}
        </div>

        <button onClick={() => onConfirm(selected)} className="btn-primary mt-5 w-full py-2.5 text-sm">
          宣布垄断「{RESOURCE_LABEL[selected]}」
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 5. Rules & Building Costs Quick Reference
// ------------------------------------------------------------
function RulesDialog({ onClose }: { onClose: () => void }) {
  const cfg = useStore((s) => s.state?.config) ?? DEFAULT_ROOM_CONFIG;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div className="glass animate-pop w-full max-w-md rounded-3xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-base font-extrabold text-amber-200">📖 卡坦岛建造造价 & 得分速查</h3>
          <button onClick={onClose} className="btn-ghost px-2.5 py-1 text-xs">
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl bg-white/6 px-3 py-2">
            <span className="font-bold text-white">🛤️ 道路（连接网络）</span>
            <span>🌲1 + 🧱1（最长道路 ≥5 奖励 2 分）</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/6 px-3 py-2">
            <span className="font-bold text-white">🏠 村庄（每次产出 1 张）</span>
            <span>🌲1 + 🧱1 + 🐑1 + 🌾1（1 分）</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/6 px-3 py-2">
            <span className="font-bold text-white">🏰 城市（每次产出 2 张）</span>
            <span>🌾2 + ⛰️3（升级村庄，共 2 分）</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-white/6 px-3 py-2">
            <span className="font-bold text-white">🃏 发展卡</span>
            <span>🐑1 + 🌾1 + ⛰️1（最大军队 ≥3 奖励 2 分）</span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/50 p-3 text-xs leading-relaxed text-slate-300">
          • <b className="text-white">距离规则</b>：任意两座村庄/城市之间必须至少间隔 2 条边。<br />
          • <b className="text-white">掷出 7 点</b>：手牌 &gt;{cfg.discardLimit} 张的玩家弃一半；当前玩家移动强盗并偷 1 张牌。<br />
          • <b className="text-white">港口贸易</b>：银行默认 4:1，占领通用港口 3:1，专项资源港 2:1。<br />
          • <b className="text-amber-300">胜利条件</b>：在自己的回合率先达到 <b>{cfg.vpToWin} 点胜利点</b> 即获胜！
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// 6. Victory Celebration Overlay
// ------------------------------------------------------------
function VictoryOverlay({ onLeave }: { onLeave: () => void }) {
  const state = useStore((s) => s.state);
  const audioMuted = useStore((s) => s.audioMuted);
  const toggleAudioMuted = useStore((s) => s.toggleAudioMuted);
  const confetti = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: `${(i / 36) * 100}%`,
        color: ['#fbbf24', '#38bdf8', '#f43f5e', '#34d399', '#c084fc'][i % 5],
        dur: `${2.8 + (i % 5) * 0.55}s`,
        delay: `${(i % 7) * 0.25}s`,
        dx: `${((i % 9) - 4) * 28}px`,
        rot: `${360 + (i % 4) * 180}deg`,
      })),
    [],
  );

  if (!state) return null;
  const winner = state.winner ? getPlayer(state, state.winner) : undefined;
  const ranked = [...state.players].sort((a, b) => b.totalVP - a.totalVP);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-hidden">
      {/* Confetti */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {confetti.map((c, i) => (
          <div
            key={i}
            className="confetti"
            style={
              {
                left: c.left,
                backgroundColor: c.color,
                '--dur': c.dur,
                '--delay': c.delay,
                '--dx': c.dx,
                '--rot': c.rot,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="glass animate-pop relative w-full max-w-lg rounded-3xl border border-amber-400/60 p-7 text-center">
        <div className="text-5xl">🏆</div>
        <h2 className="title-shimmer mt-2 text-3xl font-black">
          {winner?.name ?? '开拓者'} 征服了卡坦岛！
        </h2>
        <p className="mt-1 text-xs text-slate-300">
          历经 {state.turn} 个回合，率先夺得 {winner?.totalVP ?? (state.config?.vpToWin ?? VP_TO_WIN)} 点胜利点
        </p>

        <div className="mt-3 flex justify-center">
          <button
            onClick={toggleAudioMuted}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3.5 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20"
          >
            <span>{audioMuted ? '🔇 已静音《关羽之歌》（点击播放）' : '🎵 正在奏响《关羽之歌》（点击静音）'}</span>
          </button>
        </div>

        <div className="mt-5 space-y-2 text-left">
          {ranked.map((p, idx) => {
            const vpCards = [...p.devCards, ...p.newDevCards].filter((c) => c === 'victoryPoint').length;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                  idx === 0 ? 'border-amber-400/60 bg-amber-400/15' : 'border-white/10 bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-base font-black text-amber-300">#{idx + 1}</span>
                  <ChibiAvatar color={p.color} size={40} active={idx === 0} />
                  <div>
                    <div className="text-sm font-bold text-white">{p.name}</div>
                    <div className="text-[11px] text-slate-300">
                      道路 {p.longestRoadLength} 段 · 骑士 {p.playedKnights}
                      {p.hasLongestRoad ? ' · 🛣️最长道路' : ''}
                      {p.hasLargestArmy ? ' · ⚔️最大军队' : ''}
                      {vpCards > 0 ? ` · 🃏胜利点卡×${vpCards}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-lg font-black text-amber-300">{p.totalVP} 分</div>
              </div>
            );
          })}
        </div>

        <button onClick={onLeave} className="btn-primary mt-6 w-full py-3 text-base">
          🏝️ 返回大厅开启新对局
        </button>
      </div>
    </div>
  );
}
