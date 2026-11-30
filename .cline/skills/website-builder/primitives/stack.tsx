import type { ElementType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type Gap = 'within' | 'between' | 'turn'

const gapClass: Record<Gap, string> = {
  within: 'gap-within',
  between: 'gap-between',
  turn: 'gap-turn',
}

export interface StackProps {
  gap?: Gap
  as?: ElementType
  className?: string
  children: ReactNode
}

/**
 * Vertical rhythm between siblings. The container owns the gap; children own
 * nothing above or below themselves. Compounded margin plus padding plus gap is
 * how a page ends up with eleven distinct vertical gaps that were meant to be three.
 */
export function Stack({ gap = 'between', as, className, children }: StackProps) {
  const Tag = (as ?? 'div') as ElementType
  return <Tag className={cn('flex flex-col', gapClass[gap], className)}>{children}</Tag>
}

export interface GridProps {
  cols?: 2 | 3 | 4
  gap?: Gap
  as?: ElementType
  className?: string
  children: ReactNode
}

const colsClass: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
}

/** Peer items across a row. Responsive collapse lives here so no page restates it. */
export function Grid({ cols = 3, gap = 'between', as, className, children }: GridProps) {
  const Tag = (as ?? 'div') as ElementType
  return (
    <Tag className={cn('grid', colsClass[cols], gapClass[gap], className)}>{children}</Tag>
  )
}
