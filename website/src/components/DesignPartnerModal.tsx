'use client';

import { useEffect, useRef, useState } from 'react';

type Status = 'idle' | 'pending' | 'success' | 'error';

const inputClass =
  'mt-1 w-full rounded-md border-2 border-neutral-400 bg-panel px-3 py-2 text-body text-ink outline-none transition-colors focus:border-primary';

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 px-4 py-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-partner-modal-heading"
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-md border-2 border-ink bg-panel p-8"
      >
        {status === 'success' ? (
          <div>
            <h2 id="design-partner-modal-heading" className="text-h3 font-medium text-ink">
              Application received.
            </h2>
            <p className="mt-3 text-body text-neutral-600">
              We sent a confirmation to your inbox with what you submitted. The founder
              will follow up directly.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-8 inline-block rounded-md bg-ink px-6 py-2 text-sm font-semibold text-panel transition-colors hover:bg-primary"
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="design-partner-modal-heading" className="text-h3 font-medium text-ink">
                  Apply as a design partner
                </h2>
                <p className="mt-2 text-small text-neutral-600">
                  Tell us where marketing is slowing you down. We reply directly, no form
                  routing.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="text-2xl leading-none text-neutral-600 transition-colors hover:text-ink"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="name" className="text-small font-medium text-ink">
                  Name
                </label>
                <input id="name" name="name" type="text" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="email" className="text-small font-medium text-ink">
                  Work email
                </label>
                <input id="email" name="email" type="email" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="company" className="text-small font-medium text-ink">
                  Company
                </label>
                <input id="company" name="company" type="text" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="companyUrl" className="text-small font-medium text-ink">
                  Company URL
                </label>
                <input id="companyUrl" name="companyUrl" type="text" className={inputClass} />
              </div>
              <div>
                <label htmlFor="message" className="text-small font-medium text-ink">
                  Where is marketing slowing you down?
                </label>
                <textarea
                  id="message"
                  name="message"
                  required
                  rows={4}
                  className={inputClass}
                />
              </div>

              {status === 'error' ? (
                <p className="text-small text-secondary">{error}</p>
              ) : null}

              <button
                type="submit"
                disabled={status === 'pending'}
                className="mt-2 inline-block rounded-md bg-ink px-6 py-2 text-sm font-semibold text-panel transition-colors hover:bg-primary disabled:opacity-60"
              >
                {status === 'pending' ? 'Sending…' : 'Apply as a design partner'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
