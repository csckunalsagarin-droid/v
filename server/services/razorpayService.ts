import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { isRealEnvValue, SetupRequiredError } from '../config/env.ts';

let razorpayClient: Razorpay | null = null;

export function isRazorpayConfigured(): boolean {
  return (
    isRealEnvValue(process.env.RAZORPAY_KEY_ID) &&
    isRealEnvValue(process.env.RAZORPAY_KEY_SECRET)
  );
}

export function getRazorpayPublicKeyId(): string | null {
  return isRealEnvValue(process.env.RAZORPAY_KEY_ID)
    ? process.env.RAZORPAY_KEY_ID.trim()
    : null;
}

function getRazorpayClient(): Razorpay {
  if (!isRazorpayConfigured()) {
    throw new SetupRequiredError(
      'Razorpay',
      'Setup Required — Razorpay API credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured.'
    );
  }
  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID!.trim(),
      key_secret: process.env.RAZORPAY_KEY_SECRET!.trim(),
    });
  }
  return razorpayClient;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; status: string }> {
  const client = getRazorpayClient();
  const order = await client.orders.create({
    amount: params.amountPaise,
    currency: params.currency,
    receipt: params.receipt,
    notes: params.notes,
  });
  return {
    id: order.id,
    amount: Number(order.amount),
    currency: order.currency,
    status: order.status,
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  if (!isRealEnvValue(process.env.RAZORPAY_KEY_SECRET)) {
    throw new SetupRequiredError(
      'Razorpay',
      'Setup Required — RAZORPAY_KEY_SECRET is not configured.'
    );
  }
  const secret = process.env.RAZORPAY_KEY_SECRET.trim();
  const payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const provided = params.razorpaySignature.trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
  if (!isRealEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new SetupRequiredError(
      'Razorpay Webhook',
      'Setup Required — RAZORPAY_WEBHOOK_SECRET is not configured.'
    );
  }
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET.trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}

export async function fetchRazorpayPayment(paymentId: string): Promise<{
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
  captured: boolean;
}> {
  const client = getRazorpayClient();
  const payment = await client.payments.fetch(paymentId);
  return {
    id: payment.id,
    order_id: String(payment.order_id || ''),
    status: String(payment.status),
    amount: Number(payment.amount),
    currency: String(payment.currency),
    captured: Boolean(payment.captured),
  };
}
