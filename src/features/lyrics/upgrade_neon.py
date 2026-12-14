import re, shutil, sys
path=sys.argv[1]
s=open(path,encoding='utf-8').read()
def sub(a,b,n=1):
    """Replace a, ignoring indentation and line endings. Abort if the match count is off."""
    global s
    rx=r'\s+'.join(map(re.escape,a.split()))
    s,c=re.subn(rx,lambda m:b,s)
    if c!=n: sys.exit(f'Nothing changed. Expected {n} match(es), found {c}: {a[:70]}')
i=s.index('function WordHighlightText('); j=s.index('export const NeonCardsStage')
s=s[:i]+s[j:]
sub("} from '@/utils/lyricTimeline';","} from '@/utils/lyricTimeline';\nimport { AlbumAtmosphere, KineticWords as WordHighlightText, LuxeCard } from '@/features/lyrics/neonPremium';")
sub('overflow-hidden bg-[#020204] select-none">','overflow-hidden bg-black select-none antialiased">\n      <AlbumAtmosphere src={track?.albumArtUrl} accent={identity.accentHex} />\n')
sub('max-w-[540px]','max-w-[640px]')
sub("{archetype === 'transit-pass' && (","<LuxeCard accent={identity.accentHex} still={reducedMotion} bare={archetype === 'mesh-card'}>\n                {archetype === 'transit-pass' && (")
sub("              </motion.div>\n            </AnimatePresence>\n\n            {lines[activeLineIndex + 1]","                </LuxeCard>\n              </motion.div>\n            </AnimatePresence>\n\n            {lines[activeLineIndex + 1]")
# the shell now supplies the material
sub('"overflow-hidden rounded-[26px] border border-white/12 bg-[#131318]/95 shadow-[0_28px_80px_rgba(0,0,0,0.9)] backdrop-blur-2xl"','"overflow-hidden"')
sub('"rounded-[26px] border border-white/12 bg-[#16161c]/95 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.92)] backdrop-blur-2xl"','"p-8 sm:p-10"')
sub('"flex flex-col gap-3 rounded-[26px] border border-white/10 bg-[#0d0d12]/90 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.9)] backdrop-blur-2xl"','"flex flex-col gap-4 p-7 sm:p-8"')
sub('"flex flex-col items-center gap-4 rounded-[28px] border border-white/12 bg-[#111216]/95 px-7 py-6 text-center shadow-[0_28px_80px_rgba(0,0,0,0.9)] backdrop-blur-2xl"','"flex flex-col items-center gap-7 px-8 py-10 text-center"')
# editorial type scale
big='text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.025em]'
sub('text-2xl sm:text-3xl font-bold leading-tight tracking-tight',big,2)
sub('text-2xl sm:text-3xl font-bold leading-snug tracking-tight',big)
sub('text-xl sm:text-2xl font-bold leading-snug tracking-tight','text-[clamp(1.5rem,3.2vw,2.125rem)] font-bold leading-[1.12] tracking-[-0.02em]')
sub('h-30 w-full','h-44 w-full')
sub('text-[11px] font-medium uppercase tracking-[0.22em] text-white/85','text-sm font-medium text-white/70')
sub('{lineSem.subjectLabel} &bull; {track.artist}','{track.artist}')
sub('"mt-5 max-w-[440px] cursor-pointer truncate text-center text-xs font-medium text-white/30 transition-colors hover:text-white/60"','"mt-8 max-w-full cursor-pointer truncate text-center text-lg font-semibold tracking-tight text-white/25 blur-[0.6px] transition-all hover:text-white/70 hover:blur-none"')
# song progress under the deck
sub("            {lines[activeLineIndex + 1] && (","""            <div className="mt-6 flex w-full max-w-[420px] items-center gap-3 text-[11px] tabular-nums text-white/45">
              <span>{formatDuration(liveMs)}</span>
              <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full origin-left rounded-full"
                  style={{ transform: `scaleX(${progressRatio})`, background: `linear-gradient(90deg, ${identity.accentHex}, #fff)` }}
                />
              </div>
              <span>{formatDuration(track.durationMs)}</span>
            </div>

            {lines[activeLineIndex + 1] && (""")
# fallback card
sub('rounded-[28px] border border-white/12 bg-[#111116]/95 p-6 shadow-[0_30px_90px_rgba(0,0,0,0.92)] backdrop-blur-2xl','rounded-[32px] border border-white/15 bg-white/[0.06] p-6 shadow-[0_50px_120px_-30px_rgba(0,0,0,0.95)] backdrop-blur-3xl')
sub('text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45','text-xs font-medium text-white/55')
shutil.copy(path,path+'.bak')
open(path,'w',encoding='utf-8').write(s)
print('Upgraded. Backup at',path+'.bak')
