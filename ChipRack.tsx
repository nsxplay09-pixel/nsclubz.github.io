import { ChipDenomination } from '../types/casino';
import { casinoAudio } from '../utils/sound';

const CHIP_CONFIG: Record<
  ChipDenomination,
  { bg: string; ring: string; text: string; label: string }
> = {
  10: { bg: '#EF4444', ring: '#FECACA', text: '#FFFFFF', label: '₹10' },
  50: { bg: '#10B981', ring: '#A7F3D0', text: '#FFFFFF', label: '₹50' },
  100: { bg: '#1E293B', ring: '#FBBF24', text: '#FFFFFF', label: '₹100' },
  500: { bg: '#7C3AED', ring: '#DDD6FE', text: '#FFFFFF', label: '₹500' },
  1000: { bg: '#D97706', ring: '#FDE68A', text: '#FFFFFF', label: '₹1K' },
  5000: { bg: '#2563EB', ring: '#BFDBFE', text: '#FFFFFF', label: '₹5K' },
  10000: { bg: '#9333EA', ring: '#E9D5FF', text: '#FFFFFF', label: '₹10K' },
  50000: { bg: '#059669', ring: '#A7F3D0', text: '#FFFFFF', label: '₹50K' },
  100000: { bg: '#B91C1C', ring: '#FDE047', text: '#FFFFFF', label: '₹1L' },
};

export const CHIP_DENOMINATIONS: ChipDenomination[] = [10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000];

interface ChipRackProps {
  selectedChip: ChipDenomination;
  onSelectChip: (chip: ChipDenomination) => void;
  balance: number;
  disabled?: boolean;
}

export function ChipRack({
  selectedChip,
  onSelectChip,
  balance,
  disabled = false,
}: ChipRackProps) {
  return (
    <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Select chip denomination">
      {CHIP_DENOMINATIONS.map((denom) => {
        const cfg = CHIP_CONFIG[denom];
        const isSelected = selectedChip === denom;
        const canAfford = balance >= denom;

        return (
          <button
            key={denom}
            type="button"
            disabled={disabled}
            onClick={() => {
              casinoAudio.playChipClick();
              onSelectChip(denom);
            }}
            aria-pressed={isSelected}
            aria-label={`${cfg.label} chip`}
            className={`relative flex items-center justify-center w-10 h-10 rounded-full font-mono text-[10px] font-bold tabular-nums transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F95959] ${
              isSelected
                ? 'scale-110 ring-2 ring-[#F95959] ring-offset-2 ring-offset-slate-900/80'
                : 'hover:scale-105 opacity-90 hover:opacity-100'
            } ${!canAfford ? 'opacity-40' : ''} disabled:cursor-not-allowed`}
            style={{
              backgroundColor: cfg.bg,
              color: cfg.text,
              border: `3px dashed ${cfg.ring}`,
              boxShadow: isSelected
                ? '0 6px 14px rgba(249, 89, 89, 0.35)'
                : '0 2px 6px rgba(15, 23, 42, 0.2)',
            }}
          >
            <span className="pointer-events-none select-none">{cfg.label}</span>
          </button>
        );
      })}
    </div>
  );
}
