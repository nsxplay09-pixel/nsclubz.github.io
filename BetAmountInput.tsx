import { casinoAudio } from '../utils/sound';

interface BetAmountInputProps {
  value: number;
  onChange: (next: number) => void;
  balance: number;
  disabled?: boolean;
  presets?: number[];
  accentColor?: 'coral' | 'emerald' | 'amber' | 'sky';
  label?: string;
}

export function BetAmountInput({
  value,
  onChange,
  balance,
  disabled = false,
  presets = [10, 50, 100, 500, 1000, 5000, 10000],
  accentColor = 'coral',
  label = 'Bet Amount (₹)',
}: BetAmountInputProps) {
  const activeBg =
    accentColor === 'emerald'
      ? 'bg-emerald-600 text-white border-emerald-600'
      : accentColor === 'amber'
      ? 'bg-amber-600 text-white border-amber-600'
      : accentColor === 'sky'
      ? 'bg-sky-600 text-white border-sky-600'
      : 'bg-[#F95959] text-white border-[#F95959]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-semibold text-slate-600 shrink-0">{label}</label>
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-slate-400">
              ₹
            </span>
            <input
              type="number"
              min={1}
              max={Math.max(1, Math.floor(balance))}
              step={1}
              disabled={disabled}
              value={value || ''}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (Number.isNaN(raw)) {
                  onChange(0);
                } else {
                  onChange(Math.max(0, Math.floor(raw)));
                }
              }}
              aria-label={label}
              className="w-28 pl-6 pr-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:border-[#F95959] disabled:opacity-45"
            />
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              casinoAudio.playChipClick();
              onChange(Math.max(1, Math.floor(value / 2)));
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300/60 bg-slate-100/90 text-[11px] font-mono font-bold text-slate-800 hover:brightness-95 disabled:opacity-45"
          >
            1/2
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              casinoAudio.playChipClick();
              onChange(Math.min(Math.floor(balance), Math.max(1, value * 2)));
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300/60 bg-slate-100/90 text-[11px] font-mono font-bold text-slate-800 hover:brightness-95 disabled:opacity-45"
          >
            2x
          </button>
          <button
            type="button"
            disabled={disabled || balance < 1}
            onClick={() => {
              casinoAudio.playChipClick();
              onChange(Math.max(1, Math.floor(balance)));
            }}
            className="px-2.5 py-1.5 rounded-lg border border-amber-400/50 bg-amber-400/20 text-[11px] font-mono font-bold text-amber-500 hover:bg-amber-400/30 disabled:opacity-45"
          >
            Max
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((amt) => (
          <button
            key={amt}
            type="button"
            disabled={disabled}
            onClick={() => {
              casinoAudio.playChipClick();
              onChange(amt);
            }}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold border transition-colors ${
              value === amt
                ? activeBg
                : 'bg-slate-800/15 text-slate-500 border-slate-400/25 hover:border-amber-400/60 hover:text-amber-500'
            } disabled:opacity-45`}
          >
            ₹{amt >= 1000 ? `${amt / 1000}K` : amt}
          </button>
        ))}
      </div>
    </div>
  );
}
