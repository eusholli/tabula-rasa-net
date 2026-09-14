import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface StatProps {
  label: string
  value: ReactNode
  /**
   * Unit, period, population, and what the number is compared against.
   * Required: "40% faster" is not a statistic, it is a shape that resembles one.
   */
  detail: string
  className?: string
}

/** One measured value. Peers share role, size, weight and numeric treatment. */
export function Stat({ label, value, detail, className }: StatProps) {
  return (
    <div className={cn('flex flex-col gap-within', className)}>
      <dt className="text-eyebrow text-ink-muted font-mono uppercase tracking-label">{label}</dt>
      <dd className="text-metric text-ink-primary font-metric tabular-nums">{value}</dd>
      <dd className="text-caption text-ink-muted">{detail}</dd>
    </div>
  )
}

export interface StatStripProps {
  className?: string
  children: ReactNode
}

/** A row of Stats. The strip owns the gap and the equal treatment. */
export function StatStrip({ className, children }: StatStripProps) {
  return (
    <dl
      className={cn(
        'grid grid-cols-1 gap-between sm:grid-cols-2 lg:grid-cols-4',
        className,
      )}
    >
      {children}
    </dl>
  )
}
