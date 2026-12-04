import { HTMLAttributes, ReactNode, useRef } from 'react';

interface LiquidGlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactiveLight?: boolean;
}

/**
 * Dark Liquid Glass surface inspired by Apple Liquid Glass / bilalgursen/liquid-glass:
 * - High-saturation frosted backdrop (saturate 165%, blur 28px)
 * - Dark #241e26 translucent tint for contrast over vibrant 3D backdrops
 * - Crisp inner white rim highlight + faint outer dark hairline
 * - Optional GPU-composited cursor specular sheen (no React re-renders)
 */
export function LiquidGlassCard({
  children,
  interactiveLight = true,
  className = '',
  onMouseMove,
  onMouseLeave,
  ...rest
}: LiquidGlassCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (interactiveLight && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      ref.current.style.setProperty('--lg-x', `${x}%`);
      ref.current.style.setProperty('--lg-y', `${y}%`);
      ref.current.style.setProperty('--lg-opacity', '1');
    }
    onMouseMove?.(e);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    if (interactiveLight && ref.current) {
      ref.current.style.setProperty('--lg-opacity', '0');
    }
    onMouseLeave?.(e);
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`liquid-glass-card relative ${className}`}
      {...rest}
    >
      {interactiveLight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: 'var(--lg-opacity, 0)',
            background:
              'radial-gradient(420px circle at var(--lg-x, 50%) var(--lg-y, 20%), rgba(255, 255, 255, 0.12), transparent 65%)',
          }}
        />
      )}
      <div className="relative z-10 h-full w-full flex flex-col justify-between">
        {children}
      </div>
    </div>
  );
}
