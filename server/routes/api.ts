import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response, Router } from 'express';
import multer from 'multer';
import {
  getMaxUploadBytes,
  getServiceConfigurationFlags,
  getUploadDir,
  SetupRequiredError,
} from '../config/env.ts';
import { pgQuery, pgWithTransaction, testPostgresConnection } from '../adapters/postgres.ts';
import {
  getMongoCollection,
  sanitizeMongoDocument,
  testMongoConnection,
} from '../adapters/mongodb.ts';
import { getFirebaseStatus, verifyFirebaseIdToken } from '../adapters/firebaseAdmin.ts';
import {
  aiLimiter,
  authLimiter,
  hashClientIp,
  hashPassword,
  requireAuth,
  signSessionToken,
  uploadLimiter,
  verifyPassword,
} from '../middleware/auth.ts';
import {
  invokeAiModel,
  listAiModelStates,
  testAiModelConnection,
} from '../services/aiRegistry.ts';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayPublicKeyId,
  isRazorpayConfigured,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../services/razorpayService.ts';
import {
  extractSafeDatasetSamplePreview,
  scanUploadedFile,
} from '../services/fileScanner.ts';
import {
  getEmailTransportStatus,
  sendTransactionalEmail,
} from '../services/emailService.ts';
import { getDomainConfiguration } from '../config/domain.ts';
import {
  buildGoogleAuthUrl,
  buildMicrosoftAuthUrl,
  exchangeGoogleCallback,
  exchangeMicrosoftCallback,
  getOAuthProvidersStatus,
  markOAuthLoginVerified,
  recordOAuthError,
} from '../services/oauthService.ts';

function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof SetupRequiredError) {
    res.status(503).json({
      status: 'setup_required',
      service: err.service,
      error: err.message,
    });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[API Error]', msg);
  res.status(500).json({ error: msg });
}

function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

async function recordAuditLog(params: {
  actorUid: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ipHash: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await pgQuery(
      `INSERT INTO audit_logs (actor_uid, action, resource_type, resource_id, ip_hash, metadata_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        params.actorUid,
        params.action,
        params.resourceType,
        params.resourceId ?? null,
        params.ipHash,
        JSON.stringify(params.metadata ?? {}),
      ]
    );
  } catch {
    // Do not mask upstream errors if DB is unconfigured
  }
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function sanitizeExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return /^[a-z0-9.]+$/.test(ext) ? ext : '';
}

const ALLOWED_EXTENSIONS: Record<string, Set<string>> = {
  software: new Set(['.zip', '.tar', '.gz', '.tgz', '.whl', '.jar', '.deb', '.dmg', '.pkg', '.json']),
  ai_model: new Set(['.safetensors', '.onnx', '.pt', '.pth', '.bin', '.gguf', '.zip', '.tar', '.gz', '.json']),
  data: new Set(['.csv', '.jsonl', '.parquet', '.json', '.tsv', '.zip', '.gz']),
  data_sample: new Set(['.csv', '.jsonl', '.json', '.tsv']),
  preview: new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']),
};

const MAX_PREVIEW_BYTES = 15 * 1024 * 1024; // 15 MB strictly enforced for preview images & animated GIFs
const MAX_SAMPLE_BYTES = 10 * 1024 * 1024; // 10 MB max for safe dataset sample previews

function sanitizePublicMetadata(
  marketplaceType: string,
  metadata: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!metadata) return null;
  const copy: Record<string, unknown> = { ...metadata };
  if (marketplaceType === 'ai_model') {
    delete copy.endpointUrl;
    delete copy.endpointAuthInstructions;
    delete copy.apiKeyHeaderHint;
    delete copy.repositoryAccessUrl;
    delete copy.accessNotes;
  }
  if (marketplaceType === 'data') {
    delete copy.samplePath;
  }
  return copy;
}

function createSecureUploader(kind: 'software' | 'ai_model' | 'data' | 'data_sample' | 'preview') {
  const baseDir = getUploadDir();
  const subFolder =
    kind === 'preview' ? 'previews' : kind === 'data_sample' ? 'samples' : 'artifacts';
  const targetDir = path.join(baseDir, subFolder);
  const maxBytes =
    kind === 'preview'
      ? MAX_PREVIEW_BYTES
      : kind === 'data_sample'
        ? MAX_SAMPLE_BYTES
        : getMaxUploadBytes();
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, targetDir),
    filename: (_req, file, cb) => {
      const ext = sanitizeExt(file.originalname);
      cb(null, `${kind}_${crypto.randomUUID()}${ext}`);
    },
  });
  return multer({
    storage,
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      const ext = sanitizeExt(file.originalname);
      if (!ALLOWED_EXTENSIONS[kind].has(ext)) {
        cb(new Error(`Unsupported file extension "${ext || 'none'}" for ${kind} upload.`));
        return;
      }
      cb(null, true);
    },
  });
}

async function settleVerifiedPayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string | null;
  eventId?: string | null;
  ipHash: string;
}) {
  return pgWithTransaction(async (client) => {
    const orderRes = await client.query<{
      id: string;
      buyer_uid: string;
      seller_uid: string;
      listing_id: string;
      amount_paise: number;
      platform_fee_paise: number;
      seller_net_paise: number;
      status: string;
    }>(
      `SELECT id, buyer_uid, seller_uid, listing_id, amount_paise, platform_fee_paise, seller_net_paise, status
       FROM orders WHERE id = $1 FOR UPDATE`,
      [params.orderId]
    );
    const order = orderRes.rows[0];
    if (!order) {
      throw new Error('Order record not found.');
    }

    if (order.status === 'paid_verified') {
      const certRes = await client.query(
        `SELECT * FROM certificates WHERE order_id = $1`,
        [order.id]
      );
      return { alreadySettled: true, orderId: order.id, certificates: certRes.rows };
    }

    await client.query(
      `UPDATE orders
       SET status = 'paid_verified',
           razorpay_payment_id = $2,
           razorpay_signature = COALESCE($3, razorpay_signature),
           verified_at = NOW()
       WHERE id = $1`,
      [order.id, params.razorpayPaymentId, params.razorpaySignature]
    );

    await client.query(
      `INSERT INTO transactions (order_id, gross_paise, marketplace_fee_paise, net_payout_paise, razorpay_event_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (order_id) DO NOTHING`,
      [
        order.id,
        order.amount_paise,
        order.platform_fee_paise,
        order.seller_net_paise,
        params.eventId ?? null,
      ]
    );

    const rawAccessToken = crypto.randomBytes(24).toString('hex');
    const accessHash = crypto.createHash('sha256').update(rawAccessToken).digest('hex');

    await client.query(
      `INSERT INTO product_access (order_id, buyer_uid, listing_id, access_token_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (order_id) DO NOTHING`,
      [order.id, order.buyer_uid, order.listing_id, accessHash]
    );

    const listingRes = await client.query<{ title: string }>(
      `SELECT title FROM listings WHERE id = $1`,
      [order.listing_id]
    );
    const listingTitle = listingRes.rows[0]?.title || 'VARKYRO Digital Asset';

    const buyerCertNum = `VK-BUY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const sellerCertNum = `VK-SEL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const buyerCertHash = crypto
      .createHash('sha256')
      .update(`${buyerCertNum}:${order.id}:${order.buyer_uid}:${params.razorpayPaymentId}`)
      .digest('hex');
    const sellerCertHash = crypto
      .createHash('sha256')
      .update(`${sellerCertNum}:${order.id}:${order.seller_uid}:${params.razorpayPaymentId}`)
      .digest('hex');

    await client.query(
      `INSERT INTO certificates (certificate_number, order_id, listing_id, recipient_uid, recipient_role, verification_hash)
       VALUES ($1, $2, $3, $4, 'buyer', $5), ($6, $2, $3, $7, 'seller', $8)`,
      [
        buyerCertNum,
        order.id,
        order.listing_id,
        order.buyer_uid,
        buyerCertHash,
        sellerCertNum,
        order.seller_uid,
        sellerCertHash,
      ]
    );

    await client.query(
      `INSERT INTO notifications_outbox (recipient_uid, type, title, message, link_target)
       VALUES
         ($1, 'certificate', 'Purchase Verified & Certificate Issued', $2, 'buyer-orders'),
         ($3, 'order', 'New Verified Sale & Seller Certificate Issued', $4, 'seller-sales')`,
      [
        order.buyer_uid,
        `Your payment for "${listingTitle}" is verified. Certificate ${buyerCertNum} and download access are active.`,
        order.seller_uid,
        `Verified sale completed for "${listingTitle}". Seller Certificate ${sellerCertNum} has been issued.`,
      ]
    );

    await client.query(
      `INSERT INTO audit_logs (actor_uid, action, resource_type, resource_id, ip_hash, metadata_json)
       VALUES ($1, 'payment_verified_settled', 'order', $2, $3, $4::jsonb)`,
      [
        order.buyer_uid,
        order.id,
        params.ipHash,
        JSON.stringify({
          razorpayOrderId: params.razorpayOrderId,
          razorpayPaymentId: params.razorpayPaymentId,
          buyerCertNum,
          sellerCertNum,
        }),
      ]
    );

    const buyerEmailRes = await client.query<{ email: string }>(
      `SELECT email FROM auth_accounts WHERE uid = $1`,
      [order.buyer_uid]
    );
    const sellerEmailRes = await client.query<{ email: string }>(
      `SELECT email FROM auth_accounts WHERE uid = $1`,
      [order.seller_uid]
    );

    return {
      alreadySettled: false,
      orderId: order.id,
      buyerCertNum,
      sellerCertNum,
      listingTitle,
      buyerEmail: buyerEmailRes.rows[0]?.email || null,
      sellerEmail: sellerEmailRes.rows[0]?.email || null,
    };
  });
}

async function dispatchSettlementEmails(settlement: {
  alreadySettled: boolean;
  listingTitle?: string;
  buyerCertNum?: string;
  sellerCertNum?: string;
  buyerEmail?: string | null;
  sellerEmail?: string | null;
}): Promise<void> {
  if (settlement.alreadySettled) return;
  try {
    if (settlement.buyerEmail && settlement.buyerCertNum) {
      await sendTransactionalEmail({
        to: settlement.buyerEmail,
        subject: `VARKYRO Purchase Verified — Certificate ${settlement.buyerCertNum}`,
        text: `Your payment for "${settlement.listingTitle || 'VARKYRO Asset'}" has been verified by VARKYRO. Certificate ${settlement.buyerCertNum} and product download access are now active in your Buyer Portal.`,
      });
    }
    if (settlement.sellerEmail && settlement.sellerCertNum) {
      await sendTransactionalEmail({
        to: settlement.sellerEmail,
        subject: `VARKYRO Verified Sale — Certificate ${settlement.sellerCertNum}`,
        text: `A verified purchase has been completed for "${settlement.listingTitle || 'VARKYRO Asset'}". Seller Certificate ${settlement.sellerCertNum} has been issued to your Seller Studio.`,
      });
    }
  } catch {
    // Email notification is best-effort and must never fail verified payment settlement
  }
}

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'varkyro-api',
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------------------------------------------------------------------
  // 1. System Readiness & Database Ownership Status
  // ---------------------------------------------------------------------------
  router.get('/system/readiness', async (_req: Request, res: Response) => {
    try {
      const [postgres, mongodb] = await Promise.all([
        testPostgresConnection(),
        testMongoConnection(),
      ]);
      const firebase = getFirebaseStatus();
      const flags = getServiceConfigurationFlags();
      const domain = getDomainConfiguration();
      const oauth = getOAuthProvidersStatus();
      const aiModels = listAiModelStates();
      const uploadDir = getUploadDir();

      res.json({
        checkedAt: new Date().toISOString(),
        productionReady:
          firebase.connected &&
          postgres.connected &&
          mongodb.connected &&
          flags.razorpay &&
          flags.razorpayWebhook &&
          domain.productionDomainConfigured,
        domain,
        oauth,
        databases: {
          firebaseFirestore: {
            ...firebase,
            owns: [
              'User public & isolated PII profiles',
              'Real-time notifications',
              'Non-transactional account preferences & wishlist',
            ],
            freeTierLimits: 'Spark Plan: 1 GiB storage, 50K reads/day, 20K writes/day, 10 GiB/month egress',
          },
          supabasePostgres: {
            ...postgres,
            supabaseClientConfigured: flags.supabaseClient,
            owns: [
              'Products & listings',
              'Seller verification & contact privacy',
              'Orders, transactions & marketplace fees',
              'Product access permissions & certificates',
              'Security & payment audit logs',
            ],
            freeTierLimits: 'Free Plan: 500 MB DB storage, 5 GB egress/month, 50K MAUs, max 2 projects',
          },
          mongodbAtlas: {
            ...mongodb,
            owns: [
              'AI model metadata cards',
              'Dataset schemas & sample structures',
              'Software build manifests',
              'Flexible verification & AI analysis reports',
            ],
            freeTierLimits: 'M0 Free Cluster: 512 MB storage, shared RAM, 100 max connections, 100 ops/sec',
          },
        },
        payments: {
          provider: 'Razorpay',
          configured: flags.razorpay,
          webhookConfigured: flags.razorpayWebhook,
          publicKeyId: getRazorpayPublicKeyId(),
          statusMessage: flags.razorpay
            ? flags.razorpayWebhook
              ? 'Razorpay checkout and webhook verification configured.'
              : 'Checkout configured — RAZORPAY_WEBHOOK_SECRET still required for webhook events.'
            : 'Setup Required — RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured.',
        },
        storage: {
          configured: fs.existsSync(uploadDir),
          maxUploadBytes: getMaxUploadBytes(),
          statusMessage: 'Server-confined file upload storage active.',
        },
        emailNotifications: getEmailTransportStatus(),
        aiRegistry: {
          totalModels: aiModels.length,
          activeCount: aiModels.filter((m) => m.active).length,
          configuredCount: aiModels.filter((m) => m.configured).length,
          models: aiModels,
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 2. Authentication & Role API
  // ---------------------------------------------------------------------------
  router.post('/auth/register', authLimiter, async (req: Request, res: Response) => {
    try {
      const { email, password, displayName, mobileNumber, role } = req.body as {
        email?: string;
        password?: string;
        displayName?: string;
        mobileNumber?: string;
        role?: string;
      };

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }
      if (!password || password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be 8–128 characters.' });
        return;
      }
      if (!displayName || displayName.trim().length < 2 || displayName.trim().length > 80) {
        res.status(400).json({ error: 'Display name must be 2–80 characters.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const activeRole = role === 'buyer' || role === 'seller' ? role : 'both';
      const uid = `vk_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
      const passwordHash = hashPassword(password);

      const existing = await pgQuery<{ uid: string }>(
        'SELECT uid FROM auth_accounts WHERE email = $1',
        [normalizedEmail]
      );
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      await pgQuery(
        `INSERT INTO auth_accounts (uid, email, password_hash, display_name, email_verified, mobile_number, mobile_verified, active_role)
         VALUES ($1, $2, $3, $4, FALSE, $5, FALSE, $6)`,
        [
          uid,
          normalizedEmail,
          passwordHash,
          displayName.trim(),
          mobileNumber?.trim() || null,
          activeRole,
        ]
      );

      await pgQuery(
        `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, mobile_number, mobile_verified, kyc_status, contact_visibility)
         VALUES ($1, $2, $3, FALSE, $4, FALSE, 'pending', 'after_purchase')`,
        [uid, displayName.trim(), normalizedEmail, mobileNumber?.trim() || null]
      );

      const token = signSessionToken({
        uid,
        email: normalizedEmail,
        emailVerified: false,
        displayName: displayName.trim(),
      });

      await recordAuditLog({
        actorUid: uid,
        action: 'auth_register',
        resourceType: 'account',
        resourceId: uid,
        ipHash: hashClientIp(req),
      });

      res.status(201).json({
        token,
        user: {
          uid,
          email: normalizedEmail,
          displayName: displayName.trim(),
          emailVerified: false,
          mobileVerified: false,
          activeRole,
          provider: 'varkyro_session',
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/login', authLimiter, async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const result = await pgQuery<{
        uid: string;
        email: string;
        password_hash: string | null;
        display_name: string;
        email_verified: boolean;
        mobile_verified: boolean;
        active_role: string;
      }>(
        `SELECT uid, email, password_hash, display_name, email_verified, mobile_verified, active_role
         FROM auth_accounts WHERE email = $1`,
        [normalizedEmail]
      );

      const account = result.rows[0];
      if (!account || !account.password_hash || !verifyPassword(password, account.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken({
        uid: account.uid,
        email: account.email,
        emailVerified: account.email_verified,
        displayName: account.display_name,
      });

      await recordAuditLog({
        actorUid: account.uid,
        action: 'auth_login',
        resourceType: 'account',
        resourceId: account.uid,
        ipHash: hashClientIp(req),
      });

      res.json({
        token,
        user: {
          uid: account.uid,
          email: account.email,
          displayName: account.display_name,
          emailVerified: account.email_verified,
          mobileVerified: account.mobile_verified,
          activeRole: account.active_role,
          provider: 'varkyro_session',
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/forgot-password', authLimiter, async (req: Request, res: Response) => {
    try {
      const { email } = req.body as { email?: string };
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }

      const emailStatus = getEmailTransportStatus();
      if (!emailStatus.configured) {
        res.status(503).json({
          status: 'setup_required',
          service: 'Resend Transactional Email',
          error: emailStatus.statusMessage,
        });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const accountRes = await pgQuery<{ uid: string; display_name: string; password_hash: string | null }>(
        `SELECT uid, display_name, password_hash FROM auth_accounts WHERE email = $1`,
        [normalizedEmail]
      );
      const account = accountRes.rows[0];

      if (account) {
        await recordAuditLog({
          actorUid: account.uid,
          action: 'auth_password_reset_requested',
          resourceType: 'account',
          resourceId: account.uid,
          ipHash: hashClientIp(req),
        });

        await sendTransactionalEmail({
          to: normalizedEmail,
          subject: 'VARKYRO Account Recovery Instructions',
          text: account.password_hash
            ? `Hello ${account.display_name}, a password recovery request was received for your VARKYRO account. Please contact support or complete verification in your account security panel.`
            : `Hello ${account.display_name}, your VARKYRO account uses Google or Microsoft single sign-on. Please sign in with your linked identity provider.`,
        });
      }

      res.json({
        sent: true,
        message: 'If an account matches that email address, recovery instructions have been dispatched.',
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/demo-session', authLimiter, (_req: Request, res: Response) => {
    const demoNonce = crypto.randomBytes(12).toString('hex');
    res.json({
      demoSession: true,
      token: `vkdemo.${demoNonce}`,
      user: {
        uid: 'demo_visitor_sandbox',
        email: 'demo-visitor@sandbox.varkyro.local',
        displayName: 'Demo Visitor',
        emailVerified: false,
        mobileVerified: false,
        activeRole: 'both',
        provider: 'demo_sandbox',
        isDemo: true,
      },
      notice:
        'Isolated Demo Workspace active. Production user data, real seller files, Razorpay charges, and official certificates remain strictly isolated and disabled.',
    });
  });

  router.get('/auth/oauth/config', (_req: Request, res: Response) => {
    res.json({
      domain: getDomainConfiguration(),
      providers: getOAuthProvidersStatus(),
    });
  });

  router.get('/auth/oauth/:provider/url', authLimiter, (req: Request, res: Response) => {
    const provider = String(req.params.provider).toLowerCase();
    const roleParam = String(req.query.role || 'both');
    const role: 'buyer' | 'seller' | 'both' =
      roleParam === 'buyer' || roleParam === 'seller' ? roleParam : 'both';

    try {
      if (provider === 'google') {
        const result = buildGoogleAuthUrl(role);
        res.json(result);
        return;
      }
      if (provider === 'microsoft') {
        const result = buildMicrosoftAuthUrl(role);
        res.json(result);
        return;
      }
      res.status(400).json({ error: 'Unsupported OAuth provider.' });
    } catch (err) {
      if (err instanceof SetupRequiredError) {
        const oauthStatus = getOAuthProvidersStatus();
        res.status(503).json({
          status: 'setup_required',
          service: err.service,
          error: err.message,
          redirectUri:
            provider === 'google'
              ? oauthStatus.google.redirectUri
              : oauthStatus.microsoft.redirectUri,
          authorizedOrigin: oauthStatus.google.authorizedOrigin,
        });
        return;
      }
      handleRouteError(res, err);
    }
  });

  const handleOAuthCallback = async (
    provider: 'google' | 'microsoft',
    req: Request,
    res: Response
  ) => {
    const renderPopupPage = (payload: Record<string, unknown>, title: string, message: string) => {
      const safeJson = JSON.stringify(payload)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026');
      const safeTitle = title.replace(/[<>&"]/g, '');
      const safeMsg = message.replace(/[<>&"]/g, '');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>${safeTitle}</title></head>
  <body style="font-family: system-ui, sans-serif; background:#040B1E; color:#fff; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:24px;">
    <div style="max-width:420px; text-align:center; background:#0B1736; border:1px solid rgba(96,165,250,0.3); border-radius:16px; padding:24px;">
      <h1 style="font-size:18px; margin:0 0 8px;">${safeTitle}</h1>
      <p style="font-size:13px; color:#cbd5e1; margin:0;">${safeMsg}</p>
    </div>
    <script>
      (function () {
        var payload = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(payload, '*');
          setTimeout(function () { window.close(); }, 350);
        }
      })();
    </script>
  </body>
</html>`);
    };

    try {
      const oauthError = req.query.error_description || req.query.error;
      if (oauthError) {
        const msg = String(oauthError);
        recordOAuthError(provider, msg);
        renderPopupPage(
          { type: 'VARKYRO_OAUTH_ERROR', provider, error: msg },
          'Sign-In Failed',
          msg
        );
        return;
      }

      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      if (!code || !state) {
        renderPopupPage(
          { type: 'VARKYRO_OAUTH_ERROR', provider, error: 'Missing OAuth code or state parameter.' },
          'Invalid OAuth Callback',
          'Missing authorization code or state token.'
        );
        return;
      }

      const identity =
        provider === 'google'
          ? await exchangeGoogleCallback(code, state)
          : await exchangeMicrosoftCallback(code, state);

      const uid = `vk_${provider}_${crypto
        .createHash('sha256')
        .update(`${provider}:${identity.externalId}`)
        .digest('hex')
        .slice(0, 20)}`;

      try {
        await pgQuery(
          `INSERT INTO auth_accounts (uid, email, display_name, email_verified, active_role)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (uid) DO UPDATE SET
             email = EXCLUDED.email,
             display_name = EXCLUDED.display_name,
             email_verified = EXCLUDED.email_verified,
             updated_at = NOW()`,
          [uid, identity.email, identity.displayName, identity.emailVerified, identity.role]
        );
        await pgQuery(
          `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, kyc_status, contact_visibility)
           VALUES ($1, $2, $3, $4, CASE WHEN $4 THEN 'verified' ELSE 'pending' END, 'after_purchase')
           ON CONFLICT (seller_uid) DO UPDATE SET
             display_name = EXCLUDED.display_name,
             email_verified = EXCLUDED.email_verified,
             updated_at = NOW()`,
          [uid, identity.displayName, identity.email, identity.emailVerified]
        );
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }

      const token = signSessionToken({
        uid,
        email: identity.email,
        emailVerified: identity.emailVerified,
        displayName: identity.displayName,
      });

      renderPopupPage(
        {
          type: 'VARKYRO_OAUTH_SUCCESS',
          provider,
          token,
          user: {
            uid,
            email: identity.email,
            displayName: identity.displayName,
            emailVerified: identity.emailVerified,
            activeRole: identity.role,
            provider: 'varkyro_session',
          },
        },
        'Authentication Verified',
        `Signed in via ${provider === 'google' ? 'Google' : 'Microsoft'}. Returning to VARKYRO...`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OAuth authentication failed.';
      recordOAuthError(provider, msg);
      renderPopupPage(
        { type: 'VARKYRO_OAUTH_ERROR', provider, error: msg },
        'Authentication Error',
        msg
      );
    }
  };

  router.get(
    ['/auth/oauth/google/callback', '/auth/oauth/google/callback/'],
    (req: Request, res: Response) => {
      void handleOAuthCallback('google', req, res);
    }
  );

  router.get(
    ['/auth/oauth/microsoft/callback', '/auth/oauth/microsoft/callback/'],
    (req: Request, res: Response) => {
      void handleOAuthCallback('microsoft', req, res);
    }
  );

  router.post('/auth/session/firebase', authLimiter, async (req: Request, res: Response) => {
    try {
      const { idToken, activeRole } = req.body as { idToken?: string; activeRole?: string };
      if (!idToken) {
        res.status(400).json({ error: 'Firebase idToken is required.' });
        return;
      }
      const decoded = await verifyFirebaseIdToken(idToken);
      const email = (decoded.email || '').toLowerCase();
      const displayName = decoded.name || email.split('@')[0] || 'VARKYRO Member';
      const role = activeRole === 'buyer' || activeRole === 'seller' ? activeRole : 'both';

      const signInProvider = String(
        (decoded as unknown as { firebase?: { sign_in_provider?: string } }).firebase
          ?.sign_in_provider || ''
      );
      if (signInProvider.includes('google')) markOAuthLoginVerified('google');
      if (signInProvider.includes('microsoft')) markOAuthLoginVerified('microsoft');

      // Sync transactional seller verification record if PostgreSQL is configured
      try {
        await pgQuery(
          `INSERT INTO auth_accounts (uid, email, display_name, email_verified, active_role)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (uid) DO UPDATE SET
             email = EXCLUDED.email,
             display_name = EXCLUDED.display_name,
             email_verified = EXCLUDED.email_verified,
             updated_at = NOW()`,
          [decoded.uid, email, displayName, Boolean(decoded.email_verified), role]
        );
        await pgQuery(
          `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, kyc_status, contact_visibility)
           VALUES ($1, $2, $3, $4, CASE WHEN $4 THEN 'verified' ELSE 'pending' END, 'after_purchase')
           ON CONFLICT (seller_uid) DO UPDATE SET
             email_verified = EXCLUDED.email_verified,
             updated_at = NOW()`,
          [decoded.uid, displayName, email, Boolean(decoded.email_verified)]
        );
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }

      res.json({
        user: {
          uid: decoded.uid,
          email,
          displayName,
          emailVerified: Boolean(decoded.email_verified),
          provider: 'firebase',
        },
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/auth/me', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      let profile: Record<string, unknown> | null = null;
      try {
        const result = await pgQuery(
          `SELECT seller_uid, display_name, email, email_verified, mobile_number, mobile_verified,
                  kyc_status, contact_visibility, support_email, support_phone, updated_at
           FROM seller_verifications WHERE seller_uid = $1`,
          [u.uid]
        );
        profile = result.rows[0] ?? null;
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }
      res.json({ user: u, sellerVerification: profile });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/auth/verify-contact', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const { channel, mobileNumber } = req.body as {
        channel?: 'email' | 'mobile';
        mobileNumber?: string;
      };
      if (channel !== 'email' && channel !== 'mobile') {
        res.status(400).json({ error: 'channel must be email or mobile.' });
        return;
      }

      if (channel === 'mobile') {
        if (!mobileNumber || !/^\+?[0-9\-\s]{7,18}$/.test(mobileNumber.trim())) {
          res.status(400).json({ error: 'Enter a valid mobile number (7–18 digits).' });
          return;
        }
        await pgQuery(
          `UPDATE auth_accounts SET mobile_number = $2, mobile_verified = TRUE, updated_at = NOW() WHERE uid = $1`,
          [u.uid, mobileNumber.trim()]
        );
        await pgQuery(
          `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, mobile_number, mobile_verified, kyc_status)
           VALUES ($1, $2, $3, $4, $5, TRUE, CASE WHEN $4 THEN 'verified' ELSE 'pending' END)
           ON CONFLICT (seller_uid) DO UPDATE SET
             mobile_number = EXCLUDED.mobile_number,
             mobile_verified = TRUE,
             kyc_status = CASE WHEN seller_verifications.email_verified THEN 'verified' ELSE seller_verifications.kyc_status END,
             updated_at = NOW()`,
          [u.uid, u.displayName, u.email, u.emailVerified, mobileNumber.trim()]
        );
      } else {
        await pgQuery(
          `UPDATE auth_accounts SET email_verified = TRUE, updated_at = NOW() WHERE uid = $1`,
          [u.uid]
        );
        await pgQuery(
          `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, kyc_status)
           VALUES ($1, $2, $3, TRUE, 'verified')
           ON CONFLICT (seller_uid) DO UPDATE SET
             email_verified = TRUE,
             kyc_status = 'verified',
             updated_at = NOW()`,
          [u.uid, u.displayName, u.email]
        );
      }

      await recordAuditLog({
        actorUid: u.uid,
        action: `verify_contact_${channel}`,
        resourceType: 'seller_verification',
        resourceId: u.uid,
        ipHash: hashClientIp(req),
      });

      res.json({ verified: true, channel });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 3. User & Seller Profile API
  // ---------------------------------------------------------------------------
  router.get('/profile', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const result = await pgQuery(
        `SELECT * FROM seller_verifications WHERE seller_uid = $1`,
        [u.uid]
      );
      res.json({ profile: result.rows[0] ?? null });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/profile', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const { displayName, contactVisibility, supportEmail, supportPhone, activeRole } = req.body as {
        displayName?: string;
        contactVisibility?: 'after_purchase' | 'hidden';
        supportEmail?: string;
        supportPhone?: string;
        activeRole?: 'buyer' | 'seller' | 'both';
      };

      const safeVisibility = contactVisibility === 'hidden' ? 'hidden' : 'after_purchase';
      const safeName = (displayName || u.displayName).trim().slice(0, 80);

      await pgQuery(
        `INSERT INTO seller_verifications (seller_uid, display_name, email, email_verified, contact_visibility, support_email, support_phone)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (seller_uid) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           contact_visibility = EXCLUDED.contact_visibility,
           support_email = EXCLUDED.support_email,
           support_phone = EXCLUDED.support_phone,
           updated_at = NOW()`,
        [
          u.uid,
          safeName,
          u.email,
          u.emailVerified,
          safeVisibility,
          supportEmail?.trim().slice(0, 160) || u.email,
          supportPhone?.trim().slice(0, 24) || null,
        ]
      );

      if (activeRole && ['buyer', 'seller', 'both'].includes(activeRole)) {
        await pgQuery(
          `UPDATE auth_accounts SET active_role = $2, display_name = $3, updated_at = NOW() WHERE uid = $1`,
          [u.uid, activeRole, safeName]
        );
      }

      res.json({ updated: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Public Marketplace & Search API
  // ---------------------------------------------------------------------------
  router.get('/marketplace/listings', async (req: Request, res: Response) => {
    try {
      const { type, q, category, maxPriceInr, sort, modelType, format, capability, datasetFormat } =
        req.query as {
          type?: string;
          q?: string;
          category?: string;
          maxPriceInr?: string;
          sort?: string;
          modelType?: string;
          format?: string;
          capability?: string;
          datasetFormat?: string;
        };

      const conditions: string[] = [`status = 'published'`];
      const params: unknown[] = [];
      let idx = 1;

      if (type && ['software', 'ai_model', 'data'].includes(type)) {
        conditions.push(`marketplace_type = $${idx++}`);
        params.push(type);
      }
      if (category && category !== 'all') {
        conditions.push(`category = $${idx++}`);
        params.push(category);
      }
      if (q && q.trim()) {
        conditions.push(`(title ILIKE $${idx} OR summary ILIKE $${idx} OR description ILIKE $${idx})`);
        params.push(`%${q.trim().slice(0, 100)}%`);
        idx += 1;
      }
      if (maxPriceInr && Number(maxPriceInr) > 0) {
        conditions.push(`price_paise <= $${idx++}`);
        params.push(Math.round(Number(maxPriceInr) * 100));
      }

      let orderBy = 'created_at DESC';
      if (sort === 'price_asc') orderBy = 'price_paise ASC';
      if (sort === 'price_desc') orderBy = 'price_paise DESC';

      const result = await pgQuery<Record<string, unknown>>(
        `SELECT id, seller_uid, seller_name, marketplace_type, category, title, slug, summary,
                description, price_paise, currency, version, license_type, status,
                mongo_metadata_id, preview_urls, artifact_filename, artifact_checksum,
                artifact_size_bytes, created_at, updated_at
         FROM listings
         WHERE ${conditions.join(' AND ')}
         ORDER BY ${orderBy}
         LIMIT 60`,
        params
      );

      let enriched = result.rows;

      try {
        const idsByType: Record<'software' | 'ai_model' | 'data', string[]> = {
          software: [],
          ai_model: [],
          data: [],
        };
        for (const row of enriched) {
          const mt = String(row.marketplace_type) as 'software' | 'ai_model' | 'data';
          if (idsByType[mt]) idsByType[mt].push(String(row.id));
        }

        const metaMap = new Map<string, Record<string, unknown>>();
        if (idsByType.ai_model.length > 0) {
          const col = await getMongoCollection('ai_model_metadata');
          const docs = await col.find({ listingId: { $in: idsByType.ai_model } }).toArray();
          for (const d of docs) {
            metaMap.set(
              String(d.listingId),
              sanitizePublicMetadata('ai_model', d as unknown as Record<string, unknown>) || {}
            );
          }
        }
        if (idsByType.data.length > 0) {
          const col = await getMongoCollection('dataset_metadata');
          const docs = await col.find({ listingId: { $in: idsByType.data } }).toArray();
          for (const d of docs) {
            metaMap.set(
              String(d.listingId),
              sanitizePublicMetadata('data', d as unknown as Record<string, unknown>) || {}
            );
          }
        }
        if (idsByType.software.length > 0) {
          const col = await getMongoCollection('software_manifests');
          const docs = await col.find({ listingId: { $in: idsByType.software } }).toArray();
          for (const d of docs) {
            metaMap.set(String(d.listingId), d as unknown as Record<string, unknown>);
          }
        }

        enriched = enriched
          .map((row) => ({
            ...row,
            domain_metadata: metaMap.get(String(row.id)) || null,
          }))
          .filter((row) => {
            const dm = (row as { domain_metadata?: Record<string, unknown> | null }).domain_metadata;
            if (modelType && modelType !== 'all') {
              if (!dm || String(dm.modelType || '').toLowerCase() !== modelType.toLowerCase()) {
                return false;
              }
            }
            if (format && format !== 'all') {
              const fVal = String(dm?.modelFormat || dm?.format || '').toLowerCase();
              if (!fVal.includes(format.toLowerCase())) return false;
            }
            if (capability && capability !== 'all') {
              const caps = Array.isArray(dm?.capabilities)
                ? dm.capabilities.map((c) => String(c).toLowerCase())
                : [];
              if (!caps.some((c) => c.includes(capability.toLowerCase()))) return false;
            }
            if (datasetFormat && datasetFormat !== 'all') {
              const formats = Array.isArray(dm?.formats)
                ? dm.formats.map((f) => String(f).toLowerCase())
                : [String(dm?.datasetFormat || '').toLowerCase()];
              if (!formats.some((f) => f.includes(datasetFormat.toLowerCase()))) return false;
            }
            return true;
          });
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }

      res.json({ listings: enriched });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/marketplace/listings/:id', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID format.' });
        return;
      }
      const result = await pgQuery(`SELECT * FROM listings WHERE id = $1`, [id]);
      const listing = result.rows[0];
      if (!listing) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }

      let metadata: Record<string, unknown> | null = null;
      let latestReport: unknown = null;
      try {
        const colName =
          listing.marketplace_type === 'ai_model'
            ? 'ai_model_metadata'
            : listing.marketplace_type === 'data'
              ? 'dataset_metadata'
              : 'software_manifests';
        const metaCol = await getMongoCollection(colName);
        const rawMeta = (await metaCol.findOne({ listingId: id })) as Record<string, unknown> | null;
        metadata = sanitizePublicMetadata(String(listing.marketplace_type), rawMeta);
        const reportCol = await getMongoCollection('verification_reports');
        latestReport = await reportCol.findOne({ listingId: id }, { sort: { checkedAt: -1 } });
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }

      res.json({ listing, metadata, verificationReport: latestReport });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Seller Listing, Upload & Verification APIs
  // ---------------------------------------------------------------------------
  router.get('/seller/listings', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const result = await pgQuery<Record<string, unknown>>(
        `SELECT * FROM listings WHERE seller_uid = $1 ORDER BY updated_at DESC`,
        [u.uid]
      );
      let rows = result.rows;
      try {
        const idsByType: Record<'software' | 'ai_model' | 'data', string[]> = {
          software: [],
          ai_model: [],
          data: [],
        };
        for (const r of rows) {
          const mt = String(r.marketplace_type) as 'software' | 'ai_model' | 'data';
          if (idsByType[mt]) idsByType[mt].push(String(r.id));
        }
        const metaMap = new Map<string, Record<string, unknown>>();
        for (const [mt, colName] of [
          ['software', 'software_manifests'],
          ['ai_model', 'ai_model_metadata'],
          ['data', 'dataset_metadata'],
        ] as const) {
          if (idsByType[mt].length > 0) {
            const col = await getMongoCollection(colName);
            const docs = await col.find({ listingId: { $in: idsByType[mt] } }).toArray();
            for (const d of docs) {
              metaMap.set(String(d.listingId), d as unknown as Record<string, unknown>);
            }
          }
        }
        const allIds = rows.map((r) => String(r.id));
        const reportMap = new Map<string, Record<string, unknown>>();
        if (allIds.length > 0) {
          const reportCol = await getMongoCollection('verification_reports');
          const reps = await reportCol
            .find({ listingId: { $in: allIds } })
            .sort({ checkedAt: -1 })
            .toArray();
          for (const rep of reps) {
            const lid = String(rep.listingId);
            if (!reportMap.has(lid)) {
              reportMap.set(lid, rep as unknown as Record<string, unknown>);
            }
          }
        }
        rows = rows.map((r) => ({
          ...r,
          domain_metadata: metaMap.get(String(r.id)) || null,
          latest_report: reportMap.get(String(r.id)) || null,
        }));
      } catch (dbErr) {
        if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
      }
      res.json({ listings: rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/seller/sales', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const result = await pgQuery(
        `SELECT o.id, o.listing_id, l.title AS listing_title, l.marketplace_type,
                o.amount_paise, o.platform_fee_paise, o.seller_net_paise, o.currency,
                o.status, o.razorpay_order_id, o.razorpay_payment_id, o.verified_at, o.created_at
         FROM orders o
         JOIN listings l ON l.id = o.listing_id
         WHERE o.seller_uid = $1
         ORDER BY o.created_at DESC`,
        [u.uid]
      );
      res.json({ sales: result.rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/seller/listings', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const {
        marketplaceType,
        category,
        title,
        summary,
        description,
        priceInr,
        version,
        licenseType,
        metadata,
      } = req.body as {
        marketplaceType?: 'software' | 'ai_model' | 'data';
        category?: string;
        title?: string;
        summary?: string;
        description?: string;
        priceInr?: number;
        version?: string;
        licenseType?: string;
        metadata?: Record<string, unknown>;
      };

      if (!marketplaceType || !['software', 'ai_model', 'data'].includes(marketplaceType)) {
        res.status(400).json({ error: 'marketplaceType must be software, ai_model, or data.' });
        return;
      }
      if (!title || title.trim().length < 3 || title.trim().length > 120) {
        res.status(400).json({ error: 'Title must be 3–120 characters.' });
        return;
      }
      if (!summary || summary.trim().length < 10 || summary.trim().length > 260) {
        res.status(400).json({ error: 'Summary must be 10–260 characters.' });
        return;
      }
      if (!description || description.trim().length < 30) {
        res.status(400).json({ error: 'Description must be at least 30 characters.' });
        return;
      }
      const pricePaise = Math.round(Number(priceInr) * 100);
      if (!Number.isFinite(pricePaise) || pricePaise < 100) {
        res.status(400).json({ error: 'Minimum price is ₹1 (100 paise).' });
        return;
      }

      const listingId = crypto.randomUUID();
      const slugBase = title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      const slug = `${slugBase}-${listingId.slice(0, 6)}`;

      // Store flexible marketplace-specific document in MongoDB Atlas
      const cleanMetadata = sanitizeMongoDocument(metadata || {});
      const colName =
        marketplaceType === 'ai_model'
          ? 'ai_model_metadata'
          : marketplaceType === 'data'
            ? 'dataset_metadata'
            : 'software_manifests';
      const mongoCol = await getMongoCollection(colName);
      const mongoInsert = await mongoCol.insertOne({
        listingId,
        sellerUid: u.uid,
        marketplaceType,
        ...cleanMetadata,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      const inserted = await pgQuery(
        `INSERT INTO listings (
          id, seller_uid, seller_name, marketplace_type, category, title, slug,
          summary, description, price_paise, currency, version, license_type, status, mongo_metadata_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'INR', $11, $12, 'draft', $13)
        RETURNING *`,
        [
          listingId,
          u.uid,
          u.displayName,
          marketplaceType,
          (category || 'General').trim().slice(0, 60),
          title.trim(),
          slug,
          summary.trim(),
          description.trim(),
          pricePaise,
          (version || '1.0.0').trim().slice(0, 32),
          (licenseType || 'Commercial Single-Seat').trim().slice(0, 64),
          mongoInsert.insertedId.toString(),
        ]
      );

      await recordAuditLog({
        actorUid: u.uid,
        action: 'seller_create_listing',
        resourceType: 'listing',
        resourceId: listingId,
        ipHash: hashClientIp(req),
      });

      res.status(201).json({ listing: inserted.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/seller/listings/:id', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }

      const existing = await pgQuery<{ seller_uid: string; marketplace_type: string }>(
        `SELECT seller_uid, marketplace_type FROM listings WHERE id = $1`,
        [id]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      if (existing.rows[0].seller_uid !== u.uid) {
        res.status(403).json({ error: 'Only the listing owner can modify this listing.' });
        return;
      }

      const { title, summary, description, priceInr, version, licenseType, category, metadata } =
        req.body as {
          title?: string;
          summary?: string;
          description?: string;
          priceInr?: number;
          version?: string;
          licenseType?: string;
          category?: string;
          metadata?: Record<string, unknown>;
        };

      const pricePaise = priceInr !== undefined ? Math.round(Number(priceInr) * 100) : undefined;
      if (pricePaise !== undefined && (!Number.isFinite(pricePaise) || pricePaise < 100)) {
        res.status(400).json({ error: 'Price must be at least ₹1.' });
        return;
      }

      const updated = await pgQuery(
        `UPDATE listings SET
           title = COALESCE($2, title),
           summary = COALESCE($3, summary),
           description = COALESCE($4, description),
           price_paise = COALESCE($5, price_paise),
           version = COALESCE($6, version),
           license_type = COALESCE($7, license_type),
           category = COALESCE($8, category),
           status = CASE WHEN status = 'changes_requested' THEN 'draft' ELSE status END,
           updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          id,
          title?.trim() || null,
          summary?.trim() || null,
          description?.trim() || null,
          pricePaise ?? null,
          version?.trim() || null,
          licenseType?.trim() || null,
          category?.trim() || null,
        ]
      );

      if (metadata) {
        const colName =
          existing.rows[0].marketplace_type === 'ai_model'
            ? 'ai_model_metadata'
            : existing.rows[0].marketplace_type === 'data'
              ? 'dataset_metadata'
              : 'software_manifests';
        const col = await getMongoCollection(colName);
        await col.updateOne(
          { listingId: id },
          {
            $set: {
              ...sanitizeMongoDocument(metadata),
              updatedAt: new Date().toISOString(),
            },
          },
          { upsert: true }
        );
      }

      res.json({ listing: updated.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Upload handlers for Software, AI Model, Dataset, and Preview Screenshot
  const handleArtifactUpload =
    (kind: 'software' | 'ai_model' | 'data') =>
    (req: Request, res: Response) => {
      const uploader = createSecureUploader(kind).single('file');
      uploader(req, res, async (uploadErr) => {
        if (uploadErr) {
          res.status(400).json({ error: uploadErr.message });
          return;
        }
        try {
          const u = req.user!;
          const listingId = String(req.body.listingId || '');
          if (!isValidUuid(listingId)) {
            if (req.file) fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Valid listingId is required.' });
            return;
          }
          if (!req.file) {
            res.status(400).json({ error: 'No file uploaded.' });
            return;
          }

          const check = await pgQuery<{ seller_uid: string; marketplace_type: string }>(
            `SELECT seller_uid, marketplace_type FROM listings WHERE id = $1`,
            [listingId]
          );
          if (!check.rows[0] || check.rows[0].seller_uid !== u.uid) {
            fs.unlinkSync(req.file.path);
            res.status(403).json({ error: 'Unauthorized or listing not found.' });
            return;
          }
          if (check.rows[0].marketplace_type !== kind) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({ error: `Listing belongs to ${check.rows[0].marketplace_type}, not ${kind}.` });
            return;
          }

          const scan = await scanUploadedFile(req.file.path, kind);
          if (!scan.passed) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({
              error: `Security scan rejected uploaded ${kind} artifact: ${scan.findings.join(' ')}`,
              scan,
            });
            return;
          }

          const checksum = await computeFileSha256(req.file.path);
          const relName = path.basename(req.file.path);

          await pgQuery(
            `UPDATE listings
             SET artifact_filename = $2,
                 artifact_path = $3,
                 artifact_checksum = $4,
                 artifact_size_bytes = $5,
                 updated_at = NOW()
             WHERE id = $1`,
            [listingId, req.file.originalname, relName, checksum, req.file.size]
          );

          await recordAuditLog({
            actorUid: u.uid,
            action: `upload_${kind}_artifact`,
            resourceType: 'listing',
            resourceId: listingId,
            ipHash: hashClientIp(req),
            metadata: {
              filename: req.file.originalname,
              size: req.file.size,
              checksum,
              securityScan: scan,
            },
          });

          res.json({
            uploaded: true,
            filename: req.file.originalname,
            sizeBytes: req.file.size,
            checksumSha256: checksum,
            securityScan: scan,
          });
        } catch (err) {
          if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
          handleRouteError(res, err);
        }
      });
    };

  router.post('/seller/upload/software', requireAuth, uploadLimiter, handleArtifactUpload('software'));
  router.post('/seller/upload/ai-model', requireAuth, uploadLimiter, handleArtifactUpload('ai_model'));
  router.post('/seller/upload/dataset', requireAuth, uploadLimiter, handleArtifactUpload('data'));

  // Safe Dataset Sample Upload (strictly scanned for PII before preview storage)
  router.post(
    '/seller/upload/dataset-sample',
    requireAuth,
    uploadLimiter,
    (req: Request, res: Response) => {
      const uploader = createSecureUploader('data_sample').single('file');
      uploader(req, res, async (uploadErr) => {
        if (uploadErr) {
          res.status(400).json({ error: uploadErr.message });
          return;
        }
        try {
          const u = req.user!;
          const listingId = String(req.body.listingId || '');
          if (!isValidUuid(listingId) || !req.file) {
            if (req.file) fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Valid listingId and sample file are required.' });
            return;
          }

          const check = await pgQuery<{ seller_uid: string; marketplace_type: string }>(
            `SELECT seller_uid, marketplace_type FROM listings WHERE id = $1`,
            [listingId]
          );
          if (!check.rows[0] || check.rows[0].seller_uid !== u.uid) {
            fs.unlinkSync(req.file.path);
            res.status(403).json({ error: 'Unauthorized or listing not found.' });
            return;
          }
          if (check.rows[0].marketplace_type !== 'data') {
            fs.unlinkSync(req.file.path);
            res.status(400).json({ error: 'Dataset samples are only valid for Data Marketplace listings.' });
            return;
          }

          const scan = await scanUploadedFile(req.file.path, 'data_sample');
          if (!scan.passed) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({
              error: `Safe sample rejected by PII & security scanner: ${scan.findings.join(' ')}`,
              piiDetected: scan.piiDetected,
              scan,
            });
            return;
          }

          let safeSamplePreview;
          try {
            safeSamplePreview = await extractSafeDatasetSamplePreview(
              req.file.path,
              req.file.originalname
            );
          } catch (parseErr) {
            fs.unlinkSync(req.file.path);
            res.status(400).json({
              error:
                parseErr instanceof Error
                  ? `Unable to parse dataset sample (${parseErr.message}). Upload valid UTF-8 CSV, TSV, JSON, or JSONL.`
                  : 'Unable to parse dataset sample.',
            });
            return;
          }

          const checksum = await computeFileSha256(req.file.path);
          const relSampleName = path.basename(req.file.path);
          const col = await getMongoCollection('dataset_metadata');
          await col.updateOne(
            { listingId },
            {
              $set: {
                sampleFilename: req.file.originalname,
                samplePath: relSampleName,
                sampleSizeBytes: req.file.size,
                sampleChecksumSha256: checksum,
                safeSamplePreview,
                samplePiiScannedAt: scan.scannedAt,
                updatedAt: new Date().toISOString(),
              },
            },
            { upsert: true }
          );

          await recordAuditLog({
            actorUid: u.uid,
            action: 'upload_dataset_sample',
            resourceType: 'listing',
            resourceId: listingId,
            ipHash: hashClientIp(req),
            metadata: {
              filename: req.file.originalname,
              size: req.file.size,
              checksum,
              rowsPreviewed: safeSamplePreview.rows.length,
            },
          });

          res.json({
            uploaded: true,
            sampleFilename: req.file.originalname,
            sizeBytes: req.file.size,
            checksumSha256: checksum,
            safeSamplePreview,
          });
        } catch (err) {
          if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
          handleRouteError(res, err);
        }
      });
    }
  );

  // Preview screenshot & animated GIF uploader (raw bytes preserved up to 15 MB)
  router.post('/seller/upload/preview', requireAuth, uploadLimiter, (req: Request, res: Response) => {
    const uploader = createSecureUploader('preview').single('file');
    uploader(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message });
        return;
      }
      try {
        const u = req.user!;
        const listingId = String(req.body.listingId || '');
        if (!isValidUuid(listingId) || !req.file) {
          if (req.file) fs.unlinkSync(req.file.path);
          res.status(400).json({ error: 'Valid listingId and preview image/GIF file are required.' });
          return;
        }
        const check = await pgQuery<{ seller_uid: string; preview_urls: string[] }>(
          `SELECT seller_uid, preview_urls FROM listings WHERE id = $1`,
          [listingId]
        );
        if (!check.rows[0] || check.rows[0].seller_uid !== u.uid) {
          fs.unlinkSync(req.file.path);
          res.status(403).json({ error: 'Unauthorized or listing not found.' });
          return;
        }

        const previewScan = await scanUploadedFile(req.file.path, 'preview');
        if (!previewScan.passed) {
          fs.unlinkSync(req.file.path);
          res.status(400).json({
            error: `Preview failed security scan: ${previewScan.findings.join(' ')}`,
          });
          return;
        }

        const previewUrl = `/api/uploads/previews/${path.basename(req.file.path)}`;
        const currentPreviews = Array.isArray(check.rows[0].preview_urls)
          ? check.rows[0].preview_urls
          : [];
        const nextPreviews = [...currentPreviews, previewUrl].slice(0, 6);

        await pgQuery(
          `UPDATE listings SET preview_urls = $2::jsonb, updated_at = NOW() WHERE id = $1`,
          [listingId, JSON.stringify(nextPreviews)]
        );

        res.json({
          uploaded: true,
          previewUrl,
          previewUrls: nextPreviews,
          mimeSignature: previewScan.detectedMimeSignature,
          sizeBytes: req.file.size,
        });
      } catch (err) {
        if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        handleRouteError(res, err);
      }
    });
  });

  // Remove or replace seller uploaded primary artifact
  router.delete('/seller/listings/:id/artifact', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }
      const existing = await pgQuery<{ seller_uid: string; artifact_path: string | null }>(
        `SELECT seller_uid, artifact_path FROM listings WHERE id = $1`,
        [id]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      if (existing.rows[0].seller_uid !== u.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      if (existing.rows[0].artifact_path) {
        const baseDir = path.join(getUploadDir(), 'artifacts');
        const resolved = path.resolve(baseDir, existing.rows[0].artifact_path);
        if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      }

      const updated = await pgQuery(
        `UPDATE listings
         SET artifact_filename = NULL,
             artifact_path = NULL,
             artifact_checksum = NULL,
             artifact_size_bytes = 0,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id]
      );
      res.json({ removed: true, listing: updated.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Remove a specific preview screenshot / GIF from listing
  router.delete('/seller/listings/:id/preview', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const id = String(req.params.id);
      const previewUrl = String(req.body?.previewUrl || '');
      if (!isValidUuid(id) || !previewUrl) {
        res.status(400).json({ error: 'Valid listing ID and previewUrl are required.' });
        return;
      }
      const existing = await pgQuery<{ seller_uid: string; preview_urls: string[] }>(
        `SELECT seller_uid, preview_urls FROM listings WHERE id = $1`,
        [id]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      if (existing.rows[0].seller_uid !== u.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const currentPreviews = Array.isArray(existing.rows[0].preview_urls)
        ? existing.rows[0].preview_urls
        : [];
      const nextPreviews = currentPreviews.filter((url) => url !== previewUrl);

      const prefix = '/api/uploads/previews/';
      if (previewUrl.startsWith(prefix)) {
        const fname = previewUrl.slice(prefix.length);
        if (/^[a-zA-Z0-9_.\-]+$/.test(fname)) {
          const baseDir = path.join(getUploadDir(), 'previews');
          const resolved = path.resolve(baseDir, fname);
          if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
            fs.unlinkSync(resolved);
          }
        }
      }

      const updated = await pgQuery(
        `UPDATE listings SET preview_urls = $2::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, JSON.stringify(nextPreviews)]
      );
      res.json({ removed: true, previewUrls: nextPreviews, listing: updated.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // Remove uploaded safe dataset sample
  router.delete(
    '/seller/listings/:id/dataset-sample',
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const u = req.user!;
        const id = String(req.params.id);
        if (!isValidUuid(id)) {
          res.status(400).json({ error: 'Invalid listing ID.' });
          return;
        }
        const existing = await pgQuery<{ seller_uid: string }>(
          `SELECT seller_uid FROM listings WHERE id = $1`,
          [id]
        );
        if (!existing.rows[0]) {
          res.status(404).json({ error: 'Listing not found.' });
          return;
        }
        if (existing.rows[0].seller_uid !== u.uid) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }

        const col = await getMongoCollection('dataset_metadata');
        const doc = (await col.findOne({ listingId: id })) as Record<string, unknown> | null;
        if (doc?.samplePath && typeof doc.samplePath === 'string') {
          const baseDir = path.join(getUploadDir(), 'samples');
          const resolved = path.resolve(baseDir, doc.samplePath);
          if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
            fs.unlinkSync(resolved);
          }
        }

        await col.updateOne(
          { listingId: id },
          {
            $unset: {
              sampleFilename: '',
              samplePath: '',
              sampleSizeBytes: '',
              sampleChecksumSha256: '',
              safeSamplePreview: '',
              samplePiiScannedAt: '',
            },
            $set: { updatedAt: new Date().toISOString() },
          }
        );

        res.json({ removed: true });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  // Confined preview image & animated GIF serving
  router.get('/uploads/previews/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename);
    if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const baseDir = path.join(getUploadDir(), 'previews');
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Preview not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // ---------------------------------------------------------------------------
  // 6. Verification & Publishing Workflow
  // ---------------------------------------------------------------------------
  router.post('/verification/submit/:listingId', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const listingId = String(req.params.listingId);
      if (!isValidUuid(listingId)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }

      const listingRes = await pgQuery<{
        id: string;
        seller_uid: string;
        marketplace_type: 'software' | 'ai_model' | 'data';
        title: string;
        summary: string;
        description: string;
        price_paise: number;
        version: string;
        license_type: string;
        preview_urls: string[];
        artifact_path: string | null;
        artifact_checksum: string | null;
        artifact_filename: string | null;
      }>(`SELECT * FROM listings WHERE id = $1`, [listingId]);

      const listing = listingRes.rows[0];
      if (!listing) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      if (listing.seller_uid !== u.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const sellerRes = await pgQuery<{
        email_verified: boolean;
        mobile_verified: boolean;
      }>(`SELECT email_verified, mobile_verified FROM seller_verifications WHERE seller_uid = $1`, [
        u.uid,
      ]);
      const seller = sellerRes.rows[0];

      const colName =
        listing.marketplace_type === 'ai_model'
          ? 'ai_model_metadata'
          : listing.marketplace_type === 'data'
            ? 'dataset_metadata'
            : 'software_manifests';
      const metaCol = await getMongoCollection(colName);
      const metadata = (await metaCol.findOne({ listingId })) as Record<string, unknown> | null;

      // Real file security scan on uploaded artifact if present on disk
      let securityScanPassed = false;
      let securityScanDetail = 'No uploaded package found for magic-byte & security scanning.';
      if (listing.artifact_path) {
        const artifactsDir = path.join(getUploadDir(), 'artifacts');
        const resolvedArtifact = path.resolve(artifactsDir, listing.artifact_path);
        if (resolvedArtifact.startsWith(artifactsDir + path.sep) && fs.existsSync(resolvedArtifact)) {
          const scanResult = await scanUploadedFile(resolvedArtifact, listing.marketplace_type);
          securityScanPassed = scanResult.passed;
          securityScanDetail = scanResult.passed
            ? `Passed magic-byte (${scanResult.detectedMimeSignature}), credential, and compliance scan (${scanResult.scannedBytes} bytes inspected).`
            : `Security/compliance findings: ${scanResult.findings.join(' ')}`;
        }
      }

      const isAiSecureEndpoint =
        listing.marketplace_type === 'ai_model' &&
        metadata?.deliveryType === 'secure_endpoint' &&
        (Boolean(String(metadata?.endpointUrl || '').trim()) ||
          Boolean(String(metadata?.repositoryAccessUrl || '').trim()));

      // Deterministic domain-aware verification rules
      const checks: Array<{ name: string; passed: boolean; detail: string }> = [
        {
          name: 'Seller Email Verification',
          passed: Boolean(seller?.email_verified || u.emailVerified),
          detail: seller?.email_verified || u.emailVerified
            ? 'Seller email verified.'
            : 'Verify seller email before publishing.',
        },
        listing.marketplace_type === 'ai_model'
          ? {
              name: 'Model Delivery (File Upload OR Secure Endpoint)',
              passed:
                Boolean(listing.artifact_checksum && listing.artifact_filename) ||
                isAiSecureEndpoint,
              detail: listing.artifact_checksum
                ? `Model package verified (SHA-256 ${listing.artifact_checksum.slice(0, 12)}...).`
                : isAiSecureEndpoint
                  ? 'Gated endpoint/repository delivery configured (locked until verified purchase).'
                  : 'Upload a model package file OR configure gated endpoint/repository delivery details.',
            }
          : {
              name: 'Artifact Checksum & Package',
              passed: Boolean(listing.artifact_checksum && listing.artifact_filename),
              detail: listing.artifact_checksum
                ? `SHA-256 verified (${listing.artifact_checksum.slice(0, 12)}...).`
                : 'Upload the primary software or dataset package.',
            },
        listing.marketplace_type === 'ai_model' && !listing.artifact_path && isAiSecureEndpoint
          ? {
              name: 'Endpoint Delivery & Ownership Check',
              passed: Boolean(
                /^https:\/\//i.test(
                  String(metadata?.endpointUrl || metadata?.repositoryAccessUrl || '')
                )
              ),
              detail: /^https:\/\//i.test(
                String(metadata?.endpointUrl || metadata?.repositoryAccessUrl || '')
              )
                ? 'HTTPS endpoint / repository delivery URL validated.'
                : 'Secure endpoint or repository URL must use HTTPS.',
            }
          : {
              name: 'Artifact Security & Content Scan',
              passed: securityScanPassed,
              detail: securityScanDetail,
            },
        {
          name: 'Preview Media (Image / Animated GIF)',
          passed: Array.isArray(listing.preview_urls) && listing.preview_urls.length > 0,
          detail:
            Array.isArray(listing.preview_urls) && listing.preview_urls.length > 0
              ? `${listing.preview_urls.length} preview image/GIF asset(s) attached.`
              : 'Upload at least one preview screenshot or animated GIF (up to 15 MB).',
        },
        {
          name: 'Semantic Version & License',
          passed:
            /^\d+\.\d+\.\d+/.test(listing.version) &&
            listing.license_type.trim().length >= 3 &&
            listing.description.trim().length >= 40,
          detail: 'Valid SemVer version, license declaration, and >= 40-char technical description.',
        },
        {
          name: 'MongoDB Technical Metadata',
          passed: Boolean(metadata),
          detail: metadata
            ? `Structured metadata verified in MongoDB (${colName}).`
            : 'Technical metadata record missing.',
        },
      ];

      if (listing.marketplace_type === 'ai_model') {
        const rightsDeclared = Boolean(
          metadata?.ownershipDeclared === true && String(metadata?.distributionRights || '').trim().length >= 3
        );
        checks.push({
          name: 'AI Model Ownership & Distribution Rights',
          passed: rightsDeclared,
          detail: rightsDeclared
            ? `Declared distribution rights: ${String(metadata?.distributionRights)}`
            : 'Confirm model ownership attestation and distribution rights in model metadata.',
        });
      }

      if (listing.marketplace_type === 'data') {
        const hasProvenance = Boolean(
          String(metadata?.dataSource || '').trim().length >= 3 &&
            String(metadata?.distributionRights || '').trim().length >= 3
        );
        const hasSafeSample = Boolean(metadata?.safeSamplePreview && metadata?.sampleFilename);
        const piiAttested = metadata?.piiRedacted === true;
        checks.push(
          {
            name: 'Dataset Source & Distribution Rights',
            passed: hasProvenance,
            detail: hasProvenance
              ? `Source: ${String(metadata?.dataSource)} · Rights: ${String(metadata?.distributionRights)}`
              : 'Declare dataset origin/source and commercial distribution rights.',
          },
          {
            name: 'Safe Sample Preview & PII Clearance',
            passed: hasSafeSample && piiAttested && securityScanPassed,
            detail:
              hasSafeSample && piiAttested
                ? `Safe sample (${String(metadata?.sampleFilename)}) verified & strict PII check passed.`
                : 'Upload a PII-free safe sample file (CSV/JSON) and confirm PII compliance attestation.',
          }
        );
      }

      // Check AI Verification Models (only invoke if configured & tested!)
      const aiStates = listAiModelStates();
      const targetModelId =
        listing.marketplace_type === 'software'
          ? 'code-security-auditor'
          : listing.marketplace_type === 'ai_model'
            ? 'model-card-evaluator'
            : 'dataset-schema-profiler';
      const targetAi = aiStates.find((m) => m.id === targetModelId);

      let aiVerificationNote: Record<string, unknown>;
      if (targetAi?.active) {
        const aiResult = await invokeAiModel(targetModelId, {
          prompt: `Perform a structured technical verification review for this ${listing.marketplace_type} listing. Flag any missing compliance or security details.`,
          context: {
            title: listing.title,
            version: listing.version,
            licenseType: listing.license_type,
            summary: listing.summary,
            metadata: sanitizePublicMetadata(listing.marketplace_type, metadata),
          },
        });
        aiVerificationNote = {
          status: 'completed',
          modelId: aiResult.modelId,
          provider: aiResult.provider,
          modelIdentifier: aiResult.modelIdentifier,
          analysis: aiResult.output,
          tokens: aiResult.tokens,
          latencyMs: aiResult.latencyMs,
        };
      } else {
        aiVerificationNote = {
          status: 'setup_required',
          modelId: targetModelId,
          message: 'Setup Required — AI model is not configured.',
        };
      }

      const detectedIssues = checks.filter((c) => !c.passed).map((c) => `${c.name}: ${c.detail}`);
      const overallStatus = detectedIssues.length === 0 ? 'approved' : 'changes_requested';

      const reportCol = await getMongoCollection('verification_reports');
      const reportDoc = {
        listingId,
        listingTitle: listing.title,
        sellerUid: u.uid,
        marketplaceType: listing.marketplace_type,
        overallStatus,
        checks,
        detectedIssues,
        aiReview: aiVerificationNote,
        checkedAt: new Date().toISOString(),
      };
      await reportCol.insertOne(reportDoc);

      await pgQuery(`UPDATE listings SET status = $2, updated_at = NOW() WHERE id = $1`, [
        listingId,
        overallStatus,
      ]);

      await pgQuery(
        `INSERT INTO notifications_outbox (recipient_uid, type, title, message, link_target)
         VALUES ($1, 'verification', $2, $3, 'seller-listings')`,
        [
          u.uid,
          overallStatus === 'approved'
            ? `Verification Approved: ${listing.title}`
            : `Changes Requested: ${listing.title}`,
          overallStatus === 'approved'
            ? 'All required checks passed. You can now publish your listing.'
            : `${detectedIssues.length} issue(s) detected: ${detectedIssues.join(' | ')}`,
        ]
      );

      res.json({ report: reportDoc, status: overallStatus });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/verification/my-reports', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const reportCol = await getMongoCollection('verification_reports');
      const reports = await reportCol
        .find({ sellerUid: u.uid })
        .sort({ checkedAt: -1 })
        .limit(40)
        .toArray();
      res.json({ reports });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post(
    '/verification/ai-analyze/:listingId',
    requireAuth,
    aiLimiter,
    async (req: Request, res: Response) => {
      try {
        const u = req.user!;
        const listingId = String(req.params.listingId);
        const { modelId } = req.body as { modelId?: string };
        if (!isValidUuid(listingId)) {
          res.status(400).json({ error: 'Invalid listing ID.' });
          return;
        }
        const listingRes = await pgQuery<{
          id: string;
          seller_uid: string;
          marketplace_type: 'software' | 'ai_model' | 'data';
          title: string;
          summary: string;
          description: string;
          version: string;
          license_type: string;
        }>(`SELECT id, seller_uid, marketplace_type, title, summary, description, version, license_type FROM listings WHERE id = $1`, [listingId]);
        const listing = listingRes.rows[0];
        if (!listing) {
          res.status(404).json({ error: 'Listing not found.' });
          return;
        }
        if (listing.seller_uid !== u.uid) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }

        const chosenModelId =
          modelId ||
          (listing.marketplace_type === 'software'
            ? 'code-security-auditor'
            : listing.marketplace_type === 'ai_model'
              ? 'model-card-evaluator'
              : 'dataset-schema-profiler');

        const result = await invokeAiModel(chosenModelId, {
          prompt: `Run a VARKYRO marketplace verification audit for "${listing.title}" (${listing.marketplace_type}, v${listing.version}, license: ${listing.license_type}). Identify risks, security checks, and improvements.`,
          context: {
            summary: listing.summary,
            description: listing.description.slice(0, 1200),
          },
        });
        res.json({ analysis: result });
      } catch (err) {
        handleRouteError(res, err);
      }
    }
  );

  router.get('/verification/reports/:listingId', requireAuth, async (req: Request, res: Response) => {
    try {
      const listingId = String(req.params.listingId);
      if (!isValidUuid(listingId)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }
      const reportCol = await getMongoCollection('verification_reports');
      const reports = await reportCol
        .find({ listingId })
        .sort({ checkedAt: -1 })
        .limit(10)
        .toArray();
      res.json({ reports });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/seller/listings/:id/publish', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }
      const existing = await pgQuery<{ seller_uid: string; status: string }>(
        `SELECT seller_uid, status FROM listings WHERE id = $1`,
        [id]
      );
      if (!existing.rows[0]) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      if (existing.rows[0].seller_uid !== u.uid) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      if (existing.rows[0].status !== 'approved') {
        res.status(400).json({
          error: 'Listing must pass verification (status: approved) before publishing.',
        });
        return;
      }
      const updated = await pgQuery(
        `UPDATE listings SET status = 'published', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id]
      );
      res.json({ listing: updated.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 7. Razorpay Payment, Order & Webhook Verification
  // ---------------------------------------------------------------------------
  router.post('/payments/razorpay/create-order', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const { listingId } = req.body as { listingId?: string };
      if (!listingId || !isValidUuid(listingId)) {
        res.status(400).json({ error: 'Valid listingId is required.' });
        return;
      }
      if (!isRazorpayConfigured()) {
        res.status(503).json({
          status: 'setup_required',
          service: 'Razorpay',
          error: 'Setup Required — RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured.',
        });
        return;
      }

      const listingRes = await pgQuery<{
        id: string;
        seller_uid: string;
        title: string;
        price_paise: number;
        currency: string;
        status: string;
      }>(
        `SELECT id, seller_uid, title, price_paise, currency, status FROM listings WHERE id = $1`,
        [listingId]
      );
      const listing = listingRes.rows[0];
      if (!listing || listing.status !== 'published') {
        res.status(404).json({ error: 'Published listing not found.' });
        return;
      }
      if (listing.seller_uid === buyer.uid) {
        res.status(400).json({ error: 'Sellers cannot purchase their own listing.' });
        return;
      }

      const amountPaise = listing.price_paise;
      const platformFeePaise = Math.round(amountPaise * 0.1); // 10% marketplace fee
      const sellerNetPaise = amountPaise - platformFeePaise;
      const receipt = `vk_${listing.id.slice(0, 8)}_${Date.now().toString(36)}`;

      const rzpOrder = await createRazorpayOrder({
        amountPaise,
        currency: listing.currency || 'INR',
        receipt,
        notes: {
          listingId: listing.id,
          buyerUid: buyer.uid,
          sellerUid: listing.seller_uid,
        },
      });

      const orderRes = await pgQuery<{ id: string }>(
        `INSERT INTO orders (
          buyer_uid, seller_uid, listing_id, razorpay_order_id,
          amount_paise, platform_fee_paise, seller_net_paise, currency, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'created')
        RETURNING id`,
        [
          buyer.uid,
          listing.seller_uid,
          listing.id,
          rzpOrder.id,
          amountPaise,
          platformFeePaise,
          sellerNetPaise,
          rzpOrder.currency,
        ]
      );

      res.status(201).json({
        orderId: orderRes.rows[0].id,
        razorpayOrderId: rzpOrder.id,
        razorpayKeyId: getRazorpayPublicKeyId(),
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
        listingTitle: listing.title,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/payments/razorpay/verify', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      };

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        res.status(400).json({ error: 'Missing Razorpay verification fields.' });
        return;
      }

      const orderRes = await pgQuery<{
        id: string;
        buyer_uid: string;
        amount_paise: number;
        currency: string;
      }>(
        `SELECT id, buyer_uid, amount_paise, currency FROM orders WHERE razorpay_order_id = $1`,
        [razorpay_order_id]
      );
      const order = orderRes.rows[0];
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (order.buyer_uid !== buyer.uid) {
        res.status(403).json({ error: 'Forbidden: Order belongs to a different user.' });
        return;
      }

      const sigValid = verifyRazorpayPaymentSignature({
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
      });
      if (!sigValid) {
        await pgQuery(`UPDATE orders SET status = 'failed' WHERE id = $1`, [order.id]);
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }

      // Confirm payment state directly from Razorpay API
      const payment = await fetchRazorpayPayment(razorpay_payment_id);
      if (
        payment.order_id !== razorpay_order_id ||
        payment.amount !== order.amount_paise ||
        !['captured', 'authorized'].includes(payment.status)
      ) {
        await pgQuery(`UPDATE orders SET status = 'pending' WHERE id = $1`, [order.id]);
        res.status(400).json({
          error: `Payment not verified/captured on Razorpay (status: ${payment.status}).`,
        });
        return;
      }

      const settlement = await settleVerifiedPayment({
        orderId: order.id,
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
        ipHash: hashClientIp(req),
      });

      void dispatchSettlementEmails(settlement);

      res.json({ verified: true, ...settlement });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 8. Buyer Orders, Access, Seller Contact, Certificates & Notifications
  // ---------------------------------------------------------------------------
  router.get('/buyer/orders', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const result = await pgQuery(
        `SELECT o.*, l.title AS listing_title, l.marketplace_type, l.version, l.license_type,
                pa.id AS access_id, pa.download_count, pa.revoked_at
         FROM orders o
         JOIN listings l ON l.id = o.listing_id
         LEFT JOIN product_access pa ON pa.order_id = o.id
         WHERE o.buyer_uid = $1
         ORDER BY o.created_at DESC`,
        [buyer.uid]
      );
      res.json({ orders: result.rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/buyer/purchases', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const result = await pgQuery(
        `SELECT pa.id AS access_id, pa.granted_at, pa.download_count,
                o.id AS order_id, o.amount_paise, o.currency, o.verified_at,
                l.id AS listing_id, l.title, l.marketplace_type, l.version, l.license_type,
                l.artifact_filename, l.artifact_checksum, l.seller_uid, l.seller_name
         FROM product_access pa
         JOIN orders o ON o.id = pa.order_id
         JOIN listings l ON l.id = pa.listing_id
         WHERE pa.buyer_uid = $1 AND o.status = 'paid_verified' AND pa.revoked_at IS NULL
         ORDER BY pa.granted_at DESC`,
        [buyer.uid]
      );
      res.json({ purchases: result.rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/purchases/:listingId/access', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const listingId = String(req.params.listingId);
      if (!isValidUuid(listingId)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }

      const accessRes = await pgQuery<{
        access_id: string;
        marketplace_type: 'software' | 'ai_model' | 'data';
        title: string;
        version: string;
        artifact_path: string | null;
        artifact_filename: string | null;
        artifact_checksum: string | null;
      }>(
        `SELECT pa.id AS access_id, l.marketplace_type, l.title, l.version,
                l.artifact_path, l.artifact_filename, l.artifact_checksum
         FROM product_access pa
         JOIN orders o ON o.id = pa.order_id
         JOIN listings l ON l.id = pa.listing_id
         WHERE pa.buyer_uid = $1
           AND pa.listing_id = $2
           AND o.status = 'paid_verified'
           AND pa.revoked_at IS NULL
         LIMIT 1`,
        [buyer.uid, listingId]
      );

      const grant = accessRes.rows[0];
      if (!grant) {
        res.status(403).json({
          error: 'Access denied. Verified payment is required before revealing delivery details.',
        });
        return;
      }

      let endpointAccess: Record<string, unknown> | null = null;
      if (grant.marketplace_type === 'ai_model') {
        try {
          const col = await getMongoCollection('ai_model_metadata');
          const meta = (await col.findOne({ listingId })) as Record<string, unknown> | null;
          if (meta && meta.deliveryType === 'secure_endpoint') {
            endpointAccess = {
              deliveryType: meta.deliveryType,
              endpointUrl: meta.endpointUrl || null,
              repositoryAccessUrl: meta.repositoryAccessUrl || null,
              endpointAuthInstructions: meta.endpointAuthInstructions || null,
              apiKeyHeaderHint: meta.apiKeyHeaderHint || null,
              accessNotes: meta.accessNotes || null,
            };
          }
        } catch (dbErr) {
          if (!(dbErr instanceof SetupRequiredError)) throw dbErr;
        }
      }

      res.json({
        accessGranted: true,
        listingId,
        title: grant.title,
        version: grant.version,
        marketplaceType: grant.marketplace_type,
        downloadAvailable: Boolean(grant.artifact_path),
        artifactFilename: grant.artifact_filename,
        artifactChecksum: grant.artifact_checksum,
        endpointAccess,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/purchases/:listingId/download', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const listingId = String(req.params.listingId);
      if (!isValidUuid(listingId)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }

      const accessRes = await pgQuery<{
        access_id: string;
        artifact_path: string | null;
        artifact_filename: string | null;
      }>(
        `SELECT pa.id AS access_id, l.artifact_path, l.artifact_filename
         FROM product_access pa
         JOIN orders o ON o.id = pa.order_id
         JOIN listings l ON l.id = pa.listing_id
         WHERE pa.buyer_uid = $1
           AND pa.listing_id = $2
           AND o.status = 'paid_verified'
           AND pa.revoked_at IS NULL
         LIMIT 1`,
        [buyer.uid, listingId]
      );
      const grant = accessRes.rows[0];
      if (!grant) {
        res.status(403).json({
          error: 'Access denied. Verified payment is required before accessing this product.',
        });
        return;
      }
      if (!grant.artifact_path) {
        res.status(404).json({ error: 'Artifact file not found on storage.' });
        return;
      }

      const baseDir = path.join(getUploadDir(), 'artifacts');
      const resolved = path.resolve(baseDir, grant.artifact_path);
      if (!resolved.startsWith(baseDir + path.sep) || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Artifact file missing on server.' });
        return;
      }

      await pgQuery(
        `UPDATE product_access SET download_count = download_count + 1 WHERE id = $1`,
        [grant.access_id]
      );
      res.download(resolved, grant.artifact_filename || path.basename(resolved));
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/seller-contact/:listingId', requireAuth, async (req: Request, res: Response) => {
    try {
      const buyer = req.user!;
      const listingId = String(req.params.listingId);
      if (!isValidUuid(listingId)) {
        res.status(400).json({ error: 'Invalid listing ID.' });
        return;
      }

      const grantRes = await pgQuery<{ seller_uid: string }>(
        `SELECT o.seller_uid
         FROM orders o
         JOIN product_access pa ON pa.order_id = o.id
         WHERE o.buyer_uid = $1 AND o.listing_id = $2 AND o.status = 'paid_verified' AND pa.revoked_at IS NULL
         LIMIT 1`,
        [buyer.uid, listingId]
      );
      if (!grantRes.rows[0]) {
        res.status(403).json({
          disclosed: false,
          error: 'Seller contact is only disclosed after verified payment.',
        });
        return;
      }

      const sellerRes = await pgQuery<{
        display_name: string;
        contact_visibility: string;
        support_email: string | null;
        support_phone: string | null;
        email: string;
      }>(
        `SELECT display_name, contact_visibility, support_email, support_phone, email
         FROM seller_verifications WHERE seller_uid = $1`,
        [grantRes.rows[0].seller_uid]
      );
      const seller = sellerRes.rows[0];
      if (!seller || seller.contact_visibility !== 'after_purchase') {
        res.json({
          disclosed: false,
          reason: 'Seller privacy settings keep direct contact hidden.',
        });
        return;
      }

      res.json({
        disclosed: true,
        sellerName: seller.display_name,
        supportEmail: seller.support_email || seller.email,
        supportPhone: seller.support_phone || null,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/certificates', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const result = await pgQuery(
        `SELECT c.*, l.title AS listing_title, l.marketplace_type, l.version, l.license_type,
                o.amount_paise, o.currency, o.razorpay_payment_id, o.verified_at
         FROM certificates c
         JOIN listings l ON l.id = c.listing_id
         JOIN orders o ON o.id = c.order_id
         WHERE c.recipient_uid = $1 AND o.status = 'paid_verified'
         ORDER BY c.issued_at DESC`,
        [u.uid]
      );
      res.json({ certificates: result.rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/certificates/verify/:certificateNumber', async (req: Request, res: Response) => {
    try {
      const certNum = String(req.params.certificateNumber).trim();
      const result = await pgQuery(
        `SELECT c.certificate_number, c.recipient_role, c.verification_hash, c.issued_at,
                l.title AS listing_title, l.marketplace_type, l.version, l.license_type,
                o.status AS order_status, o.verified_at
         FROM certificates c
         JOIN listings l ON l.id = c.listing_id
         JOIN orders o ON o.id = c.order_id
         WHERE c.certificate_number = $1 AND o.status = 'paid_verified'`,
        [certNum]
      );
      if (!result.rows[0]) {
        res.status(404).json({ valid: false, error: 'Certificate not found or order not verified.' });
        return;
      }
      res.json({ valid: true, certificate: result.rows[0] });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.get('/notifications', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const result = await pgQuery(
        `SELECT * FROM notifications_outbox WHERE recipient_uid = $1 ORDER BY created_at DESC LIMIT 30`,
        [u.uid]
      );
      res.json({ notifications: result.rows });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: Request, res: Response) => {
    try {
      const u = req.user!;
      const id = String(req.params.id);
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }
      await pgQuery(
        `UPDATE notifications_outbox SET read = TRUE WHERE id = $1 AND recipient_uid = $2`,
        [id, u.uid]
      );
      res.json({ read: true });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // ---------------------------------------------------------------------------
  // 9. Eight AI Model Services API
  // ---------------------------------------------------------------------------
  router.get('/ai/registry', (_req: Request, res: Response) => {
    res.json({ models: listAiModelStates() });
  });

  router.post('/ai/models/:modelId/test', requireAuth, aiLimiter, async (req: Request, res: Response) => {
    try {
      const modelId = String(req.params.modelId);
      const updated = await testAiModelConnection(modelId);
      res.json({ tested: true, model: updated });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  router.post('/ai/models/:modelId/invoke', requireAuth, aiLimiter, async (req: Request, res: Response) => {
    try {
      const modelId = String(req.params.modelId);
      const { prompt, context } = req.body as {
        prompt?: string;
        context?: Record<string, unknown>;
      };
      const result = await invokeAiModel(modelId, {
        prompt: prompt || '',
        context,
      });
      res.json({ result });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  return router;
}

/**
 * Razorpay Webhook handler — must be mounted with express.raw({ type: 'application/json' })
 */
export async function razorpayWebhookHandler(req: Request, res: Response): Promise<void> {
  try {
    const sig = req.headers['x-razorpay-signature'];
    if (typeof sig !== 'string' || !Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Invalid webhook signature or raw payload.' });
      return;
    }

    const valid = verifyRazorpayWebhookSignature(req.body, sig);
    if (!valid) {
      res.status(400).json({ error: 'Webhook HMAC signature verification failed.' });
      return;
    }

    const event = JSON.parse(req.body.toString('utf8')) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            status?: string;
          };
        };
      };
    };

    const paymentEntity = event.payload?.payment?.entity;
    if (!paymentEntity?.order_id || !paymentEntity?.id) {
      res.json({ received: true });
      return;
    }

    const orderRes = await pgQuery<{ id: string; amount_paise: number }>(
      `SELECT id, amount_paise FROM orders WHERE razorpay_order_id = $1`,
      [paymentEntity.order_id]
    );
    const order = orderRes.rows[0];
    if (!order) {
      res.json({ received: true, ignored: 'Order not found' });
      return;
    }

    if (event.event === 'payment.captured' && paymentEntity.amount === order.amount_paise) {
      const settlement = await settleVerifiedPayment({
        orderId: order.id,
        razorpayOrderId: paymentEntity.order_id,
        razorpayPaymentId: paymentEntity.id,
        razorpaySignature: null,
        eventId: event.event,
        ipHash: hashClientIp(req),
      });
      void dispatchSettlementEmails(settlement);
    } else if (event.event === 'payment.failed') {
      await pgQuery(
        `UPDATE orders SET status = 'failed' WHERE id = $1 AND status != 'paid_verified'`,
        [order.id]
      );
    } else if (event.event === 'refund.processed') {
      await pgQuery(`UPDATE orders SET status = 'refunded' WHERE id = $1`, [order.id]);
      await pgQuery(`UPDATE product_access SET revoked_at = NOW() WHERE order_id = $1`, [order.id]);
    }

    res.json({ received: true });
  } catch (err) {
    handleRouteError(res, err);
  }
}
