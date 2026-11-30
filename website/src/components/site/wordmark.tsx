import Link from 'next/link';
import { cn } from '@/lib/utils';

/** TABULA RASA in Space Grotesk 500, tracked 0.08em (brand-contract.md 5.5). */
export function Wordmark({ className, withTag = false }: { className?: string; withTag?: boolean }) {
  return (
    <Link href="/" className={cn('inline-flex items-baseline gap-within', className)}>
      <span className="whitespace-nowrap font-display text-lede font-medium uppercase tracking-label">
        Tabula Rasa
      </span>
      {withTag ? (
        <span className="font-mono text-micro uppercase tracking-eyebrow text-action-primary">
          M-FDE
        </span>
      ) : null}
    </Link>
  );
}
