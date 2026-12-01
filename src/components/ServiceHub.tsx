import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  ShieldCheck,
  ShoppingBag,
  Store,
  Wrench,
} from 'lucide-react';
import { api, AuthUser, SystemReadinessResponse } from '../lib/api';

interface ServiceHubProps {
  user: AuthUser | null;
  onOpenSoftware: (mode: 'buy' | 'sell') => void;
  onOpenAiModels: (mode: 'buy' | 'sell') => void;
  onOpenData: (mode: 'buy' | 'sell') => void;
  onOpenVerifyHub: (tab?: 'reports' | 'certificates' | 'ai-services') => void;
  onOpenReadiness: () => void;
  onOpenAuth: () => void;
}

export const ServiceHub: React.FC<ServiceHubProps> = ({
  user,
  onOpenSoftware,
  onOpenAiModels,
  onOpenData,
  onOpenVerifyHub,
  onOpenReadiness,
  onOpenAuth,
}) => {
  const [readiness, setReadiness] = useState<SystemReadinessResponse | null>(null);

  useEffect(() => {
    api
      .getReadiness()
      .then((res) => setReadiness(res))
      .catch(() => setReadiness(null));
  }, []);

  return (
    <div className="bg-slate-50 min-h-[calc(100vh-4rem)]">
      {/* Compact Workspace Header */}
      <section className="bg-[#040B1E] text-white border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-9 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
              VARKYRO Workspace Hub
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {user
                ? `Welcome, ${user.displayName}`
                : 'Choose a VARKYRO Marketplace or Verification Service'}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Switch seamlessly between Buying, Selling, Verification, and Certificate services
              across all four dedicated VARKYRO domains.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {readiness && (
              <button
                type="button"
                onClick={onOpenReadiness}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                  readiness.productionReady
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
                }`}
              >
                {readiness.productionReady ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Wrench className="w-4 h-4 text-amber-300" />
                )}
                <span>
                  {readiness.productionReady
                    ? 'All Production Services Ready'
                    : 'Setup Status: Partial / Setup Required'}
                </span>
              </button>
            )}
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Four Main Service Area Cards */}
      <section className="max-w-[1440px] mx-auto px-6 py-10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* 1. Software Marketplace (Blue) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
                  <Code2 className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-blue-700">Service 01 · Blue</span>
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Software Marketplace
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Buy verified ZIP packages, developer utilities, and applications—or upload
                  source packages with screenshots, animated GIF previews, and security reports.
                </p>
              </div>
              <div className="text-xs text-slate-500">
                ZIP &amp; Source Packages · Animated GIF Previews · Razorpay &amp; Buyer Certificates
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenSoftware('buy')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" /> Buy Software
              </button>
              <button
                type="button"
                onClick={() => onOpenSoftware('sell')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" /> Sell Software
              </button>
            </div>
          </div>

          {/* 2. AI Model Marketplace (Purple) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 rounded-xl bg-violet-600 text-white flex items-center justify-center shadow-sm">
                  <Cpu className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-violet-700">Service 02 · Purple</span>
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  AI Model Marketplace
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Filter models by type, format, and capabilities. Sellers deliver weights directly
                  or configure gated HTTPS endpoints revealed strictly after payment.
                </p>
              </div>
              <div className="text-xs text-slate-500">
                Model File OR Secure Endpoint · Ownership Rights · Model Card Audits
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAiModels('buy')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" /> Buy AI Models
              </button>
              <button
                type="button"
                onClick={() => onOpenAiModels('sell')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-violet-200 bg-white hover:bg-violet-50 text-violet-700 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" /> Sell AI Models
              </button>
            </div>
          </div>

          {/* 3. Data Marketplace (Green) */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                  <Database className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-emerald-700">Service 03 · Green</span>
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Data Marketplace
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Browse CSV, JSON, and Parquet datasets with safe sample previews, provenance
                  declarations, and strict automated PII blocking before verification.
                </p>
              </div>
              <div className="text-xs text-slate-500">
                Safe Sample Preview · Strict PII Rejection · Source &amp; Distribution Rights
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenData('buy')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" /> Buy Datasets
              </button>
              <button
                type="button"
                onClick={() => onOpenData('sell')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Store className="w-4 h-4" /> Sell Datasets
              </button>
            </div>
          </div>

          {/* 4. Verification, Security & Certificate Services */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <span className="text-xs font-semibold text-slate-700">Service 04 · Trust</span>
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Verification, Security &amp; Certificate Services
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Inspect Software, AI Model, and Dataset verification reports, verify official
                  Buyer &amp; Seller certificate numbers, and run live AI security audits.
                </p>
              </div>
              <div className="text-xs text-slate-500">
                Verification Reports · SHA-256 Certificate Lookup · 8 AI Security Services
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenVerifyHub('reports')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" /> Verification Reports
              </button>
              <button
                type="button"
                onClick={() => onOpenVerifyHub('certificates')}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Award className="w-4 h-4" /> Certificates &amp; Lookup <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
