-- ==============================================================================
-- VARKYRO — Supabase PostgreSQL Transactional Schema
-- Owns: listings, seller_verifications, orders, transactions, product_access,
--       certificates, audit_logs, auth_accounts (when email/password used)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS auth_accounts (
  uid TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  display_name TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  mobile_number TEXT,
  mobile_verified BOOLEAN NOT NULL DEFAULT FALSE,
  active_role TEXT NOT NULL DEFAULT 'both' CHECK (active_role IN ('buyer', 'seller', 'both')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_verifications (
  seller_uid TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  mobile_number TEXT,
  mobile_verified BOOLEAN NOT NULL DEFAULT FALSE,
  kyc_status TEXT NOT NULL DEFAULT 'pending' CHECK (kyc_status IN ('pending', 'verified', 'rejected')),
  contact_visibility TEXT NOT NULL DEFAULT 'after_purchase' CHECK (contact_visibility IN ('after_purchase', 'hidden')),
  support_email TEXT,
  support_phone TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_uid TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  marketplace_type TEXT NOT NULL CHECK (marketplace_type IN ('software', 'ai_model', 'data')),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 100),
  currency TEXT NOT NULL DEFAULT 'INR',
  version TEXT NOT NULL,
  license_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_verification', 'changes_requested', 'approved', 'published', 'suspended')),
  mongo_metadata_id TEXT,
  preview_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifact_filename TEXT,
  artifact_path TEXT,
  artifact_checksum TEXT,
  artifact_size_bytes BIGINT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listings_marketplace_status ON listings (marketplace_type, status);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings (seller_uid);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_uid TEXT NOT NULL,
  seller_uid TEXT NOT NULL,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT UNIQUE NOT NULL,
  razorpay_payment_id TEXT UNIQUE,
  razorpay_signature TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 100),
  platform_fee_paise INTEGER NOT NULL CHECK (platform_fee_paise >= 0),
  seller_net_paise INTEGER NOT NULL CHECK (seller_net_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'pending', 'paid_verified', 'failed', 'refunded')),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders (buyer_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders (seller_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  gross_paise INTEGER NOT NULL,
  marketplace_fee_paise INTEGER NOT NULL,
  net_payout_paise INTEGER NOT NULL,
  razorpay_event_id TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  buyer_uid TEXT NOT NULL,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  access_token_hash TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  download_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_product_access_buyer ON product_access (buyer_uid, listing_id);

CREATE TABLE IF NOT EXISTS certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number TEXT UNIQUE NOT NULL,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  recipient_uid TEXT NOT NULL,
  recipient_role TEXT NOT NULL CHECK (recipient_role IN ('buyer', 'seller')),
  verification_hash TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_certificates_recipient ON certificates (recipient_uid, issued_at DESC);

CREATE TABLE IF NOT EXISTS notifications_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_uid TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('order', 'verification', 'certificate', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link_target TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_uid TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  ip_hash TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
