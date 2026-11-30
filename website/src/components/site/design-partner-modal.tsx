'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { buttonBase, buttonClass } from '@/components/site/button';

type Status = 'idle' | 'pending' | 'success' | 'error';

const inputClass =
  'w-full rounded-control border border-border-strong bg-surface-canvas px-3 py-2 text-body text-ink-primary transition-colors duration-150 focus-visible:border-border-focus';

export function DesignPartnerModal({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const form = e.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') || ''),
      email: String(data.get('email') || ''),
      company: String(data.get('company') || ''),
      companyUrl: String(data.get('companyUrl') || ''),
      message: String(data.get('message') || ''),
    };

    setStatus('pending');
    try {
      const res = await fetch('/api/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        setError(body.error || 'Something went wrong. Please try again.');
        setStatus('error');
        return;
      }
      setStatus('success');
    } catch {
      setError('Something went wrong. Please try again.');
      setStatus('error');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface-contrast/60 px-4 py-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-partner-modal-heading"
        className="max-h-full w-full max-w-narrow overflow-y-auto rounded-panel border border-border-strong bg-surface-canvas p-8"
      >
        {status === 'success' ? (
          <div>
            <h2 id="design-partner-modal-heading" className="text-heading text-ink-primary">
              Request received.
            </h2>
            <p className="mt-within text-body text-ink-body">
              We sent a confirmation to your inbox with what you submitted. The founder
              will follow up directly.
            </p>
            <button
              type="button"
              onClick={onClose}
              className={cn(buttonBase, buttonClass.primary, 'mt-between')}
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="design-partner-modal-heading" className="text-heading text-ink-primary">
                  Get early access
                </h2>
                <p className="mt-within text-caption text-ink-body">
                  Tell us where marketing is slowing you down. The founder replies
                  directly.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="text-title leading-none text-ink-muted transition-colors duration-150 hover:text-ink-primary"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-between flex flex-col gap-between">
              <Field id="name" label="Name" required />
              <Field id="email" label="Work email" type="email" required />
              <Field id="company" label="Company" required />
              <Field id="companyUrl" label="Company URL" />
              <Field id="message" label="Where is marketing slowing you down?" required multiline />

              {status === 'error' ? (
                <p role="alert" className="border-l-2 border-status-warn pl-within text-caption text-ink-primary">{error}</p>
              ) : null}

              <button
                type="submit"
                disabled={status === 'pending'}
                className={cn(buttonBase, buttonClass.primary, 'self-start disabled:opacity-60')}
              >
                {status === 'pending' ? 'Sending…' : 'Get early access'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  type = 'text',
  required = false,
  multiline = false,
}: {
  id: string;
  label: string;
  type?: string;
  required?: boolean;
  multiline?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-caption font-medium text-ink-primary">
        {label}
      </label>
      {multiline ? (
        <textarea id={id} name={id} required={required} rows={4} className={inputClass} />
      ) : (
        <input id={id} name={id} type={type} required={required} className={inputClass} />
      )}
    </div>
  );
}
