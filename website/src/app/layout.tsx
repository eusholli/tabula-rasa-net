import type { Metadata } from 'next';
import Script from 'next/script';
import { Space_Grotesk, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { getSiteSettings } from '@/lib/keystatic';
import { SITE_NAME, SITE_URL, absoluteUrl } from '@/lib/seo';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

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
    'Tabula Rasa runs market discovery for one accountable human: a forward-deployed workforce of twelve named agent roles over one shared memory, moving at the speed your product ships.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();
  const plausibleScriptUrl = process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL;

  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: settings.organization.legalName,
    url: settings.organization.url,
    foundingDate: settings.organization.foundingDate,
    sameAs: settings.organization.sameAs.filter(Boolean),
    logo: absoluteUrl('/opengraph-image'),
  };

  return (
    <html lang="en">
      <body
        className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <Header settings={settings} />
        <main>{children}</main>
        <Footer settings={settings} />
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
