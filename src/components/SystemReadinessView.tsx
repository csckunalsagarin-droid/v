import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { api, SystemReadinessResponse } from '../lib/api';
import { testFirestoreConnection } from '../lib/firebase';

export const SystemReadinessView: React.FC = () => {
  const [data, setData] = useState<SystemReadinessResponse | null>(null);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [firestoreClientOk, setFirestoreClientOk] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [healthRes, readinessRes, fbSdkOk] = await Promise.allSettled([
        api.getHealth(),
        api.getReadiness(),
        testFirestoreConnection(),
      ]);

      setApiHealthy(healthRes.status === 'fulfilled' && Boolean(healthRes.value?.ok));
      setFirestoreClientOk(fbSdkOk.status === 'fulfilled' ? Boolean(fbSdkOk.value) : false);

      if (readinessRes.status === 'fulfilled') {
        setData(readinessRes.value);
      } else {
        setError(
          readinessRes.reason instanceof Error
            ? readinessRes.reason.message
            : 'Unable to check system readiness.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check system readiness.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard write unavailable in restricted browser context
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Setup Status, Multi-DB Ownership, OAuth &amp; Domain Configuration
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live verification of Backend API health, Firebase Firestore, Supabase PostgreSQL,
            MongoDB Atlas, Google &amp; Microsoft OAuth redirect URIs, Razorpay, and 8 AI Services.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Re-verify Connections
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          <div
            className={`rounded-xl border p-5 flex items-start gap-3 ${
              data.productionReady
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {data.productionReady ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="text-sm space-y-1">
              <div className="font-display font-bold">
                {data.productionReady
                  ? 'All Core Databases, Domain & Payment Gates Verified'
                  : 'Setup Required — One or more required services are not yet configured'}
              </div>
              <p className="text-xs leading-relaxed">
                Services that are not configured never simulate fake production data. Configure
                server credentials in environment variables (see{' '}
                <code className="font-mono">.env.example</code> and{' '}
                <code className="font-mono">SETUP_AND_ARCHITECTURE.md</code>).
              </p>
              <div className="pt-1 flex flex-wrap gap-4 text-xs font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5" />
                  Backend API (/api/health):{' '}
                  <strong className={apiHealthy ? 'text-emerald-700' : 'text-red-700'}>
                    {apiHealthy ? 'Reachable' : 'Unreachable'}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" />
                  Firestore Live Browser Probe:{' '}
                  <strong className={firestoreClientOk ? 'text-emerald-700' : 'text-amber-700'}>
                    {firestoreClientOk ? 'Reachable' : 'Check Rules / Offline'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* 3-Database Ownership Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {(
              [
                {
                  key: 'firebaseFirestore',
                  title: '1. Firebase Firestore',
                  data: data.databases.firebaseFirestore,
                  liveStatus:
                    data.databases.firebaseFirestore.connected && firestoreClientOk !== false,
                  liveDetail:
                    firestoreClientOk === true
                      ? `${data.databases.firebaseFirestore.message} Live SDK probe passed.`
                      : data.databases.firebaseFirestore.message,
                },
                {
                  key: 'supabasePostgres',
                  title: '2. Supabase PostgreSQL',
                  data: data.databases.supabasePostgres,
                  liveStatus: data.databases.supabasePostgres.connected,
                  liveDetail: data.databases.supabasePostgres.message,
                },
                {
                  key: 'mongodbAtlas',
                  title: '3. MongoDB Atlas',
                  data: data.databases.mongodbAtlas,
                  liveStatus: data.databases.mongodbAtlas.connected,
                  liveDetail: data.databases.mongodbAtlas.message,
                },
              ] as const
            ).map((db) => (
              <div
                key={db.key}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900">
                      <Database className="w-4 h-4 text-blue-600" />
                      {db.title}
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        db.liveStatus ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {db.liveStatus ? 'Connected' : 'Setup Required'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{db.liveDetail}</p>

                  <div>
                    <div className="text-xs font-semibold text-slate-800 mb-1">
                      Strict Data Ownership:
                    </div>
                    <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4">
                      {db.data.owns.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Free-Tier Limits:</span>{' '}
                  {db.data.freeTierLimits}
                </div>
              </div>
            ))}
          </div>

          {/* Centralized Domain Configuration */}
          {data.domain && (
            <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base text-slate-900 inline-flex items-center gap-2">
                    <Globe className="w-4 h-4 text-blue-600" />
                    Centralized Domain Configuration
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">{data.domain.statusMessage}</p>
                </div>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                    data.domain.productionDomainConfigured
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {data.domain.productionDomainConfigured
                    ? `Active (${data.domain.domainSource})`
                    : 'Setup Required — PUBLIC_APP_URL Not Set'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {(
                  [
                    ['Homepage URL', data.domain.urls.homepageUrl],
                    ['Backend API Base', data.domain.urls.backendApiUrl],
                    ['Google OAuth Callback', data.domain.urls.googleCallbackUrl],
                    ['Microsoft OAuth Callback', data.domain.urls.microsoftCallbackUrl],
                    ['Email Verification URL', data.domain.urls.emailVerificationUrl],
                    ['Password Reset URL', data.domain.urls.passwordResetUrl],
                    ['Certificate Verification URL', data.domain.urls.certificateVerificationUrl],
                    ['Razorpay Return URL', data.domain.urls.razorpayReturnUrl],
                    ['Razorpay Webhook URL', data.domain.urls.razorpayWebhookUrl],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-600">{label}</div>
                      <div className="font-mono text-[11px] text-slate-900 truncate">{value}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(label, value)}
                      aria-label={`Copy ${label}`}
                      className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 shrink-0"
                    >
                      {copiedKey === label ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Google & Microsoft OAuth Setup Diagnostics */}
          {data.oauth && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {(
                [
                  {
                    key: 'google',
                    title: 'Google Sign-In OAuth 2.0',
                    info: data.oauth.google,
                    extraLabel: 'Firebase Auth Fallback Handler',
                    extraValue: data.oauth.google.firebaseHandlerUri || 'Not configured',
                  },
                  {
                    key: 'microsoft',
                    title: 'Microsoft Sign-In OAuth 2.0 (Entra ID)',
                    info: data.oauth.microsoft,
                    extraLabel: 'Configured Tenant ID (MICROSOFT_TENANT_ID)',
                    extraValue: data.oauth.microsoft.tenantId,
                  },
                ] as const
              ).map((p) => (
                <div
                  key={p.key}
                  className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display font-bold text-base text-slate-900 inline-flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-blue-600" />
                      {p.title}
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        p.info.verifiedLoginSucceeded
                          ? 'text-emerald-700'
                          : p.info.configured
                            ? 'text-blue-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {p.info.statusLabel}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-600">
                          Authorized Redirect URI (Copy into Developer Console)
                        </div>
                        <div className="font-mono text-[11px] text-slate-900 truncate">
                          {p.info.redirectUri}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(`${p.key}-redirect`, p.info.redirectUri)}
                        className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 shrink-0"
                      >
                        {copiedKey === `${p.key}-redirect` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-600">
                          Authorized JavaScript Origin
                        </div>
                        <div className="font-mono text-[11px] text-slate-900 truncate">
                          {p.info.authorizedOrigin}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(`${p.key}-origin`, p.info.authorizedOrigin)}
                        className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 shrink-0"
                      >
                        {copiedKey === `${p.key}-origin` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-600 font-mono">
                      {p.extraLabel}: {p.extraValue}
                    </div>
                  </div>

                  {p.info.missingRequirements.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <div className="font-semibold mb-1">Missing Setup Requirements:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {p.info.missingRequirements.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {p.info.lastError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                      Last OAuth Error: {p.info.lastError}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Payments, Email Notifications, Storage & AI Registry Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base text-slate-900 inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" /> Razorpay Checkout
                </span>
                <span
                  className={`text-xs font-semibold ${
                    data.payments.configured && data.payments.webhookConfigured
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {data.payments.configured ? 'Configured' : 'Setup Required'}
                </span>
              </div>
              <p className="text-xs text-slate-600">{data.payments.statusMessage}</p>
              <div className="text-xs font-mono text-slate-500 pt-1">
                Webhook: /api/webhooks/razorpay
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base text-slate-900">
                  Email Notifications
                </span>
                <span
                  className={`text-xs font-semibold ${
                    data.emailNotifications?.configured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {data.emailNotifications?.configured ? 'Configured' : 'Setup Required'}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {data.emailNotifications?.statusMessage ||
                  'Setup Required — RESEND_API_KEY is not configured.'}
              </p>
              <div className="text-xs font-mono text-slate-500 pt-1">
                Free Tier: 3,000 emails/month
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base text-slate-900">
                  Eight AI Model Services
                </span>
                <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                  {data.aiRegistry.activeCount} / {data.aiRegistry.totalModels} Active
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Models remain in &ldquo;Setup Required — AI model is not configured.&rdquo; until
                real provider credentials are set and a live connection test passes.
              </p>
              <div className="text-xs font-mono text-slate-500 pt-1">
                Max Upload Limit: {(data.storage.maxUploadBytes / (1024 * 1024)).toFixed(0)} MB
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
