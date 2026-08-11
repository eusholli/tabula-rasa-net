import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllPages, getPage } from '@/lib/keystatic';
import { RenderContent } from '@/components/RenderContent';
import { absoluteUrl, SITE_NAME } from '@/lib/seo';

export const dynamicParams = false;

export async function generateStaticParams() {
  const pages = await getAllPages();
  return pages.map((page) => ({
    slug: page.slug === 'home' ? [] : [page.slug],
  }));
}

function slugFromParams(slugParts: string[] | undefined) {
  return !slugParts || slugParts.length === 0 ? 'home' : slugParts.join('/');
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug: slugParts } = await params;
  const slug = slugFromParams(slugParts);
  const page = await getPage(slug);
  if (!page) return {};

  const path = slug === 'home' ? '/' : `/${slug}`;
  const title = page.seo.title || page.title;
  const description = page.seo.description;

  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(path) },
    openGraph: {
      title,
      description,
      url: absoluteUrl(path),
      siteName: SITE_NAME,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug: slugParts } = await params;
  const slug = slugFromParams(slugParts);
  const page = await getPage(slug);
  if (!page) notFound();

  const path = slug === 'home' ? '/' : `/${slug}`;
  const document = await page.content();

  const webPageJsonLd = {
    '@context': 'https://schema.org',
    '@type': page.pageType === 'home' ? 'WebPage' : 'WebPage',
    name: page.seo.title || page.title,
    description: page.seo.description,
    url: absoluteUrl(path),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: absoluteUrl('/') },
      ...(slug === 'home'
        ? []
        : [{ '@type': 'ListItem', position: 2, name: page.title, item: absoluteUrl(path) }]),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webPageJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <RenderContent document={document} pageType={page.pageType} />
    </>
  );
}
