import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type ContainerWidth = 'page' | 'reading' | 'narrow'

const widthClass: Record<ContainerWidth, string> = {
  page: 'max-w-page',
  reading: 'max-w-reading',
  narrow: 'max-w-narrow',
}

export interface ContainerProps extends Omit<ComponentPropsWithoutRef<'div'>, 'className'> {
  width?: ContainerWidth
  /** A landmark element keeps its own tag: <Container as="nav" aria-label="Primary">. */
  as?: ElementType
  className?: string
  children: ReactNode
}

/**
 * Owns max-width and the horizontal gutter. Three widths, no fourth.
 * A fourth content width is a specification decision, not a local one.
 */
export function Container({
  width = 'page',
  as,
  className,
  children,
  ...rest
}: ContainerProps) {
  const Tag = (as ?? 'div') as ElementType
  return (
    <Tag className={cn('mx-auto w-full px-gutter', widthClass[width], className)} {...rest}>
      {children}
    </Tag>
  )
}
