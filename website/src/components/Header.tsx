import Link from 'next/link';
import { getAllPages, getSiteSettings } from '@/lib/keystatic';
import { Container } from '@/components/Container';
import { MobileNav } from '@/components/MobileNav';

type Settings = Awaited<ReturnType<typeof getSiteSettings>>;

export default async function Header({ settings }: { settings: Settings }) {
  const pages = await getAllPages();
  const navItems = pages
    .filter((p) => p.entry.navLabel)
    .map((p) => ({ label: p.entry.navLabel, href: p.slug === 'home' ? '/' : `/${p.slug}` }));

  return (
    <header className="sticky top-0 z-40 border-b-2 border-neutral-400 bg-panel">
      <Container className="relative flex items-center justify-between py-4">
        <Link href="/" className="wordmark text-lg text-ink">
          {settings.brand.wordmarkText}
          {settings.brand.tagText ? (
            <span className="tag-lockup ml-2 text-xs text-primary align-middle">
              {settings.brand.tagText}
            </span>
          ) : null}
        </Link>
        <nav className="hidden items-center gap-8 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-ink transition-colors hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link
            href={settings.header.ctaHref}
            className="rounded-md bg-ink px-5 py-2 text-sm font-semibold text-panel transition-colors hover:bg-primary"
          >
            {settings.header.ctaLabel}
          </Link>
          <MobileNav navItems={navItems} />
        </div>
      </Container>
    </header>
  );
}
