'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FiMenu, FiX } from 'react-icons/fi';
import { Container } from '@/components/Container';

export function MobileNav({ navItems }: { navItems: { label: string; href: string }[] }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="mobile-nav-panel"
        aria-label="Toggle navigation menu"
        className="flex items-center justify-center rounded-md p-2 text-ink transition-colors hover:text-primary"
      >
        {isOpen ? <FiX size={24} /> : <FiMenu size={24} />}
      </button>
      {isOpen ? (
        <div
          id="mobile-nav-panel"
          className="absolute inset-x-0 top-full z-40 border-b-2 border-neutral-400 bg-panel"
        >
          <Container className="flex flex-col gap-1 py-4">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsOpen(false)}
                className="rounded-md px-2 py-3 text-sm font-medium text-ink transition-colors hover:text-primary"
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
