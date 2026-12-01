# VARKYRO — Multi-Database Architecture, API, Payments, AI Registry & Deployment Guide

## 1. Database Ownership & Free-Tier Limits

VARKYRO strictly separates data ownership across three databases with zero cross-database duplication of transactional records:

| Service | Data Ownership | Free-Tier Configuration & Limits |
| :--- | :--- | :--- |
| **Firebase Firestore** | Public profiles (`users_public`), isolated PII (`users_private`), user notifications (`notifications`), non-transactional UI preferences (`account_preferences`) | **Spark Plan**: 1 GiB stored data, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day, 10 GiB/month egress. *Not unlimited.* |
| **Supabase PostgreSQL** | Transactional ledger & state: `listings`, `seller_verifications`, `orders`, `transactions`, `product_access`, `certificates`, `audit_logs`, `auth_accounts` | **Free Plan**: 500 MB PostgreSQL storage, 5 GB egress/month, 50,000 MAUs, max 2 active projects (pauses after 7 days inactivity). *Not unlimited.* |
| **MongoDB Atlas** | Flexible document metadata & analysis: `ai_model_metadata`, `dataset_metadata`, `software_manifests`, `verification_reports` | **M0 Free Cluster**: 512 MB storage, shared RAM, max 100 concurrent connections, 100 operations/second. *Not unlimited.* |
| **Resend Email** | Transactional order, certificate, and password recovery emails | **Free Plan**: 3,000 emails/month, 100 emails/day, single sending domain. *Not unlimited.* |

## 2. Environment Variables Required

Copy `.env.example` to your server environment / Secrets manager (never expose secrets with `VITE_`):

- **Centralized Domain**: `PUBLIC_APP_URL` (overrides runtime `APP_URL` across Homepage, Backend API, OAuth callbacks, email links, certificates, and Razorpay URLs)
- **Supabase PostgreSQL**: `DATABASE_URL` (PostgreSQL URI with SSL), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- **MongoDB Atlas**: `MONGODB_URI`, `MONGODB_DB_NAME=varkyro`
- **Firebase**: Provisioned via `firebase-applet-config.json` (client config + project ID for server-side ID token verification)
- **Google OAuth 2.0**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Microsoft OAuth 2.0**: `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID=common`
- **Razorpay**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Transactional Email**: `RESEND_API_KEY`, `EMAIL_FROM`
- **AI Registry**: `GEMINI_API_KEY` and optional per-role overrides `AI_MODEL_<1..8>_PROVIDER`, `AI_MODEL_<1..8>_MODEL`, `AI_MODEL_<1..8>_ENDPOINT`, `AI_MODEL_<1..8>_API_KEY`
- **Storage**: `UPLOAD_STORAGE_DIR=./uploads`, `MAX_UPLOAD_BYTES=52428800`

## 3. Database Connection Setup

1. **Supabase PostgreSQL**: Run `supabase/schema.sql` in the Supabase SQL Editor (or allow the backend adapter's idempotent `ensurePostgresSchema()` bootstrap on startup once `DATABASE_URL` is configured).
2. **MongoDB Atlas**: Create an M0 cluster, whitelist your server egress IP, create a least-privilege database user (`readWrite` on `varkyro`), and paste `MONGODB_URI`.
3. **Firebase Firestore**: Deploy `firestore.rules` (included in repo and deployed via `DeployRules`). Enable Google Sign-In, Microsoft (`microsoft.com`), and Email/Password providers in Firebase Authentication Console.

## 4. Razorpay & Webhook Configuration

1. Create API Keys (`RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`) in Razorpay Dashboard (Test Mode first, then Live Mode).
2. Configure Webhook URL: `<CANONICAL_APP_URL>/api/webhooks/razorpay`
3. Subscribe to events: `payment.captured`, `payment.failed`, `refund.processed`.
4. Copy the Webhook Secret into `RAZORPAY_WEBHOOK_SECRET`.
5. **Trust Boundary**: Orders, fees, signatures (`HMAC-SHA256`), and payment capture checks run exclusively on the backend. Access and certificates are never granted from frontend callbacks alone.

## 5. Eight AI Model Services

Each of the 8 AI roles (`code-security-auditor`, `model-card-evaluator`, `dataset-schema-profiler`, `listing-compliance-gate`, `semantic-catalog-embedder`, `documentation-synthesizer`, `pricing-market-analyst`, `verification-remediation-coach`) remains in **`Setup Required — AI model is not configured.`** state until its provider credentials are set and a live connectivity test succeeds via `/api/ai/models/:modelId/test`.

## 6. OAuth Callback URLs, Demo Workspace Isolation & Deployment

- **Google Cloud Console Redirect URI**: `<CANONICAL_APP_URL>/api/auth/oauth/google/callback`
- **Microsoft Azure App Registration Redirect URI**: `<CANONICAL_APP_URL>/api/auth/oauth/microsoft/callback`
- **OAuth Readiness**: A provider is never reported as `Active (Verified OAuth Login)` until server secrets are set and a real OAuth sign-in succeeds.
- **Demo Workspace Isolation**: Demo sessions receive a `vkdemo.*` sandbox token rejected with HTTP `403` by `requireAuth` on all protected backend routes. Demo users only see in-memory sample listings and cannot access real user accounts, seller files, Razorpay charges, AI provider keys, or official certificates.
- **Production**: Set `PUBLIC_APP_URL`, build with `npm run build`, serve with `npm run start` (`tsx server.ts`) behind HTTPS with `trust proxy` enabled.
- **Verification Gate**: Do not declare production readiness until `GET /api/system/readiness` confirms live connections for Firestore, Supabase PostgreSQL, MongoDB Atlas, Razorpay, `PUBLIC_APP_URL`, and tested AI providers.
