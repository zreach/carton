// ============================================================
// Empirical Strategy Tournament Benchmark (`npm run benchmark -w server`)
// ============================================================
import {
  addPlayer,
  applyAction,
  createGame,
  getCharacterByColor,
  pendingActors,
  startGame,
  type AIEngineMode,
  type RoomConfig,
} from '@catan/shared';
import { botAction } from './bot.js';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Entrant {
  id: string;
  label: string;
  engine: AIEngineMode;
  rlWeight: number;
}

interface Stats {
  wins: number;
  games: number;
  totalVP: number;
  winTurns: number;
}

function playMatch(
  entrants: Entrant[],
  seed: number,
  depth = 2,
): { winner: string | null; turns: number; vps: Record<string, number> } {
  const rng = mulberry32(seed);
  const s = createGame('BENCH_' + seed);
  const baseCfg: RoomConfig = {
    ...s.config,
    enablePersonaStrategy: false,
    enablePersonaChat: false,
    aiSearchDepth: depth,
    aiBeamWidth: 8,
    aiRandomness: 0.05,
    aiTradeWillingness: 0.5,
  };
  s.config = baseCfg;

  const byId = new Map<string, Entrant>();
  for (const e of entrants) {
    byId.set(e.id, e);
    addPlayer(s, { id: e.id, name: e.label, isBot: true });
  }
  startGame(s, rng);

  const tradeTried = new Map<string, number>();
  let steps = 0;
  while (s.phase !== 'ended' && steps++ < 6000) {
    const actors = s.tradeOffer
      ? Object.entries(s.tradeOffer.responses)
          .filter(([, v]) => v === 'pending')
          .map(([k]) => k)
      : pendingActors(s);
    const pid = actors[0];
    if (!pid) break;

    const ent = byId.get(pid)!;
    s.config = { ...baseCfg, aiEngine: ent.engine, rlWeight: ent.rlWeight };

    const canProposeTrade = s.stage === 'main' && !s.tradeOffer && tradeTried.get(pid) !== s.turn;
    const act = botAction(s, pid, rng, { canProposeTrade });
    if (!act) break;
    if (act.type === 'offerTrade') tradeTried.set(pid, s.turn);

    const res = applyAction(s, pid, act, rng);
    if (!res.ok) {
      if (s.stage === 'main') applyAction(s, pid, { type: 'endTurn' }, rng);
      else if (s.tradeOffer?.responses[pid] === 'pending')
        applyAction(s, pid, { type: 'respondTrade', accept: false }, rng);
      else break;
    }
    s.log = [];
  }

  const vps: Record<string, number> = {};
  for (const p of s.players) vps[p.id] = p.totalVP;
  return { winner: s.winner, turns: s.turn, vps };
}

function runTournament(title: string, entrants: Entrant[], games: number, baseSeed: number, depth = 2) {
  console.log(`\n============================================================`);
  console.log(`🏆 ${title} (${games} 局, searchDepth=${depth})`);
  console.log(`============================================================`);

  const stats = new Map<string, Stats>();
  for (const e of entrants) stats.set(e.id, { wins: 0, games: 0, totalVP: 0, winTurns: 0 });

  const t0 = Date.now();
  for (let g = 0; g < games; g++) {
    const rotated = entrants.map((_, idx) => entrants[(idx + g) % entrants.length]);
    const res = playMatch(rotated, baseSeed + g * 977, depth);
    if (!res.winner) continue;
    for (const e of entrants) {
      const st = stats.get(e.id)!;
      st.games++;
      st.totalVP += res.vps[e.id] ?? 0;
      if (res.winner === e.id) {
        st.wins++;
        st.winTurns += res.turns;
      }
    }
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

  const rows = entrants
    .map((e) => {
      const st = stats.get(e.id)!;
      const wr = st.games ? (st.wins / st.games) * 100 : 0;
      const avgVP = st.games ? st.totalVP / st.games : 0;
      const avgWinTurn = st.wins ? st.winTurns / st.wins : 0;
      return { label: e.label, wins: st.wins, games: st.games, wr, avgVP, avgWinTurn };
    })
    .sort((a, b) => b.wr - a.wr);

  for (const r of rows) {
    console.log(
      `  ${r.label.padEnd(28)} | 胜率: ${r.wr.toFixed(1).padStart(5)}% (${String(r.wins).padStart(2)}/${r.games}) | 场均VP: ${r.avgVP.toFixed(2)} | 获胜均回合: ${r.avgWinTurn ? r.avgWinTurn.toFixed(1) : '-'}`,
    );
  }
  console.log(`  ⏱️ 耗时: ${elapsed}s`);
}

function runExtra() {
  runTournament(
    '实验四：1v1 单挑 — 轻度微调混合(RL 15%) vs 纯启发式',
    [
      { id: 'w15', label: '🧬 微调混合 (RL 15%)', engine: 'hybrid', rlWeight: 0.15 },
      { id: 'w0', label: '📐 纯启发式 (Catanatron)', engine: 'heuristic', rlWeight: 0.0 },
    ],
    100,
    700_000,
    2,
  );

  console.log(`\n============================================================`);
  console.log(`🎸 实验五：结束乐队四人专属策略胜率榜 (4人局 × 120局, 深度=2)`);
  console.log(`============================================================`);
  const kwins: Record<string, number> = { bocchi: 0, nijika: 0, ryo: 0, kita: 0 };
  const kvps: Record<string, number> = { bocchi: 0, nijika: 0, ryo: 0, kita: 0 };
  const knames: Record<string, string> = {
    bocchi: '🎸 后藤一里 (发展卡/骑士流)',
    nijika: '🥁 伊地知虹夏 (均衡/升城流)',
    ryo: '🎸 山田凉 (港口/垄断金融流)',
    kita: '🎤 喜多郁代 (社交交易/铺路流)',
  };
  const t0 = Date.now();
  for (let g = 0; g < 120; g++) {
    const rng = mulberry32(900_000 + g * 733);
    const s = createGame('K' + g);
    s.config.enablePersonaStrategy = true;
    s.config.aiEngine = 'heuristic';
    s.config.aiSearchDepth = 2;
    s.config.aiRandomness = 0.08;
    for (let i = 0; i < 4; i++) addPlayer(s, { id: 'p' + i, name: 'P' + i, isBot: true });
    startGame(s, rng);
    const tradeTried = new Map<string, number>();
    let steps = 0;
    while (s.phase !== 'ended' && steps++ < 6000) {
      const actors = s.tradeOffer
        ? Object.entries(s.tradeOffer.responses)
            .filter(([, v]) => v === 'pending')
            .map(([k]) => k)
        : pendingActors(s);
      const pid = actors[0];
      if (!pid) break;
      const canProposeTrade = s.stage === 'main' && !s.tradeOffer && tradeTried.get(pid) !== s.turn;
      const act = botAction(s, pid, rng, { canProposeTrade });
      if (!act) break;
      if (act.type === 'offerTrade') tradeTried.set(pid, s.turn);
      const res = applyAction(s, pid, act, rng);
      if (!res.ok) {
        if (s.stage === 'main') applyAction(s, pid, { type: 'endTurn' }, rng);
        else if (s.tradeOffer?.responses[pid] === 'pending')
          applyAction(s, pid, { type: 'respondTrade', accept: false }, rng);
        else break;
      }
      s.log = [];
    }
    for (const p of s.players) {
      const cid = getCharacterByColor(p.color).id;
      kvps[cid] += p.totalVP;
      if (s.winner === p.id) kwins[cid]++;
    }
  }
  for (const cid of Object.keys(kwins).sort((a, b) => kwins[b] - kwins[a])) {
    console.log(
      `  ${knames[cid].padEnd(28)} | 胜率: ${((kwins[cid] / 120) * 100).toFixed(1).padStart(5)}% (${String(kwins[cid]).padStart(2)}/120) | 场均VP: ${(kvps[cid] / 120).toFixed(2)}`,
    );
  }
  console.log(`  ⏱️ 耗时: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

async function main() {
  if (!process.argv.includes('--extra-only')) {
    runTournament(
      '实验一：三方同台竞技（3人局 × 120局，深度=2）',
      [
        { id: 'hybrid50', label: '🧬 RL+搜索混合 (50%)', engine: 'hybrid', rlWeight: 0.5 },
        { id: 'pure_rl', label: '🤖 纯强化学习 (ResMLP)', engine: 'rl', rlWeight: 1.0 },
        { id: 'pure_heur', label: '📐 纯启发式 (Catanatron)', engine: 'heuristic', rlWeight: 0.0 },
      ],
      120,
      100_000,
      2,
    );
    runTournament(
      '实验二(A)：1v1 单挑 — RL+搜索混合(50%) vs 纯启发式',
      [
        { id: 'hybrid50', label: '🧬 RL+搜索混合 (50%)', engine: 'hybrid', rlWeight: 0.5 },
        { id: 'pure_heur', label: '📐 纯启发式 (Catanatron)', engine: 'heuristic', rlWeight: 0.0 },
      ],
      80,
      200_000,
      2,
    );
    runTournament(
      '实验二(B)：1v1 单挑 — RL+搜索混合(50%) vs 纯强化学习',
      [
        { id: 'hybrid50', label: '🧬 RL+搜索混合 (50%)', engine: 'hybrid', rlWeight: 0.5 },
        { id: 'pure_rl', label: '🤖 纯强化学习 (ResMLP)', engine: 'rl', rlWeight: 1.0 },
      ],
      80,
      300_000,
      2,
    );
    runTournament(
      '实验二(C)：1v1 单挑 — 纯强化学习 vs 纯启发式',
      [
        { id: 'pure_rl', label: '🤖 纯强化学习 (ResMLP)', engine: 'rl', rlWeight: 1.0 },
        { id: 'pure_heur', label: '📐 纯启发式 (Catanatron)', engine: 'heuristic', rlWeight: 0.0 },
      ],
      80,
      400_000,
      2,
    );
    runTournament(
      '实验三：四人标准局 RL融合权重梯度测试（4人局 × 120局）',
      [
        { id: 'w0', label: '📐 纯启发式 (RL 0%)', engine: 'heuristic', rlWeight: 0.0 },
        { id: 'w25', label: '🧬 轻度混合 (RL 25%)', engine: 'hybrid', rlWeight: 0.25 },
        { id: 'w50', label: '🧬 均衡混合 (RL 50%)', engine: 'hybrid', rlWeight: 0.5 },
        { id: 'w100', label: '🤖 纯强化学习 (RL 100%)', engine: 'rl', rlWeight: 1.0 },
      ],
      120,
      500_000,
      2,
    );
  }
  runExtra();
}

main();
