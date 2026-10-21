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
 *
 * Bold is the skimmer's path through a post (website-builder/references/blog.md,
 * "Emphasis"), so it is a highlight band rather than weight alone, and
 * box-decoration-clone keeps the band on every line a phrase wraps across. A
 * blockquote is the post's one pull quote: the band would compete with it there.
 *
 * Media fills the column and no wider: an image, a video or an embedded player
 * is a Figure child, and a player holds a 16:9 frame before it paints, so a
 * post never scrolls sideways on a phone (website-builder/references/blog.md,
 * "Media").
 */
export function Prose({ className, children }: ProseProps) {
  return (
    <div
      className={cn(
        'max-w-reading text-body text-ink-body',
        '[&>*+*]:mt-between',
        '[&>h2]:text-title [&>h2]:text-ink-primary [&>h2]:mt-turn',
        '[&>h3]:text-heading [&>h3]:text-ink-primary [&>h3]:mt-between',
        '[&>ul]:list-disc [&>ol]:list-decimal [&>ul]:pl-6 [&>ol]:pl-6',
        '[&_a]:text-action-primary [&_a]:underline [&_a]:underline-offset-2',
        '[&_strong]:text-ink-primary [&_strong]:font-semibold [&_strong]:bg-surface-sunken',
        '[&_strong]:rounded-chip [&_strong]:-mx-0.5 [&_strong]:px-0.5 [&_strong]:box-decoration-clone',
        '[&>blockquote]:text-lede [&>blockquote]:text-ink-primary [&>blockquote]:py-within',
        '[&>blockquote]:border-action-primary [&>blockquote]:border-l-2 [&>blockquote]:pl-between',
        '[&_blockquote_strong]:bg-transparent [&_blockquote_strong]:mx-0 [&_blockquote_strong]:px-0',
        '[&_img]:h-auto [&_img]:max-w-full [&_video]:w-full [&_iframe]:aspect-video [&_iframe]:w-full',
        className,
      )}
    >
      {children}
    </div>
  )
}
