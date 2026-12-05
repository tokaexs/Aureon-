import { Select, SelectContent, SelectItem, SelectLabel, SelectList, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import type { CSSProperties, ReactNode } from 'react'

import type { GlassTempo } from './engine'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './glass-popup'

export type GlassSelectOption = { value: string; label: ReactNode; disabled?: boolean }

export type GlassSelectProps = {
  label: ReactNode
  options: GlassSelectOption[]
  value?: string | null
  defaultValue?: string | null
  onValueChange?: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  name?: string
  /** `quick`: it opens in 250 ms and shuts in 200 (Emil Kowalski's timings for a list that opens), the same motion played faster. Default: the page's tempo (`setGlassTempo`), else `default`, the time it was made with. */
  tempo?: GlassTempo
  className?: string
}

export function GlassSelect({ label, options, value, defaultValue, onValueChange, placeholder, disabled, name, tempo, className = '' }: GlassSelectProps) {
  const popup = useGlassPopup({ matchWidth: true, tempo })
  const controlled = value !== undefined ? { value } : {}
  const initial = defaultValue !== undefined ? { defaultValue } : {}

  return (
    <Select
      {...controlled}
      {...initial}
      onValueChange={(next: unknown) => onValueChange?.((next as string | null) ?? null)}
      placeholder={placeholder}
      disabled={disabled}
      name={name}
    >
      <div className={`flex flex-col gap-2 ${/(^|\s)w-/.test(className) ? '' : 'w-64'} ${className}`}>
        <SelectLabel className="text-sm font-medium text-neutral-900 dark:text-white">{label}</SelectLabel>
        <SelectTrigger
          data-glass-host=""
          className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-full border border-white/10 bg-[#12121d]/80 pr-4 pl-5 text-sm font-medium text-white outline-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900"
        >
          <GlassPopupAnchor popup={popup} />
          <SelectValue className="truncate text-left" />
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 opacity-60">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </SelectTrigger>
      </div>
      <SelectContent
        data-glass-popup=""
        data-glass-skip=""
        sideOffset={10}
        className="min-w-[240px] rounded-3xl p-1.5 text-sm text-white outline-none data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900"
      >
        <GlassPopupSurface popup={popup} />
        <SelectList className="max-h-72 overflow-y-auto rounded-[18px] outline-none space-y-0.5">
          {options.map((o, i) => (
            <SelectItem
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              style={{ '--glass-i': i } as CSSProperties}
              className="relative flex min-h-10 cursor-pointer items-center rounded-2xl px-3.5 py-2 leading-snug font-medium outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-white/10 data-[selected]:font-semibold"
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  )
}

export default GlassSelect
