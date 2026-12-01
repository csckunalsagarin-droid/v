import { isRealEnvValue } from '../config/env.ts';

export interface EmailSendResult {
  sent: boolean;
  setupRequired: boolean;
  message: string;
}

export function isEmailTransportConfigured(): boolean {
  return isRealEnvValue(process.env.RESEND_API_KEY);
}

export function getEmailTransportStatus(): {
  configured: boolean;
  provider: string;
  statusMessage: string;
} {
  if (!isEmailTransportConfigured()) {
    return {
      configured: false,
      provider: 'Resend Transactional Email',
      statusMessage: 'Setup Required — RESEND_API_KEY (and optional EMAIL_FROM) is not configured.',
    };
  }
  return {
    configured: true,
    provider: 'Resend Transactional Email',
    statusMessage: 'Email notification transport configured.',
  };
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<EmailSendResult> {
  if (!isEmailTransportConfigured()) {
    return {
      sent: false,
      setupRequired: true,
      message: 'Setup Required — Email notification transport (RESEND_API_KEY) is not configured.',
    };
  }

  const from = isRealEnvValue(process.env.EMAIL_FROM)
    ? process.env.EMAIL_FROM.trim()
    : 'VARKYRO Notifications <notifications@varkyro.com>';

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return {
      sent: false,
      setupRequired: false,
      message: `Email provider returned HTTP ${res.status}: ${body.slice(0, 180)}`,
    };
  }

  return {
    sent: true,
    setupRequired: false,
    message: 'Transactional email dispatched.',
  };
}
