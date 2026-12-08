// 2D Chibi SVG Avatars inspired by Kessoku Band (Bocchi, Nijika, Ryo, Kita)
// Scales up and bobs with a glowing aura when `active` (player's turn / action)!
import { getCharacterByColor, type CharacterId } from '@catan/shared';

function PortraitSVG({ id }: { id: CharacterId }) {
  switch (id) {
    // 1. 后藤一里 (Bocchi): Pink long hair + blue/yellow cube hairclips + pink tracksuit + shy watery cyan eyes
    case 'bocchi':
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <radialGradient id="bg-bocchi" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="100%" stopColor="#be185d" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="48" fill="url(#bg-bocchi)" />
          {/* Back long hair */}
          <path d="M18 44 C15 68, 18 88, 26 96 L74 96 C82 88, 85 68, 82 44 Z" fill="#f472b6" />
          {/* Pink tracksuit shoulders & high collar */}
          <path d="M24 96 C26 78, 36 73, 50 73 C64 73, 74 78, 76 96 Z" fill="#db2777" />
          <rect x="42" y="69" width="16" height="10" rx="3" fill="#be185d" />
          <line x1="50" y1="70" x2="50" y2="96" stroke="#fdf2f8" strokeWidth="2.4" />
          {/* Chibi face */}
          <ellipse cx="50" cy="51" rx="25" ry="23" fill="#ffe6d5" />
          {/* Blush lines */}
          <ellipse cx="34" cy="57" rx="5.5" ry="3" fill="#fb7185" opacity="0.55" />
          <ellipse cx="66" cy="57" rx="5.5" ry="3" fill="#fb7185" opacity="0.55" />
          {/* Big watery cyan eyes */}
          <ellipse cx="39" cy="51" rx="5.2" ry="6" fill="#0891b2" />
          <ellipse cx="39" cy="52.5" rx="3.8" ry="4" fill="#22d3ee" />
          <circle cx="37.2" cy="48.8" r="2" fill="#ffffff" />
          <circle cx="40.8" cy="53.8" r="1" fill="#ffffff" />

          <ellipse cx="61" cy="51" rx="5.2" ry="6" fill="#0891b2" />
          <ellipse cx="61" cy="52.5" rx="3.8" ry="4" fill="#22d3ee" />
          <circle cx="59.2" cy="48.8" r="2" fill="#ffffff" />
          <circle cx="62.8" cy="53.8" r="1" fill="#ffffff" />
          {/* Shy arched eyebrows & tiny wavy mouth */}
          <path d="M34 42 Q39 39 44 43" fill="none" stroke="#9d174d" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M56 43 Q61 39 66 42" fill="none" stroke="#9d174d" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M46 62 Q48 64 50 62 Q52 64 54 62" fill="none" stroke="#9d174d" strokeWidth="2" strokeLinecap="round" />
          {/* Front pink hair & bangs */}
          <path
            d="M21 50 C20 24, 34 15, 50 15 C66 15, 80 24, 79 50 C77 37, 71 33, 66 44 C63 34, 57 32, 52 45 C48 33, 42 33, 37 45 C33 35, 26 37, 21 50 Z"
            fill="#f9a8d4"
          />
          {/* Side locks */}
          <path d="M21 45 C19 60, 22 75, 28 84 C27 68, 27 56, 27 46 Z" fill="#f472b6" />
          <path d="M79 45 C81 60, 78 75, 72 84 C73 68, 73 56, 73 46 Z" fill="#f472b6" />
          {/* Iconic Blue & Yellow Cube Hairclips! */}
          <rect x="23" y="38" width="8.5" height="8.5" rx="1.6" transform="rotate(-12 27 42)" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.2" />
          <rect x="26" y="45" width="8.5" height="8.5" rx="1.6" transform="rotate(8 30 49)" fill="#facc15" stroke="#ca8a04" strokeWidth="1.2" />
        </svg>
      );

    // 2. 伊地知虹夏 (Nijika): Golden blonde hair + giant Dorito triangle ahoge + red side bow + sunny smile
    case 'nijika':
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <radialGradient id="bg-nijika" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="100%" stopColor="#d97706" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="48" fill="url(#bg-nijika)" />
          {/* Side ponytail puff on viewer's left */}
          <ellipse cx="21" cy="64" rx="10" ry="15" transform="rotate(18 21 64)" fill="#fbbf24" />
          {/* Outfit */}
          <path d="M25 96 C27 78, 37 73, 50 73 C63 73, 73 78, 75 96 Z" fill="#fffbeb" />
          <path d="M38 73 L50 85 L62 73" fill="#f59e0b" />
          {/* Chibi face */}
          <ellipse cx="50" cy="52" rx="24.5" ry="22.5" fill="#ffe6d5" />
          <ellipse cx="34" cy="57" rx="5" ry="2.8" fill="#fb7185" opacity="0.5" />
          <ellipse cx="66" cy="57" rx="5" ry="2.8" fill="#fb7185" opacity="0.5" />
          {/* Warm ruby-amber cheerful eyes */}
          <ellipse cx="39" cy="51" rx="5" ry="5.8" fill="#b45309" />
          <ellipse cx="39" cy="52.5" rx="3.8" ry="4" fill="#f59e0b" />
          <circle cx="37.4" cy="48.8" r="2" fill="#ffffff" />

          <ellipse cx="61" cy="51" rx="5" ry="5.8" fill="#b45309" />
          <ellipse cx="61" cy="52.5" rx="3.8" ry="4" fill="#f59e0b" />
          <circle cx="59.4" cy="48.8" r="2" fill="#ffffff" />
          {/* Happy open smile */}
          <path d="M44 60 Q50 68 56 60 Z" fill="#f43f5e" />
          {/* Blonde hair & bangs */}
          <path
            d="M22 50 C21 25, 35 17, 50 17 C65 17, 79 25, 78 50 C75 37, 68 35, 64 44 C59 33, 52 33, 49 44 C45 34, 38 34, 34 44 C30 36, 25 38, 22 50 Z"
            fill="#fde047"
          />
          {/* Red ribbon bow on side ponytail */}
          <polygon points="18,50 27,54 20,59" fill="#ef4444" />
          <polygon points="31,49 25,54 31,59" fill="#dc2626" />
          <circle cx="25.5" cy="54" r="2.5" fill="#b91c1c" />
          {/* ICONIC DORITO TRIANGLE AHOGE! */}
          <polygon points="45,18 52,3 58,18" fill="#fde047" stroke="#eab308" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );

    // 3. 山田凉 (Ryo): Cool royal-blue asymmetrical bob + hairpins + kuudere half-lidded golden eyes
    case 'ryo':
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <radialGradient id="bg-ryo" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#bfdbfe" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="48" fill="url(#bg-ryo)" />
          {/* Back bob hair */}
          <path d="M21 44 C19 62, 23 75, 30 78 L70 76 C77 72, 80 60, 78 44 Z" fill="#2563eb" />
          {/* Cool dark navy blazer & tie */}
          <path d="M25 96 C27 78, 37 73, 50 73 C63 73, 73 78, 75 96 Z" fill="#1e293b" />
          <polygon points="46,73 54,73 52,90 48,90" fill="#38bdf8" />
          {/* Chibi face */}
          <ellipse cx="50" cy="52" rx="24" ry="22.5" fill="#ffe8dc" />
          {/* Kuudere half-lidded golden eyes */}
          <ellipse cx="39" cy="52" rx="5" ry="4.6" fill="#ca8a04" />
          <ellipse cx="39" cy="53" rx="3.6" ry="3.2" fill="#facc15" />
          <rect x="33" y="46.5" width="12" height="3.6" fill="#ffe8dc" />
          <line x1="33.5" y1="50" x2="44.5" y2="50" stroke="#1e3a8a" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="37.8" cy="51.8" r="1.5" fill="#ffffff" />

          <ellipse cx="61" cy="52" rx="5" ry="4.6" fill="#ca8a04" />
          <ellipse cx="61" cy="53" rx="3.6" ry="3.2" fill="#facc15" />
          <rect x="55" y="46.5" width="12" height="3.6" fill="#ffe8dc" />
          <line x1="55.5" y1="50" x2="66.5" y2="50" stroke="#1e3a8a" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="59.8" cy="51.8" r="1.5" fill="#ffffff" />
          {/* Composed subtle smirk */}
          <path d="M46 62 Q51 64 55 61" fill="none" stroke="#475569" strokeWidth="1.9" strokeLinecap="round" />
          {/* Blue asymmetrical bob hair & bangs */}
          <path
            d="M21 52 C20 24, 34 15, 50 15 C66 15, 80 24, 79 50 C76 38, 69 36, 65 46 C60 35, 51 34, 45 47 C40 36, 31 37, 21 52 Z"
            fill="#3b82f6"
          />
          {/* Longer left side lock */}
          <path d="M21 46 C19 60, 22 75, 29 82 C28 67, 28 56, 27 47 Z" fill="#2563eb" />
          {/* Signature twin hairpins */}
          <rect x="64" y="37" width="10" height="2.4" rx="1" transform="rotate(-18 69 38)" fill="#fef08a" />
          <rect x="65" y="41.5" width="10" height="2.4" rx="1" transform="rotate(-12 70 42)" fill="#f8fafc" />
        </svg>
      );

    // 4. 喜多郁代 (Kita): Coral-red hair + side loop ponytail + sparkling Kita-aura ✨
    case 'kita':
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full">
          <defs>
            <radialGradient id="bg-kita" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#fecdd3" />
              <stop offset="100%" stopColor="#dc2626" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="48" fill="url(#bg-kita)" />
          {/* Back hair & side-loop ponytail */}
          <path d="M22 45 C19 66, 22 84, 29 94 L71 94 C78 84, 81 66, 78 45 Z" fill="#dc2626" />
          <circle cx="21" cy="46" r="9.5" fill="none" stroke="#ef4444" strokeWidth="5.5" />
          {/* School uniform collar */}
          <path d="M25 96 C27 78, 37 73, 50 73 C63 73, 73 78, 75 96 Z" fill="#f8fafc" />
          <polygon points="43,73 57,73 50,86" fill="#ef4444" />
          {/* Chibi face */}
          <ellipse cx="50" cy="52" rx="24.5" ry="22.5" fill="#ffe6d5" />
          <ellipse cx="34" cy="57" rx="5.5" ry="3" fill="#fb7185" opacity="0.6" />
          <ellipse cx="66" cy="57" rx="5.5" ry="3" fill="#fb7185" opacity="0.6" />
          {/* Sparkling golden-lime eyes */}
          <ellipse cx="39" cy="51" rx="5.2" ry="6" fill="#65a30d" />
          <ellipse cx="39" cy="52.5" rx="3.8" ry="4.2" fill="#facc15" />
          <circle cx="37.2" cy="48.6" r="2.1" fill="#ffffff" />

          <ellipse cx="61" cy="51" rx="5.2" ry="6" fill="#65a30d" />
          <ellipse cx="61" cy="52.5" rx="3.8" ry="4.2" fill="#facc15" />
          <circle cx="59.2" cy="48.6" r="2.1" fill="#ffffff" />
          {/* Radiant Kita~n smile */}
          <path d="M43 59 Q50 69 57 59 Z" fill="#fb7185" />
          {/* Bright red hair & bangs */}
          <path
            d="M22 50 C21 24, 35 16, 50 16 C65 16, 79 24, 78 50 C74 37, 68 35, 63 45 C58 34, 51 34, 47 45 C43 35, 35 35, 31 45 C27 37, 24 39, 22 50 Z"
            fill="#f87171"
          />
          {/* Kita-aura 4-point sparkles ✨ */}
          <path d="M82 24 L84 29 L89 31 L84 33 L82 38 L80 33 L75 31 L80 29 Z" fill="#fef08a" />
          <path d="M16 23 L17.5 26.5 L21 28 L17.5 29.5 L16 33 L14.5 29.5 L11 28 L14.5 26.5 Z" fill="#fef08a" />
        </svg>
      );
  }
}

export function ChibiAvatar({
  color,
  fallbackIndex = 0,
  active = false,
  size = 44,
}: {
  color: string;
  fallbackIndex?: number;
  active?: boolean;
  size?: number;
}) {
  const ch = getCharacterByColor(color, fallbackIndex);

  return (
    <div
      style={{
        width: size,
        height: size,
        boxShadow: active ? `0 0 18px ${ch.color}, 0 0 6px #ffffff` : undefined,
      }}
      className={`relative shrink-0 rounded-full border-2 transition-all duration-300 ${
        active
          ? 'avatar-active border-white ring-2 ring-amber-300'
          : 'border-white/75 opacity-90 hover:scale-105'
      }`}
      title={`${ch.name}（${ch.instrument}）`}
    >
      <div className="h-full w-full overflow-hidden rounded-full">
        <PortraitSVG id={ch.id} />
      </div>
      {active && (
        <span
          style={{ backgroundColor: ch.color }}
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-white/90 px-1.5 py-0.2 text-[9px] font-black whitespace-nowrap text-white shadow"
        >
          行动中
        </span>
      )}
    </div>
  );
}
