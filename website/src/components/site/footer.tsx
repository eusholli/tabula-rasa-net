import Link from 'next/link';
import { Container, Section, Stack, Text } from '@/components/primitives';
import { Wordmark } from '@/components/site/wordmark';
import { navRoutes } from '@/lib/routes';

export const PUBLIC_REPO = 'https://github.com/eusholli/tabula-rasa-net';

export function Footer() {
  return (
    <footer className="border-t border-border-subtle">
      <Section tone="sunken" rhythm="compact">
        <Container>
          <Stack gap="turn">
            <div className="flex flex-col gap-between md:flex-row md:items-start md:justify-between">
              <Stack gap="within" className="max-w-narrow">
                <Wordmark withTag className="text-ink-primary" />
                <Text role="caption">
                  One accountable human. A team of eight marketing agents that works in your Slack
                  and asks before it acts. One shared memory.
                </Text>
              </Stack>
              <nav aria-label="Footer" className="flex flex-wrap gap-x-between gap-y-within">
                {navRoutes.map((r) => (
                  <Link
                    key={r.path}
                    href={r.path}
                    className="text-caption text-ink-body transition-colors duration-150 hover:text-action-primary"
                  >
                    {r.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div className="flex flex-col gap-within border-t border-border-subtle pt-between md:flex-row md:justify-between">
              <Text role="caption" className="font-mono">
                © 2026 Tabula Rasa. Every claim on this site traces to a source.
              </Text>
              <a
                href={PUBLIC_REPO}
                target="_blank"
                rel="noreferrer"
                className="text-caption font-mono text-ink-body transition-colors duration-150 hover:text-action-primary"
              >
                github.com/eusholli/tabula-rasa-net
              </a>
            </div>
          </Stack>
        </Container>
      </Section>
    </footer>
  );
}
