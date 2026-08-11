import type { MetadataRoute } from 'next';
import { getAllPages } from '@/lib/keystatic';
import { absoluteUrl } from '@/lib/seo';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = await getAllPages();
  return pages.map((page) => ({
    url: absoluteUrl(page.slug === 'home' ? '/' : `/${page.slug}`),
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: page.slug === 'home' ? 1 : 0.7,
  }));
}
