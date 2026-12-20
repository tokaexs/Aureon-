import type { PointerEvent, ReactNode } from 'react';
import { AnimatePresence, motion, useMotionTemplate, useMotionValue, useSpring } from 'framer-motion';

const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E")`;

/** Blurred album art, vignette and film grain behind the whole stage. */
export function AlbumAtmosphere({ src, accent }: { src?: string; accent: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <AnimatePresence>
        <motion.div
          key={src ?? accent}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.4 }}
          className="absolute -inset-24"
          style={{
            background: src ? `url("${src}") center / cover` : `radial-gradient(circle, ${accent}55, transparent 65%)`,
            filter: 'blur(90px) saturate(1.7) brightness(0.45)',
          }}
        />
      </AnimatePresence>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,rgba(0,0,0,0.88)_100%)]" />
      <div className="absolute inset-0 opacity-[0.07] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}

/** Glass slab with a lit gradient edge, pointer tilt and moving sheen. */
export function LuxeCard({ children, accent, still, bare }: {
  children: ReactNode; accent: string; still: boolean; bare?: boolean;
}) {
  const spring = { stiffness: 180, damping: 22 };
  const rx = useSpring(0, spring);
  const ry = useSpring(0, spring);
  const mx = useMotionValue(50);
  const my = useMotionValue(0);
  const sheen = useMotionTemplate`radial-gradient(420px circle at ${mx}% ${my}%, rgba(255,255,255,0.11), transparent 60%)`;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (still || e.pointerType !== 'mouse') return;
    const b = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width;
    const y = (e.clientY - b.top) / b.height;
    mx.set(x * 100);
    my.set(y * 100);
    rx.set((0.5 - y) * 7);
    ry.set((x - 0.5) * 7);
  };

  return (
    <motion.div
      onPointerMove={move}
      onPointerLeave={() => { rx.set(0); ry.set(0); }}
      style={{
        rotateX: rx,
        rotateY: ry,
        transformPerspective: 1100,
        boxShadow: `0 50px 120px -30px rgba(0,0,0,0.95), 0 30px 100px -40px ${accent}`,
        background: bare ? undefined : `linear-gradient(150deg, rgba(255,255,255,0.34), rgba(255,255,255,0.05) 35%, rgba(255,255,255,0.03) 65%, ${accent}77)`,
      }}
      className={`relative rounded-[32px] ${bare ? '' : 'p-px'}`}
    >
      <div className={bare ? '' : 'overflow-hidden rounded-[31px] bg-[#0b0b10]/75 backdrop-blur-3xl backdrop-saturate-150'}>
        {children}
      </div>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[32px]" style={{ background: sheen }} />
    </motion.div>
  );
}

/** Karaoke words that lift into focus as they are sung. */
export function KineticWords({ words, activeWordIndex }: {
  words: string[]; activeWordIndex: number;
  inactiveClassName?: string; activeClassName?: string;
}) {
  return (
    <span style={{ fontFamily: "'Bricolage Grotesque', ui-sans-serif, system-ui", textWrap: 'balance' }}>
      {words.map((word, i) => {
        const lit = i <= activeWordIndex;
        const now = i === activeWordIndex;
        return (
          <span key={`${i}-${word}`}>
            <span
              className="inline-block text-white transition-[opacity,transform] duration-300 ease-out motion-reduce:transform-none motion-reduce:transition-none"
              style={{
                opacity: lit ? 1 : 0.28,
                transform: now ? 'translateY(-2px)' : 'none',
                textShadow: now ? '0 0 28px rgba(255,255,255,0.65)' : '0 2px 18px rgba(0,0,0,0.5)',
              }}
            >
              {word}
            </span>{' '}
          </span>
        );
      })}
    </span>
  );
}
