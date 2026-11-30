import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * The OG image renders through next/og (Satori), which cannot resolve CSS custom properties, so it
 * reads the brand values out of globals.css at build time. The token contract stays the one source.
 */
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

function token(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`--${name} is not defined in globals.css`);
  return m[1].trim();
}

export const ogColors = {
  surface: token('color-deep-graphite'),
  ink: token('color-panel-white'),
  signal: token('color-telemetry-light'),
};
