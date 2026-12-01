import React from 'react';
import {
  ArrowRight,
  Award,
  Code2,
  Cpu,
  Database,
  Globe,
  Headphones,
  Lock,
  ShieldCheck,
  ShoppingCart,
  Store,
} from 'lucide-react';
import { AnimatedGlobeBackground } from './AnimatedGlobeBackground';
import { MarketplaceCards } from './MarketplaceCards';
import { VarkyroLogo } from './VarkyroLogo';

interface LandingPageProps {
  onStartBuying: (marketplace?: 'all' | 'software' | 'ai_model' | 'data') => void;
  onStartSelling: () => void;
  onOpenHome: () => void;
  onOpenAuth: () => void;
  onOpenCertificates: () => void;
  onOpenReadiness: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onStartBuying,
  onStartSelling,
  onOpenHome,
  onOpenAuth,
  onOpenCertificates,
  onOpenReadiness,
}) => {
  return (
    <div className="bg-slate-50">
      {/* First Landing Hero with Existing Corner Earth Smooth Rotation */}
      <section className="relative bg-[#040B1E] text-white overflow-hidden">
        <AnimatedGlobeBackground />

        <div className="relative z-10 max-w-[1440px] mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <VarkyroLogo variant="light" showTagline={true} size="lg" />

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08] text-balance">
                One Platform.
                <br />
                <span className="bg-gradient-to-r from-sky-400 via-blue-400 to-violet-400 bg-clip-text text-transparent">
                  Three Marketplaces.
                </span>
              </h1>

              <div className="space-y-2 max-w-xl">
                <p className="text-lg font-semibold text-white">
                  Buy, Sell and Trade with Confidence
                </p>
                <p className="text-sm sm:text-base text-slate-200/95 leading-relaxed">
                  Software, AI Models and Data — All in One Place with Verification, Secure
                  Payments and Official Certificates.
                </p>
              </div>

              {/* Explicit Initial Portal Choices: Buy & Sell */}
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onStartBuying('all')}
                  className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 text-white font-semibold text-sm inline-flex items-center gap-3 shadow-lg shadow-blue-950/50 transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                >
                  <ShoppingCart className="w-5 h-5" />
                  <span className="text-left">
                    <span className="block text-sm font-bold leading-tight">Buy</span>
                    <span className="block text-[11px] text-sky-100 font-normal">
                      Explore Products →
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onStartSelling}
                  className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 hover:from-violet-500 hover:to-purple-600 text-white font-semibold text-sm inline-flex items-center gap-3 shadow-lg shadow-purple-950/50 transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
                >
                  <Store className="w-5 h-5" />
                  <span className="text-left">
                    <span className="block text-sm font-bold leading-tight">Sell</span>
                    <span className="block text-[11px] text-violet-100 font-normal">
                      Start Selling →
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Right Floating 3-Marketplace Portal Cards over the Animated Earth Globe */}
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 lg:pt-0">
              <button
                type="button"
                onClick={() => onStartBuying('software')}
                className="group text-left rounded-2xl p-5 bg-gradient-to-b from-blue-600/85 to-blue-950/90 backdrop-blur-md border border-sky-400/50 hover:border-sky-300 hover:-translate-y-1 transition-all duration-200 shadow-2xl flex flex-col justify-between min-h-[190px]"
              >
                <div className="w-11 h-11 rounded-xl bg-sky-400/20 border border-sky-300/40 flex items-center justify-center">
                  <Code2 className="w-6 h-6 text-sky-200" />
                </div>
                <div className="mt-4">
                  <h2 className="font-display font-bold text-base text-white">
                    Software Marketplace
                  </h2>
                  <p className="text-xs text-sky-100/90 mt-1">Discover · Purchase · Use</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartBuying('ai_model')}
                className="group text-left rounded-2xl p-5 bg-gradient-to-b from-violet-600/85 to-purple-950/90 backdrop-blur-md border border-violet-400/50 hover:border-violet-300 hover:-translate-y-1 transition-all duration-200 shadow-2xl flex flex-col justify-between min-h-[190px]"
              >
                <div className="w-11 h-11 rounded-xl bg-violet-400/20 border border-violet-300/40 flex items-center justify-center">
                  <Cpu className="w-6 h-6 text-violet-200" />
                </div>
                <div className="mt-4">
                  <h2 className="font-display font-bold text-base text-white">
                    AI Model Marketplace
                  </h2>
                  <p className="text-xs text-violet-100/90 mt-1">Explore · Deploy · Innovate</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onStartBuying('data')}
                className="group text-left rounded-2xl p-5 bg-gradient-to-b from-emerald-600/85 to-emerald-950/90 backdrop-blur-md border border-emerald-400/50 hover:border-emerald-300 hover:-translate-y-1 transition-all duration-200 shadow-2xl flex flex-col justify-between min-h-[190px]"
              >
                <div className="w-11 h-11 rounded-xl bg-emerald-400/20 border border-emerald-300/40 flex items-center justify-center">
                  <Database className="w-6 h-6 text-emerald-200" />
                </div>
                <div className="mt-4">
                  <h2 className="font-display font-bold text-base text-white">
                    Data Marketplace
                  </h2>
                  <p className="text-xs text-emerald-100/90 mt-1">Find · Analyze · Grow</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping White Trust Bar */}
      <section className="max-w-[1440px] mx-auto px-6 -mt-7 relative z-20">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-md px-6 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Verified Products</div>
              <div className="text-[11px] text-slate-500">Trust with Confidence</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Secure Payments</div>
              <div className="text-[11px] text-slate-500">Safe &amp; Reliable</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-violet-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Official Certificates</div>
              <div className="text-[11px] text-slate-500">Proof of Purchase</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Global Marketplace</div>
              <div className="text-[11px] text-slate-500">Worldwide Access</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Headphones className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">24/7 Support</div>
              <div className="text-[11px] text-slate-500">Always Here</div>
            </div>
          </div>
        </div>
      </section>

      {/* Our Marketplaces Section */}
      <section className="max-w-[1440px] mx-auto px-6 py-12 space-y-6">
        <div className="text-center max-w-xl mx-auto space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Our Marketplaces
          </h2>
          <p className="text-sm text-slate-600">
            Explore a world of verified digital software, AI models, and datasets.
          </p>
        </div>

        <MarketplaceCards onSelectMarketplace={(type) => onStartBuying(type)} />

        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onOpenHome}
            className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
          >
            <span>Open Main Marketplace Homepage</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Bottom Join Banner */}
      <section className="bg-gradient-to-r from-[#071538] via-[#0E2157] to-[#1A1354] text-white border-t border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="font-display font-bold text-lg sm:text-xl text-center sm:text-left">
            Join VARKYRO Today — Build, Trade and Grow Together!
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-violet-600 hover:from-blue-400 hover:to-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-lg whitespace-nowrap"
            >
              <span>Get Started</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Consistent Platform Footer */}
      <footer className="bg-[#040B1E] text-slate-300 border-t border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4">
          <VarkyroLogo variant="light" showTagline={true} size="sm" />
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400">
            <button type="button" onClick={onOpenReadiness} className="hover:text-white">
              Architecture &amp; Setup
            </button>
            <button type="button" onClick={() => onStartBuying('all')} className="hover:text-white">
              Buyer Portal
            </button>
            <button type="button" onClick={onStartSelling} className="hover:text-white">
              Seller Studio
            </button>
            <button type="button" onClick={onOpenCertificates} className="hover:text-white">
              Verify Certificate
            </button>
          </div>
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} VARKYRO.</p>
        </div>
      </footer>
    </div>
  );
};
