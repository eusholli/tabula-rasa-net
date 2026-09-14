import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type HeadingLevel = 1 | 2 | 3 | 4
export type HeadingRole = 'display' | 'title' | 'heading'
export type TextRole = 'lede' | 'body' | 'caption' | 'eyebrow' | 'metric'
export type InkTone = 'primary' | 'body' | 'muted'

const headingRoleClass: Record<HeadingRole, string> = {
  display: 'text-display',
  title: 'text-title',
  heading: 'text-heading',
}

const textRoleClass: Record<TextRole, string> = {
  lede: 'text-lede',
  body: 'text-body',
  caption: 'text-caption',
  eyebrow: 'text-eyebrow font-eyebrow uppercase',
  metric: 'text-metric font-metric tabular-nums',
}

const toneClass: Record<InkTone, string> = {
  primary: 'text-ink-primary',
  body: 'text-ink-body',
  muted: 'text-ink-muted',
}

/** Size follows level unless the page states otherwise. */
const roleForLevel: Record<HeadingLevel, HeadingRole> = {
  1: 'display',
  2: 'title',
  3: 'heading',
  4: 'heading',
}

export interface HeadingProps {
  level: HeadingLevel
  role?: HeadingRole
  tone?: InkTone
  id?: string
  className?: string
  children: ReactNode
}

/**
 * Semantics and size are separate props because a page often needs an h2 at
 * heading size. The alternative is a heading level chosen for how it looks,
 * which breaks the document outline for everyone reading it without eyes.
 */
export function Heading({
  level,
  role,
  tone = 'primary',
  id,
  className,
  children,
}: HeadingProps) {
  const Tag = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4'
  return (
    <Tag
      id={id}
      className={cn(headingRoleClass[role ?? roleForLevel[level]], toneClass[tone], 'text-balance', className)}
    >
      {children}
    </Tag>
  )
}

export interface TextProps {
  role?: TextRole
  tone?: InkTone
  as?: 'p' | 'span' | 'div' | 'dd' | 'dt' | 'li'
  className?: string
  children: ReactNode
}

/** Every size on the site comes from one of the eight named roles. */
export function Text({
  role = 'body',
  tone = 'body',
  as = 'p',
  className,
  children,
}: TextProps) {
  const Tag = as
  return (
    <Tag className={cn(textRoleClass[role], toneClass[tone], 'text-pretty', className)}>
      {children}
    </Tag>
  )
}
