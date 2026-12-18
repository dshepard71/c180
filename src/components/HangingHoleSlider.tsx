import { useState } from 'react';
import NumericInput from './NumericInput';

export interface HangingHoleSliderProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  holeDiameterMm: number;
  onHoleDiameterMmChange: (mm: number) => void;
  checkboxLabel?: string;
  sliderLabel?: string;
  minMm?: number;
  maxMm?: number;
  stepMm?: number;
  defaultUnit?: 'mm' | 'in';
  showCheckbox?: boolean;
}

function getHoleSizeTip(mm: number, sizeLabel: string): string {
  if (mm <= 2.5) return `${sizeLabel} fits thin cord, wire, and delicate ornament hooks.`;
  if (mm <= 3.5) return `${sizeLabel} fits ribbon and ornament hooks.`;
  if (mm <= 5.0) return `${sizeLabel} fits jump rings, twine, and standard keyrings.`;
  if (mm <= 7.0) return `${sizeLabel} fits thick twine, tassels, and heavy split rings.`;
  return `${sizeLabel} fits heavy jute rope, lanyards, and carabiner clips.`;
}

/**
 * Pill-style hanging hole size slider with editable mm/in value, tick dots,
 * separate enable checkbox, and dynamic sizing guidance.
 */
export default function HangingHoleSlider({
  enabled,
  onEnabledChange,
  holeDiameterMm,
  onHoleDiameterMmChange,
  checkboxLabel = 'Include hanging hole',
  sliderLabel = 'Hanging hole',
  minMm = 2,
  maxMm = 10,
  stepMm = 0.5,
  defaultUnit = 'mm',
  showCheckbox = true,
}: HangingHoleSliderProps) {
  const [unit, setUnit] = useState<'mm' | 'in'>(defaultUnit);

  const clampedMm = Math.max(minMm, Math.min(maxMm, holeDiameterMm));
  const pct = ((clampedMm - minMm) / Math.max(0.001, maxMm - minMm)) * 100;

  const displayVal =
    unit === 'mm' ? Number(clampedMm.toFixed(1)) : Number((clampedMm / 25.4).toFixed(3));
  const displayMin = unit === 'mm' ? minMm : Number((minMm / 25.4).toFixed(3));
  const displayMax = unit === 'mm' ? maxMm : Number((maxMm / 25.4).toFixed(3));

  const handleNumericChange = (val: number) => {
    const rawMm = unit === 'mm' ? val : val * 25.4;
    const clamped = Math.max(minMm, Math.min(maxMm, rawMm));
    onHoleDiameterMmChange(Number(clamped.toFixed(2)));
  };

  const ticks: number[] = [];
  for (let t = Math.ceil(minMm); t <= Math.floor(maxMm); t++) {
    ticks.push(t);
  }

  const sizeLabel =
    unit === 'mm'
      ? `${Number(clampedMm.toFixed(1))} mm`
      : `${(clampedMm / 25.4).toFixed(2)}" (${Number(clampedMm.toFixed(1))} mm)`;

  return (
    <div>
      {showCheckbox && (
        <label className="inline-flex items-center gap-2 text-xs text-zinc-200 font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="accent-amber-500"
          />
          <span>{checkboxLabel}</span>
        </label>
      )}

      {enabled && (
        <>
          <div className="rounded-full bg-zinc-950 border border-zinc-700/90 h-10 flex items-center overflow-hidden select-none mt-2">
            {/* Left interactive pill slider zone */}
            <div className="flex-1 h-full relative flex items-center pl-3.5 pr-3 min-w-0">
              <span className="text-xs font-semibold text-zinc-100 whitespace-nowrap mr-3 relative z-10 pointer-events-none">
                {sliderLabel}
              </span>

              <div className="flex-1 relative h-full flex items-center min-w-[70px] mx-1">
                {/* Active fill bar */}
                <div
                  className="absolute left-0 top-1/2 -translate-y-1/2 h-6 rounded-full bg-amber-500/15 border border-amber-500/35 pointer-events-none transition-[width] duration-75"
                  style={{ width: `calc(${pct}% + 10px)`, marginLeft: '-10px' }}
                />

                {/* Integer tick dots */}
                <div className="w-full flex items-center justify-between relative z-10 pointer-events-none">
                  {ticks.map((t) => {
                    const active = clampedMm >= t;
                    return (
                      <span
                        key={t}
                        className={`w-1 h-1 rounded-sm ${
                          active ? 'bg-amber-400/70' : 'bg-zinc-600'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Glowing thumb */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-400 ring-4 ring-amber-400/25 shadow pointer-events-none z-10"
                  style={{ left: `${pct}%` }}
                />

                {/* Native accessible range input overlay */}
                <input
                  type="range"
                  min={minMm}
                  max={maxMm}
                  step={stepMm}
                  value={clampedMm}
                  onChange={(e) => onHoleDiameterMmChange(Number(e.target.value))}
                  aria-label={sliderLabel}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
              </div>
            </div>

            {/* Right numeric input + unit dropdown */}
            <div className="flex items-center border-l border-zinc-800 h-full pl-2 pr-1.5 bg-zinc-950 shrink-0">
              <NumericInput
                value={displayVal}
                onChange={handleNumericChange}
                min={displayMin}
                max={displayMax}
                decimals={unit === 'mm' ? 1 : 3}
                allowDecimal
                className="w-12 text-right font-mono text-xs font-semibold text-zinc-100 bg-transparent focus:outline-none focus:text-amber-300"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'mm' | 'in')}
                aria-label="Hole size unit"
                className="bg-zinc-950 text-xs text-zinc-400 hover:text-zinc-200 font-medium focus:outline-none cursor-pointer pl-1 pr-0.5"
              >
                <option value="mm">mm</option>
                <option value="in">in</option>
              </select>
            </div>
          </div>

          <p className="text-[11px] text-zinc-400 mt-1.5 leading-snug">
            {getHoleSizeTip(clampedMm, sizeLabel)}
          </p>
        </>
      )}
    </div>
  );
}
