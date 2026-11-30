'use client';

import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { buttonBase, buttonClass, type ButtonVariant } from '@/components/site/button';
import { DesignPartnerModal } from '@/components/site/design-partner-modal';

/** Opens the early-access application, which posts to /api/apply. */
export function ApplyButton({
  variant = 'primary',
  className,
  children = 'Get early access',
}: {
  variant?: ButtonVariant;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(buttonBase, buttonClass[variant], className)}
      >
        {children}
      </button>
      {open ? <DesignPartnerModal onClose={() => setOpen(false)} /> : null}
    </>
  );
}
