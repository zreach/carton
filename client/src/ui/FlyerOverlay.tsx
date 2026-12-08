// Flying resource icons (from 3D winning hexes -> receiving player's HUD card) + toast notifications
import { useEffect, useState } from 'react';
import { RESOURCE_EMOJI, RESOURCE_LABEL } from '@catan/shared';
import { useStore, type Flyer } from '../store';

function FlyingToken({ flyer, onDone }: { flyer: Flyer; onDone: (id: number) => void }) {
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const startTimer = setTimeout(() => {
      const el = document.querySelector(`[data-player-hud="${flyer.playerId}"]`);
      if (el) {
        const r = el.getBoundingClientRect();
        setTarget({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      } else {
        setTarget({ x: 120, y: 60 });
      }
    }, Math.max(16, flyer.delay));

    const endTimer = setTimeout(() => {
      onDone(flyer.id);
    }, flyer.delay + 900);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(endTimer);
    };
  }, [flyer, onDone]);

  const active = target !== null;
  const x = active ? target.x : flyer.x;
  const y = active ? target.y : flyer.y;

  return (
    <div
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        transform: `translate3d(${x - 22}px, ${y - 22}px, 0) scale(${active ? 0.72 : 1.15})`,
        opacity: flyer.delay > 0 && !active ? 0 : active ? 0.92 : 1,
        transition: active
          ? 'transform 0.82s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.82s ease-out'
          : 'opacity 0.12s ease-out',
        pointerEvents: 'none',
        zIndex: 60,
      }}
    >
      <div className="flex items-center gap-1 rounded-full border border-amber-300/80 bg-slate-900/90 px-2.5 py-1 text-sm font-bold text-amber-200 shadow-lg shadow-amber-500/30">
        <span className="text-base">{RESOURCE_EMOJI[flyer.resource]}</span>
        <span className="text-xs">{RESOURCE_LABEL[flyer.resource]}</span>
      </div>
    </div>
  );
}

export function FlyerOverlay() {
  const flyers = useStore((s) => s.flyers);
  const removeFlyer = useStore((s) => s.removeFlyer);

  if (!flyers.length) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {flyers.map((f) => (
        <FlyingToken key={f.id} flyer={f} onDone={removeFlyer} />
      ))}
    </div>
  );
}

export function ToastOverlay() {
  const toasts = useStore((s) => s.toasts);
  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed top-20 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`float-up rounded-2xl border px-4 py-2 text-sm font-semibold shadow-xl backdrop-blur-md ${
            t.kind === 'error'
              ? 'border-rose-400/50 bg-rose-950/85 text-rose-100'
              : t.kind === 'success'
                ? 'border-emerald-400/50 bg-emerald-950/85 text-emerald-100'
                : 'border-amber-300/40 bg-slate-900/85 text-amber-100'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
