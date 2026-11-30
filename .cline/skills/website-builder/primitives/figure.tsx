import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface FigureProps {
  /**
   * A line worth saying about the figure, where there is one. Optional on
   * purpose: a caption that reports on this company's own evidence, testing or
   * release status is not a caption, and a figure with none reads better than
   * one apologising for itself.
   */
  caption?: string
  className?: string
  children: ReactNode
}

/** Wraps any visual evidence. */
export function Figure({ caption, className, children }: FigureProps) {
  return (
    <figure className={cn('w-full', className)}>
      {children}
      {caption ? (
        <figcaption className="text-caption text-ink-muted mt-between">{caption}</figcaption>
      ) : null}
    </figure>
  )
}
