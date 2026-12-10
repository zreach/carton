// Sound effects manager for New Three Kingdoms (《新三国》) turn alert & victory anthem

const MUTE_STORAGE_KEY = 'catan3d.audioMuted';

let dengAudio: HTMLAudioElement | null = null;
let guanyuAudio: HTMLAudioElement | null = null;
let victoryActive = false;
let pendingPlay: 'deng' | 'guanyu' | null = null;
let pendingAt = 0;

function readInitialMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let isMuted = readInitialMuted();

function ensureDeng(): HTMLAudioElement {
  if (!dengAudio) {
    dengAudio = new Audio('/audio/deng.mp3');
    dengAudio.preload = 'auto';
    dengAudio.volume = 0.88;
  }
  return dengAudio;
}

function ensureGuanYu(): HTMLAudioElement {
  if (!guanyuAudio) {
    guanyuAudio = new Audio('/audio/guanyu.mp3');
    guanyuAudio.preload = 'auto';
    guanyuAudio.loop = true;
    guanyuAudio.volume = 0.85;
  }
  return guanyuAudio;
}

// Unlock & retry queued audio on first user gesture if browser blocked initial autoplay
if (typeof window !== 'undefined') {
  const onGesture = () => {
    ensureDeng();
    ensureGuanYu();
    if (isMuted || !pendingPlay) return;
    const job = pendingPlay;
    const age = Date.now() - pendingAt;
    pendingPlay = null;
    if (job === 'guanyu' && victoryActive) {
      ensureGuanYu().play().catch(() => {});
    } else if (job === 'deng' && age < 6000 && !victoryActive) {
      const a = ensureDeng();
      a.currentTime = 0;
      a.play().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
}

export function getAudioMuted(): boolean {
  return isMuted;
}

export function setAudioMuted(muted: boolean): void {
  isMuted = muted;
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  if (muted) {
    pendingPlay = null;
    if (dengAudio) {
      dengAudio.pause();
      dengAudio.currentTime = 0;
    }
    if (guanyuAudio) {
      guanyuAudio.pause();
    }
  } else if (victoryActive) {
    const g = ensureGuanYu();
    g.play().catch(() => {
      pendingPlay = 'guanyu';
      pendingAt = Date.now();
    });
  }
}

/**
 * Plays New Three Kingdoms "噔噔噔噔噔噔" when it becomes the local player's turn.
 */
export function playTurnDeng(): void {
  if (victoryActive || isMuted) return;
  const a = ensureDeng();
  try {
    a.pause();
    a.currentTime = 0;
  } catch {
    // ignore seek errors before metadata load
  }
  a.play().catch(() => {
    pendingPlay = 'deng';
    pendingAt = Date.now();
  });
}

/**
 * Plays《关羽之歌》for all players when someone wins the game.
 */
export function playVictoryGuanYu(): void {
  victoryActive = true;
  if (dengAudio) {
    dengAudio.pause();
    dengAudio.currentTime = 0;
  }
  if (isMuted) return;
  const g = ensureGuanYu();
  try {
    g.currentTime = 0;
  } catch {
    // ignore seek errors before metadata load
  }
  g.play().catch(() => {
    pendingPlay = 'guanyu';
    pendingAt = Date.now();
  });
}

/**
 * Stops《关羽之歌》when leaving the victory screen / returning to lobby.
 */
export function stopVictoryGuanYu(): void {
  victoryActive = false;
  if (pendingPlay === 'guanyu') pendingPlay = null;
  if (guanyuAudio) {
    guanyuAudio.pause();
    try {
      guanyuAudio.currentTime = 0;
    } catch {
      // ignore
    }
  }
}
