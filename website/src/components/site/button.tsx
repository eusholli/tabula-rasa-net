import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * The site's one button. `primary` is Telemetry Blue; `ask` is Ignition Amber with graphite type,
 * used once per page on the closing ask (brand-contract.md 5.5); `quiet` is an outlined secondary.
 * Not a primitive: the template has no button, and a brand's buttons are its own decision.
 */
export type ButtonVariant = 'primary' | 'ask' | 'quiet';

export const buttonClass: Record<ButtonVariant, string> = {
  primary: 'bg-action-primary text-action-primary-ink hover:bg-action-primary-hover',
  ask: 'bg-ignition text-deep-graphite hover:bg-panel-white',
  quiet:
    'border border-border-strong text-action-secondary-ink hover:border-action-primary hover:text-action-primary',
};

export const buttonBase =
  'inline-flex items-center justify-center whitespace-nowrap rounded-control px-6 py-3 text-caption font-semibold transition-colors duration-150 ease-out';

export function ButtonLink({
  href,
  variant = 'primary',
  className,
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  className?: string;
  children: ReactNode;
}) {
  const external = /^https?:/.test(href);
  const classes = cn(buttonBase, buttonClass[variant], className);
  return external ? (
    <a href={href} className={classes} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className={classes}>
      {children}
    </Link>
  );
}
