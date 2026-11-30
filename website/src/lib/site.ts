/** The production origin. `gtm.py site-read` reads it from here for llms.txt. */
const ORIGIN = 'https://tabula-rasa.net';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? ORIGIN;
export const SITE_NAME = 'Tabula Rasa';

export function absoluteUrl(path: string) {
  return new URL(path, SITE_URL).toString();
}
