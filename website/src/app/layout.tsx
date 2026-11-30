import type { Metadata } from 'next';
import Script from 'next/script';
import { Space_Grotesk, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { SITE_NAME, SITE_URL, absoluteUrl } from '@/lib/site';
import { Header } from '@/components/site/header';
import { Footer, PUBLIC_REPO } from '@/components/site/footer';
import { JsonLd } from '@/components/site/json-ld';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}: Own your market. At machine speed.`,
    template: `%s: ${SITE_NAME}`,
  },
  description:
    'Tabula Rasa is the Marketing Department of One: one accountable human and a team of eight marketing agents that works in your Slack and asks before it acts.',
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  legalName: SITE_NAME,
  url: SITE_URL,
  foundingDate: '2026',
  sameAs: [PUBLIC_REPO],
  logo: absoluteUrl('/opengraph-image'),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const plausibleScriptUrl = process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL;

  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased">
        <JsonLd data={organizationJsonLd} />
        <Header />
        <main>{children}</main>
        <Footer />
        {process.env.NODE_ENV === 'production' && plausibleScriptUrl && (
          <>
            <Script id="plausible-init" strategy="beforeInteractive">
              {`window.plausible = window.plausible || function() { (window.plausible.q = window.plausible.q || []).push(arguments) }`}
            </Script>
            <Script src={plausibleScriptUrl} strategy="beforeInteractive" />
          </>
        )}
      </body>
    </html>
  );
}
