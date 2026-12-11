import { useState, useEffect } from 'react';

interface NumericInputProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  decimals?: number;
  allowDecimal?: boolean;
  placeholder?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Smooth numeric input that NEVER fights you while typing:
 * - Lets you clear the entire box (no stuck first digit!)
 * - Lets you type decimals like "3.5" or ".125" freely without swallowing the "."
 * - Auto-selects all text on focus for instant overwrite
 * - Clamps cleanly to [min, max] on blur or Enter
 */
export default function NumericInput({
  value,
  onChange,
  min,
  max,
  decimals,
  allowDecimal = true,
  placeholder,
  title,
  disabled = false,
  className = '',
}: NumericInputProps) {
  const formatVal = (v: number) => {
    if (!Number.isFinite(v)) return '';
    return typeof decimals === 'number' ? String(Number(v.toFixed(decimals))) : String(v);
  };

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatVal(value));

  // Sync external value changes when not actively typing
  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) {
      const fallback = min !== undefined ? Math.max(min, 0) : 0;
      onChange(fallback);
      setDraft(formatVal(fallback));
      return;
    }
    let clamped = parsed;
    if (min !== undefined && clamped < min) clamped = min;
    if (max !== undefined && clamped > max) clamped = max;
    onChange(clamped);
    setDraft(formatVal(clamped));
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      disabled={disabled}
      title={title}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        // Allow empty, minus sign, trailing dot, or valid numeric characters while typing
        const pattern = allowDecimal ? /^-?\d*\.?\d*$/ : /^-?\d*$/;
        if (!pattern.test(raw)) return;
        setDraft(raw);

        // Live-update parent whenever raw is a complete valid number (don't clamp mid-typing!)
        if (raw !== '' && raw !== '-' && raw !== '.' && raw !== '-.' && !raw.endsWith('.')) {
          const parsed = parseFloat(raw);
          if (!Number.isNaN(parsed)) {
            if ((min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
              onChange(parsed);
            }
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(draft);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}
