import type { Metadata } from 'next';
import { routeFor } from '@/lib/routes';
import { absoluteUrl, SITE_NAME } from '@/lib/site';

/** Per-route metadata: the title, description and canonical URL every page carries. */
export function pageMetadata(path: string, title: string, description: string): Metadata {
  const url = absoluteUrl(path);
  return {
    title: path === '/' ? { absolute: title } : title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: SITE_NAME, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** WebPage and BreadcrumbList JSON-LD for a route, rendered by the page's JsonLd. */
export function pageJsonLd(path: string, title: string, description: string) {
  const route = routeFor(path);
  const url = absoluteUrl(path);
  return [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description, url },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
        ...(path === '/'
          ? []
          : [{ '@type': 'ListItem', position: 2, name: route.label, item: url }]),
      ],
    },
  ];
}
