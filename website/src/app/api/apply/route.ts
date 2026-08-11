import { NextResponse } from 'next/server';
import { Resend } from 'resend';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ApplyPayload = {
  name: string;
  email: string;
  company: string;
  companyUrl: string;
  message: string;
};

function validate(payload: Partial<ApplyPayload>): string | null {
  if (!payload.name?.trim()) return 'Name is required.';
  if (!payload.email?.trim() || !EMAIL_RE.test(payload.email.trim())) {
    return 'A valid work email is required.';
  }
  if (!payload.company?.trim()) return 'Company is required.';
  if (!payload.message?.trim()) return 'Tell us where marketing is slowing you down.';
  return null;
}

export async function POST(request: Request) {
  let payload: Partial<ApplyPayload>;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const validationError = validate(payload);
  if (validationError) {
    return NextResponse.json({ ok: false, error: validationError }, { status: 400 });
  }

  const { name, email, company, companyUrl, message } = payload as ApplyPayload;

  const apiKey = process.env.RESEND_API_KEY;
  const notifyAddr = process.env.CTA_EMAIL_ADDR;
  const fromAddr = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !notifyAddr || !fromAddr) {
    console.error('Missing RESEND_API_KEY, CTA_EMAIL_ADDR or RESEND_FROM_EMAIL env var.');
    return NextResponse.json(
      { ok: false, error: 'Application intake is not configured. Please try again later.' },
      { status: 500 },
    );
  }

  const resend = new Resend(apiKey);

  const details = [
    `Name: ${name.trim()}`,
    `Email: ${email.trim()}`,
    `Company: ${company.trim()}`,
    `Company URL: ${companyUrl?.trim() || '(not provided)'}`,
    '',
    'Where marketing is slowing them down:',
    message.trim(),
  ].join('\n');

  try {
    const notification = await resend.emails.send({
      from: fromAddr,
      to: notifyAddr,
      replyTo: email.trim(),
      subject: `New design partner application: ${company.trim()}`,
      text: details,
    });
    if (notification.error) throw notification.error;

    const acknowledgement = await resend.emails.send({
      from: fromAddr,
      to: email.trim(),
      subject: 'We received your design partner application',
      text: [
        `Hi ${name.trim()},`,
        '',
        'Thanks for applying as a design partner. Here is what you submitted:',
        '',
        details,
        '',
        'The founder will follow up directly.',
      ].join('\n'),
    });
    if (acknowledgement.error) throw acknowledgement.error;
  } catch (err) {
    console.error('Failed to send design partner application email:', err);
    return NextResponse.json(
      { ok: false, error: 'Could not send your application. Please try again.' },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
