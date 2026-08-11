'use client';

import { useState } from 'react';
import { DesignPartnerModal } from '@/components/DesignPartnerModal';

export function CtaTrigger({
  href,
  label,
  className,
}: {
  href: string;
  label: string;
  className: string;
}) {
  const [open, setOpen] = useState(false);

  if (!href.startsWith('mailto:')) {
    return (
      <a href={href} className={className}>
        {label}
      </a>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open ? <DesignPartnerModal onClose={() => setOpen(false)} /> : null}
    </>
  );
}
