import type { CSSProperties, Ref, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type SectionTone = 'canvas' | 'raised' | 'sunken' | 'accent' | 'contrast'
export type SectionRhythm = 'compact' | 'standard' | 'hero'

const toneClass: Record<SectionTone, string> = {
  canvas: 'bg-surface-canvas',
  raised: 'bg-surface-raised',
  sunken: 'bg-surface-sunken',
  accent: 'bg-surface-accent',
  contrast: 'bg-surface-contrast',
}

const rhythmClass: Record<SectionRhythm, string> = {
  compact: 'py-section-compact',
  standard: 'py-section-standard',
  hero: 'py-section-hero',
}

/**
 * On the contrast surface every ink and border token is re-pointed for the
 * subtree, so a child writing `text-ink-body` or `border-border-subtle` resolves
 * to its on-contrast value with no prop and no context. Nothing below a contrast
 * Section restates its colours.
 */
const contrastVars = {
  '--color-ink-primary': 'var(--color-ink-on-contrast)',
  '--color-ink-body': 'var(--color-ink-on-contrast)',
  '--color-ink-muted': 'var(--color-ink-on-contrast-muted)',
  '--color-border-subtle': 'var(--color-border-on-contrast)',
  '--color-border-strong': 'var(--color-border-on-contrast)',
  '--color-surface-raised': 'var(--color-surface-contrast-raised)',
  '--color-action-primary': 'var(--color-action-on-contrast)',
} as CSSProperties

export interface SectionProps {
  tone?: SectionTone
  rhythm?: SectionRhythm
  id?: string
  /** For an observer that needs the whole band, not just its content. */
  ref?: Ref<HTMLElement>
  className?: string
  children: ReactNode
}

/**
 * A horizontal region of the page. Owns vertical rhythm and surface.
 * Nothing else in the site sets section padding.
 */
export function Section({
  tone = 'canvas',
  rhythm = 'standard',
  id,
  ref,
  className,
  children,
}: SectionProps) {
  return (
    <section
      id={id}
      ref={ref}
      data-tone={tone}
      style={tone === 'contrast' ? contrastVars : undefined}
      className={cn(toneClass[tone], rhythmClass[rhythm], 'text-ink-body', className)}
    >
      {children}
    </section>
  )
}
