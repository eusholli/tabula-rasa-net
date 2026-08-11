'use client';

import { useEffect } from 'react';

function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'section'
  );
}

export function SectionHeadingLinker() {
  useEffect(() => {
    const root = document.querySelector('.prose-content');
    if (!root) return;

    const headings = root.querySelectorAll<HTMLElement>(':scope > h1, :scope > h2, :scope > h3');
    const usedIds = new Set<string>();

    headings.forEach((heading) => {
      if (!heading.id) {
        let id = slugify(heading.textContent ?? '');
        let n = 2;
        while (usedIds.has(id)) {
          id = `${id}-${n}`;
          n += 1;
        }
        heading.id = id;
      }
      usedIds.add(heading.id);

      const next = heading.nextElementSibling;
      if (next && !next.hasAttribute('aria-label') && !next.hasAttribute('aria-labelledby')) {
        next.setAttribute('aria-labelledby', heading.id);
      }
    });
  }, []);

  return null;
}
