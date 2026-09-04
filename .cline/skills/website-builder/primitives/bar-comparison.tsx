import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface BarProps {
  label: string
  value: number
  /** 1-6, from the data palette. One series is one colour. */
  series?: 1 | 2 | 3 | 4 | 5 | 6
  className?: string
}

/**
 * One row. It contributes no widths of its own: the three lanes are columns of
 * the parent grid, so every row's label, plot and value line up. Sizing each row
 * from its own content is what makes generated bar charts ragged.
 */
export function Bar({ label, value, series = 1, className }: BarProps) {
  return (
    <div className={cn('contents', className)} data-value={value} data-series={series}>
      <div className="text-caption text-ink-body self-center">{label}</div>
      <div className="bg-surface-sunken h-3 self-center overflow-hidden rounded-chip">
        <div
          className="h-full rounded-chip"
          style={
            {
              width: 'calc(var(--bar-value) / var(--bar-max) * 100%)',
              backgroundColor: `var(--color-data-${series})`,
              '--bar-value': value,
            } as CSSProperties
          }
        />
      </div>
      <div className="text-caption text-ink-primary self-center text-right font-mono tabular-nums">
        {value}
      </div>
    </div>
  )
}

export interface BarComparisonProps {
  /** What to notice, and what this does not establish. */
  caption: string
  /**
   * Explicit rather than derived from the data, so two comparisons on one page
   * can share a scale. Bars start at zero and there is no prop to change that.
   */
  max: number
  unit?: string
  className?: string
  children: ReactNode
}

/** Owns the scale and the three lanes. */
export function BarComparison({
  caption,
  max,
  unit,
  className,
  children,
}: BarComparisonProps) {
  return (
    <figure className={cn('w-full', className)}>
      <div
        className="grid grid-cols-[minmax(6rem,auto)_1fr_minmax(3rem,auto)] gap-x-between gap-y-within"
        style={{ '--bar-max': max } as CSSProperties}
      >
        {children}
      </div>
      <figcaption className="text-caption text-ink-muted mt-between">
        {caption}
        {unit ? ` Values in ${unit}, scale 0 to ${max}.` : ` Scale 0 to ${max}.`}
      </figcaption>
    </figure>
  )
}
