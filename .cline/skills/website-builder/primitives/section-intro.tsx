import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Stack } from './stack'
import { Heading, Text, type HeadingLevel } from './type'

export type SectionIntroLayout = 'split' | 'stacked'

export interface SectionIntroProps {
  eyebrow?: ReactNode
  heading: ReactNode
  level?: HeadingLevel
  lede?: ReactNode
  layout?: SectionIntroLayout
  className?: string
  /** What else the section says at the measure, set below the lede: body paragraphs, a short list. */
  children?: ReactNode
}

/**
 * The eyebrow, heading and lede that open a section.
 *
 * The measure caps the line, not the row. Hand-rolled, this was a reading-width
 * Stack left-aligned in a page-width Container, above content that ran the full
 * page: every section ended its intro with a third of the row empty on one
 * side, and every new section copied it. `split` shares the row instead, the
 * heading in five columns and the lede, with any children, in seven, stacking
 * below the large breakpoint. `stacked` keeps one measured column, for a
 * section whose content below is measured too.
 */
export function SectionIntro({
  eyebrow,
  heading,
  level = 2,
  lede,
  layout = 'split',
  className,
  children,
}: SectionIntroProps) {
  const head = (
    <>
      {eyebrow && (
        <Text role="eyebrow" tone="muted">
          {eyebrow}
        </Text>
      )}
      <Heading level={level}>{heading}</Heading>
    </>
  )
  const body = (lede || children) && (
    <>
      {lede && <Text role="lede">{lede}</Text>}
      {children}
    </>
  )

  if (layout === 'stacked' || !body) {
    return (
      <Stack gap="between" className={cn('max-w-reading', className)}>
        <Stack gap="within">{head}</Stack>
        {body}
      </Stack>
    )
  }

  return (
    <div className={cn('grid grid-cols-1 gap-within lg:grid-cols-12 lg:gap-between', className)}>
      <Stack gap="within" className="lg:col-span-5">
        {head}
      </Stack>
      <Stack gap="between" className="max-w-reading lg:col-span-7">
        {body}
      </Stack>
    </div>
  )
}
