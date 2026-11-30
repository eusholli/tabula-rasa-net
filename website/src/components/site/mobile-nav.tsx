'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiMenu, FiX } from 'react-icons/fi';
import { Container } from '@/components/primitives';

export function MobileNav({ items }: { items: { label: string; href: string }[] }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="mobile-nav-panel"
        aria-label="Toggle navigation menu"
        className="flex items-center justify-center rounded-control p-2 text-ink-primary transition-colors duration-150 hover:text-action-primary"
      >
        {isOpen ? <FiX size={24} /> : <FiMenu size={24} />}
      </button>
      {isOpen ? (
        <div
          id="mobile-nav-panel"
          className="absolute inset-x-0 top-full z-40 border-b border-border-subtle bg-surface-canvas"
        >
          <Container as="nav" aria-label="Mobile" className="flex flex-col py-within">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsOpen(false)}
                className="py-within text-caption font-medium text-ink-primary transition-colors duration-150 hover:text-action-primary"
              >
                {item.label}
              </Link>
            ))}
          </Container>
        </div>
      ) : null}
    </div>
  );
}
