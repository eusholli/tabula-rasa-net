import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatusTone = 'ok' | 'warn' | 'risk' | 'info' | 'neutral'

const chipClass: Record<StatusTone, string> = {
  ok: 'text-status-ok border-status-ok',
  warn: 'text-status-warn border-status-warn',
  risk: 'text-status-risk border-status-risk',
  info: 'text-status-info border-status-info',
  neutral: 'text-ink-muted border-border-subtle',
}

export interface ChipProps {
  tone?: StatusTone
  className?: string
  children: ReactNode
}

/**
 * A status. Colour is never the only cue: the chip always carries its label, so
 * the state survives a monochrome print and a colour-blind reader.
 */
export function Chip({ tone = 'neutral', className, children }: ChipProps) {
  return (
    <span
      className={cn(
        'text-eyebrow inline-flex items-center rounded-chip border px-2 py-0.5 font-mono uppercase',
        chipClass[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export interface CalloutProps {
  tone?: 'info' | 'warn'
  className?: string
  children: ReactNode
}

/**
 * The one earned surface. It exists so that an emphasised block is not rebuilt
 * from a bordered div every time one is needed, which is how a page arrives at a
 * state where everything is boxed.
 */
export function Callout({ tone = 'info', className, children }: CalloutProps) {
  return (
    <div
      className={cn(
        'bg-surface-sunken rounded-panel border-l-2 px-between py-between',
        tone === 'warn' ? 'border-status-warn' : 'border-action-primary',
        className,
      )}
    >
      {children}
    </div>
  )
}
