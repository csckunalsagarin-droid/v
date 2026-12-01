import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Table2,
} from 'lucide-react';
import {
  api,
  ApiError,
  AuthUser,
  MarketplaceListing,
  SafeDatasetSamplePreview,
} from '../lib/api';
import { DEMO_SAMPLE_LISTINGS, DEMO_SAMPLE_METADATA } from '../lib/demoData';
import { MarketplaceUploadWorkbench } from './MarketplaceUploadWorkbench';

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayWindow extends Window {
  Razorpay?: new (options: Record<string, unknown>) => {
    open: () => void;
    on: (event: string, handler: (resp: Record<string, unknown>) => void) => void;
  };
}

export interface MarketplaceServiceWorkspaceProps {
  marketplaceType: 'software' | 'ai_model' | 'data';
  user: AuthUser | null;
  initialMode?: 'buy' | 'sell' | 'purchases';
  initialCategory?: string;
  initialSelectedListingId?: string | null;
  onBackToHub: () => void;
  onRequireAuth: () => void;
  onOpenReadiness: () => void;
  onOpenCertificates: () => void;
}

const DOMAIN_THEME = {
  software: {
    title: 'Software Marketplace',
    subtitle:
      'Discover, verify, and purchase packaged applications, CLI tools, developer utilities, and source bundles.',
    Icon: Code2,
    headerGradient: 'from-blue-700 via-blue-800 to-slate-900',
    primaryBtn: 'bg-blue-600 hover:bg-blue-700',
    activeTabText: 'text-blue-700',
    accentBorder: 'border-blue-600 ring-2 ring-blue-100',
    accentText: 'text-blue-700',
    accentSoft: 'bg-blue-50 border-blue-200 text-blue-800',
    rzpColor: '#2563EB',
    categories: ['Developer Tools', 'Security', 'Productivity', 'DevOps', 'Web Apps', 'General'],
  },
  ai_model: {
    title: 'AI Model Marketplace',
    subtitle:
      'License verified AI weights, vision transformers, audio models, and gated inference endpoints with full model cards.',
    Icon: Cpu,
    headerGradient: 'from-violet-700 via-purple-800 to-slate-900',
    primaryBtn: 'bg-violet-600 hover:bg-violet-700',
    activeTabText: 'text-violet-700',
    accentBorder: 'border-violet-600 ring-2 ring-violet-100',
    accentText: 'text-violet-700',
    accentSoft: 'bg-violet-50 border-violet-200 text-violet-800',
    rzpColor: '#7C3AED',
    categories: ['Vision', 'NLP', 'Multimodal', 'Audio', 'Tabular ML', 'General'],
  },
  data: {
    title: 'Data Marketplace',
    subtitle:
      'Inspect safe sample previews, provenance declarations, and strict PII-verified datasets across CSV, JSON, and Parquet.',
    Icon: Database,
    headerGradient: 'from-emerald-700 via-emerald-800 to-slate-900',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-700',
    activeTabText: 'text-emerald-700',
    accentBorder: 'border-emerald-600 ring-2 ring-emerald-100',
    accentText: 'text-emerald-700',
    accentSoft: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    rzpColor: '#059669',
    categories: ['Analytics', 'Finance', 'Healthcare De-identified', 'Retail', 'Geospatial', 'General'],
  },
} as const;

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'Package Ready';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isGifUrl(url: string): boolean {
  return /\.gif(?:\?|$)/i.test(url);
}

export const MarketplaceServiceWorkspace: React.FC<MarketplaceServiceWorkspaceProps> = ({
  marketplaceType,
  user,
  initialMode = 'buy',
  initialCategory = 'all',
  initialSelectedListingId = null,
  onBackToHub,
  onRequireAuth,
  onOpenReadiness,
  onOpenCertificates,
}) => {
  const theme = DOMAIN_THEME[marketplaceType];
  const HeaderIcon = theme.Icon;

  const [mode, setMode] = useState<'buy' | 'sell' | 'purchases'>(initialMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [maxPriceInr, setMaxPriceInr] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');

  // AI Model specific filters
  const [modelTypeFilter, setModelTypeFilter] = useState('all');
  const [modelFormatFilter, setModelFormatFilter] = useState('all');
  const [capabilityFilter, setCapabilityFilter] = useState('all');

  // Data Marketplace specific filters
  const [datasetFormatFilter, setDatasetFormatFilter] = useState('all');

  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedListingId);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [sampleViewMode, setSampleViewMode] = useState<'table' | 'raw'>('table');
  const [detail, setDetail] = useState<{
    listing: MarketplaceListing;
    metadata: Record<string, unknown> | null;
    verificationReport: Record<string, unknown> | null;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [purchases, setPurchases] = useState<Array<Record<string, unknown>>>([]);
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [sellerContacts, setSellerContacts] = useState<Record<string, Record<string, unknown>>>({});
  const [revealedAccess, setRevealedAccess] = useState<
    Record<
      string,
      {
        downloadAvailable: boolean;
        artifactFilename: string | null;
        endpointAccess: {
          deliveryType: string;
          endpointUrl: string | null;
          repositoryAccessUrl: string | null;
          endpointAuthInstructions: string | null;
          apiKeyHeaderHint: string | null;
          accessNotes: string | null;
        } | null;
      }
    >
  >({});

  const [checkoutStatus, setCheckoutStatus] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setCategoryFilter(initialCategory || 'all');
  }, [initialCategory]);

  useEffect(() => {
    if (initialSelectedListingId) {
      setSelectedId(initialSelectedListingId);
      setActivePreviewIdx(0);
    }
  }, [initialSelectedListingId]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setSetupError(null);

    if (user?.isDemo) {
      const numericMax = Number(maxPriceInr);
      const q = searchQuery.trim().toLowerCase();
      let filtered = DEMO_SAMPLE_LISTINGS.filter((item) => {
        if (item.marketplace_type !== marketplaceType) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (Number.isFinite(numericMax) && numericMax > 0 && item.price_paise > numericMax * 100) {
          return false;
        }
        if (
          q &&
          !item.title.toLowerCase().includes(q) &&
          !item.summary.toLowerCase().includes(q) &&
          !item.category.toLowerCase().includes(q)
        ) {
          return false;
        }
        const dm = (item.domain_metadata || {}) as Record<string, unknown>;
        if (
          marketplaceType === 'ai_model' &&
          modelTypeFilter !== 'all' &&
          !String(dm.modelType || '').toLowerCase().includes(modelTypeFilter.toLowerCase())
        ) {
          return false;
        }
        if (
          marketplaceType === 'ai_model' &&
          modelFormatFilter !== 'all' &&
          !String(dm.modelFormat || '').toLowerCase().includes(modelFormatFilter.toLowerCase())
        ) {
          return false;
        }
        if (
          marketplaceType === 'ai_model' &&
          capabilityFilter !== 'all' &&
          !(Array.isArray(dm.capabilities) ? dm.capabilities : []).some((c) =>
            String(c).toLowerCase().includes(capabilityFilter.toLowerCase())
          )
        ) {
          return false;
        }
        if (
          marketplaceType === 'data' &&
          datasetFormatFilter !== 'all' &&
          !String(dm.datasetFormat || '').toLowerCase().includes(datasetFormatFilter.toLowerCase())
        ) {
          return false;
        }
        return true;
      });
      if (sortOrder === 'price_asc') {
        filtered = [...filtered].sort((a, b) => a.price_paise - b.price_paise);
      } else if (sortOrder === 'price_desc') {
        filtered = [...filtered].sort((a, b) => b.price_paise - a.price_paise);
      }
      setListings(filtered);
      setLoading(false);
      return;
    }

    try {
      const numericMax = Number(maxPriceInr);
      const res = await api.getMarketplaceListings({
        type: marketplaceType,
        category: categoryFilter,
        maxPriceInr: Number.isFinite(numericMax) && numericMax > 0 ? numericMax : undefined,
        q: searchQuery,
        sort: sortOrder === 'newest' ? undefined : sortOrder,
        modelType: marketplaceType === 'ai_model' ? modelTypeFilter : undefined,
        format: marketplaceType === 'ai_model' ? modelFormatFilter : undefined,
        capability: marketplaceType === 'ai_model' ? capabilityFilter : undefined,
        datasetFormat: marketplaceType === 'data' ? datasetFormatFilter : undefined,
      });
      setListings(Array.isArray(res?.listings) ? res.listings : []);
    } catch (err) {
      setListings([]);
      setSetupError(err instanceof Error ? err.message : 'Unable to load listings.');
    } finally {
      setLoading(false);
    }
  }, [
    user?.isDemo,
    marketplaceType,
    categoryFilter,
    maxPriceInr,
    searchQuery,
    sortOrder,
    modelTypeFilter,
    modelFormatFilter,
    capabilityFilter,
    datasetFormatFilter,
  ]);

  useEffect(() => {
    if (mode === 'buy') {
      void loadCatalog();
    }
  }, [mode, loadCatalog]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setActivePreviewIdx(0);
    setCheckoutError(null);
    setCheckoutStatus(null);

    if (user?.isDemo) {
      const sample = DEMO_SAMPLE_LISTINGS.find((item) => item.id === selectedId) || null;
      if (sample) {
        setDetail({
          listing: sample,
          metadata: DEMO_SAMPLE_METADATA[sample.id] || { sandboxOnly: true },
          verificationReport: {
            overallStatus: 'demo_sample_preview',
            checks: [
              {
                name: 'Demo Sandbox Structure',
                passed: true,
                detail: 'Sample preview only — isolated from production verification systems.',
              },
            ],
          },
        });
      } else {
        setDetail(null);
      }
      setDetailLoading(false);
      return;
    }

    let active = true;
    setDetailLoading(true);
    api
      .getListingDetail(selectedId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setCheckoutError(err instanceof Error ? err.message : 'Failed to load detail.');
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, user?.isDemo]);

  const loadAccountPurchases = useCallback(async () => {
    if (!user || user.isDemo) return;
    try {
      const [purchRes, ordRes] = await Promise.all([
        api.getBuyerPurchases(),
        api.getBuyerOrders(),
      ]);
      const allPurch = Array.isArray(purchRes?.purchases) ? purchRes.purchases : [];
      const allOrds = Array.isArray(ordRes?.orders) ? ordRes.orders : [];
      setPurchases(allPurch.filter((p) => p.marketplace_type === marketplaceType));
      setOrders(allOrds.filter((o) => o.marketplace_type === marketplaceType));
    } catch {
      setPurchases([]);
      setOrders([]);
    }
  }, [user, marketplaceType]);

  useEffect(() => {
    if (mode === 'purchases') {
      void loadAccountPurchases();
    }
  }, [mode, loadAccountPurchases]);

  const handleCheckout = async (listing: MarketplaceListing) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setCheckoutError(null);
    setCheckoutStatus(null);

    if (user.isDemo) {
      const demoOrderId = `DEMO-${marketplaceType.toUpperCase()}-${Date.now().toString().slice(-5)}`;
      setPurchases((prev) => {
        if (prev.some((p) => String(p.listing_id) === listing.id)) return prev;
        return [
          {
            access_id: `demo-access-${listing.id}`,
            listing_id: listing.id,
            marketplace_type: listing.marketplace_type,
            title: `${listing.title} [DEMO SAMPLE]`,
            version: listing.version,
            seller_name: listing.seller_name,
            license_type: listing.license_type,
            download_count: 0,
            artifact_filename: listing.artifact_filename,
          },
          ...prev,
        ];
      });
      setOrders((prev) => [
        {
          id: demoOrderId,
          marketplace_type: listing.marketplace_type,
          listing_title: `${listing.title} [DEMO SAMPLE]`,
          razorpay_order_id: `${demoOrderId} (No Charge)`,
          status: 'demo_preview_only',
          amount_paise: listing.price_paise,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setCheckoutStatus(
        'Demo Sandbox preview recorded in memory only. No Razorpay payment, download, or official certificate was issued.'
      );
      return;
    }

    setPaying(true);
    try {
      const order = await api.createRazorpayOrder(listing.id);
      const Rzp = (window as RazorpayWindow).Razorpay;
      if (!Rzp) {
        throw new Error(
          'Razorpay Checkout script failed to load. Ensure checkout.razorpay.com is reachable.'
        );
      }
      const rzp = new Rzp({
        key: order.razorpayKeyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: `VARKYRO ${theme.title}`,
        description: `${order.listingTitle} — Verified Purchase`,
        order_id: order.razorpayOrderId,
        prefill: {
          name: user.displayName,
          email: user.email,
        },
        theme: { color: theme.rzpColor },
        handler: async (resp: RazorpaySuccessResponse) => {
          try {
            setCheckoutStatus('Verifying Razorpay signature with VARKYRO backend...');
            const verified = await api.verifyRazorpayPayment({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
            });
            setCheckoutStatus(
              `Payment verified! Access unlocked and Certificate ${verified.buyerCertNum || ''} issued.`
            );
            await loadAccountPurchases();
            setMode('purchases');
          } catch (verifyErr) {
            setCheckoutError(
              verifyErr instanceof Error ? verifyErr.message : 'Backend signature verification failed.'
            );
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      });
      rzp.on('payment.failed', (resp) => {
        const errObj = resp.error as { description?: string } | undefined;
        setCheckoutError(errObj?.description || 'Razorpay payment failed.');
        setPaying(false);
      });
      rzp.open();
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setCheckoutError(`${err.message} Configure Razorpay keys in server Secrets/env.`);
      } else {
        setCheckoutError(err instanceof Error ? err.message : 'Unable to start Razorpay checkout.');
      }
      setPaying(false);
    }
  };

  const handleRevealDeliveryAccess = async (listingId: string) => {
    if (user?.isDemo) return;
    try {
      const access = await api.getPurchasedAccessDetails(listingId);
      setRevealedAccess((prev) => ({
        ...prev,
        [listingId]: {
          downloadAvailable: access.downloadAvailable,
          artifactFilename: access.artifactFilename,
          endpointAccess: access.endpointAccess,
        },
      }));
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to verify purchase access.');
    }
  };

  const handleRevealContact = async (listingId: string) => {
    if (user?.isDemo) {
      setSellerContacts((prev) => ({
        ...prev,
        [listingId]: {
          disclosed: false,
          reason: 'Real seller contact information is disabled in Demo Workspace.',
        },
      }));
      return;
    }
    try {
      const res = await api.getSellerContact(listingId);
      setSellerContacts((prev) => ({ ...prev, [listingId]: res }));
    } catch (err) {
      setSellerContacts((prev) => ({
        ...prev,
        [listingId]: {
          disclosed: false,
          reason: err instanceof Error ? err.message : 'Unavailable',
        },
      }));
    }
  };

  const detailMeta = (detail?.metadata || {}) as Record<string, unknown>;
  const detailSample = detailMeta.safeSamplePreview as SafeDatasetSamplePreview | undefined;
  const detailPreviews = Array.isArray(detail?.listing.preview_urls)
    ? detail.listing.preview_urls
    : [];

  return (
    <div className="bg-slate-50 min-h-[calc(100vh-4rem)]">
      {/* Domain Header */}
      <section className={`bg-gradient-to-r ${theme.headerGradient} text-white border-b border-white/10`}>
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
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <HeaderIcon className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                  {theme.title}
                </h1>
                <p className="text-xs sm:text-sm text-white/80 mt-0.5 max-w-2xl">
                  {theme.subtitle}
                </p>
              </div>
            </div>
          </div>

          {/* Dedicated Buy / Sell / Purchases Mode Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/15 backdrop-blur self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setMode('buy')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'buy'
                  ? `bg-white ${theme.activeTabText} shadow-sm`
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Buy &amp; Browse
            </button>
            <button
              type="button"
              onClick={() => setMode('sell')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'sell'
                  ? `bg-white ${theme.activeTabText} shadow-sm`
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Store className="w-3.5 h-3.5" /> Sell &amp; Upload
            </button>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onRequireAuth();
                  return;
                }
                setMode('purchases');
              }}
              className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'purchases'
                  ? `bg-white ${theme.activeTabText} shadow-sm`
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" /> My Purchases
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-6 py-8">
        {/* BUYER CATALOG MODE */}
        {mode === 'buy' && (
          <div className="space-y-6">
            {/* Search & Domain-Specific Filter Rail */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search verified ${theme.title.toLowerCase()}...`}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="all">All Categories</option>
                {theme.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {marketplaceType === 'ai_model' && (
                <>
                  <select
                    value={modelTypeFilter}
                    onChange={(e) => setModelTypeFilter(e.target.value)}
                    aria-label="Filter by model type"
                    className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
                  >
                    <option value="all">All Model Types</option>
                    <option value="LLM">LLM / Language</option>
                    <option value="Vision">Vision / OCR</option>
                    <option value="Multimodal">Multimodal</option>
                    <option value="Audio">Audio / Speech</option>
                    <option value="Embedding">Embedding</option>
                  </select>
                  <select
                    value={modelFormatFilter}
                    onChange={(e) => setModelFormatFilter(e.target.value)}
                    aria-label="Filter by model format"
                    className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
                  >
                    <option value="all">All Formats</option>
                    <option value="SafeTensors">SafeTensors</option>
                    <option value="ONNX">ONNX</option>
                    <option value="GGUF">GGUF</option>
                    <option value="PyTorch">PyTorch</option>
                    <option value="Endpoint">Hosted Endpoint</option>
                  </select>
                  <select
                    value={capabilityFilter}
                    onChange={(e) => setCapabilityFilter(e.target.value)}
                    aria-label="Filter by capability"
                    className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
                  >
                    <option value="all">All Capabilities</option>
                    <option value="Reasoning">Reasoning</option>
                    <option value="OCR">OCR &amp; Layout</option>
                    <option value="Classification">Classification</option>
                    <option value="Generation">Text Generation</option>
                    <option value="Embeddings">Embeddings</option>
                  </select>
                </>
              )}

              {marketplaceType === 'data' && (
                <select
                  value={datasetFormatFilter}
                  onChange={(e) => setDatasetFormatFilter(e.target.value)}
                  aria-label="Filter by dataset format"
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
                >
                  <option value="all">All Data Formats</option>
                  <option value="CSV">CSV</option>
                  <option value="Parquet">Parquet</option>
                  <option value="JSON">JSON</option>
                  <option value="JSONL">JSONL</option>
                </select>
              )}

              <input
                type="number"
                min={0}
                value={maxPriceInr}
                onChange={(e) => setMaxPriceInr(e.target.value)}
                placeholder="Max ₹"
                aria-label="Maximum price in INR"
                className="w-24 px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 tabular-nums"
              />

              <select
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as 'newest' | 'price_asc' | 'price_desc')
                }
                aria-label="Sort listings"
                className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-700"
              >
                <option value="newest">Newest Verified</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            {setupError ? (
              <div className="bg-white rounded-xl border border-amber-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display font-bold text-base text-slate-900">
                      Database Setup Required
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">{setupError}</p>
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
            ) : loading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
                ))}
              </div>
            ) : listings.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
                <HeaderIcon className={`w-9 h-9 mx-auto ${theme.accentText}`} />
                <h3 className="font-display font-bold text-lg text-slate-900">
                  No Verified {theme.title} Listings Match Your Filters
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Adjust filters or switch to <strong>Sell &amp; Upload</strong> to publish the
                  first verified asset in this category.
                </p>
                <button
                  type="button"
                  onClick={() => setMode('sell')}
                  className={`px-5 py-2.5 rounded-xl text-white text-xs font-semibold ${theme.primaryBtn}`}
                >
                  Open Seller Upload Studio
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Catalog Cards Grid */}
                <div
                  className={`${
                    selectedId ? 'lg:col-span-7' : 'lg:col-span-12'
                  } grid grid-cols-1 md:grid-cols-2 ${selectedId ? '' : 'xl:grid-cols-3'} gap-5`}
                >
                  {listings.map((item) => {
                    const dm = (item.domain_metadata || {}) as Record<string, unknown>;
                    const firstPreview =
                      Array.isArray(item.preview_urls) && item.preview_urls.length > 0
                        ? item.preview_urls[0]
                        : null;
                    const hasGif =
                      Array.isArray(item.preview_urls) && item.preview_urls.some(isGifUrl);

                    return (
                      <div
                        key={item.id}
                        className={`bg-white rounded-xl border overflow-hidden flex flex-col justify-between transition-all ${
                          selectedId === item.id
                            ? theme.accentBorder
                            : 'border-slate-200 hover:shadow-md'
                        }`}
                      >
                        <div>
                          {firstPreview && (
                            <div className="relative aspect-[16/10] bg-slate-100 border-b border-slate-200 overflow-hidden">
                              <img
                                src={firstPreview}
                                alt={`${item.title} preview`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              {hasGif && (
                                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[10px] font-bold">
                                  GIF PREVIEW
                                </span>
                              )}
                            </div>
                          )}

                          <div className="p-5 space-y-2.5">
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span className={`font-semibold ${theme.accentText}`}>
                                {item.category}
                              </span>
                              <span className="font-mono">v{item.version}</span>
                            </div>

                            <h3 className="font-display font-bold text-lg text-slate-900 leading-snug">
                              {item.title}
                            </h3>
                            <p className="text-sm text-slate-600 line-clamp-2">{item.summary}</p>

                            {/* Domain-specific card metadata line (middot separated, zero clutter) */}
                            {marketplaceType === 'software' && (
                              <div className="text-xs text-slate-500 pt-1">
                                Seller: <span className="font-medium text-slate-700">{item.seller_name}</span> ·{' '}
                                {item.license_type} · {formatBytes(item.artifact_size_bytes)}
                              </div>
                            )}

                            {marketplaceType === 'ai_model' && (
                              <div className="text-xs text-slate-500 pt-1 space-y-1">
                                <div>
                                  {String(dm.modelType || 'AI Model')} ·{' '}
                                  {String(dm.modelFormat || 'Weights')} ·{' '}
                                  {dm.deliveryType === 'secure_endpoint'
                                    ? 'Secure Endpoint Access'
                                    : 'Model Weight Download'}
                                </div>
                                <div className="text-slate-600">
                                  Seller: <span className="font-medium text-slate-800">{item.seller_name}</span>
                                </div>
                              </div>
                            )}

                            {marketplaceType === 'data' && (
                              <div className="text-xs text-slate-500 pt-1 space-y-1">
                                <div>
                                  {String(dm.datasetFormat || 'Dataset')} ·{' '}
                                  {formatBytes(item.artifact_size_bytes)} ·{' '}
                                  {dm.piiRedacted ? 'PII Cleared' : 'Compliance Checked'}
                                </div>
                                <div className="text-slate-600 truncate">
                                  Source: {String(dm.dataSource || item.seller_name)}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                          <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
                            ₹{(item.price_paise / 100).toLocaleString('en-IN')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className={`px-4 py-2 rounded-lg text-white text-xs font-semibold whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
                          >
                            Inspect &amp; Buy
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sticky Product Detail Inspector */}
                {selectedId && (
                  <div className="lg:col-span-5">
                    <div className="bg-white rounded-xl border border-slate-200 p-6 sticky top-20 space-y-5">
                      {detailLoading ? (
                        <div className="h-72 animate-pulse bg-slate-100 rounded-lg" />
                      ) : detail ? (
                        <>
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <div className={`text-xs font-semibold ${theme.accentText}`}>
                                Verified {theme.title.replace(' Marketplace', '')} · v
                                {detail.listing.version} · {detail.listing.category}
                              </div>
                              <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                                {detail.listing.title}
                              </h2>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Seller: <span className="font-semibold text-slate-700">{detail.listing.seller_name}</span>{' '}
                                · License: {detail.listing.license_type}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedId(null)}
                              className="text-xs text-slate-500 hover:text-slate-900"
                            >
                              Close
                            </button>
                          </div>

                          {/* Preview Gallery (supports full animation on .gif!) */}
                          {detailPreviews.length > 0 && (
                            <div className="space-y-2">
                              <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100 aspect-[16/10]">
                                <img
                                  src={detailPreviews[activePreviewIdx] || detailPreviews[0]}
                                  alt={`${detail.listing.title} preview`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                {isGifUrl(detailPreviews[activePreviewIdx] || detailPreviews[0]) && (
                                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[10px] font-bold">
                                    ANIMATED GIF
                                  </span>
                                )}
                              </div>
                              {detailPreviews.length > 1 && (
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                  {detailPreviews.map((url, idx) => (
                                    <button
                                      key={url}
                                      type="button"
                                      onClick={() => setActivePreviewIdx(idx)}
                                      className={`relative w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                                        activePreviewIdx === idx
                                          ? theme.accentBorder
                                          : 'border-slate-200 opacity-75 hover:opacity-100'
                                      }`}
                                    >
                                      <img
                                        src={url}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          <p className="text-sm text-slate-700 leading-relaxed">
                            {detail.listing.description}
                          </p>

                          {/* Domain-specific Detail Blocks */}
                          {marketplaceType === 'software' && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <span className="text-slate-500">Package Size</span>
                                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                    {formatBytes(detail.listing.artifact_size_bytes)}
                                  </div>
                                </div>
                                <div>
                                  <span className="text-slate-500">SHA-256 Checksum</span>
                                  <div className="font-mono text-slate-900 truncate">
                                    {detail.listing.artifact_checksum || 'Verified'}
                                  </div>
                                </div>
                              </div>
                              {Array.isArray(detailMeta.features) &&
                                detailMeta.features.length > 0 && (
                                  <div className="pt-2 border-t border-slate-200">
                                    <div className="font-semibold text-slate-800 mb-1">
                                      Key Software Features
                                    </div>
                                    <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                                      {detailMeta.features.map((f, idx) => (
                                        <li key={idx}>{String(f)}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                            </div>
                          )}

                          {marketplaceType === 'ai_model' && (
                            <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 space-y-2.5 text-xs">
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <span className="text-slate-500">Model Type &amp; Format</span>
                                  <div className="font-semibold text-slate-900">
                                    {String(detailMeta.modelType || 'AI Model')} ·{' '}
                                    {String(detailMeta.modelFormat || 'Package')}
                                  </div>
                                </div>
                                <div>
                                  <span className="text-slate-500">Delivery Method</span>
                                  <div className="font-semibold text-violet-800">
                                    {detailMeta.deliveryType === 'secure_endpoint'
                                      ? 'Secure Endpoint / Repo (Unlocked post-purchase)'
                                      : 'Verified Model Package Download'}
                                  </div>
                                </div>
                              </div>
                              {Array.isArray(detailMeta.capabilities) &&
                                detailMeta.capabilities.length > 0 && (
                                  <div>
                                    <span className="text-slate-500">Capabilities: </span>
                                    <span className="font-medium text-slate-800">
                                      {detailMeta.capabilities.map(String).join(' · ')}
                                    </span>
                                  </div>
                                )}
                              {Boolean(detailMeta.distributionRights) && (
                                <div>
                                  <span className="text-slate-500">Rights: </span>
                                  <span className="font-medium text-slate-800">
                                    {String(detailMeta.distributionRights)}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}

                          {marketplaceType === 'data' && (
                            <div className="space-y-3">
                              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2 text-xs">
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <span className="text-slate-500">Format &amp; Scale</span>
                                    <div className="font-semibold text-slate-900">
                                      {String(detailMeta.datasetFormat || 'CSV/JSON')} ·{' '}
                                      {String(detailMeta.rowCount || formatBytes(detail.listing.artifact_size_bytes))}
                                    </div>
                                  </div>
                                  <div>
                                    <span className="text-slate-500">PII Privacy Status</span>
                                    <div className="font-semibold text-emerald-800">
                                      {detailMeta.piiRedacted
                                        ? 'Strict PII Check Passed'
                                        : 'Verified Compliance'}
                                    </div>
                                  </div>
                                </div>
                                <div>
                                  <span className="text-slate-500">Source Declaration: </span>
                                  <span className="font-medium text-slate-800">
                                    {String(detailMeta.dataSource || 'Seller Declared')}
                                  </span>
                                </div>
                                {Boolean(detailMeta.distributionRights) && (
                                  <div>
                                    <span className="text-slate-500">Distribution Rights: </span>
                                    <span className="font-medium text-slate-800">
                                      {String(detailMeta.distributionRights)}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Safe Sample Preview Viewer */}
                              {detailSample && detailSample.columns?.length > 0 && (
                                <div className="rounded-xl border border-slate-200 overflow-hidden">
                                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
                                    <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
                                      <Table2 className="w-3.5 h-3.5 text-emerald-600" />
                                      Verified Safe Sample Preview ({detailSample.rows.length} rows)
                                    </span>
                                    <div className="flex gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setSampleViewMode('table')}
                                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                          sampleViewMode === 'table'
                                            ? 'bg-emerald-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-200'
                                        }`}
                                      >
                                        Table
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSampleViewMode('raw')}
                                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                          sampleViewMode === 'raw'
                                            ? 'bg-emerald-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-200'
                                        }`}
                                      >
                                        Raw
                                      </button>
                                    </div>
                                  </div>
                                  {sampleViewMode === 'table' ? (
                                    <div className="overflow-x-auto max-h-48 bg-white">
                                      <table className="w-full text-[11px] text-left">
                                        <thead className="bg-slate-100 text-slate-700 sticky top-0">
                                          <tr>
                                            {detailSample.columns.map((c) => (
                                              <th key={c} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                                                {c}
                                              </th>
                                            ))}
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {detailSample.rows.slice(0, 8).map((row, idx) => (
                                            <tr key={idx}>
                                              {detailSample.columns.map((c) => (
                                                <td
                                                  key={c}
                                                  className="px-2.5 py-1.5 font-mono text-slate-700 whitespace-nowrap"
                                                >
                                                  {row[c] ?? ''}
                                                </td>
                                              ))}
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <pre className="p-3 text-[11px] font-mono bg-slate-900 text-emerald-100 overflow-x-auto max-h-48">
                                      {detailSample.previewText}
                                    </pre>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Verification Report Checks */}
                          {detail.verificationReport && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4" />
                                  Verification: {String(detail.verificationReport.overallStatus || 'verified')}
                                </span>
                                <span className="font-mono text-[11px] text-emerald-700">
                                  {Array.isArray(detail.verificationReport.checks)
                                    ? `${detail.verificationReport.checks.filter((c: { passed?: boolean }) => c.passed).length}/${detail.verificationReport.checks.length} passed`
                                    : 'Verified'}
                                </span>
                              </div>
                              {Array.isArray(detail.verificationReport.checks) && (
                                <ul className="text-[11px] text-emerald-900/90 space-y-0.5">
                                  {detail.verificationReport.checks.map(
                                    (c: { name?: string; passed?: boolean; detail?: string }, idx: number) => (
                                      <li key={idx}>
                                        {c.passed ? '✓' : '✗'} {c.name}: {c.detail}
                                      </li>
                                    )
                                  )}
                                </ul>
                              )}
                            </div>
                          )}

                          {checkoutError && (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                              {checkoutError}
                            </div>
                          )}
                          {checkoutStatus && (
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                              {checkoutStatus}
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                            <div>
                              <div className="text-xs text-slate-500">Verified Price</div>
                              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                                ₹{(detail.listing.price_paise / 100).toLocaleString('en-IN')}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={paying}
                              onClick={() => void handleCheckout(detail.listing)}
                              className={`px-5 py-3 rounded-xl text-white text-sm font-semibold shadow-md disabled:opacity-60 whitespace-nowrap shrink-0 ${theme.primaryBtn}`}
                            >
                              {user?.isDemo
                                ? 'Simulate Demo Order (No Charge)'
                                : paying
                                  ? 'Processing...'
                                  : 'Buy with Razorpay'}
                            </button>
                          </div>
                        </>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SELLER UPLOAD & VERIFICATION WORKBENCH MODE */}
        {mode === 'sell' && (
          <MarketplaceUploadWorkbench
            marketplaceType={marketplaceType}
            user={user}
            onRequireAuth={onRequireAuth}
            onOpenReadiness={onOpenReadiness}
            onOpenVerifyHub={onOpenCertificates}
          />
        )}

        {/* MY PURCHASES & POST-PAYMENT GATED DELIVERY MODE */}
        {mode === 'purchases' && (
          <div className="space-y-6">
            {checkoutError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {checkoutError}
              </div>
            )}

            <div className="space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Verified {theme.title} Purchases &amp; Delivery Access
              </h2>
              {purchases.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
                  <h3 className="font-display font-bold text-lg text-slate-900">
                    No Verified {theme.title} Purchases Yet
                  </h3>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Downloads, gated AI model endpoints, seller contact info, and certificates unlock
                    automatically once Razorpay payment verification completes.
                  </p>
                </div>
              ) : (
                purchases.map((p) => {
                  const listingId = String(p.listing_id);
                  const contact = sellerContacts[listingId];
                  const access = revealedAccess[listingId];
                  return (
                    <div
                      key={String(p.access_id)}
                      className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Payment Verified · Access Active</span>
                          </div>
                          <h3 className="font-display font-bold text-lg text-slate-900 mt-1">
                            {String(p.title)} (v{String(p.version)})
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">
                            Seller: {String(p.seller_name)} · License: {String(p.license_type)} ·
                            Downloads: <span className="tabular-nums">{String(p.download_count)}</span>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          {user?.isDemo ? (
                            <span className="px-3.5 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold">
                              Real Seller Downloads Disabled in Demo Mode
                            </span>
                          ) : (
                            <>
                              {p.artifact_filename && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    api.downloadPurchasedArtifact(
                                      listingId,
                                      String(p.artifact_filename || 'varkyro-asset')
                                    )
                                  }
                                  className={`px-4 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 ${theme.primaryBtn}`}
                                >
                                  <Download className="w-3.5 h-3.5" /> Download Asset
                                </button>
                              )}
                              {marketplaceType === 'ai_model' && (
                                <button
                                  type="button"
                                  onClick={() => void handleRevealDeliveryAccess(listingId)}
                                  className="px-4 py-2 rounded-lg border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <Lock className="w-3.5 h-3.5" /> Reveal Endpoint / Access
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRevealContact(listingId)}
                            className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                          >
                            Seller Contact
                          </button>
                          <button
                            type="button"
                            onClick={onOpenCertificates}
                            className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            Certificate <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {access?.endpointAccess && (
                        <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 text-xs space-y-1.5">
                          <div className="font-bold text-violet-900">
                            Unlocked AI Model Endpoint / Repository Delivery
                          </div>
                          {access.endpointAccess.endpointUrl && (
                            <div className="font-mono text-slate-800">
                              Endpoint: {access.endpointAccess.endpointUrl}
                            </div>
                          )}
                          {access.endpointAccess.repositoryAccessUrl && (
                            <div className="font-mono text-slate-800">
                              Repository: {access.endpointAccess.repositoryAccessUrl}
                            </div>
                          )}
                          {access.endpointAccess.endpointAuthInstructions && (
                            <div className="text-slate-700 whitespace-pre-wrap">
                              {access.endpointAccess.endpointAuthInstructions}
                            </div>
                          )}
                        </div>
                      )}

                      {contact && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                          {contact.disclosed ? (
                            <>
                              <div className="font-semibold text-slate-900">
                                Seller Support Contact ({String(contact.sellerName)})
                              </div>
                              <div className="flex items-center gap-2 text-slate-700">
                                <Mail className="w-3.5 h-3.5" /> {String(contact.supportEmail)}
                              </div>
                              {contact.supportPhone && (
                                <div className="flex items-center gap-2 text-slate-700">
                                  <Phone className="w-3.5 h-3.5" /> {String(contact.supportPhone)}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-slate-600">{String(contact.reason)}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {orders.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                <div className="px-4 py-3 border-b border-slate-200 font-display font-bold text-sm text-slate-900">
                  Order History
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Listing</th>
                      <th className="px-4 py-2.5 font-semibold">Razorpay Order</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((o) => (
                      <tr key={String(o.id)}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {String(o.listing_title)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">
                          {String(o.razorpay_order_id)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-emerald-700">
                          {String(o.status)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-right tabular-nums">
                          ₹{(Number(o.amount_paise) / 100).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
