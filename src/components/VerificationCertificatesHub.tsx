import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Bot,
  CheckCircle2,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, ApiError, AuthUser, MarketplaceListing } from '../lib/api';
import { AiRegistryView } from './AiRegistryView';

interface VerificationCertificatesHubProps {
  user: AuthUser | null;
  initialTab?: 'reports' | 'certificates' | 'ai-services';
  onBackToHub: () => void;
  onRequireAuth: () => void;
  onOpenReadiness: () => void;
}

export const VerificationCertificatesHub: React.FC<VerificationCertificatesHubProps> = ({
  user,
  initialTab = 'reports',
  onBackToHub,
  onRequireAuth,
  onOpenReadiness,
}) => {
  const [activeTab, setActiveTab] = useState<'reports' | 'certificates' | 'ai-services'>(initialTab);
  const [sellerListings, setSellerListings] = useState<MarketplaceListing[]>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [certificates, setCertificates] = useState<Array<Record<string, unknown>>>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [runningAiForId, setRunningAiForId] = useState<string | null>(null);
  const [aiAnalysisOutputs, setAiAnalysisOutputs] = useState<
    Record<string, { modelIdentifier: string; output: string; latencyMs: number }>
  >({});

  // Public Certificate Lookup
  const [lookupInput, setLookupInput] = useState('');
  const [lookupResult, setLookupResult] = useState<Record<string, unknown> | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadVerificationAndCertificates = useCallback(async () => {
    if (!user || user.isDemo) {
      setSellerListings([]);
      setReports([]);
      setCertificates([]);
      return;
    }
    setLoadingReports(true);
    setSetupError(null);
    try {
      const [listRes, repRes, certRes] = await Promise.all([
        api.getSellerListings(),
        api.getMyVerificationReports(),
        api.getCertificates(),
      ]);
      setSellerListings(Array.isArray(listRes?.listings) ? listRes.listings : []);
      setReports(Array.isArray(repRes?.reports) ? repRes.reports : []);
      setCertificates(Array.isArray(certRes?.certificates) ? certRes.certificates : []);
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setSetupError(err.message);
      }
    } finally {
      setLoadingReports(false);
    }
  }, [user]);

  useEffect(() => {
    void loadVerificationAndCertificates();
  }, [loadVerificationAndCertificates]);

  const handleRerunVerification = async (listingId: string) => {
    setActionErr(null);
    setActionMsg(null);
    try {
      const res = await api.submitForVerification(listingId);
      setActionMsg(`Verification check completed: ${res.status}`);
      await loadVerificationAndCertificates();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Unable to run verification.');
    }
  };

  const handleRunAiAudit = async (listingId: string) => {
    setActionErr(null);
    setActionMsg(null);
    setRunningAiForId(listingId);
    try {
      const res = await api.runAiListingAnalysis(listingId);
      setAiAnalysisOutputs((prev) => ({
        ...prev,
        [listingId]: {
          modelIdentifier: res.analysis.modelIdentifier,
          output: res.analysis.output,
          latencyMs: res.analysis.latencyMs,
        },
      }));
      setActionMsg(`AI audit completed via ${res.analysis.modelIdentifier}.`);
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setActionErr(
          `${err.message} Configure & test your AI verification model under "AI Security Models" tab.`
        );
      } else {
        setActionErr(err instanceof Error ? err.message : 'AI verification audit failed.');
      }
    } finally {
      setRunningAiForId(null);
    }
  };

  const handleVerifyLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await api.verifyCertificate(lookupInput.trim());
      setLookupResult(res.certificate || null);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Certificate verification failed.');
    }
  };

  return (
    <div className="bg-slate-50 min-h-[calc(100vh-4rem)]">
      <section className="bg-gradient-to-r from-[#040B1E] via-[#0F172A] to-[#064E3B] text-white border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackToHub}
              className="text-xs font-semibold text-white/80 hover:text-white inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Service Hub
            </button>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  Verification, Security &amp; Certificate Services
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                  Unified inspection reports across Software, AI Models &amp; Data, cryptographic
                  Buyer/Seller certificates, and AI security audit services.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/15 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTab === 'reports'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" /> Verification Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('certificates')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTab === 'certificates'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Award className="w-3.5 h-3.5" /> Certificates &amp; Lookup
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai-services')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeTab === 'ai-services'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Bot className="w-3.5 h-3.5" /> AI Security Models (8)
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-6 py-8 space-y-6">
        {setupError && (
          <div className="bg-white rounded-xl border border-amber-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">Setup Required</h3>
                <p className="text-sm text-slate-600 mt-0.5">{setupError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenReadiness}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Open Setup Status
            </button>
          </div>
        )}

        {actionErr && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 font-medium">
            {actionErr}
          </div>
        )}
        {actionMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 font-medium">
            {actionMsg}
          </div>
        )}

        {/* TAB 1: UNIFIED VERIFICATION QUEUE & INSPECTION REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            {!user ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
                <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
                <h2 className="font-display font-bold text-lg text-slate-900">
                  Sign In to Manage Product Verifications &amp; Security Audits
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  View real-time magic-byte, SHA-256, PII compliance, and AI evaluation reports for
                  your Software, AI Model, and Dataset submissions.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  Login / Register
                </button>
              </div>
            ) : user.isDemo ? (
              <div className="bg-white rounded-xl border border-sky-200 p-8 text-center space-y-3">
                <ShieldCheck className="w-8 h-8 text-sky-600 mx-auto" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Production Verification Queue Disabled in Demo Mode
                </h3>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  Demo sessions never run production security scans, PII database checks, or store
                  official verification reports. Sign in with a verified account to run real audits.
                </p>
              </div>
            ) : (
              <>
                <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        Your Submitted Products — Verification Status &amp; AI Security Audits
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Covers Software packages, AI Model weights/endpoints, and Data safe samples.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadVerificationAndCertificates()}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>

                  {loadingReports ? (
                    <div className="h-32 animate-pulse bg-slate-100 rounded-xl" />
                  ) : sellerListings.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
                      No seller listings found for this account yet. Create a listing inside Software,
                      AI Models, or Data Marketplaces to run verification checks.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sellerListings.map((l) => {
                        const aiOut = aiAnalysisOutputs[l.id];
                        return (
                          <div
                            key={l.id}
                            className="rounded-xl border border-slate-200 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="text-xs font-semibold text-slate-500">
                                  {l.marketplace_type.replace('_', ' ').toUpperCase()} · v{l.version}{' '}
                                  · Status:{' '}
                                  <span
                                    className={
                                      l.status === 'published' || l.status === 'approved'
                                        ? 'text-emerald-700'
                                        : l.status === 'changes_requested'
                                          ? 'text-red-700'
                                          : 'text-amber-700'
                                    }
                                  >
                                    {l.status}
                                  </span>
                                </div>
                                <h3 className="font-display font-bold text-base text-slate-900">
                                  {l.title}
                                </h3>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleRerunVerification(l.id)}
                                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" /> Run Security Verification
                                </button>
                                <button
                                  type="button"
                                  disabled={runningAiForId === l.id}
                                  onClick={() => void handleRunAiAudit(l.id)}
                                  className="px-3.5 py-2 rounded-lg border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {runningAiForId === l.id ? 'Analyzing...' : 'Run AI Audit'}
                                </button>
                              </div>
                            </div>

                            {aiOut && (
                              <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3 text-xs space-y-1">
                                <div className="font-semibold text-violet-900">
                                  AI Security &amp; Quality Audit ({aiOut.modelIdentifier} ·{' '}
                                  <span className="font-mono tabular-nums">{aiOut.latencyMs}ms</span>)
                                </div>
                                <div className="text-slate-700 whitespace-pre-wrap">{aiOut.output}</div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Detailed Inspection History from MongoDB */}
                <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Inspection Report History (MongoDB Atlas)
                  </h2>
                  {reports.length === 0 ? (
                    <div className="text-xs text-slate-500">
                      No verification reports generated yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {reports.map((rep, idx) => {
                        const checks = Array.isArray(rep.checks)
                          ? (rep.checks as Array<{ name?: string; passed?: boolean; detail?: string }>)
                          : [];
                        return (
                          <div
                            key={String(rep._id || idx)}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-slate-900">
                                {String(rep.listingTitle || rep.listingId)} ·{' '}
                                <span className="uppercase text-slate-600">
                                  {String(rep.marketplaceType)}
                                </span>
                              </div>
                              <div className="font-mono text-[11px] text-slate-600">
                                {String(rep.overallStatus)} ·{' '}
                                {rep.checkedAt
                                  ? new Date(String(rep.checkedAt)).toLocaleString()
                                  : ''}
                              </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                              {checks.map((c, cIdx) => (
                                <div
                                  key={cIdx}
                                  className={`px-2.5 py-1.5 rounded border text-[11px] ${
                                    c.passed
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                      : 'bg-red-50 border-red-200 text-red-800'
                                  }`}
                                >
                                  <strong>{c.passed ? '✓' : '✗'} {c.name}:</strong> {c.detail}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}

        {/* TAB 2: OFFICIAL CERTIFICATES & PUBLIC VERIFICATION LOOKUP */}
        {activeTab === 'certificates' && (
          <div className="space-y-6">
            <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Verify an Official VARKYRO Certificate Number
              </h2>
              <p className="text-xs text-slate-600">
                Enter any Buyer or Seller Certificate Number (`VK-BUY-...` or `VK-SEL-...`) to
                verify its Razorpay settlement and SHA-256 hash authenticity.
              </p>
              <form onSubmit={handleVerifyLookup} className="flex flex-wrap gap-3 max-w-xl">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="e.g. VK-BUY-A1B2C3D4"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Verify Certificate
                </button>
              </form>
              {lookupError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 max-w-xl">
                  {lookupError}
                </div>
              )}
              {lookupResult && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 max-w-2xl space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-emerald-800 text-sm">
                    <CheckCircle2 className="w-4 h-4" /> Authentic VARKYRO Certificate
                  </div>
                  <div>
                    Number:{' '}
                    <span className="font-mono font-bold">
                      {String(lookupResult.certificate_number)}
                    </span>{' '}
                    · Role:{' '}
                    <span className="capitalize font-semibold">
                      {String(lookupResult.recipient_role)}
                    </span>
                  </div>
                  <div>
                    Asset: <span className="font-semibold">{String(lookupResult.listing_title)}</span>{' '}
                    (v{String(lookupResult.version)}) · License:{' '}
                    {String(lookupResult.license_type)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 break-all">
                    SHA-256 Proof: {String(lookupResult.verification_hash)}
                  </div>
                </div>
              )}
            </section>

            {!user ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
                <p className="text-sm text-slate-600">
                  Sign in to view Buyer &amp; Seller certificates issued to your account.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="mt-3 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  Sign In
                </button>
              </div>
            ) : user.isDemo ? (
              <div className="bg-white rounded-xl border border-sky-200 p-8 text-center space-y-3">
                <Award className="w-8 h-8 text-sky-600 mx-auto" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Official Certificates Disabled in Demo Workspace
                </h3>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  Demo sessions never issue official Buyer or Seller certificates. Sign in with a
                  verified account to view cryptographic certificates.
                </p>
              </div>
            ) : certificates.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
                <Award className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  No Certificates Issued Yet
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Official Buyer and Seller certificates appear automatically after Razorpay
                  payments are verified by the backend.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {certificates.map((c) => (
                  <div
                    key={String(c.id)}
                    className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                        <ShieldCheck className="w-4 h-4" />
                        {String(c.recipient_role).toUpperCase()} CERTIFICATE
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {String(c.certificate_number)}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {String(c.listing_title)}
                    </h3>
                    <div className="text-xs text-slate-600 space-y-1">
                      <div>
                        Marketplace: {String(c.marketplace_type)} · Version {String(c.version)} ·
                        License: {String(c.license_type)}
                      </div>
                      <div>
                        Verified Amount:{' '}
                        <span className="font-mono font-semibold tabular-nums">
                          ₹{(Number(c.amount_paise) / 100).toLocaleString('en-IN')}
                        </span>{' '}
                        · Razorpay ID:{' '}
                        <span className="font-mono">{String(c.razorpay_payment_id)}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 break-all pt-1">
                        Hash: {String(c.verification_hash)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: 8 CONNECTED AI MODELS */}
        {activeTab === 'ai-services' && (
          <AiRegistryView user={user} onRequireAuth={onRequireAuth} />
        )}
      </div>
    </div>
  );
};
