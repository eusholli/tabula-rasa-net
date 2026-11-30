export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tabula-rasa.net';
export const SITE_NAME = 'Tabula Rasa';

export function absoluteUrl(path: string) {
  return new URL(path, SITE_URL).toString();
}
