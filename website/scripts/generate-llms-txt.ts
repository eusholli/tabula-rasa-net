import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getAllPages, getSiteSettings } from '../src/lib/keystatic';
import { absoluteUrl, SITE_NAME } from '../src/lib/seo';

function flattenText(nodes: unknown): string {
  if (!Array.isArray(nodes)) return '';
  let out = '';
  for (const node of nodes) {
    if (node && typeof node === 'object') {
      const record = node as Record<string, unknown>;
      if (typeof record.text === 'string') out += record.text;
      if (Array.isArray(record.children)) out += flattenText(record.children) + ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

async function main() {
  const settings = await getSiteSettings();
  const pages = await getAllPages();

  const lines: string[] = [];
  lines.push(`# ${SITE_NAME}`);
  lines.push('');
  lines.push(settings.footer.tagline);
  lines.push('');
  lines.push('## Pages');
  lines.push('');

  const fullSections: string[] = [`# ${SITE_NAME}`, '', settings.footer.tagline, ''];

  for (const { slug, entry } of pages) {
    const path = slug === 'home' ? '/' : `/${slug}`;
    const url = absoluteUrl(path);
    lines.push(`- [${entry.title}](${url}): ${entry.seo.description}`);

    const document = await entry.content();
    const text = flattenText(document);
    fullSections.push(`## ${entry.title}`, '', `URL: ${url}`, '', text, '');
  }

  const publicDir = join(process.cwd(), 'public');
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(join(publicDir, 'llms.txt'), lines.join('\n') + '\n', 'utf-8');
  writeFileSync(join(publicDir, 'llms-full.txt'), fullSections.join('\n') + '\n', 'utf-8');
  console.log('Wrote public/llms.txt and public/llms-full.txt');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
