// ============================================================
// Pure-TypeScript Residual MLP Value Network (48 -> 96 -> 48+skip -> 1 tanh)
// + Exact Backpropagation & AdamW Optimizer (zero native C++ bloat)
// ============================================================
import { RL_FEATURE_DIM } from './features.js';

export const H1 = 96;
export const H2 = RL_FEATURE_DIM; // 48, allowing a clean ResNet-style skip connection (+ x)

export interface RLModelMetadata {
  architecture: string;
  episodes: number;
  transitions: number;
  gradSteps: number;
  finalLoss: number;
  winRateVsRandom: number;
  winRateVsHeuristic: number;
  hybridWinRateVsHeuristic: number;
  trainedAt: string;
}

export interface SerializedRLWeights {
  meta: RLModelMetadata;
  w1: number[];
  b1: number[];
  w2: number[];
  b2: number[];
  w3: number[];
  b3: number;
}

function randn(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export class RLValueNetwork {
  w1 = new Float32Array(H1 * RL_FEATURE_DIM);
  b1 = new Float32Array(H1);
  w2 = new Float32Array(H2 * H1);
  b2 = new Float32Array(H2);
  w3 = new Float32Array(H2);
  b3 = 0;

  meta: RLModelMetadata = {
    architecture: `ResMLP(${RL_FEATURE_DIM}->${H1}->${H2}+skip->1 tanh)`,
    episodes: 0,
    transitions: 0,
    gradSteps: 0,
    finalLoss: 0,
    winRateVsRandom: 0,
    winRateVsHeuristic: 0,
    hybridWinRateVsHeuristic: 0,
    trainedAt: '',
  };

  // Scratch buffers for zero-allocation fast inference (<0.02 ms)
  private z1 = new Float32Array(H1);
  private h1 = new Float32Array(H1);
  private z2 = new Float32Array(H2);
  private h2 = new Float32Array(H2);

  constructor(seedRng: () => number = Math.random) {
    this.initWeights(seedRng);
  }

  initWeights(rng: () => number) {
    const s1 = Math.sqrt(2 / RL_FEATURE_DIM) * 0.7;
    for (let i = 0; i < this.w1.length; i++) this.w1[i] = randn(rng) * s1;
    this.b1.fill(0);

    const s2 = Math.sqrt(2 / H1) * 0.5;
    for (let i = 0; i < this.w2.length; i++) this.w2[i] = randn(rng) * s2;
    this.b2.fill(0);

    const s3 = Math.sqrt(1 / H2) * 0.4;
    for (let i = 0; i < this.w3.length; i++) this.w3[i] = randn(rng) * s3;
    this.b3 = 0;
  }

  /** Fast forward pass returning V(s) in (-1, 1). */
  predict(x: Float32Array): number {
    const { w1, b1, w2, b2, w3, z1, h1, z2, h2 } = this;
    const D = RL_FEATURE_DIM;

    for (let i = 0; i < H1; i++) {
      let sum = b1[i];
      const off = i * D;
      for (let j = 0; j < D; j++) sum += w1[off + j] * x[j];
      z1[i] = sum;
      h1[i] = sum > 0 ? sum : 0.1 * sum;
    }

    let out = this.b3;
    for (let i = 0; i < H2; i++) {
      let sum = b2[i];
      const off = i * H1;
      for (let j = 0; j < H1; j++) sum += w2[off + j] * h1[j];
      z2[i] = sum;
      const act = (sum > 0 ? sum : 0.1 * sum) + x[i]; // Residual skip connection
      h2[i] = act;
      out += w3[i] * act;
    }

    return Math.tanh(out);
  }

  /** Accumulates exact gradients for a single (x, target) pair; returns 0.5 * (v - target)^2. */
  accumulateGrad(
    x: Float32Array,
    target: number,
    grads: {
      gw1: Float32Array;
      gb1: Float32Array;
      gw2: Float32Array;
      gb2: Float32Array;
      gw3: Float32Array;
      gb3: { v: number };
    },
  ): number {
    const v = this.predict(x);
    const err = v - target;
    const loss = 0.5 * err * err;

    const { w2, w3, z1, h1, z2, h2 } = this;
    const D = RL_FEATURE_DIM;

    // Output head gradient
    const d3 = err * (1 - v * v);
    grads.gb3.v += d3;
    for (let i = 0; i < H2; i++) {
      grads.gw3[i] += d3 * h2[i];
    }

    // Layer 2 gradient (through residual + LeakyReLU)
    const d2 = new Float32Array(H2);
    for (let i = 0; i < H2; i++) {
      const dh2 = d3 * w3[i];
      const slope = z2[i] > 0 ? 1.0 : 0.1;
      const dz2 = dh2 * slope;
      d2[i] = dz2;
      grads.gb2[i] += dz2;
      const off = i * H1;
      for (let j = 0; j < H1; j++) {
        grads.gw2[off + j] += dz2 * h1[j];
      }
    }

    // Layer 1 gradient
    for (let j = 0; j < H1; j++) {
      let dh1 = 0;
      for (let i = 0; i < H2; i++) {
        dh1 += w2[i * H1 + j] * d2[i];
      }
      const slope = z1[j] > 0 ? 1.0 : 0.1;
      const dz1 = dh1 * slope;
      grads.gb1[j] += dz1;
      const off = j * D;
      for (let k = 0; k < D; k++) {
        grads.gw1[off + k] += dz1 * x[k];
      }
    }

    return loss;
  }

  clone(): RLValueNetwork {
    const c = new RLValueNetwork();
    c.w1.set(this.w1);
    c.b1.set(this.b1);
    c.w2.set(this.w2);
    c.b2.set(this.b2);
    c.w3.set(this.w3);
    c.b3 = this.b3;
    c.meta = { ...this.meta };
    return c;
  }

  toJSON(): SerializedRLWeights {
    const round = (arr: Float32Array) => Array.from(arr, (v) => Math.round(v * 1e5) / 1e5);
    return {
      meta: this.meta,
      w1: round(this.w1),
      b1: round(this.b1),
      w2: round(this.w2),
      b2: round(this.b2),
      w3: round(this.w3),
      b3: Math.round(this.b3 * 1e5) / 1e5,
    };
  }

  loadJSON(data: SerializedRLWeights) {
    if (data.w1.length !== this.w1.length || data.w2.length !== this.w2.length || data.w3.length !== this.w3.length) {
      throw new Error('Incompatible RL weight dimensions');
    }
    this.w1.set(data.w1);
    this.b1.set(data.b1);
    this.w2.set(data.w2);
    this.b2.set(data.b2);
    this.w3.set(data.w3);
    this.b3 = data.b3;
    this.meta = { ...data.meta };
  }
}

export class AdamOptimizer {
  private step = 0;
  private mw1 = new Float32Array(H1 * RL_FEATURE_DIM);
  private vw1 = new Float32Array(H1 * RL_FEATURE_DIM);
  private mb1 = new Float32Array(H1);
  private vb1 = new Float32Array(H1);
  private mw2 = new Float32Array(H2 * H1);
  private vw2 = new Float32Array(H2 * H1);
  private mb2 = new Float32Array(H2);
  private vb2 = new Float32Array(H2);
  private mw3 = new Float32Array(H2);
  private vw3 = new Float32Array(H2);
  private mb3 = 0;
  private vb3 = 0;

  updateBatch(
    net: RLValueNetwork,
    batch: { x: Float32Array; target: number }[],
    lr = 1e-3,
    weightDecay = 1e-4,
  ): number {
    if (!batch.length) return 0;
    const grads = {
      gw1: new Float32Array(net.w1.length),
      gb1: new Float32Array(net.b1.length),
      gw2: new Float32Array(net.w2.length),
      gb2: new Float32Array(net.b2.length),
      gw3: new Float32Array(net.w3.length),
      gb3: { v: 0 },
    };

    let totalLoss = 0;
    for (const sample of batch) {
      totalLoss += net.accumulateGrad(sample.x, sample.target, grads);
    }

    const invN = 1 / batch.length;
    this.step++;
    const beta1 = 0.9;
    const beta2 = 0.999;
    const eps = 1e-8;
    const bc1 = 1 - Math.pow(beta1, this.step);
    const bc2 = 1 - Math.pow(beta2, this.step);

    const applyArr = (param: Float32Array, g: Float32Array, m: Float32Array, v: Float32Array, wd: number) => {
      for (let i = 0; i < param.length; i++) {
        const gi = g[i] * invN + wd * param[i];
        m[i] = beta1 * m[i] + (1 - beta1) * gi;
        v[i] = beta2 * v[i] + (1 - beta2) * gi * gi;
        const mHat = m[i] / bc1;
        const vHat = v[i] / bc2;
        param[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
      }
    };

    applyArr(net.w1, grads.gw1, this.mw1, this.vw1, weightDecay);
    applyArr(net.b1, grads.gb1, this.mb1, this.vb1, 0);
    applyArr(net.w2, grads.gw2, this.mw2, this.vw2, weightDecay);
    applyArr(net.b2, grads.gb2, this.mb2, this.vb2, 0);
    applyArr(net.w3, grads.gw3, this.mw3, this.vw3, weightDecay);

    const gb3 = grads.gb3.v * invN;
    this.mb3 = beta1 * this.mb3 + (1 - beta1) * gb3;
    this.vb3 = beta2 * this.vb3 + (1 - beta2) * gb3 * gb3;
    net.b3 -= (lr * (this.mb3 / bc1)) / (Math.sqrt(this.vb3 / bc2) + eps);

    return totalLoss * invN;
  }
}
