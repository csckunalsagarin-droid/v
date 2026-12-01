import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const PLACEHOLDER_VALUES = new Set([
  '',
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
  'remixed-project-id',
  'remixed-firestore-database-id',
]);

export function isRealEnvValue(val: string | undefined | null): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return trimmed.length > 0 && !PLACEHOLDER_VALUES.has(trimmed);
}

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return isRealEnvValue(process.env.SESSION_SECRET)
    ? process.env.SESSION_SECRET!.trim()
    : EPHEMERAL_SESSION_SECRET;
}

export function getUploadDir(): string {
  const configured = process.env.UPLOAD_STORAGE_DIR?.trim() || './uploads';
  const resolved = path.resolve(process.cwd(), configured);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  const previewsDir = path.join(resolved, 'previews');
  const artifactsDir = path.join(resolved, 'artifacts');
  const samplesDir = path.join(resolved, 'samples');
  if (!fs.existsSync(previewsDir)) fs.mkdirSync(previewsDir, { recursive: true });
  if (!fs.existsSync(artifactsDir)) fs.mkdirSync(artifactsDir, { recursive: true });
  if (!fs.existsSync(samplesDir)) fs.mkdirSync(samplesDir, { recursive: true });
  return resolved;
}

export function getMaxUploadBytes(): number {
  const parsed = Number(process.env.MAX_UPLOAD_BYTES);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 500 * 1024 * 1024) {
    return parsed;
  }
  return 50 * 1024 * 1024; // 50 MB default
}

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null | undefined;

export function getFirebaseAppletConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    cachedFirebaseConfig = null;
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    if (!isRealEnvValue(raw.projectId) || !isRealEnvValue(raw.apiKey)) {
      cachedFirebaseConfig = null;
      return null;
    }
    cachedFirebaseConfig = raw;
    return raw;
  } catch {
    cachedFirebaseConfig = null;
    return null;
  }
}

export function getServiceConfigurationFlags() {
  const firebaseCfg = getFirebaseAppletConfig();
  return {
    firebase: Boolean(firebaseCfg),
    postgres: isRealEnvValue(process.env.DATABASE_URL),
    supabaseClient: isRealEnvValue(process.env.SUPABASE_URL) && isRealEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
    mongodb: isRealEnvValue(process.env.MONGODB_URI),
    razorpay:
      isRealEnvValue(process.env.RAZORPAY_KEY_ID) &&
      isRealEnvValue(process.env.RAZORPAY_KEY_SECRET),
    razorpayWebhook: isRealEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET),
    gemini: isRealEnvValue(process.env.GEMINI_API_KEY),
  };
}

export class SetupRequiredError extends Error {
  public readonly statusCode = 503;
  public readonly code = 'SETUP_REQUIRED';
  public readonly service: string;

  constructor(service: string, message: string) {
    super(message);
    this.name = 'SetupRequiredError';
    this.service = service;
  }
}
