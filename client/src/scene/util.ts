import * as THREE from 'three';
import type { PortType, Resource, Terrain } from '@catan/shared';
import { RESOURCE_EMOJI, pips } from '@catan/shared';

export const TILE_TOP = 0.32;
export const TILE_RADIUS = 0.965;

export const TERRAIN_COLOR: Record<Terrain, string> = {
  forest: '#3f7d3c',
  hills: '#c96a3c',
  pasture: '#93d061',
  fields: '#e6c24f',
  mountains: '#8b8f98',
  desert: '#e9d39a',
};

export const TERRAIN_SIDE: Record<Terrain, string> = {
  forest: '#5a4630',
  hills: '#7d3d22',
  pasture: '#6b5236',
  fields: '#7a5a2c',
  mountains: '#5d5f66',
  desert: '#b99b5c',
};

// ---------- easing ----------
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInQuad = (t: number) => clamp01(t) * clamp01(t);
export function easeOutElastic(t: number) {
  t = clamp01(t);
  if (t === 0 || t === 1) return t;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}
export function easeOutBack(t: number) {
  t = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
export function easeOutBounce(t: number) {
  t = clamp01(t);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}

// ---------- seeded random ----------
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Scatter points inside a tile, avoiding the number token in the middle.
 * `back` biases positions to the far half (negative z) for tall props so they don't hide the token.
 */
export function scatter(
  seed: number,
  count: number,
  opts: { rMin?: number; rMax?: number; minDist?: number; back?: boolean } = {},
): { x: number; z: number; s: number; rot: number }[] {
  const rng = mulberry32(seed);
  const { rMin = 0.42, rMax = 0.78, minDist = 0.17, back = false } = opts;
  const pts: { x: number; z: number; s: number; rot: number }[] = [];
  let tries = 0;
  while (pts.length < count && tries < count * 60) {
    tries++;
    const r = rMin + (rMax - rMin) * Math.sqrt(rng());
    // back: angles in (π, 2π) => negative z (far side from the default camera)
    const a = back ? Math.PI * (1.08 + rng() * 0.84) : rng() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (pts.some((p) => Math.hypot(p.x - x, p.z - z) < minDist)) continue;
    pts.push({ x, z, s: 0.8 + rng() * 0.45, rot: rng() * Math.PI * 2 });
  }
  return pts;
}

// ---------- canvas textures (no external assets) ----------
const texCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function numberTokenTexture(n: number): THREE.CanvasTexture {
  const key = `num-${n}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(128, 110, 20, 128, 128, 128);
  grd.addColorStop(0, '#fffaf0');
  grd.addColorStop(1, '#ead9b5');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b08d57';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(128, 128, 118, 0, Math.PI * 2);
  g.stroke();
  const red = n === 6 || n === 8;
  g.fillStyle = red ? '#c0262d' : '#2b2118';
  g.font = `bold ${n >= 10 ? 104 : 120}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 128, 116);
  const dots = pips(n);
  for (let i = 0; i < dots; i++) {
    g.beginPath();
    g.arc(128 + (i - (dots - 1) / 2) * 20, 196, 7, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

export function portLabelTexture(type: PortType, ratio: number): THREE.CanvasTexture {
  const key = `port-${type}-${ratio}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,250,235,0.96)';
  g.strokeStyle = '#7c5a32';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(128, 128, 112, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (type === 'any') {
    g.fillStyle = '#3b2a17';
    g.font = 'bold 96px "Segoe UI", sans-serif';
    g.fillText('3:1', 128, 112);
    g.font = 'bold 40px "Microsoft YaHei", sans-serif';
    g.fillText('任意', 128, 186);
  } else {
    g.font = '84px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    g.fillText(RESOURCE_EMOJI[type as Resource], 128, 98);
    g.fillStyle = '#3b2a17';
    g.font = 'bold 64px "Segoe UI", sans-serif';
    g.fillText('2:1', 128, 186);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};

export function dieFaceTexture(v: number): THREE.CanvasTexture {
  const key = `die-${v}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf7ee';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#e2d6bd';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = v === 1 ? '#c0262d' : '#1f2937';
  for (const [x, y] of DIE_PIPS[v]) {
    g.beginPath();
    g.arc(x * 128, y * 128, v === 1 ? 17 : 12, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

export function glowSpriteTexture(): THREE.CanvasTexture {
  const key = 'glow';
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.7)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  texCache.set(key, t);
  return t;
}

export function recommendBadgeTexture(rank: 1 | 2 | 3, tag: string): THREE.CanvasTexture {
  const key = `hint-${rank}-${tag}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(320, 128);
  const g = c.getContext('2d')!;

  const accent = rank === 1 ? '#10b981' : rank === 2 ? '#38bdf8' : '#a78bfa';
  const border = rank === 1 ? '#6ee7b7' : rank === 2 ? '#7dd3fc' : '#c4b5fd';

  // Pill background
  g.fillStyle = 'rgba(15, 23, 42, 0.92)';
  g.strokeStyle = border;
  g.lineWidth = 7;
  g.beginPath();
  g.roundRect(10, 12, 300, 86, 43);
  g.fill();
  g.stroke();

  // Downward pointer triangle at bottom center
  g.fillStyle = border;
  g.beginPath();
  g.moveTo(146, 98);
  g.lineTo(174, 98);
  g.lineTo(160, 122);
  g.closePath();
  g.fill();

  // Rank circle
  g.fillStyle = accent;
  g.beginPath();
  g.arc(54, 55, 29, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#ffffff';
  g.font = 'bold 30px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`#${rank}`, 54, 56);

  // Label & reason tag
  g.fillStyle = '#ffffff';
  g.font = 'bold 28px "Microsoft YaHei", "Segoe UI", sans-serif';
  g.textAlign = 'left';
  g.fillText(rank === 1 ? '★ 首选推荐' : `备选推荐`, 96, 42);

  g.fillStyle = border;
  g.font = 'bold 24px "Microsoft YaHei", "Segoe UI", sans-serif';
  g.fillText(tag, 96, 74);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

/** Simple shared intro clock: set when the board mounts. */
export const introClock = { start: -1 };
export const INTRO_STAGGER = 0.11;
export const INTRO_RISE = 0.9;
