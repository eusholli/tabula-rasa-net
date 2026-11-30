import Link from 'next/link';
import { Container } from '@/components/primitives';
import { ApplyButton } from '@/components/site/apply-button';
import { MobileNav } from '@/components/site/mobile-nav';
import { Wordmark } from '@/components/site/wordmark';
import { navRoutes } from '@/lib/routes';

export function Header() {
  const items = navRoutes.map((r) => ({ label: r.label, href: r.path }));
  return (
    <header className="sticky top-0 z-40 border-b border-border-subtle bg-surface-canvas">
      <Container className="relative flex items-center justify-between gap-between py-within">
        <Wordmark className="text-ink-primary" />
        <nav aria-label="Primary" className="hidden items-center gap-between lg:flex">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-caption font-medium text-ink-primary transition-colors duration-150 hover:text-action-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-within">
          <ApplyButton className="px-4 py-2" />
          <MobileNav items={items} />
        </div>
      </Container>
    </header>
  );
}
