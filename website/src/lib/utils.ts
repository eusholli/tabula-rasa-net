import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/*
 * tailwind-merge only knows Tailwind's default type scale. Without this, `text-display` reads as a
 * text colour and the `text-ink-*` tone class beside it deletes it, so every heading renders at
 * body size. Register the token contract's type roles as font sizes.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        'display',
        'title',
        'heading',
        'lede',
        'body',
        'caption',
        'eyebrow',
        'micro',
        'metric',
        'metric-compact',
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
