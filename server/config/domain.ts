import { getFirebaseAppletConfig, isRealEnvValue } from './env.ts';

export interface CanonicalDomainConfig {
  canonicalBaseUrl: string;
  productionDomainConfigured: boolean;
  domainSource: 'PUBLIC_APP_URL' | 'APP_URL' | 'localhost_fallback';
  runtimeAppUrl: string | null;
  statusMessage: string;
  urls: {
    homepageUrl: string;
    backendApiUrl: string;
    googleCallbackUrl: string;
    microsoftCallbackUrl: string;
    firebaseAuthHandlerUrl: string | null;
    emailVerificationUrl: string;
    passwordResetUrl: string;
    certificateVerificationUrl: string;
    razorpayReturnUrl: string;
    razorpayWebhookUrl: string;
  };
}

function ensureSchemeAndNormalizeOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const isLocalHost =
    trimmed.startsWith('localhost') ||
    trimmed.startsWith('127.0.0.1') ||
    trimmed.startsWith('http://localhost') ||
    trimmed.startsWith('http://127.0.0.1');

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `${isLocalHost ? 'http' : 'https'}://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return withScheme;
  }
}

export function getDomainConfiguration(): CanonicalDomainConfig {
  const publicUrlRaw = process.env.PUBLIC_APP_URL;
  const runtimeUrlRaw = process.env.APP_URL;
  const firebaseCfg = getFirebaseAppletConfig();

  const hasPublicUrl = isRealEnvValue(publicUrlRaw);
  const hasRuntimeUrl = isRealEnvValue(runtimeUrlRaw);

  let canonicalBaseUrl = 'http://localhost:3000';
  let domainSource: CanonicalDomainConfig['domainSource'] = 'localhost_fallback';
  let productionDomainConfigured = false;
  let statusMessage =
    'Setup Required — Configure PUBLIC_APP_URL with your canonical HTTPS production domain.';

  if (hasPublicUrl && publicUrlRaw) {
    canonicalBaseUrl = ensureSchemeAndNormalizeOrigin(publicUrlRaw);
    domainSource = 'PUBLIC_APP_URL';
    productionDomainConfigured = canonicalBaseUrl.startsWith('https://');
    statusMessage = productionDomainConfigured
      ? `Canonical production domain active (${canonicalBaseUrl}).`
      : `PUBLIC_APP_URL set to ${canonicalBaseUrl} (HTTPS required in production).`;
  } else if (hasRuntimeUrl && runtimeUrlRaw) {
    canonicalBaseUrl = ensureSchemeAndNormalizeOrigin(runtimeUrlRaw);
    domainSource = 'APP_URL';
    const isPreviewOrLocal =
      canonicalBaseUrl.includes('localhost') ||
      canonicalBaseUrl.includes('127.0.0.1') ||
      canonicalBaseUrl.includes('ais-dev-');
    productionDomainConfigured = !isPreviewOrLocal && canonicalBaseUrl.startsWith('https://');
    statusMessage = productionDomainConfigured
      ? `Canonical runtime domain active (${canonicalBaseUrl}).`
      : `Using runtime container URL (${canonicalBaseUrl}). Set PUBLIC_APP_URL before binding a custom production domain.`;
  }

  return {
    canonicalBaseUrl,
    productionDomainConfigured,
    domainSource,
    runtimeAppUrl: hasRuntimeUrl && runtimeUrlRaw ? ensureSchemeAndNormalizeOrigin(runtimeUrlRaw) : null,
    statusMessage,
    urls: {
      homepageUrl: `${canonicalBaseUrl}/`,
      backendApiUrl: `${canonicalBaseUrl}/api`,
      googleCallbackUrl: `${canonicalBaseUrl}/api/auth/oauth/google/callback`,
      microsoftCallbackUrl: `${canonicalBaseUrl}/api/auth/oauth/microsoft/callback`,
      firebaseAuthHandlerUrl: firebaseCfg?.authDomain
        ? `https://${firebaseCfg.authDomain}/__/auth/handler`
        : null,
      emailVerificationUrl: `${canonicalBaseUrl}/verify-email`,
      passwordResetUrl: `${canonicalBaseUrl}/reset-password`,
      certificateVerificationUrl: `${canonicalBaseUrl}/api/certificates/verify`,
      razorpayReturnUrl: `${canonicalBaseUrl}/buyer?tab=purchases`,
      razorpayWebhookUrl: `${canonicalBaseUrl}/api/webhooks/razorpay`,
    },
  };
}
