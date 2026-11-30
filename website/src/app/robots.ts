import type { MetadataRoute } from 'next';
import { routes } from '@/lib/routes';
import { absoluteUrl } from '@/lib/site';

const AI_CRAWLERS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'OAI-SearchBot'];

export default function robots(): MetadataRoute.Robots {
  const allow = routes.map((route) => route.path);
  return {
    rules: [
      { userAgent: '*', allow, disallow: '/api/' },
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow })),
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
