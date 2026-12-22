import { motion } from 'framer-motion';
import { Disc3, History, MicVocal, Settings, Sparkles, Wifi } from 'lucide-react';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { ScreenRoute } from '@/types/cleflyric';
import { controlSpring, pageTransition } from '@/utils/motion';

const NAV_ITEMS: Array<{ id: ScreenRoute; label: string; icon: typeof Disc3 }> = [
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'visualizers', label: 'Visualizers', icon: Sparkles },
  { id: 'lyrics', label: 'Lyrics', icon: MicVocal },
  { id: 'recently-played', label: 'History', icon: History },
  { id: 'connect', label: 'Spotify', icon: Wifi },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function NavigationRail() {
  const route = useCleflyricStore((s) => s.route);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const windowState = useCleflyricStore((s) => s.windowState);
  const hudVisible = useCleflyricStore((s) => s.hudVisible);
  const settings = useCleflyricStore((s) => s.settings);

  const hidden =
    route === 'welcome' ||
    (windowState.isFullScreen && settings.hideControlsInFullscreen && !hudVisible);

  if (hidden) return null;

  return (
    <motion.aside
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={pageTransition}
      className="fixed left-5 top-1/2 -translate-y-1/2 z-40 hidden md:flex flex-col items-center gap-1.5 rounded-2xl glass-pill p-2"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = route === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setRoute(item.id)}
            title={item.label}
            className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors duration-200 ${
              active ? 'text-white' : 'text-white/45 hover:text-white/90'
            }`}
          >
            {active && (
              <motion.span
                layoutId="nav-active-pill"
                transition={controlSpring}
                className="absolute inset-0 rounded-xl bg-white/14 border border-white/15 shadow-[0_0_24px_var(--cleflyric-glow)]"
              />
            )}
            <Icon className="relative z-10 h-[18px] w-[18px]" />
            <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-lg glass-pill px-2.5 py-1 text-[11px] font-medium text-white opacity-0 translate-x-[-4px] transition-[opacity,transform] duration-200 group-hover:opacity-100 group-hover:translate-x-0">
              {item.label}
            </span>
          </button>
        );
      })}
    </motion.aside>
  );
}
