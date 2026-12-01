import crypto from 'node:crypto';
import { getDomainConfiguration } from '../config/domain.ts';
import {
  getFirebaseAppletConfig,
  getSessionSecret,
  isRealEnvValue,
  SetupRequiredError,
} from '../config/env.ts';

export type OAuthProviderName = 'google' | 'microsoft';

interface OAuthStatePayload {
  provider: OAuthProviderName;
  role: 'buyer' | 'seller' | 'both';
  nonce: string;
  exp: number;
}

export interface VerifiedOAuthIdentity {
  provider: OAuthProviderName;
  externalId: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: 'buyer' | 'seller' | 'both';
}

const runtimeVerificationState: {
  googleVerifiedAt: string | null;
  microsoftVerifiedAt: string | null;
  googleLastError: string | null;
  microsoftLastError: string | null;
} = {
  googleVerifiedAt: null,
  microsoftVerifiedAt: null,
  googleLastError: null,
  microsoftLastError: null,
};

export function markOAuthLoginVerified(provider: OAuthProviderName): void {
  const now = new Date().toISOString();
  if (provider === 'google') {
    runtimeVerificationState.googleVerifiedAt = now;
    runtimeVerificationState.googleLastError = null;
  } else {
    runtimeVerificationState.microsoftVerifiedAt = now;
    runtimeVerificationState.microsoftLastError = null;
  }
}

export function recordOAuthError(provider: OAuthProviderName, message: string): void {
  if (provider === 'google') {
    runtimeVerificationState.googleLastError = message;
  } else {
    runtimeVerificationState.microsoftLastError = message;
  }
}

function createOAuthState(
  provider: OAuthProviderName,
  role: 'buyer' | 'seller' | 'both'
): string {
  const payload: OAuthStatePayload = {
    provider,
    role,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000, // 10 minutes
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyOAuthState(
  stateToken: string,
  expectedProvider: OAuthProviderName
): OAuthStatePayload {
  const parts = stateToken.split('.');
  if (parts.length !== 2) {
    throw new Error('Invalid OAuth state parameter.');
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (
    expectedSig.length !== sig.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(sig))
  ) {
    throw new Error('OAuth state HMAC signature verification failed.');
  }
  const parsed = JSON.parse(
    Buffer.from(encoded, 'base64url').toString('utf8')
  ) as OAuthStatePayload;
  if (parsed.provider !== expectedProvider || Date.now() > parsed.exp) {
    throw new Error('OAuth state expired or mismatched.');
  }
  return parsed;
}

export function getGoogleOAuthFlags() {
  const clientId = isRealEnvValue(process.env.GOOGLE_CLIENT_ID)
    ? process.env.GOOGLE_CLIENT_ID.trim()
    : null;
  const clientSecretConfigured = isRealEnvValue(process.env.GOOGLE_CLIENT_SECRET);
  return {
    clientId,
    clientIdConfigured: Boolean(clientId),
    clientSecretConfigured,
    configured: Boolean(clientId && clientSecretConfigured),
  };
}

export function getMicrosoftOAuthFlags() {
  const clientId = isRealEnvValue(process.env.MICROSOFT_CLIENT_ID)
    ? process.env.MICROSOFT_CLIENT_ID.trim()
    : null;
  const clientSecretConfigured = isRealEnvValue(process.env.MICROSOFT_CLIENT_SECRET);
  const tenantId = isRealEnvValue(process.env.MICROSOFT_TENANT_ID)
    ? process.env.MICROSOFT_TENANT_ID.trim()
    : 'common';
  return {
    clientId,
    clientIdConfigured: Boolean(clientId),
    clientSecretConfigured,
    tenantId,
    configured: Boolean(clientId && clientSecretConfigured),
  };
}

export function buildGoogleAuthUrl(role: 'buyer' | 'seller' | 'both' = 'both'): {
  url: string;
  redirectUri: string;
} {
  const domain = getDomainConfiguration();
  const redirectUri = domain.urls.googleCallbackUrl;
  const flags = getGoogleOAuthFlags();

  if (!flags.configured || !flags.clientId) {
    throw new SetupRequiredError(
      'Google OAuth',
      `Setup Required — Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and register "${redirectUri}" as an Authorized Redirect URI in Google Cloud Console.`
    );
  }

  const state = createOAuthState('google', role);
  const params = new URLSearchParams({
    client_id: flags.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
    access_type: 'online',
  });

  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
  };
}

export async function exchangeGoogleCallback(
  code: string,
  stateToken: string
): Promise<VerifiedOAuthIdentity> {
  const domain = getDomainConfiguration();
  const redirectUri = domain.urls.googleCallbackUrl;
  const flags = getGoogleOAuthFlags();
  if (!flags.configured || !flags.clientId) {
    throw new SetupRequiredError(
      'Google OAuth',
      'Setup Required — GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured.'
    );
  }

  const parsedState = verifyOAuthState(stateToken, 'google');

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: flags.clientId,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    const errText = tokenJson.error_description || tokenJson.error || 'Token exchange failed.';
    recordOAuthError('google', errText);
    throw new Error(`Google OAuth callback error: ${errText}`);
  }

  const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await profileRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!profileRes.ok || !profile.sub || !profile.email) {
    recordOAuthError('google', 'Failed to retrieve verified Google profile.');
    throw new Error('Failed to retrieve verified Google user profile.');
  }

  markOAuthLoginVerified('google');

  return {
    provider: 'google',
    externalId: profile.sub,
    email: profile.email.toLowerCase(),
    emailVerified: Boolean(profile.email_verified),
    displayName: profile.name || profile.email.split('@')[0],
    role: parsedState.role,
  };
}

export function buildMicrosoftAuthUrl(role: 'buyer' | 'seller' | 'both' = 'both'): {
  url: string;
  redirectUri: string;
} {
  const domain = getDomainConfiguration();
  const redirectUri = domain.urls.microsoftCallbackUrl;
  const flags = getMicrosoftOAuthFlags();

  if (!flags.configured || !flags.clientId) {
    throw new SetupRequiredError(
      'Microsoft OAuth',
      `Setup Required — Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET (plus optional MICROSOFT_TENANT_ID), and register "${redirectUri}" as a Web Redirect URI in Microsoft Entra.`
    );
  }

  const state = createOAuthState('microsoft', role);
  const params = new URLSearchParams({
    client_id: flags.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid email profile User.Read',
    state,
    prompt: 'select_account',
  });

  return {
    url: `https://login.microsoftonline.com/${encodeURIComponent(flags.tenantId)}/oauth2/v2.0/authorize?${params.toString()}`,
    redirectUri,
  };
}

export async function exchangeMicrosoftCallback(
  code: string,
  stateToken: string
): Promise<VerifiedOAuthIdentity> {
  const domain = getDomainConfiguration();
  const redirectUri = domain.urls.microsoftCallbackUrl;
  const flags = getMicrosoftOAuthFlags();
  if (!flags.configured || !flags.clientId) {
    throw new SetupRequiredError(
      'Microsoft OAuth',
      'Setup Required — MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET are not configured.'
    );
  }

  const parsedState = verifyOAuthState(stateToken, 'microsoft');

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(flags.tenantId)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: flags.clientId,
        client_secret: process.env.MICROSOFT_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        scope: 'openid email profile User.Read',
      }),
    }
  );

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    const errText = tokenJson.error_description || tokenJson.error || 'Token exchange failed.';
    recordOAuthError('microsoft', errText);
    throw new Error(`Microsoft OAuth callback error: ${errText}`);
  }

  const graphRes = await fetch('https://graph.microsoft.com/v1.0/me', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await graphRes.json()) as {
    id?: string;
    mail?: string;
    userPrincipalName?: string;
    displayName?: string;
  };
  const email = (profile.mail || profile.userPrincipalName || '').trim().toLowerCase();
  if (!graphRes.ok || !profile.id || !email) {
    recordOAuthError('microsoft', 'Failed to retrieve verified Microsoft Entra profile.');
    throw new Error('Failed to retrieve verified Microsoft account profile.');
  }

  markOAuthLoginVerified('microsoft');

  return {
    provider: 'microsoft',
    externalId: profile.id,
    email,
    emailVerified: true,
    displayName: profile.displayName || email.split('@')[0],
    role: parsedState.role,
  };
}

export function getOAuthProvidersStatus() {
  const domain = getDomainConfiguration();
  const google = getGoogleOAuthFlags();
  const microsoft = getMicrosoftOAuthFlags();
  const firebaseCfg = getFirebaseAppletConfig();

  return {
    google: {
      configured: google.configured,
      clientIdConfigured: google.clientIdConfigured,
      clientSecretConfigured: google.clientSecretConfigured,
      firebasePopupFallbackConfigured: Boolean(firebaseCfg?.authDomain),
      authorizedOrigin: domain.canonicalBaseUrl,
      redirectUri: domain.urls.googleCallbackUrl,
      firebaseHandlerUri: domain.urls.firebaseAuthHandlerUrl,
      verifiedLoginSucceeded: Boolean(runtimeVerificationState.googleVerifiedAt),
      lastVerifiedAt: runtimeVerificationState.googleVerifiedAt,
      lastError: runtimeVerificationState.googleLastError,
      statusLabel: runtimeVerificationState.googleVerifiedAt
        ? 'Active (Verified OAuth Login)'
        : google.configured
          ? 'Configured — Run Live Sign-In Test'
          : firebaseCfg?.authDomain
            ? 'Direct Server OAuth Setup Required (Firebase Google Popup Available)'
            : 'Setup Required',
      missingRequirements: [
        ...(!google.clientIdConfigured ? ['GOOGLE_CLIENT_ID'] : []),
        ...(!google.clientSecretConfigured ? ['GOOGLE_CLIENT_SECRET'] : []),
      ],
    },
    microsoft: {
      configured: microsoft.configured,
      clientIdConfigured: microsoft.clientIdConfigured,
      clientSecretConfigured: microsoft.clientSecretConfigured,
      tenantId: microsoft.tenantId,
      authorizedOrigin: domain.canonicalBaseUrl,
      redirectUri: domain.urls.microsoftCallbackUrl,
      firebaseHandlerUri: domain.urls.firebaseAuthHandlerUrl,
      verifiedLoginSucceeded: Boolean(runtimeVerificationState.microsoftVerifiedAt),
      lastVerifiedAt: runtimeVerificationState.microsoftVerifiedAt,
      lastError: runtimeVerificationState.microsoftLastError,
      statusLabel: runtimeVerificationState.microsoftVerifiedAt
        ? 'Active (Verified OAuth Login)'
        : microsoft.configured
          ? 'Configured — Run Live Sign-In Test'
          : 'Setup Required',
      missingRequirements: [
        ...(!microsoft.clientIdConfigured ? ['MICROSOFT_CLIENT_ID'] : []),
        ...(!microsoft.clientSecretConfigured ? ['MICROSOFT_CLIENT_SECRET'] : []),
      ],
    },
  };
}
