import { memo, useId } from 'react';

interface GlassSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}

/**
 * Lightweight, GPU-composited liquid-glass toggle switch (zero WebGPU/canvas overhead).
 */
export const GlassSwitch = memo(function GlassSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: GlassSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-[background-color,border-color] duration-200 ease-out outline-none focus-visible:ring-2 focus-visible:ring-violet-glow/70 focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-not-allowed disabled:opacity-40 ${
        checked
          ? 'border-violet-400/50 bg-violet-600'
          : 'border-white/15 bg-white/10 hover:bg-white/15'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none block h-5.5 w-5.5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
});

interface GlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (value: number) => string;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
}

/**
 * Lightweight, 60fps GPU-composited liquid-glass range slider (zero WebGPU/canvas overhead).
 */
export const GlassSlider = memo(function GlassSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '%',
  formatValue,
  onChange,
  onCommit,
}: GlassSliderProps) {
  const id = useId();
  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-white/75">
          {label}
        </label>
        <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 font-mono text-[11px] font-medium text-violet-glow tabular-nums">
          {formatValue ? formatValue(value) : `${value}${unit}`}
        </span>
      </div>

      <div className="group relative flex h-6 w-full items-center">
        <div className="relative h-2 w-full rounded-full bg-white/12 overflow-hidden">
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-violet-600 to-indigo-400 will-change-transform"
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 right-5 will-change-transform"
          style={{ transform: `translate3d(${ratio * 100}%, 0, 0)` }}
        >
          <span className="absolute top-1/2 left-0 -translate-y-1/2 block h-4.5 w-4.5 rounded-full border border-white/40 bg-white shadow-md transition-transform duration-150 group-hover:scale-110" />
        </div>

        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
          onKeyUp={(e) => onCommit?.(Number(e.currentTarget.value))}
          onBlur={(e) => onCommit?.(Number(e.currentTarget.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
});
