import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  ChevronRight,
  Code2,
  Cpu,
  Database,
  Globe,
  Headphones,
  LayoutGrid,
  Lock,
  ShieldCheck,
  ShoppingCart,
  Store,
} from 'lucide-react';
import { api, MarketplaceListing } from '../lib/api';
import { AnimatedGlobeBackground } from './AnimatedGlobeBackground';
import { MarketplaceCards } from './MarketplaceCards';
import { VarkyroLogo } from './VarkyroLogo';

interface HomePageProps {
  onStartBuying: (marketplace?: 'all' | 'software' | 'ai_model' | 'data', category?: string) => void;
  onStartSelling: () => void;
  onOpenListing: (listingId: string) => void;
  onOpenReadiness: () => void;
  onOpenAuth: () => void;
  onStartDemo?: () => void;
}

const BROWSE_CATEGORIES: Array<{
  label: string;
  marketplace?: 'all' | 'software' | 'ai_model' | 'data';
  category?: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { label: 'All Verified Assets', marketplace: 'all', category: 'all', Icon: LayoutGrid },
  { label: 'Software', marketplace: 'software', category: 'all', Icon: Code2 },
  { label: 'AI Models', marketplace: 'ai_model', category: 'all', Icon: Cpu },
  { label: 'Datasets', marketplace: 'data', category: 'all', Icon: Database },
  { label: 'Developer Tools', marketplace: 'software', category: 'Developer Tools', Icon: Code2 },
  { label: 'NLP & Vision Models', marketplace: 'ai_model', category: 'Vision', Icon: Cpu },
  { label: 'Business Analytics', marketplace: 'data', category: 'Analytics', Icon: Database },
];

export const HomePage: React.FC<HomePageProps> = ({
  onStartBuying,
  onStartSelling,
  onOpenListing,
  onOpenReadiness,
  onOpenAuth,
  onStartDemo,
}) => {
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogPendingSetup, setCatalogPendingSetup] = useState(false);
  const [activeCategoryLabel, setActiveCategoryLabel] = useState('All Verified Assets');

  const loadCatalog = async (
    marketplace: 'all' | 'software' | 'ai_model' | 'data' = 'all',
    category = 'all'
  ) => {
    setLoading(true);
    setCatalogPendingSetup(false);
    try {
      const res = await api.getMarketplaceListings({
        type: marketplace,
        category,
      });
      setListings(Array.isArray(res?.listings) ? res.listings.slice(0, 6) : []);
    } catch {
      // Keep raw technical errors out of the public Homepage; direct diagnostics live in Setup Status
      setCatalogPendingSetup(true);
      setListings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog('all', 'all');
  }, []);

  return (
    <div className="bg-slate-50">
      {/* Main Homepage Cosmic Hero + Existing Corner Earth Rotation + Marketplace Cards */}
      <section className="relative bg-[#040B1E] text-white overflow-hidden">
        <AnimatedGlobeBackground />

        <div className="relative z-10 max-w-[1440px] mx-auto px-6 py-14 lg:py-20 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <VarkyroLogo variant="light" showTagline={true} size="md" />
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-balance">
                One Platform.{' '}
                <span className="bg-gradient-to-r from-sky-400 to-violet-400 bg-clip-text text-transparent">
                  Three Marketplaces.
                </span>
              </h1>
              <p className="text-slate-200 text-base sm:text-lg max-w-xl leading-relaxed">
                Buy, Sell and Trade Software, AI Models &amp; Data with Confidence, Security and
                Trust.
              </p>

              {/* Primary Buy & Sell Workflow Triggers */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => onStartBuying('all')}
                  className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 text-white font-semibold text-sm inline-flex items-center gap-3 shadow-lg shadow-blue-950/50 transition-all whitespace-nowrap shrink-0"
                >
                  <ShoppingCart className="w-5 h-5" />
                  <span>Start Buying</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onStartSelling}
                  className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-700 hover:from-violet-500 hover:to-purple-600 text-white font-semibold text-sm inline-flex items-center gap-3 shadow-lg shadow-purple-950/50 transition-all whitespace-nowrap shrink-0"
                >
                  <Store className="w-5 h-5" />
                  <span>Start Selling</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="hidden lg:flex lg:col-span-5 justify-end items-center">
              <div className="rounded-2xl border border-sky-400/25 bg-[#071538]/65 backdrop-blur-md p-6 max-w-sm space-y-3 shadow-2xl">
                <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Build · Trade · Grow Together
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Every asset undergoes verification before publishing. Payments settle through
                  Razorpay with cryptographic buyer &amp; seller certificates.
                </p>
                <div className="pt-1 flex items-center gap-3 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-sky-400" /> Verified Listings
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-violet-400" /> Escrow Verified
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Consistent Blue, Purple, Green Marketplace Cards */}
          <MarketplaceCards onSelectMarketplace={(type) => onStartBuying(type)} />
        </div>
      </section>

      {/* White Trust Bar */}
      <section className="max-w-[1440px] mx-auto px-6 -mt-6 relative z-20">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-6 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Verified Products</div>
              <div className="text-[11px] text-slate-500">Checked before publish</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Secure Payments</div>
              <div className="text-[11px] text-slate-500">Razorpay verified</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-violet-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Official Certificates</div>
              <div className="text-[11px] text-slate-500">Buyer &amp; seller proofs</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Headphones className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">24/7 Support</div>
              <div className="text-[11px] text-slate-500">Always Here</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900">Global Marketplace</div>
              <div className="text-[11px] text-slate-500">Worldwide Access</div>
            </div>
          </div>
        </div>
      </section>

      {/* Browse Categories Sidebar + Live Verified Marketplace Catalog */}
      <section className="max-w-[1440px] mx-auto px-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Verified Marketplace Catalog
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Live published products sourced directly from Supabase PostgreSQL &amp; MongoDB Atlas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartBuying('all')}
            className="text-sm font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            View All Products <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Browse Categories Sidebar */}
          <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-blue-700 to-indigo-800 px-4 py-3 text-white font-display font-bold text-sm flex items-center gap-2">
              <LayoutGrid className="w-4 h-4" />
              <span>Browse Categories</span>
            </div>
            <div className="divide-y divide-slate-100">
              {BROWSE_CATEGORIES.map((cat) => {
                const Icon = cat.Icon;
                const active = activeCategoryLabel === cat.label;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => {
                      setActiveCategoryLabel(cat.label);
                      void loadCatalog(cat.marketplace || 'all', cat.category || 'all');
                    }}
                    className={`w-full px-4 py-3 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>{cat.label}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Catalog Content */}
          <div className="lg:col-span-9">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse"
                  />
                ))}
              </div>
            ) : catalogPendingSetup || listings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    {catalogPendingSetup
                      ? 'Explore VARKYRO Marketplaces'
                      : `No Published Listings in "${activeCategoryLabel}" Yet`}
                  </h3>
                  <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                    {catalogPendingSetup
                      ? 'Live verified products appear here once marketplace listings are published. You can explore the three marketplaces, preview the isolated Demo Workspace, or publish your first verified product.'
                      : 'Publish a verified Software package, AI Model, or Dataset in Seller Studio to make it live across the marketplace.'}
                  </p>
                </div>
                <div className="pt-1 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onStartBuying('all')}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    Browse Marketplaces
                  </button>
                  {onStartDemo && (
                    <button
                      type="button"
                      onClick={onStartDemo}
                      className="px-5 py-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold transition-colors"
                    >
                      Try Demo Workspace
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onStartSelling}
                    className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold transition-colors"
                  >
                    Start Selling
                  </button>
                  {catalogPendingSetup && (
                    <button
                      type="button"
                      onClick={onOpenReadiness}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                    >
                      Setup Status
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {listings.map((item) => {
                  const accent =
                    item.marketplace_type === 'software'
                      ? 'text-blue-700 bg-blue-50 border-blue-200'
                      : item.marketplace_type === 'ai_model'
                        ? 'text-violet-700 bg-violet-50 border-violet-200'
                        : 'text-emerald-700 bg-emerald-50 border-emerald-200';
                  return (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between hover:shadow-md hover:border-blue-300 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold px-2 py-0.5 rounded-md border ${accent}`}>
                            {item.marketplace_type === 'software'
                              ? 'Software'
                              : item.marketplace_type === 'ai_model'
                                ? 'AI Model'
                                : 'Dataset'}
                          </span>
                          <span className="text-slate-500">v{item.version}</span>
                        </div>
                        <h3 className="font-display font-bold text-lg text-slate-900 mt-3">
                          {item.title}
                        </h3>
                        <p className="text-sm text-slate-600 mt-1 line-clamp-2">{item.summary}</p>
                        <div className="mt-2 text-xs text-slate-500">{item.category}</div>
                      </div>

                      <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                        <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
                          ₹{(item.price_paise / 100).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenListing(item.id)}
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Buy Now
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Join Strip & Footer */}
      <section className="bg-gradient-to-r from-[#071538] via-[#0E2157] to-[#1A1354] text-white border-t border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm sm:text-base font-display font-bold">
            Join VARKYRO Today — Build, Trade and Grow Together!
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-500 to-violet-600 hover:from-blue-400 hover:to-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-md whitespace-nowrap"
          >
            <span>Get Started</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      <footer className="bg-[#040B1E] text-slate-300 border-t border-white/10">
        <div className="max-w-[1440px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <VarkyroLogo variant="light" showTagline={true} size="sm" />
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400">
            <button type="button" onClick={onOpenReadiness} className="hover:text-white">
              Architecture &amp; Limits
            </button>
            <button type="button" onClick={() => onStartBuying('all')} className="hover:text-white">
              Buyer Marketplace
            </button>
            <button type="button" onClick={onStartSelling} className="hover:text-white">
              Seller Verification
            </button>
          </div>
          <p className="text-xs text-slate-500">© {new Date().getFullYear()} VARKYRO.</p>
        </div>
      </footer>
    </div>
  );
};
