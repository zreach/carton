// Pre-game room configuration console: match rules + AI strategy toggles + all search / value-function hyperparameters.
// Only the host can edit (and only in the lobby); other players see a live read-only mirror.
import { useState } from 'react';
import { DEFAULT_ROOM_CONFIG, type AIEngineMode, type RoomConfig } from '@catan/shared';
import { useStore } from '../store';

type NumKey = {
  [K in keyof RoomConfig]: RoomConfig[K] extends number ? K : never;
}[keyof RoomConfig];
type BoolKey = {
  [K in keyof RoomConfig]: RoomConfig[K] extends boolean ? K : never;
}[keyof RoomConfig];

interface SliderDef {
  key: NumKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  fmt?: (v: number) => string;
}

const RULE_SLIDERS: SliderDef[] = [
  { key: 'vpToWin', label: '获胜分数', hint: '率先达到该分数获胜（标准 10 分）', min: 6, max: 15, step: 1 },
  { key: 'discardLimit', label: '7 点弃牌上限', hint: '掷出 7 时手牌超过该张数需弃一半（标准 7）', min: 5, max: 12, step: 1 },
];

const SEARCH_SLIDERS: SliderDef[] = [
  { key: 'aiSearchDepth', label: '前瞻搜索深度', hint: '每回合向前推演几步连招（1=贪心，3=最深但略慢）', min: 1, max: 3, step: 1 },
  { key: 'aiBeamWidth', label: '搜索束宽', hint: '每层保留的最优候选分支数', min: 4, max: 16, step: 1 },
  {
    key: 'aiThinkDelayMs',
    label: '思考间隔',
    hint: 'AI 每步操作之间的停顿，越小越快',
    min: 300,
    max: 2500,
    step: 100,
    fmt: (v) => `${(v / 1000).toFixed(1)}s`,
  },
  { key: 'aiRandomness', label: '随机探索噪声', hint: '0=完全确定性，越大走法越出人意料', min: 0, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: 'aiTradeWillingness', label: '交易意愿', hint: '主动发起/接受玩家交易的倾向（0=只找银行）', min: 0, max: 1, step: 0.05, fmt: (v) => v.toFixed(2) },
];

const WEIGHT_SLIDERS: SliderDef[] = [
  { key: 'weightProduction', label: '产能权重', hint: '重视数字概率点与资源产出', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightDiversity', label: '多样性权重', hint: '重视覆盖多种资源 / 补足缺口', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightExpansion', label: '扩张权重', hint: '重视道路网络与可建村空位', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightCityDev', label: '升城/发展卡权重', hint: '重视城市升级与发展卡科技', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightLongestArmy', label: '最长路/最大军队权重', hint: '重视争夺两项额外 2 分', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightPort', label: '港口权重', hint: '重视占领港口与 2:1/3:1 兑换', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightAggression', label: '攻击性权重', hint: '重视压制领先对手（强盗/偷牌/拒绝交易）', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
  { key: 'weightHoardPenalty', label: '囤牌惩罚权重', hint: '手牌超过上限时的爆牌风险惩罚', min: 0.2, max: 3, step: 0.1, fmt: (v) => v.toFixed(1) },
];

const ENGINE_MODES: { id: AIEngineMode; label: string; emoji: string; desc: string }[] = [
  {
    id: 'hybrid',
    label: 'RL+搜索混合',
    emoji: '🧬',
    desc: 'AlphaZero 式融合：自博弈 TD(λ) 残差神经网络 V(s) + Catanatron 多步前瞻搜索',
  },
  {
    id: 'rl',
    label: '纯强化学习',
    emoji: '🤖',
    desc: '完全由自博弈训练的 ResMLP(48→96→48→1) 强化学习价值网络评估盘面选点与走子',
  },
  {
    id: 'heuristic',
    label: '纯启发式',
    emoji: '📐',
    desc: '经典 Catanatron 多维手工特征价值函数 + 前瞻束搜索',
  },
];

const RL_WEIGHT_SLIDER: SliderDef = {
  key: 'rlWeight',
  label: 'RL 神经网络融合权重',
  hint: '混合模式下强化学习价值网络 V_θ(s) 所占决策比重（0% = 纯启发式，100% = 纯 RL）',
  min: 0,
  max: 1,
  step: 0.05,
  fmt: (v) => `${Math.round(v * 100)}%`,
};

const PRESETS: { name: string; emoji: string; desc: string; patch: Partial<RoomConfig> }[] = [
  {
    name: '休闲',
    emoji: '🌸',
    desc: '纯强化学习直觉走子，适合轻松娱乐',
    patch: {
      aiEngine: 'rl',
      aiSearchDepth: 1,
      aiBeamWidth: 6,
      aiRandomness: 0.4,
      aiTradeWillingness: 0.8,
      aiThinkDelayMs: 1100,
    },
  },
  {
    name: '标准',
    emoji: '🎸',
    desc: '25% RL 价值网络 + 2步启发式搜索均衡融合',
    patch: { ...DEFAULT_ROOM_CONFIG, vpToWin: 10, discardLimit: 7 },
  },
  {
    name: '硬核',
    emoji: '🔥',
    desc: '实验胜率最高：3步深搜索 Catanatron 启发式 + 高压迫',
    patch: {
      aiEngine: 'heuristic',
      aiSearchDepth: 3,
      aiBeamWidth: 12,
      aiRandomness: 0.05,
      aiTradeWillingness: 0.45,
      weightAggression: 1.7,
      aiThinkDelayMs: 600,
    },
  },
];

function Slider({
  def,
  value,
  disabled,
  onCommit,
}: {
  def: SliderDef;
  value: number;
  disabled: boolean;
  onCommit: (key: NumKey, v: number) => void;
}) {
  const [local, setLocal] = useState<number | null>(null);
  const shown = local ?? value;
  const text = def.fmt ? def.fmt(shown) : String(shown);
  return (
    <div title={def.hint} className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-300">{def.label}</span>
        <span className="font-mono font-bold text-amber-200 tabular-nums">{text}</span>
      </div>
      <input
        type="range"
        min={def.min}
        max={def.max}
        step={def.step}
        value={shown}
        disabled={disabled}
        onChange={(e) => setLocal(Number(e.target.value))}
        onMouseUp={() => {
          if (local !== null) onCommit(def.key, local);
          setLocal(null);
        }}
        onTouchEnd={() => {
          if (local !== null) onCommit(def.key, local);
          setLocal(null);
        }}
        onKeyUp={() => {
          if (local !== null) onCommit(def.key, local);
          setLocal(null);
        }}
        className="h-1.5 w-full cursor-pointer accent-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
      />
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      title={hint}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
        checked ? 'border-emerald-300/60 bg-emerald-500/15' : 'border-white/10 bg-white/5'
      } ${disabled ? 'cursor-not-allowed opacity-60' : 'hover:bg-white/10'}`}
    >
      <span className="font-semibold text-white">{label}</span>
      <span
        className={`relative h-4 w-8 shrink-0 rounded-full transition ${checked ? 'bg-emerald-400' : 'bg-slate-600'}`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${checked ? 'left-4.5' : 'left-0.5'}`}
        />
      </span>
    </button>
  );
}

export function HostConfigPanel({ isHost }: { isHost: boolean }) {
  const config = useStore((s) => s.state?.config);
  const updateConfig = useStore((s) => s.updateConfig);
  const [open, setOpen] = useState(true);
  const [advanced, setAdvanced] = useState(false);

  if (!config) return null;
  const locked = !isHost;
  const commit = (key: NumKey, v: number) => updateConfig({ [key]: v } as Partial<RoomConfig>);
  const flip = (key: BoolKey, v: boolean) => updateConfig({ [key]: v } as Partial<RoomConfig>);

  return (
    <div className="pointer-events-auto glass animate-pop w-72 rounded-3xl p-4">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
        <span className="text-sm font-extrabold text-amber-200">⚙️ 开局设置{locked ? '（仅房主可改）' : ''}</span>
        <span className="text-xs text-slate-400">{open ? '收起 ▲' : '展开 ▼'}</span>
      </button>

      {open && (
        <div className="scroll-thin mt-3 max-h-[58vh] space-y-3 overflow-y-auto pr-1">
          {/* Presets */}
          {!locked && (
            <div className="grid grid-cols-3 gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => updateConfig(p.patch)}
                  title={p.desc}
                  className="btn-ghost flex-col px-1 py-1.5 text-[11px]"
                >
                  <span className="text-base">{p.emoji}</span>
                  <span className="font-bold">{p.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Match rules */}
          <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/40 p-2.5">
            <div className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">对局规则</div>
            {RULE_SLIDERS.map((d) => (
              <Slider key={d.key} def={d} value={config[d.key]} disabled={locked} onCommit={commit} />
            ))}
            <Toggle
              label="🛡️ 友好强盗"
              hint="开启后强盗不能封锁公开分 ≤2 的新手玩家地块"
              checked={config.friendlyRobber}
              disabled={locked}
              onChange={(v) => flip('friendlyRobber', v)}
            />
          </div>

          {/* AI Engine Mode (RL / Hybrid / Heuristic) */}
          <div className="space-y-2 rounded-2xl border border-sky-400/25 bg-slate-950/50 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wide text-sky-300 uppercase">AI 决策内核</span>
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[9px] text-sky-200">
                ResMLP 48→96→48→1
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {ENGINE_MODES.map((m) => {
                const active = (config.aiEngine ?? 'hybrid') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={locked}
                    title={m.desc}
                    onClick={() => updateConfig({ aiEngine: m.id })}
                    className={`flex flex-col items-center rounded-xl border px-1.5 py-1.5 text-[11px] transition ${
                      active
                        ? 'border-sky-300 bg-sky-500/30 text-white shadow'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                  >
                    <span className="text-sm">{m.emoji}</span>
                    <span className="mt-0.5 font-bold whitespace-nowrap">{m.label}</span>
                  </button>
                );
              })}
            </div>
            {(config.aiEngine ?? 'hybrid') === 'hybrid' && (
              <Slider def={RL_WEIGHT_SLIDER} value={config.rlWeight ?? 0.5} disabled={locked} onCommit={commit} />
            )}
          </div>

          {/* AI switches */}
          <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/40 p-2.5">
            <div className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">AI 个性</div>
            <Toggle
              label="🎸 结束乐队专属策略"
              hint="波奇囤发展卡/骑士、虹夏均衡升城、凉抢港口憋垄断、喜多主动交易铺路；关闭则四人共用同一套均衡打法"
              checked={config.enablePersonaStrategy}
              disabled={locked}
              onChange={(v) => flip('enablePersonaStrategy', v)}
            />
            <Toggle
              label="💬 角色台词彩蛋"
              hint="AI 在交易、偷牌、垄断、升城、胜利时用角色口吻说话（配置 GEMINI_API_KEY 后由 Gemini 实时生成）"
              checked={config.enablePersonaChat}
              disabled={locked}
              onChange={(v) => flip('enablePersonaChat', v)}
            />
          </div>

          {/* Advanced hyperparameters */}
          <button
            onClick={() => setAdvanced((a) => !a)}
            className="btn-ghost w-full justify-between px-3 py-1.5 text-xs"
          >
            <span>🧠 AI 搜索与价值函数超参数</span>
            <span>{advanced ? '▲' : '▼'}</span>
          </button>
          {advanced && (
            <div className="space-y-3">
              <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/40 p-2.5">
                <div className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">搜索 / 行为</div>
                {SEARCH_SLIDERS.map((d) => (
                  <Slider key={d.key} def={d} value={config[d.key]} disabled={locked} onCommit={commit} />
                ))}
              </div>
              <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/40 p-2.5">
                <div className="text-[11px] font-bold tracking-wide text-slate-400 uppercase">
                  价值函数特征权重
                </div>
                {WEIGHT_SLIDERS.map((d) => (
                  <Slider key={d.key} def={d} value={config[d.key]} disabled={locked} onCommit={commit} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
