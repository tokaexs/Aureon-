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
      className={`group relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-[background-color,border-color,box-shadow] duration-250 ease-out outline-none focus-visible:ring-2 focus-visible:ring-violet-glow/70 focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-not-allowed disabled:opacity-40 ${
        checked
          ? 'border-violet-glow/60 bg-violet-electric/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_0_18px_rgba(139,92,246,0.45)]'
          : 'border-white/15 bg-white/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] hover:bg-white/14'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none block h-5.5 w-5.5 rounded-full bg-gradient-to-b from-white to-neutral-200 shadow-[0_2px_6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.9)] transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform group-active:scale-x-110 ${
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
          {value}
          {unit}
        </span>
      </div>

      <div className="group relative flex h-6 w-full items-center">
        <div className="relative h-2 w-full rounded-full bg-white/12 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)] overflow-hidden">
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-violet-electric via-violet-glow to-azure-electric shadow-[0_0_14px_rgba(139,92,246,0.55)] will-change-transform"
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 right-5 will-change-transform"
          style={{ transform: `translate3d(${ratio * 100}%, 0, 0)` }}
        >
          <span className="absolute top-1/2 left-0 -translate-y-1/2 block h-5 w-5 rounded-full border border-white/70 bg-gradient-to-b from-white to-neutral-200 shadow-[0_2px_10px_rgba(0,0,0,0.55),0_0_12px_rgba(139,92,246,0.45)] transition-transform duration-150 group-hover:scale-110 group-active:scale-115" />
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
