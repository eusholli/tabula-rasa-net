import Link from 'next/link';
import { getAllPages, getSiteSettings } from '@/lib/keystatic';
import { Container } from '@/components/Container';

type Settings = Awaited<ReturnType<typeof getSiteSettings>>;

export default async function Footer({ settings }: { settings: Settings }) {
  const pages = await getAllPages();
  const navItems = pages
    .filter((p) => p.entry.navLabel)
    .map((p) => ({ label: p.entry.navLabel, href: p.slug === 'home' ? '/' : `/${p.slug}` }));

  return (
    <footer className="border-t-2 border-neutral-400 bg-ink text-neutral-100">
      <Container className="py-12">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="wordmark text-panel">{settings.brand.wordmarkText}</p>
            <p className="mt-3 max-w-sm text-sm text-neutral-300">{settings.footer.tagline}</p>
          </div>
          <nav className="flex flex-wrap gap-x-8 gap-y-2">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm text-neutral-300 transition-colors hover:text-primary"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-neutral-600 md:flex-row md:items-center md:justify-between">
          <p className="font-mono-data">{settings.footer.legalLine}</p>
          {settings.organization.sameAs.filter(Boolean).length > 0 && (
            <div className="flex gap-4">
              {settings.organization.sameAs.filter(Boolean).map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-primary"
                >
                  {new URL(url).hostname.replace(/^www\./, '')}
                </a>
              ))}
            </div>
          )}
        </div>
      </Container>
    </footer>
  );
}
