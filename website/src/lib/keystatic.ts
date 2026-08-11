import { createReader } from '@keystatic/core/reader';
import keystaticConfig from '../../keystatic.config';

export const reader = createReader(process.cwd(), keystaticConfig);

export async function getAllPages() {
  return reader.collections.pages.all();
}

export async function getPage(slug: string) {
  return reader.collections.pages.read(slug);
}

export async function getSiteSettings() {
  const settings = await reader.singletons.siteSettings.read();
  if (!settings) {
    throw new Error('siteSettings singleton is missing. Seed content/siteSettings before building.');
  }
  return settings;
}
