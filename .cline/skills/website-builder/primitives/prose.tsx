import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface ProseProps {
  className?: string
  children: ReactNode
}

/**
 * Continuous prose: a rendered Markdown body, a long-form block.
 *
 * Spacing between children is set by ONE descendant rule covering every element
 * type, never a rule per type. A site shipped a renderer once where headings,
 * paragraphs and lists each had their own rule and list items had none, so every
 * list sat flush against the paragraph above it. Each individual rule was
 * correct and nobody saw it for a month.
 */
export function Prose({ className, children }: ProseProps) {
  return (
    <div
      className={cn(
        'max-w-reading text-body text-ink-body',
        '[&>*+*]:mt-within',
        '[&>h2]:text-title [&>h2]:text-ink-primary [&>h2]:mt-turn',
        '[&>h3]:text-heading [&>h3]:text-ink-primary [&>h3]:mt-between',
        '[&>ul]:list-disc [&>ol]:list-decimal [&>ul]:pl-6 [&>ol]:pl-6',
        '[&_a]:text-action-primary [&_a]:underline [&_a]:underline-offset-2',
        '[&_strong]:text-ink-primary',
        className,
      )}
    >
      {children}
    </div>
  )
}
