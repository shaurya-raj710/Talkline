import type { VoiceGender } from '../types';

interface VoiceArtProps {
  name: string;
  gender: VoiceGender;
  seed: number;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function VoiceArt({ name, gender, seed, active = false, size = 'md' }: VoiceArtProps) {
  const initial = name.slice(0, 1).toUpperCase();
  const dims =
    size === 'sm' ? 'w-11 h-11 text-base' : size === 'lg' ? 'w-28 h-28 text-4xl' : 'w-14 h-14 text-xl';

  // Build 7 deterministic acoustic bars unique per voice
  const bars = Array.from({ length: 7 }, (_, i) => {
    const wave = Math.abs(Math.sin((seed * 1.7 + i * 0.92)));
    return Math.round(10 + wave * 24);
  });

  const accent = gender === 'female' ? '#FFD400' : '#E6392E';

  return (
    <div
      className={`relative shrink-0 rounded-xl overflow-hidden flex items-center justify-center border ${dims} ${
        active
          ? 'bg-[#080808] border-[#FFD400] text-[#FFD400]'
          : 'bg-[#171717] dark:bg-[#171717] border-[#2C2C2C] text-[#F4F3EE]'
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full opacity-45"
        preserveAspectRatio="none"
      >
        {bars.map((h, i) => {
          const x = 6 + i * 8;
          const y = (64 - h) / 2;
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width="4"
              height={h}
              rx="2"
              fill={i === 3 ? accent : '#F4F3EE'}
              opacity={i === 3 ? 0.9 : 0.28}
            />
          );
        })}
      </svg>
      <span className="relative z-10 font-display font-extrabold tracking-tight">{initial}</span>
    </div>
  );
}
