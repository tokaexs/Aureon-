import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Disc3,
  Home,
  Layers,
  ListMusic,
  ListOrdered,
  Maximize2,
  Menu,
  MicVocal,
  Minimize2,
  Minus,
  PictureInPicture2,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { toggleAppFullscreen } from '@/hooks/useKeyboardShortcuts';
import { getElectronAPI } from '@/services/electronBridge';
import {
  MAX_TOP_BAR_THEMES,
  selectShouldHideFullscreenHud,
  useCleflyricStore,
} from '@/store/useCleflyricStore';
import { ScreenRoute, VisualizerMode } from '@/types/cleflyric';
import { THEME_BY_ID, THEME_REGISTRY } from '@/utils/themeRegistry';
import { modalVariants, overlayTransition } from '@/utils/motion';

const MOBILE_NAV_ITEMS: Array<{ id: ScreenRoute; label: string; icon: typeof Home }> = [
  { id: 'welcome', label: 'Home', icon: Home },
  { id: 'now-playing', label: 'Now Playing', icon: Disc3 },
  { id: 'visualizers', label: 'Visualizers', icon: Layers },
  { id: 'lyrics', label: 'Lyrics', icon: MicVocal },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'recently-played', label: 'Recently Played', icon: Clock },
  { id: 'connect', label: 'Sources', icon: Wifi },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function TopModeBar() {
  const route = useCleflyricStore((s) => s.route);
  const visualizer = useCleflyricStore((s) => s.visualizer);
  const setVisualizer = useCleflyricStore((s) => s.setVisualizer);
  const setRoute = useCleflyricStore((s) => s.setRoute);
  const windowState = useCleflyricStore((s) => s.windowState);
  const hideInFullscreen = useCleflyricStore(selectShouldHideFullscreenHud);
  const connected = useCleflyricStore(
    (s) => s.connectionStatus.connected || s.ytMusicStatus.connected
  );
  const queueOpen = useCleflyricStore((s) => s.queueOpen);
  const setQueueOpen = useCleflyricStore((s) => s.setQueueOpen);
  const setSearchOpen = useCleflyricStore((s) => s.setSearchOpen);
  const miniPlayer = useCleflyricStore((s) => s.miniPlayer);
  const setMiniPlayer = useCleflyricStore((s) => s.setMiniPlayer);
  const topBarThemes = useCleflyricStore((s) => s.topBarThemes);
  const toggleTopBarTheme = useCleflyricStore((s) => s.toggleTopBarTheme);
  const moveTopBarTheme = useCleflyricStore((s) => s.moveTopBarTheme);
  const resetTopBarThemes = useCleflyricStore((s) => s.resetTopBarThemes);
  const api = getElectronAPI();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const customizeMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileCustomizeBtnRef = useRef<HTMLButtonElement | null>(null);
  const desktopCustomizeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (hideInFullscreen) {
      setCustomizeOpen(false);
      setMobileMenuOpen(false);
    }
  }, [hideInFullscreen]);

  useEffect(() => {
    if (!customizeOpen && !mobileMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        customizeOpen &&
        customizeMenuRef.current &&
        !customizeMenuRef.current.contains(target) &&
        !(mobileCustomizeBtnRef.current?.contains(target)) &&
        !(desktopCustomizeBtnRef.current?.contains(target))
      ) {
        setCustomizeOpen(false);
      }
      if (mobileMenuOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCustomizeOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [customizeOpen, mobileMenuOpen]);

  const isLightTheme =
    visualizer === 'watercolor' ||
    visualizer === 'scrapbook' ||
    visualizer === 'desktop-editorial' ||
    visualizer === 'studio-ui';

  const modeOptions = useMemo(
    () =>
      topBarThemes.map((id) => {
        const def = THEME_BY_ID[id];
        const Icon = def.icon;
        return { value: id, label: def.shortLabel, icon: <Icon /> };
      }),
    [topBarThemes]
  );

  const atLimit = topBarThemes.length >= MAX_TOP_BAR_THEMES;
  const isMac = windowState.platform === 'darwin';
  const showModePills = route === 'now-playing' || route === 'lyrics';
  const isWelcome = route === 'welcome' && !connected;

  const handleModeChange = (next: string) => {
    const mode = next as VisualizerMode;
    setVisualizer(mode);
    if (mode === 'lyrics') {
      setRoute('lyrics');
    } else if (route !== 'now-playing') {
      setRoute('now-playing');
    }
  };

  return (
    <header
      className={`app-drag-region z-40 flex w-full shrink-0 flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isWelcome ? 'absolute top-0 left-0 right-0' : 'relative'
      } ${
        hideInFullscreen
          ? '-translate-y-3 opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="flex h-14 sm:h-16 w-full items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left Slot: Narrow-Viewport Navigation Drawer Button */}
        <div className="app-no-drag flex items-center gap-2 min-w-0 shrink-0">
          {!isWelcome && (
            <div ref={mobileMenuRef} className="relative md:hidden">
              <button
                type="button"
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/[0.12] transition-colors"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                <span>Menu</span>
              </button>

              <AnimatePresence>
              {mobileMenuOpen && (
                <motion.div
                  variants={modalVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  transition={overlayTransition}
                  className="absolute left-0 top-11 z-50 w-52 rounded-2xl border border-white/12 bg-[#12121d]/95 p-1.5 shadow-2xl backdrop-blur-xl"
                >
                  {MOBILE_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = route === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setRoute(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-violet-600/30 text-white'
                            : 'text-white/70 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </motion.div>
              )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Center Slot (Desktop md+): Customizable Visualizer/Theme Switcher on Now Playing */}
        <div className="app-no-drag relative hidden md:flex items-center justify-center gap-2 min-w-0">
          {showModePills && (
            <>
              <div
                className={`max-w-[min(58vw,740px)] overflow-x-auto no-scrollbar rounded-full ${
                  isLightTheme ? 'bg-[#0d0d16]/75 backdrop-blur-md' : ''
                }`}
              >
                <GlassTabs
                  aria-label="Visualizer mode"
                  size="md"
                  value={visualizer}
                  onValueChange={handleModeChange}
                  highlightClassName="bg-violet-600"
                  options={modeOptions}
                />
              </div>
              <button
                ref={desktopCustomizeBtnRef}
                type="button"
                aria-label="Customize upper theme bar"
                aria-expanded={customizeOpen}
                title="Customize upper theme bar"
                onClick={() => setCustomizeOpen((v) => !v)}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  customizeOpen
                    ? 'border-violet-400/60 bg-violet-600/30 text-white'
                    : isLightTheme
                      ? 'border-white/15 bg-[#0d0d16]/75 text-white/90 hover:bg-[#0d0d16]/90 backdrop-blur-md'
                      : 'border-white/12 bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Right Slot: History Shortcut, Fullscreen, and Electron Window Chrome */}
        <div className="app-no-drag flex items-center justify-end gap-2 shrink-0">
          <GlassButtonGroup
            aria-label="Window controls"
            size="sm"
            material="tinted"
            className="bg-neutral-900/90 text-white"
          >
            {!isWelcome && (
              <>
                <GlassButtonGroupItem
                  aria-label="Global Search"
                  title="Search (Ctrl+K or /)"
                  onClick={() => setSearchOpen(true)}
                  className="px-0"
                >
                  <Search />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Up Next Queue"
                  title="Queue (Q)"
                  onClick={() => setQueueOpen(!queueOpen)}
                  className={`px-0 ${queueOpen ? 'text-violet-glow' : ''}`}
                >
                  <ListOrdered />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Toggle Mini Player"
                  title={miniPlayer ? 'Exit Mini Player' : 'Mini Player'}
                  onClick={() => setMiniPlayer(!miniPlayer)}
                  className={`px-0 ${miniPlayer ? 'text-violet-glow' : ''}`}
                >
                  <PictureInPicture2 />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Recently Played"
                  title="Recently Played"
                  onClick={() => setRoute('recently-played')}
                  className={`px-0 md:hidden ${route === 'recently-played' ? 'text-violet-glow' : ''}`}
                >
                  <Clock />
                </GlassButtonGroupItem>
              </>
            )}
            <GlassButtonGroupItem
              aria-label={windowState.isFullScreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              title={windowState.isFullScreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
              onClick={() => void toggleAppFullscreen()}
              className="px-0"
            >
              {windowState.isFullScreen ? <Minimize2 /> : <Maximize2 />}
            </GlassButtonGroupItem>

            {api && !isMac && (
              <>
                <GlassButtonGroupSeparator />
                <GlassButtonGroupItem
                  aria-label="Minimize window"
                  title="Minimize"
                  onClick={() => void api.window.minimize()}
                  className="px-0"
                >
                  <Minus />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Toggle maximize window"
                  title={windowState.isMaximized ? 'Restore' : 'Maximize'}
                  onClick={() => void api.window.maximizeToggle()}
                  className="px-0"
                >
                  <Square />
                </GlassButtonGroupItem>
                <GlassButtonGroupItem
                  aria-label="Close window"
                  title="Close"
                  onClick={() => void api.window.close()}
                  className="px-0 hover:text-rose-300"
                >
                  <X />
                </GlassButtonGroupItem>
              </>
            )}
          </GlassButtonGroup>
        </div>
      </div>

      {/* Mobile (< md) Visualizer Mode Row + Customize Button — Clean non-overlapping row */}
      {showModePills && (
        <div className="app-no-drag flex md:hidden items-center justify-center gap-2 px-4 pb-2">
          <div className="min-w-0 max-w-[calc(100vw-68px)] overflow-x-auto no-scrollbar">
            <GlassTabs
              aria-label="Visualizer mode mobile"
              size="sm"
              value={visualizer}
              onValueChange={handleModeChange}
              highlightClassName="bg-violet-600"
              options={modeOptions}
            />
          </div>
          <button
            ref={mobileCustomizeBtnRef}
            type="button"
            aria-label="Customize upper theme bar"
            aria-expanded={customizeOpen}
            title="Customize upper theme bar"
            onClick={() => setCustomizeOpen((v) => !v)}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
              customizeOpen
                ? 'border-violet-400/60 bg-violet-600/30 text-white'
                : 'border-white/12 bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Shared Upper Bar Customizer Popover (works cleanly on both mobile & desktop) */}
      <AnimatePresence>
        {customizeOpen && showModePills && (
          <motion.div
            ref={customizeMenuRef}
            variants={modalVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={overlayTransition}
            className="app-no-drag absolute right-4 top-[5.8rem] md:top-[4.25rem] md:right-[14rem] z-50 w-[min(320px,calc(100vw-32px))] rounded-2xl border border-white/12 bg-[#12121d]/95 p-3 shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-white">Customize Upper Bar</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums border ${
                    atLimit
                      ? 'border-violet-400/40 bg-violet-600/20 text-violet-200'
                      : 'border-white/10 bg-white/[0.05] text-white/60'
                  }`}
                >
                  {topBarThemes.length}/{MAX_TOP_BAR_THEMES}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={resetTopBarThemes}
                  title="Reset defaults"
                  className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(false)}
                  aria-label="Close theme bar customizer"
                  className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="space-y-1 max-h-72 overflow-y-auto pr-0.5">
              {THEME_REGISTRY.map((t) => {
                const enabled = topBarThemes.includes(t.id);
                const idx = topBarThemes.indexOf(t.id);
                const disabledAdd = !enabled && atLimit;
                const Icon = t.icon;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 ${
                      disabledAdd ? 'opacity-40' : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={disabledAdd}
                      title={
                        disabledAdd
                          ? `Maximum ${MAX_TOP_BAR_THEMES} themes in the upper bar. Remove one to add another.`
                          : undefined
                      }
                      onClick={() => toggleTopBarTheme(t.id)}
                      className={`flex flex-1 min-w-0 items-center gap-2 text-left ${
                        disabledAdd ? 'cursor-not-allowed' : ''
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                          enabled
                            ? 'border-violet-400 bg-violet-600 text-white'
                            : 'border-white/25 bg-transparent'
                        }`}
                      >
                        {enabled && <Check className="h-3 w-3" />}
                      </span>
                      <Icon className="h-3.5 w-3.5 text-violet-glow shrink-0" />
                      <span className="truncate text-xs text-white/90">{t.label}</span>
                    </button>
                    {enabled && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTopBarTheme(t.id, -1)}
                          aria-label={`Move ${t.label} left`}
                          className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === topBarThemes.length - 1}
                          onClick={() => moveTopBarTheme(t.id, 1)}
                          aria-label={`Move ${t.label} right`}
                          className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
