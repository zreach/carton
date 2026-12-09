// ============================================================
// Two-Stage AlphaGo-Style Catan Reinforcement Learning Trainer:
//   Stage 1: Expert Trajectory Value & Pairwise Action-Ranking Pretraining
//   Stage 2: Self-Play TD(λ) Policy Iteration (own-turn horizon, γ=0.996)
// Trains ResMLP(48 -> 96 -> 48+skip -> 1 tanh) and writes `weights.ts`.
// Usage: `npm run train:rl`
// ============================================================
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addPlayer,
  applyAction,
  createGame,
  currentP,
  pendingActors,
  sanitizeFor,
  startGame,
  type DevCardType,
  type GameState,
} from '@catan/shared';
import { botAction, evaluateState } from '../bot.js';
import { evaluateStateRL, generateRLCandidates, rlSelectAction } from './agent.js';
import { extractRLFeatures, RL_FEATURE_DIM } from './features.js';
import { AdamOptimizer, RLValueNetwork } from './network.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

function verifyBackprop() {
  const rng = mulberry32(42);
  const net = new RLValueNetwork(rng);
  const x = new Float32Array(RL_FEATURE_DIM);
  for (let i = 0; i < RL_FEATURE_DIM; i++) x[i] = (rng() - 0.5) * 1.6;
  const target = 0.65;

  const grads = {
    gw1: new Float32Array(net.w1.length),
    gb1: new Float32Array(net.b1.length),
    gw2: new Float32Array(net.w2.length),
    gb2: new Float32Array(net.b2.length),
    gw3: new Float32Array(net.w3.length),
    gb3: { v: 0 },
  };
  net.accumulateGrad(x, target, grads);

  const eps = 1e-3;
  const checkParam = (arr: Float32Array, gArr: Float32Array, idx: number, label: string) => {
    const orig = arr[idx];
    arr[idx] = orig + eps;
    const vPlus = net.predict(x);
    const lPlus = 0.5 * (vPlus - target) * (vPlus - target);
    arr[idx] = orig - eps;
    const vMinus = net.predict(x);
    const lMinus = 0.5 * (vMinus - target) * (vMinus - target);
    arr[idx] = orig;
    const numG = (lPlus - lMinus) / (2 * eps);
    const diff = Math.abs(numG - gArr[idx]);
    if (diff > 2e-3) throw new Error(`Gradient check failed on ${label}[${idx}]: ${gArr[idx]} vs ${numG}`);
  };
  checkParam(net.w1, grads.gw1, 0, 'w1');
  checkParam(net.w2, grads.gw2, 19, 'w2');
  checkParam(net.w3, grads.gw3, 7, 'w3');
  console.log('✅ Analytical backprop verified against finite-difference gradients');
}

interface Sample {
  x: Float32Array;
  target: number;
}

interface PairSample {
  xBetter: Float32Array;
  xWorse: Float32Array;
  margin: number;
}

function makeCleanView(s: GameState, pid: string): GameState {
  const clean = sanitizeFor(s, pid);
  clean.devDeck = Array<DevCardType>(s.devDeckCount).fill('knight');
  clean.log = [];
  return clean;
}

// ------------------------------------------------------------
// Stage 1: Collect Expert Value + Action-Preference Pairs
// ------------------------------------------------------------
function collectExpertGame(
  ep: number,
  rng: () => number,
): { outcomes: Sample[]; pairs: PairSample[] } {
  const s = createGame('EXP' + ep);
  const n = ep % 3 === 0 ? 4 : ep % 2 === 0 ? 3 : 2;
  s.config.enablePersonaStrategy = false;
  s.config.enablePersonaChat = false;
  s.config.aiSearchDepth = 1;
  s.config.aiRandomness = 0.12;
  for (let i = 0; i < n; i++) addPlayer(s, { id: 'p' + i, name: 'P' + i, isBot: true });
  startGame(s, rng);

  const traj = new Map<string, Float32Array[]>();
  for (const p of s.players) traj.set(p.id, []);
  const pairs: PairSample[] = [];

  let steps = 0;
  const lastTurnSnap = new Map<string, number>();

  while (s.phase !== 'ended' && steps++ < 4000) {
    const actors = s.tradeOffer
      ? Object.entries(s.tradeOffer.responses).filter(([, v]) => v === 'pending').map(([k]) => k)
      : pendingActors(s);
    const pid = actors[0];
    if (!pid) break;

    // Sample pairwise action-ranking preference on setup & main decisions!
    if (
      (s.stage === 'setupSettlement' || s.stage === 'setupRoad' || (s.stage === 'main' && rng() < 0.28)) &&
      currentP(s).id === pid
    ) {
      const clean = makeCleanView(s, pid);
      const cands = generateRLCandidates(clean, pid).filter((a) => a.type !== 'endTurn' && a.type !== 'rollDice');
      if (cands.length >= 2) {
        const expertAct = botAction(clean, pid, rng, { canProposeTrade: false });
        const altAct = cands[Math.floor(rng() * cands.length)];
        if (expertAct && expertAct.type !== 'endTurn' && JSON.stringify(expertAct) !== JSON.stringify(altAct)) {
          const s1 = structuredClone(clean);
          const s2 = structuredClone(clean);
          if (applyAction(s1, pid, expertAct, rng).ok && applyAction(s2, pid, altAct, rng).ok) {
            const e1 = evaluateState(s1, pid);
            const e2 = evaluateState(s2, pid);
            if (e1 > e2 + 2.5) {
              const margin = Math.min(0.18, 0.04 + (e1 - e2) / 180);
              pairs.push({
                xBetter: extractRLFeatures(s1, pid, new Float32Array(RL_FEATURE_DIM)),
                xWorse: extractRLFeatures(s2, pid, new Float32Array(RL_FEATURE_DIM)),
                margin,
              });
            }
          }
        }
      }
    }

    const act = botAction(s, pid, rng, { canProposeTrade: false });
    if (!act) break;
    const res = applyAction(s, pid, act, rng);
    if (!res.ok) {
      if (s.stage === 'main') applyAction(s, pid, { type: 'endTurn' }, rng);
      else break;
    }
    s.log = [];

    // Record ONLY on `pid`'s own turn (~25 steps per game -> zero horizon vanishing!)
    if (s.phase === 'setup' || (s.stage === 'main' && lastTurnSnap.get(pid) !== s.turn)) {
      if (s.stage === 'main') lastTurnSnap.set(pid, s.turn);
      const view = sanitizeFor(s, pid);
      traj.get(pid)!.push(extractRLFeatures(view, pid, new Float32Array(RL_FEATURE_DIM)));
    }
  }

  const outcomes: Sample[] = [];
  if (s.winner) {
    const vpTarget = s.config.vpToWin;
    for (const pl of s.players) {
      const states = traj.get(pl.id)!;
      const win = pl.id === s.winner;
      const terminal = win ? 0.92 : -0.45 - 0.5 * Math.min(1, (vpTarget - pl.totalVP) / vpTarget);
      let g = terminal;
      for (let t = states.length - 1; t >= 0; t--) {
        outcomes.push({ x: states[t], target: g });
        g *= 0.994; // light own-turn discount: 0.994^25 = 0.86 signal all the way to setup!
      }
    }
  }
  return { outcomes, pairs };
}

// ------------------------------------------------------------
// Stage 2: Self-Play TD(λ) Policy Iteration Episode
// ------------------------------------------------------------
function runSelfPlayRLEpisode(
  ep: number,
  net: RLValueNetwork,
  targetNet: RLValueNetwork,
  epsilon: number,
  temp: number,
  rng: () => number,
): Sample[] {
  const s = createGame('SP' + ep);
  const n = ep % 3 === 0 ? 4 : ep % 2 === 0 ? 3 : 2;
  s.config.enablePersonaStrategy = false;
  s.config.enablePersonaChat = false;
  s.config.aiSearchDepth = 1;
  s.config.aiRandomness = 0.1;

  const isHeurSeat = (i: number) => ep % 3 === 0 && i === n - 1;
  for (let i = 0; i < n; i++) addPlayer(s, { id: 'p' + i, name: 'P' + i, isBot: true });
  startGame(s, rng);

  const traj = new Map<string, Float32Array[]>();
  for (const p of s.players) traj.set(p.id, []);
  const lastTurnSnap = new Map<string, number>();

  let steps = 0;
  while (s.phase !== 'ended' && steps++ < 4000) {
    const actors = s.tradeOffer
      ? Object.entries(s.tradeOffer.responses).filter(([, v]) => v === 'pending').map(([k]) => k)
      : pendingActors(s);
    const pid = actors[0];
    if (!pid) break;
    const pIdx = s.players.findIndex((p) => p.id === pid);

    const act = isHeurSeat(pIdx)
      ? botAction(s, pid, rng, { canProposeTrade: false })
      : rlSelectAction(s, pid, { net, epsilon, temperature: temp, rng });
    if (!act) break;
    const res = applyAction(s, pid, act, rng);
    if (!res.ok) {
      if (s.stage === 'main') applyAction(s, pid, { type: 'endTurn' }, rng);
      else break;
    }
    s.log = [];

    if (s.phase === 'setup' || (s.stage === 'main' && lastTurnSnap.get(pid) !== s.turn)) {
      if (s.stage === 'main') lastTurnSnap.set(pid, s.turn);
      const view = sanitizeFor(s, pid);
      traj.get(pid)!.push(extractRLFeatures(view, pid, new Float32Array(RL_FEATURE_DIM)));
    }
  }

  if (!s.winner) return [];
  const gamma = 0.995;
  const lambda = 0.84;
  const vpTarget = s.config.vpToWin;
  const samples: Sample[] = [];

  for (const pl of s.players) {
    const states = traj.get(pl.id)!;
    if (!states.length) continue;
    const terminal =
      pl.id === s.winner
        ? 0.95
        : -0.45 - 0.5 * Math.min(1, Math.max(0, vpTarget - pl.totalVP) / vpTarget);

    let gNext = terminal;
    for (let t = states.length - 1; t >= 0; t--) {
      const target =
        t === states.length - 1
          ? terminal
          : gamma * ((1 - lambda) * targetNet.predict(states[t + 1]) + lambda * gNext);
      gNext = target;
      samples.push({ x: states[t], target: Math.max(-1, Math.min(1, target)) });
    }
  }
  return samples;
}

// ------------------------------------------------------------
// Benchmarks
// ------------------------------------------------------------
function evalMatches(
  net: RLValueNetwork,
  games: number,
  mode: 'vsRandom' | 'pureVsHeur' | 'hybridVsHeur',
  rng: () => number,
): number {
  let wins = 0;
  let done = 0;
  for (let g = 0; g < games; g++) {
    const s = createGame('EV' + mode + g);
    s.config.enablePersonaStrategy = false;
    s.config.aiSearchDepth = 1;
    s.config.aiRandomness = 0.08;
    addPlayer(s, { id: 'agent', name: 'Agent', isBot: true });
    addPlayer(s, { id: 'opp', name: 'Opponent', isBot: true });
    startGame(s, rng);
    let steps = 0;
    while (s.phase !== 'ended' && steps++ < 4000) {
      const pid = pendingActors(s)[0];
      if (!pid) break;
      let act;
      if (pid === 'opp') {
        if (mode === 'vsRandom') {
          const cands = generateRLCandidates(makeCleanView(s, pid), pid);
          act = cands[Math.floor(rng() * cands.length)];
        } else {
          act = botAction(s, pid, rng, { canProposeTrade: false });
        }
      } else if (mode !== 'hybridVsHeur') {
        act = rlSelectAction(s, pid, { net, epsilon: 0, temperature: 0, rng });
      } else {
        // Hybrid AlphaZero-style evaluation over candidates: normalized heuristic + RL value
        const clean = makeCleanView(s, pid);
        const cands = generateRLCandidates(clean, pid);
        if (cands.length <= 1) {
          act = cands[0];
        } else {
          let bestA = cands[0];
          let bestSc = -1e9;
          const baseHeur = evaluateState(clean, pid);
          const baseRL = evaluateStateRL(clean, pid, net);
          for (const c of cands) {
            let sc: number;
            if (c.type === 'endTurn' || c.type === 'rollDice') {
              sc = baseHeur / 150 + baseRL * 1.15 - (c.type === 'endTurn' ? 0.005 : 0);
            } else {
              const sim = structuredClone(clean);
              if (!applyAction(sim, pid, c, rng).ok) continue;
              sc = evaluateState(sim, pid) / 150 + evaluateStateRL(sim, pid, net) * 1.15;
            }
            if (sc > bestSc) {
              bestSc = sc;
              bestA = c;
            }
          }
          act = bestA;
        }
      }
      if (!act) break;
      const r = applyAction(s, pid, act, rng);
      if (!r.ok && s.stage === 'main') applyAction(s, pid, { type: 'endTurn' }, rng);
      s.log = [];
    }
    if (s.winner) {
      done++;
      if (s.winner === 'agent') wins++;
    }
  }
  return done > 0 ? wins / done : 0;
}

async function main() {
  const SL_GAMES = 160;
  const RL_GAMES = 200;
  const BATCH = 128;

  console.log(`🧠 Two-Stage Catan RL Training: ${SL_GAMES} SL+Ranking games -> ${RL_GAMES} Self-Play TD(λ) games`);
  verifyBackprop();

  const rng = mulberry32(20261209);
  const net = new RLValueNetwork(rng);
  const opt = new AdamOptimizer();

  const outcomeBuf: Sample[] = [];
  const pairBuf: PairSample[] = [];
  let gradSteps = 0;
  let rollingLoss = 0;
  const t0 = Date.now();

  // ---- Stage 1: Expert Outcome + Pairwise Ranking Pretraining ----
  for (let ep = 1; ep <= SL_GAMES; ep++) {
    const { outcomes, pairs } = collectExpertGame(ep, rng);
    outcomeBuf.push(...outcomes);
    pairBuf.push(...pairs);

    if (outcomeBuf.length >= BATCH) {
      let lossSum = 0;
      for (let u = 0; u < 6; u++) {
        const batch: Sample[] = [];
        for (let b = 0; b < 72; b++) {
          batch.push(outcomeBuf[Math.floor(rng() * outcomeBuf.length)]);
        }
        // Add pairwise preference ranking pairs via exact hinge virtual targets!
        if (pairBuf.length > 0) {
          for (let p = 0; p < 28; p++) {
            const pr = pairBuf[Math.floor(rng() * pairBuf.length)];
            const vB = net.predict(pr.xBetter);
            const vW = net.predict(pr.xWorse);
            const diff = vB - vW;
            if (diff < pr.margin) {
              const push = (pr.margin - diff) * 0.65;
              batch.push({ x: pr.xBetter, target: Math.min(0.98, vB + push) });
              batch.push({ x: pr.xWorse, target: Math.max(-0.98, vW - push) });
            }
          }
        }
        lossSum += opt.updateBatch(net, batch, 0.0022, 1e-4);
        gradSteps++;
      }
      rollingLoss = rollingLoss === 0 ? lossSum / 6 : rollingLoss * 0.9 + (lossSum / 6) * 0.1;
    }

    if (ep % 80 === 0) {
      console.log(
        `  [Stage1 SL ${ep}/${SL_GAMES} | ${((Date.now() - t0) / 1000).toFixed(1)}s] states=${outcomeBuf.length} rankPairs=${pairBuf.length} loss=${rollingLoss.toFixed(4)}`,
      );
    }
  }

  // ---- Stage 2: Self-Play TD(λ) RL Fine-Tuning ----
  let targetNet = net.clone();
  const rlBuf: Sample[] = outcomeBuf.slice(-18_000);
  let rlPtr = 0;

  for (let ep = 1; ep <= RL_GAMES; ep++) {
    const prog = (ep - 1) / RL_GAMES;
    const eps = Math.max(0.03, 0.16 * (1 - prog * 0.85));
    const temp = Math.max(0.008, 0.06 * (1 - prog * 0.85));
    const lr = 0.0011 * Math.pow(0.3, prog);

    const samples = runSelfPlayRLEpisode(ep, net, targetNet, eps, temp, rng);
    for (const sm of samples) {
      if (rlBuf.length < 36_000) rlBuf.push(sm);
      else rlBuf[rlPtr++ % 36_000] = sm;
    }

    let lossSum = 0;
    for (let u = 0; u < 6; u++) {
      const batch: Sample[] = [];
      for (let b = 0; b < 96; b++) batch.push(rlBuf[Math.floor(rng() * rlBuf.length)]);
      if (pairBuf.length > 0) {
        for (let p = 0; p < 16; p++) {
          const pr = pairBuf[Math.floor(rng() * pairBuf.length)];
          const vB = net.predict(pr.xBetter);
          const vW = net.predict(pr.xWorse);
          if (vB - vW < pr.margin) {
            const push = (pr.margin - (vB - vW)) * 0.5;
            batch.push({ x: pr.xBetter, target: Math.min(0.98, vB + push) });
            batch.push({ x: pr.xWorse, target: Math.max(-0.98, vW - push) });
          }
        }
      }
      lossSum += opt.updateBatch(net, batch, lr, 1e-4);
      gradSteps++;
    }
    rollingLoss = rollingLoss * 0.9 + (lossSum / 6) * 0.1;
    if (ep % 25 === 0) targetNet = net.clone();
    if (ep % 50 === 0 || ep === RL_GAMES) {
      console.log(
        `  [Stage2 RL ${ep}/${RL_GAMES} | ${((Date.now() - t0) / 1000).toFixed(1)}s] buffer=${rlBuf.length} gradSteps=${gradSteps} loss=${rollingLoss.toFixed(4)}`,
      );
    }
  }

  console.log('🏁 Training complete! Running head-to-head benchmark matches (50 games each)...');
  const evalRng = mulberry32(88888);
  const wrRandom = evalMatches(net, 50, 'vsRandom', evalRng);
  const wrHeur = evalMatches(net, 50, 'pureVsHeur', evalRng);
  const wrHybrid = evalMatches(net, 50, 'hybridVsHeur', evalRng);

  console.log(`  📊 Pure RL Neural Network vs Exploratory Baseline: ${(wrRandom * 100).toFixed(1)}% win rate`);
  console.log(`  📊 Pure RL Neural Network vs Catanatron Heuristic: ${(wrHeur * 100).toFixed(1)}% win rate`);
  console.log(`  📊 Hybrid (RL + Search)  vs Catanatron Heuristic: ${(wrHybrid * 100).toFixed(1)}% win rate`);

  net.meta = {
    architecture: net.meta.architecture,
    episodes: SL_GAMES + RL_GAMES,
    transitions: outcomeBuf.length + rlBuf.length,
    gradSteps,
    finalLoss: Math.round(rollingLoss * 10000) / 10000,
    winRateVsRandom: Math.round(wrRandom * 1000) / 10,
    winRateVsHeuristic: Math.round(wrHeur * 1000) / 10,
    hybridWinRateVsHeuristic: Math.round(wrHybrid * 1000) / 10,
    trainedAt: new Date().toISOString(),
  };

  const outPath = path.join(__dirname, 'weights.ts');
  const content = `// Auto-generated by \`npm run train:rl\` — Two-Stage Trained Residual MLP Value Network
import type { SerializedRLWeights } from './network.js';

export const TRAINED_RL_WEIGHTS: SerializedRLWeights = ${JSON.stringify(net.toJSON())};
`;
  writeFileSync(outPath, content, 'utf8');
  console.log(`💾 Saved trained RL weights (${(Buffer.byteLength(content) / 1024).toFixed(1)} KB) -> ${outPath}`);
}

main();
