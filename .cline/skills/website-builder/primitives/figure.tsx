import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface FigureProps {
  /**
   * What to notice, and what this does not establish. The second half is where
   * the credibility is, which is why the prop is required.
   */
  caption: string
  className?: string
  children: ReactNode
}

/** Wraps any visual evidence. */
export function Figure({ caption, className, children }: FigureProps) {
  return (
    <figure className={cn('w-full', className)}>
      {children}
      <figcaption className="text-caption text-ink-muted mt-between">{caption}</figcaption>
    </figure>
  )
}
