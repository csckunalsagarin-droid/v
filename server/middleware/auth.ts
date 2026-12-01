import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getSessionSecret } from '../config/env.ts';
import { verifyFirebaseIdToken } from '../adapters/firebaseAdmin.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  provider: 'firebase' | 'varkyro_session';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export interface SessionTokenPayload {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(payload: Omit<SessionTokenPayload, 'exp'>): string {
  const full: SessionTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `vk.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!token.startsWith('vk.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (expectedSig.length !== sig.length) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig));
  if (!ok) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.uid || !parsed.email || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hashClientIp(req: Request): string {
  const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`${rawIp}:${getSessionSecret()}`).digest('hex').slice(0, 16);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();

  if (token.startsWith('vkdemo.')) {
    res.status(403).json({
      error:
        'Demo Workspace sessions are isolated and cannot access production user accounts, real seller files, Razorpay payments, or official certificates.',
    });
    return;
  }

  if (token.startsWith('vk.')) {
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Invalid or expired VARKYRO session token.' });
      return;
    }
    req.user = {
      uid: session.uid,
      email: session.email,
      emailVerified: session.emailVerified,
      displayName: session.displayName,
      provider: 'varkyro_session',
    };
    next();
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(token);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      displayName: decoded.name || decoded.email?.split('@')[0] || 'VARKYRO User',
      provider: 'firebase',
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please retry shortly.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait 15 minutes.' },
});

export const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit exceeded. Please wait before uploading again.' },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI service rate limit exceeded. Please wait a minute.' },
});
