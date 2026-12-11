import NumericInput from './NumericInput';

interface SliderNumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  decimals?: number;
  accentValue?: boolean;
  onChange: (val: number) => void;
}

/**
 * Dual Slider + Smooth Exact Number Input control:
 * Drag smoothly OR click the box and type any exact number / decimal cleanly.
 */
export default function SliderNumber({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  decimals,
  accentValue = false,
  onChange,
}: SliderNumberProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
        <span className="text-zinc-400 truncate">{label}</span>
        <div className="flex items-center gap-0.5 shrink-0">
          <NumericInput
            value={value}
            min={min}
            max={max}
            decimals={decimals}
            allowDecimal={step < 1 || typeof decimals === 'number'}
            onChange={onChange}
            className={`w-16 text-right font-mono text-[11px] rounded bg-zinc-950 border border-zinc-800 hover:border-zinc-700 focus:border-amber-500 focus:outline-none px-1.5 py-0.5 ${
              accentValue ? 'text-amber-300' : 'text-zinc-200'
            }`}
          />
          {unit && <span className="font-mono text-[11px] text-zinc-400 select-none">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}
