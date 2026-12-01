import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileCode2,
  Film,
  ImagePlus,
  KeyRound,
  Lock,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  api,
  ApiError,
  AuthUser,
  MarketplaceListing,
  SafeDatasetSamplePreview,
} from '../lib/api';
import { DEMO_SAMPLE_LISTINGS } from '../lib/demoData';

export interface MarketplaceUploadWorkbenchProps {
  marketplaceType: 'software' | 'ai_model' | 'data';
  user: AuthUser | null;
  onRequireAuth: () => void;
  onOpenReadiness: () => void;
  onOpenVerifyHub?: () => void;
}

interface DropzoneProgressState {
  uploading: boolean;
  percent: number;
  fileName: string | null;
  fileSize: number | null;
  error: string | null;
  success: string | null;
}

const THEME_CONFIG = {
  software: {
    name: 'Software Marketplace',
    accentBg: 'bg-blue-600 hover:bg-blue-700',
    accentSoft: 'bg-blue-50 border-blue-200 text-blue-800',
    accentBorder: 'border-blue-300',
    accentText: 'text-blue-700',
    ringFocus: 'focus:ring-blue-600',
    packageLabel: 'Software Package Archive',
    packageAccept: '.zip,.tar,.gz,.tgz,.whl,.jar,.deb,.dmg,.pkg,.json',
    packageHint: 'Accepted: .zip, .tar, .gz, .tgz, .whl, .jar, .deb, .dmg, .pkg (max 50 MB)',
    defaultCategories: ['Developer Tools', 'Security', 'Productivity', 'DevOps', 'Web Apps'],
    defaultLicenses: ['Commercial Single-Seat', 'Team Enterprise License', 'MIT Open Source', 'Apache 2.0'],
  },
  ai_model: {
    name: 'AI Model Marketplace',
    accentBg: 'bg-violet-600 hover:bg-violet-700',
    accentSoft: 'bg-violet-50 border-violet-200 text-violet-800',
    accentBorder: 'border-violet-300',
    accentText: 'text-violet-700',
    ringFocus: 'focus:ring-violet-600',
    packageLabel: 'Model Weights / Inference Archive',
    packageAccept: '.safetensors,.onnx,.pt,.pth,.bin,.gguf,.zip,.tar,.gz,.json',
    packageHint: 'Accepted: .safetensors, .onnx, .pt, .pth, .bin, .gguf, .zip, .tar.gz (max 50 MB)',
    defaultCategories: ['Vision', 'NLP', 'Multimodal', 'Audio', 'Tabular ML'],
    defaultLicenses: ['Commercial API & Weights', 'Research Only', 'Apache 2.0', 'Custom Enterprise'],
  },
  data: {
    name: 'Data Marketplace',
    accentBg: 'bg-emerald-600 hover:bg-emerald-700',
    accentSoft: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    accentBorder: 'border-emerald-300',
    accentText: 'text-emerald-700',
    ringFocus: 'focus:ring-emerald-600',
    packageLabel: 'Full Verified Dataset File',
    packageAccept: '.csv,.jsonl,.parquet,.json,.tsv,.zip,.gz',
    packageHint: 'Accepted: .csv, .jsonl, .parquet, .json, .tsv, .zip, .gz (strict PII scan enforced)',
    defaultCategories: ['Analytics', 'Finance', 'Healthcare De-identified', 'Retail', 'Geospatial'],
    defaultLicenses: ['Commercial Analytics License', 'Academic & Research', 'CC BY 4.0', 'Enterprise Data Feed'],
  },
} as const;

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isGifUrl(url: string): boolean {
  return /\.gif(?:\?|$)/i.test(url);
}

export const MarketplaceUploadWorkbench: React.FC<MarketplaceUploadWorkbenchProps> = ({
  marketplaceType,
  user,
  onRequireAuth,
  onOpenReadiness,
  onOpenVerifyHub,
}) => {
  const theme = THEME_CONFIG[marketplaceType];

  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [sales, setSales] = useState<Array<Record<string, unknown>>>([]);
  const [sellerVerification, setSellerVerification] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Seller KYC & privacy
  const [mobileInput, setMobileInput] = useState('');
  const [contactVisibility, setContactVisibility] = useState<'after_purchase' | 'hidden'>('after_purchase');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');

  // Selected listing being created or edited in the Upload Workbench
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [category, setCategory] = useState<string>(theme.defaultCategories[0]);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [priceInr, setPriceInr] = useState('999');
  const [version, setVersion] = useState('1.0.0');
  const [licenseType, setLicenseType] = useState<string>(theme.defaultLicenses[0]);

  // Software-specific metadata fields
  const [swRuntimeTargets, setSwRuntimeTargets] = useState('Linux, macOS, Windows');
  const [swFeatures, setSwFeatures] = useState('');
  const [swSbomIncluded, setSwSbomIncluded] = useState(true);

  // AI Model-specific metadata fields
  const [aiModelType, setAiModelType] = useState('Vision Transformer');
  const [aiModelFormat, setAiModelFormat] = useState('ONNX / SafeTensors');
  const [aiCapabilities, setAiCapabilities] = useState('Inference, Classification, Feature Extraction');
  const [aiArchitecture, setAiArchitecture] = useState('');
  const [aiDeliveryType, setAiDeliveryType] = useState<'file_upload' | 'secure_endpoint'>('file_upload');
  const [aiEndpointUrl, setAiEndpointUrl] = useState('');
  const [aiRepositoryUrl, setAiRepositoryUrl] = useState('');
  const [aiAuthInstructions, setAiAuthInstructions] = useState('');
  const [aiOwnershipDeclared, setAiOwnershipDeclared] = useState(false);
  const [aiDistributionRights, setAiDistributionRights] = useState('Original Author Commercial Rights');

  // Data-specific metadata fields
  const [datasetFormat, setDatasetFormat] = useState('CSV / Parquet');
  const [datasetRows, setDatasetRows] = useState('');
  const [dataSource, setDataSource] = useState('');
  const [dataDistributionRights, setDataDistributionRights] = useState('Verified Commercial Dataset Rights');
  const [dataPiiAttested, setDataPiiAttested] = useState(false);

  // Dropzone upload states
  const [artifactDragOver, setArtifactDragOver] = useState(false);
  const [previewDragOver, setPreviewDragOver] = useState(false);
  const [sampleDragOver, setSampleDragOver] = useState(false);

  const [artifactProgress, setArtifactProgress] = useState<DropzoneProgressState>({
    uploading: false,
    percent: 0,
    fileName: null,
    fileSize: null,
    error: null,
    success: null,
  });
  const [sampleProgress, setSampleProgress] = useState<DropzoneProgressState>({
    uploading: false,
    percent: 0,
    fileName: null,
    fileSize: null,
    error: null,
    success: null,
  });
  const [previewProgress, setPreviewProgress] = useState<DropzoneProgressState>({
    uploading: false,
    percent: 0,
    fileName: null,
    fileSize: null,
    error: null,
    success: null,
  });

  const [reportsMap, setReportsMap] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [savingDraft, setSavingDraft] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    if (user.isDemo) {
      setLoading(false);
      setSetupError(null);
      setSellerVerification({
        email_verified: false,
        mobile_verified: false,
        contact_visibility: 'hidden',
        support_email: user.email,
      });
      setListings((prev) =>
        prev.length > 0
          ? prev
          : DEMO_SAMPLE_LISTINGS.filter((item) => item.marketplace_type === marketplaceType)
      );
      setSales([]);
      return;
    }

    setLoading(true);
    setSetupError(null);
    try {
      const [meRes, listRes, salesRes] = await Promise.all([
        api.getMe(),
        api.getSellerListings(),
        api.getSellerSales(),
      ]);
      setSellerVerification(meRes.sellerVerification);
      const allListings = Array.isArray(listRes?.listings) ? listRes.listings : [];
      const domainListings = allListings.filter((l) => l.marketplace_type === marketplaceType);
      setListings(domainListings);

      const allSales = Array.isArray(salesRes?.sales) ? salesRes.sales : [];
      setSales(allSales.filter((s) => s.marketplace_type === marketplaceType));

      const nextReports: Record<string, Array<Record<string, unknown>>> = {};
      for (const l of domainListings) {
        if (l.latest_report) {
          nextReports[l.id] = [l.latest_report];
        }
      }
      setReportsMap((prev) => ({ ...nextReports, ...prev }));

      if (meRes.sellerVerification) {
        setContactVisibility(
          meRes.sellerVerification.contact_visibility === 'hidden' ? 'hidden' : 'after_purchase'
        );
        setSupportEmail(String(meRes.sellerVerification.support_email || user.email || ''));
        setSupportPhone(String(meRes.sellerVerification.support_phone || ''));
      }
    } catch (err) {
      if (err instanceof ApiError && err.isSetupRequired) {
        setSetupError(err.message);
      } else {
        setBannerError(err instanceof Error ? err.message : 'Unable to load Seller workspace.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, marketplaceType]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeDraft = listings.find((l) => l.id === activeDraftId) || null;
  const activeDraftMeta = (activeDraft?.domain_metadata || {}) as Record<string, unknown>;
  const activeSafeSample = activeDraftMeta.safeSamplePreview as SafeDatasetSamplePreview | undefined;

  const populateFormFromListing = (item: MarketplaceListing) => {
    setActiveDraftId(item.id);
    setCategory(item.category);
    setTitle(item.title);
    setSummary(item.summary);
    setDescription(item.description);
    setPriceInr(String(Math.round(item.price_paise / 100)));
    setVersion(item.version);
    setLicenseType(item.license_type);

    const dm = (item.domain_metadata || {}) as Record<string, unknown>;
    if (marketplaceType === 'software') {
      setSwRuntimeTargets(
        Array.isArray(dm.runtimeTargets) ? dm.runtimeTargets.join(', ') : 'Linux, macOS, Windows'
      );
      setSwFeatures(Array.isArray(dm.features) ? dm.features.join('\n') : '');
      setSwSbomIncluded(dm.sbomIncluded !== false);
    } else if (marketplaceType === 'ai_model') {
      setAiModelType(String(dm.modelType || 'Vision Transformer'));
      setAiModelFormat(String(dm.modelFormat || 'ONNX / SafeTensors'));
      setAiCapabilities(
        Array.isArray(dm.capabilities) ? dm.capabilities.join(', ') : 'Inference, Classification'
      );
      setAiArchitecture(String(dm.architecture || ''));
      setAiDeliveryType(dm.deliveryType === 'secure_endpoint' ? 'secure_endpoint' : 'file_upload');
      setAiEndpointUrl(String(dm.endpointUrl || ''));
      setAiRepositoryUrl(String(dm.repositoryAccessUrl || ''));
      setAiAuthInstructions(String(dm.endpointAuthInstructions || ''));
      setAiOwnershipDeclared(Boolean(dm.ownershipDeclared));
      setAiDistributionRights(String(dm.distributionRights || 'Original Author Commercial Rights'));
    } else {
      setDatasetFormat(String(dm.datasetFormat || 'CSV / Parquet'));
      setDatasetRows(String(dm.rowCount || ''));
      setDataSource(String(dm.dataSource || ''));
      setDataDistributionRights(String(dm.distributionRights || 'Verified Commercial Dataset Rights'));
      setDataPiiAttested(Boolean(dm.piiRedacted));
    }

    setArtifactProgress({ uploading: false, percent: 0, fileName: null, fileSize: null, error: null, success: null });
    setSampleProgress({ uploading: false, percent: 0, fileName: null, fileSize: null, error: null, success: null });
    setPreviewProgress({ uploading: false, percent: 0, fileName: null, fileSize: null, error: null, success: null });
  };

  const resetFormToNewDraft = () => {
    setActiveDraftId(null);
    setCategory(theme.defaultCategories[0]);
    setTitle('');
    setSummary('');
    setDescription('');
    setPriceInr('999');
    setVersion('1.0.0');
    setLicenseType(theme.defaultLicenses[0]);
    setSwFeatures('');
    setAiArchitecture('');
    setAiEndpointUrl('');
    setAiRepositoryUrl('');
    setAiAuthInstructions('');
    setAiOwnershipDeclared(false);
    setDatasetRows('');
    setDataSource('');
    setDataPiiAttested(false);
  };

  const buildDomainMetadataPayload = (): Record<string, unknown> => {
    if (marketplaceType === 'software') {
      return {
        runtimeTargets: swRuntimeTargets
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        features: swFeatures
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        sbomIncluded: swSbomIncluded,
      };
    }
    if (marketplaceType === 'ai_model') {
      return {
        modelType: aiModelType.trim(),
        modelFormat: aiModelFormat.trim(),
        capabilities: aiCapabilities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        architecture: aiArchitecture.trim() || aiModelType.trim(),
        deliveryType: aiDeliveryType,
        endpointUrl: aiDeliveryType === 'secure_endpoint' ? aiEndpointUrl.trim() : undefined,
        repositoryAccessUrl:
          aiDeliveryType === 'secure_endpoint' ? aiRepositoryUrl.trim() : undefined,
        endpointAuthInstructions:
          aiDeliveryType === 'secure_endpoint' ? aiAuthInstructions.trim() : undefined,
        ownershipDeclared: aiOwnershipDeclared,
        distributionRights: aiDistributionRights.trim(),
        cardSchemaVersion: '2.0',
      };
    }
    return {
      datasetFormat: datasetFormat.trim(),
      formats: datasetFormat
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean),
      rowCount: datasetRows.trim() || 'Specified in manifest',
      dataSource: dataSource.trim(),
      distributionRights: dataDistributionRights.trim(),
      piiRedacted: dataPiiAttested,
      schemaVersion: '2.0',
    };
  };

  if (!user) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 max-w-xl mx-auto text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-slate-900">
          Sign In to Sell on {theme.name}
        </h2>
        <p className="text-sm text-slate-600">
          One verified VARKYRO account supports both Buying and Selling across Software, AI Models,
          and Datasets.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className={`px-6 py-2.5 rounded-xl text-white text-sm font-semibold ${theme.accentBg}`}
        >
          Login / Register
        </button>
      </div>
    );
  }

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setBannerSuccess(null);

    if (user.isDemo) {
      const metadata = buildDomainMetadataPayload();
      const draftId = activeDraftId || `demo-draft-${Date.now()}`;
      const nextDraft: MarketplaceListing = {
        id: draftId,
        seller_uid: user.uid,
        seller_name: 'Demo Sandbox Seller',
        marketplace_type: marketplaceType,
        category,
        title: title.includes('[Demo Draft]') ? title : `${title} [Demo Draft]`,
        slug: `demo-${Date.now()}`,
        summary,
        description,
        price_paise: Math.max(100, Math.round(Number(priceInr || 999) * 100)),
        currency: 'INR',
        version,
        license_type: licenseType,
        status: 'draft',
        preview_urls: activeDraft?.preview_urls || [],
        artifact_filename: activeDraft?.artifact_filename,
        domain_metadata: metadata,
        created_at: activeDraft?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setListings((prev) => {
        const exists = prev.some((x) => x.id === draftId);
        return exists ? prev.map((x) => (x.id === draftId ? nextDraft : x)) : [nextDraft, ...prev];
      });
      setActiveDraftId(draftId);
      setBannerSuccess(
        `Demo Sandbox Draft "${title}" saved in browser memory only (real database writes are disabled in Demo Workspace).`
      );
      return;
    }

    setSavingDraft(true);
    try {
      const metadata = buildDomainMetadataPayload();
      if (activeDraftId) {
        const res = await api.updateListing(activeDraftId, {
          category,
          title,
          summary,
          description,
          priceInr: Number(priceInr),
          version,
          licenseType,
          metadata,
        });
        setBannerSuccess(`Draft "${res.listing.title}" updated. Upload assets below or submit for verification.`);
      } else {
        const res = await api.createListing({
          marketplaceType,
          category,
          title,
          summary,
          description,
          priceInr: Number(priceInr),
          version,
          licenseType,
          metadata,
        });
        setActiveDraftId(res.listing.id);
        setBannerSuccess(
          `Draft "${res.listing.title}" saved. Drag and drop your package & GIF/image previews below.`
        );
      }
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to save draft listing.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleUploadPrimaryArtifact = async (file: File) => {
    if (!activeDraft) {
      setArtifactProgress({
        uploading: false,
        percent: 0,
        fileName: null,
        fileSize: null,
        error: 'Save the draft listing first before uploading package files.',
        success: null,
      });
      return;
    }

    if (user.isDemo) {
      setListings((prev) =>
        prev.map((l) =>
          l.id === activeDraft.id
            ? {
                ...l,
                artifact_filename: `${file.name} (Demo Local Reference)`,
                artifact_size_bytes: file.size,
              }
            : l
        )
      );
      setArtifactProgress({
        uploading: false,
        percent: 100,
        fileName: file.name,
        fileSize: file.size,
        error: null,
        success: `Demo Mode: "${file.name}" (${formatBytes(file.size)}) selected locally. Real server uploads are disabled.`,
      });
      return;
    }

    setArtifactProgress({
      uploading: true,
      percent: 4,
      fileName: file.name,
      fileSize: file.size,
      error: null,
      success: null,
    });

    try {
      const res = await api.uploadArtifact(marketplaceType, activeDraft.id, file, (pct) => {
        setArtifactProgress((prev) => ({ ...prev, percent: pct }));
      });
      setArtifactProgress({
        uploading: false,
        percent: 100,
        fileName: res.filename,
        fileSize: res.sizeBytes,
        error: null,
        success: `Uploaded & verified (${formatBytes(res.sizeBytes)} · SHA-256 ${res.checksumSha256.slice(0, 12)}...).`,
      });
      await loadWorkspace();
    } catch (err) {
      setArtifactProgress({
        uploading: false,
        percent: 0,
        fileName: file.name,
        fileSize: file.size,
        error: err instanceof Error ? err.message : 'Artifact upload rejected.',
        success: null,
      });
    }
  };

  const handleRemoveArtifact = async () => {
    if (!activeDraft) return;
    if (user.isDemo) {
      setListings((prev) =>
        prev.map((l) =>
          l.id === activeDraft.id
            ? { ...l, artifact_filename: undefined, artifact_size_bytes: 0 }
            : l
        )
      );
      setArtifactProgress({ uploading: false, percent: 0, fileName: null, fileSize: null, error: null, success: null });
      return;
    }
    try {
      await api.removeListingArtifact(activeDraft.id);
      setArtifactProgress({
        uploading: false,
        percent: 0,
        fileName: null,
        fileSize: null,
        error: null,
        success: 'Uploaded artifact removed. You can upload a replacement package.',
      });
      await loadWorkspace();
    } catch (err) {
      setArtifactProgress((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to remove artifact.',
      }));
    }
  };

  const handleUploadSampleFile = async (file: File) => {
    if (!activeDraft) {
      setSampleProgress({
        uploading: false,
        percent: 0,
        fileName: null,
        fileSize: null,
        error: 'Save the dataset draft first before uploading a safe sample file.',
        success: null,
      });
      return;
    }

    if (user.isDemo) {
      setSampleProgress({
        uploading: false,
        percent: 100,
        fileName: file.name,
        fileSize: file.size,
        error: null,
        success: `Demo Mode: Safe sample "${file.name}" acknowledged locally only.`,
      });
      return;
    }

    setSampleProgress({
      uploading: true,
      percent: 5,
      fileName: file.name,
      fileSize: file.size,
      error: null,
      success: null,
    });

    try {
      const res = await api.uploadDatasetSample(activeDraft.id, file, (pct) => {
        setSampleProgress((prev) => ({ ...prev, percent: pct }));
      });
      setSampleProgress({
        uploading: false,
        percent: 100,
        fileName: res.sampleFilename,
        fileSize: res.sizeBytes,
        error: null,
        success: `Safe sample "${res.sampleFilename}" passed strict PII check (${res.safeSamplePreview.rows.length} preview rows indexed).`,
      });
      await loadWorkspace();
    } catch (err) {
      setSampleProgress({
        uploading: false,
        percent: 0,
        fileName: file.name,
        fileSize: file.size,
        error: err instanceof Error ? err.message : 'Sample upload failed PII check.',
        success: null,
      });
    }
  };

  const handleRemoveSample = async () => {
    if (!activeDraft || user.isDemo) return;
    try {
      await api.removeDatasetSample(activeDraft.id);
      setSampleProgress({
        uploading: false,
        percent: 0,
        fileName: null,
        fileSize: null,
        error: null,
        success: 'Safe sample removed.',
      });
      await loadWorkspace();
    } catch (err) {
      setSampleProgress((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Unable to remove sample.',
      }));
    }
  };

  const handleUploadPreviewFile = async (file: File) => {
    if (!activeDraft) {
      setPreviewProgress({
        uploading: false,
        percent: 0,
        fileName: null,
        fileSize: null,
        error: 'Save the draft listing first before uploading screenshots or animated GIFs.',
        success: null,
      });
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setPreviewProgress({
        uploading: false,
        percent: 0,
        fileName: file.name,
        fileSize: file.size,
        error: `Preview "${file.name}" (${formatBytes(file.size)}) exceeds the 15 MB maximum limit.`,
        success: null,
      });
      return;
    }

    if (user.isDemo) {
      const localUrl = URL.createObjectURL(file);
      setListings((prev) =>
        prev.map((l) =>
          l.id === activeDraft.id
            ? { ...l, preview_urls: [...(l.preview_urls || []), localUrl].slice(0, 6) }
            : l
        )
      );
      setPreviewProgress({
        uploading: false,
        percent: 100,
        fileName: file.name,
        fileSize: file.size,
        error: null,
        success: `Demo Mode: "${file.name}" preview rendered in local browser memory only.`,
      });
      return;
    }

    setPreviewProgress({
      uploading: true,
      percent: 5,
      fileName: file.name,
      fileSize: file.size,
      error: null,
      success: null,
    });

    try {
      const res = await api.uploadPreview(activeDraft.id, file, (pct) => {
        setPreviewProgress((prev) => ({ ...prev, percent: pct }));
      });
      const isGif = res.mimeSignature === 'image/gif' || isGifUrl(res.previewUrl);
      setPreviewProgress({
        uploading: false,
        percent: 100,
        fileName: file.name,
        fileSize: res.sizeBytes || file.size,
        error: null,
        success: isGif
          ? `Original animated GIF "${file.name}" uploaded (${formatBytes(res.sizeBytes || file.size)}). Animation preserved!`
          : `Preview image "${file.name}" uploaded (${formatBytes(res.sizeBytes || file.size)}).`,
      });
      await loadWorkspace();
    } catch (err) {
      setPreviewProgress({
        uploading: false,
        percent: 0,
        fileName: file.name,
        fileSize: file.size,
        error: err instanceof Error ? err.message : 'Preview upload rejected.',
        success: null,
      });
    }
  };

  const handleRemovePreview = async (previewUrl: string) => {
    if (!activeDraft) return;
    if (user.isDemo) {
      setListings((prev) =>
        prev.map((l) =>
          l.id === activeDraft.id
            ? { ...l, preview_urls: (l.preview_urls || []).filter((u) => u !== previewUrl) }
            : l
        )
      );
      return;
    }
    try {
      await api.removeListingPreview(activeDraft.id, previewUrl);
      setPreviewProgress((prev) => ({
        ...prev,
        error: null,
        success: 'Preview removed from listing.',
      }));
      await loadWorkspace();
    } catch (err) {
      setPreviewProgress((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to remove preview.',
      }));
    }
  };

  const handleSubmitVerification = async (listingId: string) => {
    setBannerError(null);
    setBannerSuccess(null);
    if (user.isDemo) {
      setReportsMap((prev) => ({
        ...prev,
        [listingId]: [
          {
            demoPreviewOnly: true,
            overallStatus: 'simulated_preview_only',
            note: 'Demo Sandbox Verification Preview — no production security scan or PostgreSQL update performed.',
          },
        ],
      }));
      setBannerSuccess('Demo Sandbox: Simulated verification preview displayed below.');
      return;
    }

    setVerifyingId(listingId);
    try {
      const res = await api.submitForVerification(listingId);
      setBannerSuccess(
        res.status === 'approved'
          ? 'Verification passed! Listing is approved and ready to Publish Live.'
          : 'Verification finished with requested changes — see detailed checks below.'
      );
      const rep = await api.getVerificationReports(listingId);
      setReportsMap((prev) => ({ ...prev, [listingId]: rep.reports }));
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handlePublish = async (listingId: string) => {
    setBannerError(null);
    setBannerSuccess(null);
    if (user.isDemo) {
      setBannerError('Publishing to the live marketplace is disabled in Demo Workspace.');
      return;
    }
    try {
      await api.publishListing(listingId);
      setBannerSuccess('Listing is now published live on VARKYRO!');
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Publish failed.');
    }
  };

  return (
    <div className="space-y-8">
      {user.isDemo && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-5 py-3.5 text-xs text-sky-900">
          <strong>Demo Sandbox Seller Mode:</strong> Drafts and previews remain inside browser
          memory only. Server file uploads, PII database writes, and live publishing are disabled.
        </div>
      )}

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
            Configure Databases
          </button>
        </div>
      )}

      {bannerError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 font-medium">
          {bannerError}
        </div>
      )}
      {bannerSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 font-medium">
          {bannerSuccess}
        </div>
      )}

      {/* Seller Identity & Privacy Bar */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-6 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Seller Verification &amp; Contact Privacy
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              {sellerVerification?.email_verified || user.emailVerified ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-600" />
              )}
              Email ({user.email}):{' '}
              {sellerVerification?.email_verified || user.emailVerified ? 'Verified' : 'Pending'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              {sellerVerification?.mobile_verified ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-600" />
              )}
              Mobile: {sellerVerification?.mobile_verified ? 'Verified' : 'Optional'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!sellerVerification?.email_verified && (
              <button
                type="button"
                onClick={async () => {
                  if (user.isDemo) {
                    setBannerError('Seller KYC is disabled in Demo Workspace.');
                    return;
                  }
                  try {
                    await api.verifyContact({ channel: 'email' });
                    setBannerSuccess('Seller email verified.');
                    await loadWorkspace();
                  } catch (err) {
                    setBannerError(err instanceof Error ? err.message : 'Email verification failed.');
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Verify Email
              </button>
            )}
            <input
              type="tel"
              value={mobileInput}
              onChange={(e) => setMobileInput(e.target.value)}
              placeholder="+91 98765 43210"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={async () => {
                if (user.isDemo) {
                  setBannerError('Seller KYC is disabled in Demo Workspace.');
                  return;
                }
                try {
                  await api.verifyContact({ channel: 'mobile', mobileNumber: mobileInput });
                  setBannerSuccess('Mobile contact verified.');
                  await loadWorkspace();
                } catch (err) {
                  setBannerError(err instanceof Error ? err.message : 'Mobile verification failed.');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Verify Mobile
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-2.5 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Post-Purchase Buyer Support Disclosure
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={contactVisibility}
              onChange={(e) =>
                setContactVisibility(e.target.value as 'after_purchase' | 'hidden')
              }
              aria-label="Contact visibility"
              className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="after_purchase">Reveal after purchase</option>
              <option value="hidden">Keep contact private</option>
            </select>
            <input
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="Support email"
              className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="tel"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="Support phone"
                className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={async () => {
                  if (user.isDemo) {
                    setBannerSuccess('Demo Mode: Contact privacy updated locally.');
                    return;
                  }
                  try {
                    await api.updateProfile({
                      contactVisibility,
                      supportEmail,
                      supportPhone,
                    });
                    setBannerSuccess('Support privacy settings saved.');
                  } catch (err) {
                    setBannerError(err instanceof Error ? err.message : 'Unable to save privacy.');
                  }
                }}
                className={`px-3 py-2 rounded-lg text-white text-xs font-semibold whitespace-nowrap ${theme.accentBg}`}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Split Upload Studio: Left = Metadata Form, Right = Drag-and-Drop Asset + Sample + Animated GIF Gallery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Listing Metadata Form */}
        <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {activeDraft
                  ? `Editing Draft: ${activeDraft.title}`
                  : `New ${theme.name} Listing`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Step 1: Save listing metadata · Step 2: Upload assets &amp; animated GIFs · Step 3:
                Verify &amp; Publish
              </p>
            </div>
            {activeDraft && (
              <button
                type="button"
                onClick={resetFormToNewDraft}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                + Start New Draft
              </button>
            )}
          </div>

          <form onSubmit={handleSaveDraft} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Product Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    marketplaceType === 'software'
                      ? 'e.g. ZeroTrust API Gateway CLI'
                      : marketplaceType === 'ai_model'
                        ? 'e.g. Invoice OCR Vision Transformer'
                        : 'e.g. APAC Logistics Telemetry Corpus'
                  }
                  className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 ${theme.ringFocus}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Price (INR ₹)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={priceInr}
                  onChange={(e) => setPriceInr(e.target.value)}
                  className={`w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 ${theme.ringFocus}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  required
                  list={`cat-options-${marketplaceType}`}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id={`cat-options-${marketplaceType}`}>
                  {theme.defaultCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Version (SemVer)
                </label>
                <input
                  type="text"
                  required
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.0.0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  License Type
                </label>
                <input
                  type="text"
                  required
                  list={`lic-options-${marketplaceType}`}
                  value={licenseType}
                  onChange={(e) => setLicenseType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id={`lic-options-${marketplaceType}`}>
                  {theme.defaultLicenses.map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                One-Line Summary
              </label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Concise buyer-facing summary shown on marketplace cards"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Technical Description &amp; Documentation (min 40 characters)
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detail architecture, dependencies, setup instructions, evaluation notes, or schema design..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Domain-Specific Metadata Section */}
            {marketplaceType === 'software' && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div className="text-xs font-bold text-blue-900">
                  Software Technical Specifications
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Supported Targets (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={swRuntimeTargets}
                      onChange={(e) => setSwRuntimeTargets(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={swSbomIncluded}
                        onChange={(e) => setSwSbomIncluded(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      SBOM / Dependency Manifest Included
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Key Features (one per line)
                  </label>
                  <textarea
                    rows={2}
                    value={swFeatures}
                    onChange={(e) => setSwFeatures(e.target.value)}
                    placeholder="Zero-config Docker build&#10;Automated unit tests included"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}

            {marketplaceType === 'ai_model' && (
              <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
                <div className="text-xs font-bold text-violet-900">
                  AI Model Card, Delivery Method &amp; Rights
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Model Type
                    </label>
                    <input
                      type="text"
                      value={aiModelType}
                      onChange={(e) => setAiModelType(e.target.value)}
                      placeholder="LLM, Vision Transformer, Diffusion, Audio"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Format / Runtime
                    </label>
                    <input
                      type="text"
                      value={aiModelFormat}
                      onChange={(e) => setAiModelFormat(e.target.value)}
                      placeholder="SafeTensors, ONNX, GGUF, HTTPS Endpoint"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Capabilities (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={aiCapabilities}
                      onChange={(e) => setAiCapabilities(e.target.value)}
                      placeholder="OCR, Reasoning, Structured JSON"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Architecture / Parameter Scale
                    </label>
                    <input
                      type="text"
                      value={aiArchitecture}
                      onChange={(e) => setAiArchitecture(e.target.value)}
                      placeholder="e.g. ViT-Large · 307M params · FP16"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Buyer Delivery Method After Verified Payment
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAiDeliveryType('file_upload')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors ${
                        aiDeliveryType === 'file_upload'
                          ? 'border-violet-600 bg-violet-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Model File Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiDeliveryType('secure_endpoint')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors ${
                        aiDeliveryType === 'secure_endpoint'
                          ? 'border-violet-600 bg-violet-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Secure Endpoint / Repo Access
                    </button>
                  </div>
                </div>

                {aiDeliveryType === 'secure_endpoint' && (
                  <div className="rounded-lg border border-violet-200 bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-800">
                      <Lock className="w-3.5 h-3.5" /> Gated Delivery (Hidden until verified Razorpay purchase)
                    </div>
                    <input
                      type="url"
                      value={aiEndpointUrl}
                      onChange={(e) => setAiEndpointUrl(e.target.value)}
                      placeholder="https://inference.yourdomain.com/v1/model (HTTPS required)"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    />
                    <input
                      type="url"
                      value={aiRepositoryUrl}
                      onChange={(e) => setAiRepositoryUrl(e.target.value)}
                      placeholder="https://registry.yourdomain.com/private-weights (Optional private repo URL)"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    />
                    <textarea
                      rows={2}
                      value={aiAuthInstructions}
                      onChange={(e) => setAiAuthInstructions(e.target.value)}
                      placeholder="Post-purchase authentication steps, token exchange header, or provisioning instructions..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Distribution Rights Declaration
                    </label>
                    <input
                      type="text"
                      value={aiDistributionRights}
                      onChange={(e) => setAiDistributionRights(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiOwnershipDeclared}
                        onChange={(e) => setAiOwnershipDeclared(e.target.checked)}
                        className="rounded border-slate-300 text-violet-600"
                      />
                      I attest ownership &amp; lawful redistribution rights
                    </label>
                  </div>
                </div>
              </div>
            )}

            {marketplaceType === 'data' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                <div className="text-xs font-bold text-emerald-900">
                  Dataset Provenance, Distribution Rights &amp; Privacy Compliance
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dataset Formats
                    </label>
                    <input
                      type="text"
                      value={datasetFormat}
                      onChange={(e) => setDatasetFormat(e.target.value)}
                      placeholder="CSV / Parquet / JSONL"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Row Count / Record Scale
                    </label>
                    <input
                      type="text"
                      value={datasetRows}
                      onChange={(e) => setDatasetRows(e.target.value)}
                      placeholder="e.g. 250,000 rows · 42 columns"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dataset Origin / Source Declaration
                    </label>
                    <input
                      type="text"
                      required
                      value={dataSource}
                      onChange={(e) => setDataSource(e.target.value)}
                      placeholder="e.g. Anonymized IoT industrial sensors (2024–2026)"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Commercial Distribution Rights
                    </label>
                    <input
                      type="text"
                      required
                      value={dataDistributionRights}
                      onChange={(e) => setDataDistributionRights(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <label className="inline-flex items-start gap-2 text-xs font-semibold text-slate-800 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={dataPiiAttested}
                    onChange={(e) => setDataPiiAttested(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 mt-0.5"
                  />
                  <span>
                    I certify this dataset and its safe sample contain zero unauthorized personal or
                    sensitive data (Aadhaar, SSN, PAN, card numbers, raw emails/phones, or secrets).
                  </span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={savingDraft}
                className={`px-5 py-2.5 rounded-xl text-white text-xs font-semibold shadow-sm disabled:opacity-60 ${theme.accentBg}`}
              >
                {savingDraft
                  ? 'Saving Draft...'
                  : activeDraft
                    ? 'Save Draft Changes'
                    : 'Save Draft & Enable Uploads'}
              </button>
              {activeDraft && (
                <button
                  type="button"
                  disabled={verifyingId === activeDraft.id}
                  onClick={() => void handleSubmitVerification(activeDraft.id)}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <FileCheck2 className="w-4 h-4" />
                  {verifyingId === activeDraft.id ? 'Verifying...' : 'Submit for Verification'}
                </button>
              )}
              {activeDraft?.status === 'approved' && (
                <button
                  type="button"
                  onClick={() => void handlePublish(activeDraft.id)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" /> Publish Live
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Right: Dedicated Drag-and-Drop File & Animated GIF Upload Studio */}
        <section className="lg:col-span-5 space-y-5">
          {/* Primary Package / Artifact Dropzone */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <FileCode2 className={`w-4 h-4 ${theme.accentText}`} />
                {theme.packageLabel}
              </h3>
              {marketplaceType === 'ai_model' && aiDeliveryType === 'secure_endpoint' && (
                <span className="text-[11px] font-semibold text-violet-700">
                  Optional when Endpoint configured
                </span>
              )}
            </div>

            {!activeDraft ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Save your draft listing on the left or select an existing draft below to attach files.
              </div>
            ) : (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setArtifactDragOver(true);
                  }}
                  onDragLeave={() => setArtifactDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArtifactDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleUploadPrimaryArtifact(file);
                  }}
                  className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                    artifactDragOver
                      ? `${theme.accentBorder} bg-slate-50`
                      : 'border-slate-300 hover:border-slate-400 bg-slate-50/60'
                  }`}
                >
                  <Upload className={`w-6 h-6 mx-auto mb-2 ${theme.accentText}`} />
                  <p className="text-xs font-semibold text-slate-800">
                    Drag &amp; drop package here, or browse from device
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">{theme.packageHint}</p>
                  <label
                    className={`mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${theme.accentBg}`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {activeDraft.artifact_filename ? 'Replace Package' : 'Browse Files'}
                    <input
                      type="file"
                      accept={theme.packageAccept}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadPrimaryArtifact(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {artifactProgress.uploading && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-700">
                      <span className="truncate font-medium">{artifactProgress.fileName}</span>
                      <span className="font-mono font-bold tabular-nums">
                        {artifactProgress.percent}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${theme.accentBg}`}
                        style={{ width: `${artifactProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {artifactProgress.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {artifactProgress.error}
                  </div>
                )}
                {artifactProgress.success && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {artifactProgress.success}
                  </div>
                )}

                {activeDraft.artifact_filename && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {activeDraft.artifact_filename}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {formatBytes(activeDraft.artifact_size_bytes)}
                        {activeDraft.artifact_checksum
                          ? ` · SHA-256 ${activeDraft.artifact_checksum.slice(0, 12)}...`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer" title="Replace file">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          accept={theme.packageAccept}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadPrimaryArtifact(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleRemoveArtifact()}
                        title="Remove uploaded file"
                        className="p-1.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Data Marketplace Safe Sample Dropzone */}
          {marketplaceType === 'data' && (
            <div className="bg-white rounded-xl border border-emerald-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Safe Dataset Sample Preview (Strict PII Gate)
                </h3>
              </div>

              {!activeDraft ? (
                <div className="text-xs text-slate-500">
                  Save your dataset draft first to upload a PII-free sample preview (`.csv`, `.json`, `.jsonl`, `.tsv`).
                </div>
              ) : (
                <>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setSampleDragOver(true);
                    }}
                    onDragLeave={() => setSampleDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setSampleDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleUploadSampleFile(file);
                    }}
                    className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                      sampleDragOver
                        ? 'border-emerald-500 bg-emerald-50/40'
                        : 'border-slate-300 bg-slate-50/60'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-800">
                      Drop safe sample file (.csv, .tsv, .json, .jsonl)
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Automatically scanned for unredacted SSN, Aadhaar, PAN, card numbers, raw emails &amp; phones.
                    </p>
                    <label className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {activeDraftMeta.sampleFilename ? 'Replace Sample' : 'Upload Safe Sample'}
                      <input
                        type="file"
                        accept=".csv,.tsv,.json,.jsonl"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadSampleFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {sampleProgress.uploading && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="truncate">{sampleProgress.fileName}</span>
                        <span className="font-mono font-bold tabular-nums">{sampleProgress.percent}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${sampleProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {sampleProgress.error && (
                    <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 font-medium">
                      {sampleProgress.error}
                    </div>
                  )}
                  {sampleProgress.success && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      {sampleProgress.success}
                    </div>
                  )}

                  {activeDraftMeta.sampleFilename && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 truncate">
                          {String(activeDraftMeta.sampleFilename)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveSample()}
                          className="text-red-600 hover:text-red-800 inline-flex items-center gap-1 text-[11px] font-semibold"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      </div>
                      {activeSafeSample && activeSafeSample.columns.length > 0 && (
                        <div className="overflow-x-auto max-h-36 rounded border border-slate-200 bg-white">
                          <table className="w-full text-[11px] text-left">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                {activeSafeSample.columns.map((col) => (
                                  <th key={col} className="px-2 py-1 font-semibold whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeSafeSample.rows.slice(0, 4).map((r, i) => (
                                <tr key={i}>
                                  {activeSafeSample.columns.map((col) => (
                                    <td key={col} className="px-2 py-1 font-mono text-slate-600 whitespace-nowrap">
                                      {r[col] ?? ''}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Animated GIF (<= 15 MB) + Product Image Gallery Uploader */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                <Film className={`w-4 h-4 ${theme.accentText}`} />
                Product Screenshots &amp; Animated GIF Previews
              </h3>
              <span className="text-[11px] font-mono text-slate-500">GIF ≤ 15 MB</span>
            </div>

            {!activeDraft ? (
              <div className="text-xs text-slate-500">
                Save or select a draft listing to attach screenshots and animated GIF walkthroughs.
              </div>
            ) : (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPreviewDragOver(true);
                  }}
                  onDragLeave={() => setPreviewDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPreviewDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleUploadPreviewFile(file);
                  }}
                  className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                    previewDragOver
                      ? `${theme.accentBorder} bg-slate-50`
                      : 'border-slate-300 bg-slate-50/60'
                  }`}
                >
                  <ImagePlus className={`w-5 h-5 mx-auto mb-1.5 ${theme.accentText}`} />
                  <p className="text-xs font-semibold text-slate-800">
                    Drop animated GIF or PNG/JPG/WebP screenshot (max 6 slots)
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Original GIF frames preserved up to 15 MB for smooth playback on cards.
                  </p>
                  <label className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" /> Add Preview Media
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadPreviewFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {previewProgress.uploading && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="truncate">{previewProgress.fileName}</span>
                      <span className="font-mono font-bold tabular-nums">{previewProgress.percent}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all ${theme.accentBg}`}
                        style={{ width: `${previewProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {previewProgress.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {previewProgress.error}
                  </div>
                )}
                {previewProgress.success && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {previewProgress.success}
                  </div>
                )}

                {Array.isArray(activeDraft.preview_urls) && activeDraft.preview_urls.length > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    {activeDraft.preview_urls.map((url) => (
                      <div
                        key={url}
                        className="group relative rounded-lg border border-slate-200 overflow-hidden bg-slate-100"
                      >
                        <img
                          src={url}
                          alt={`${activeDraft.title} preview`}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-video object-cover"
                        />
                        {isGifUrl(url) && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[10px] font-bold">
                            GIF
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemovePreview(url)}
                          title="Remove preview"
                          className="absolute top-1.5 right-1.5 p-1 rounded bg-white/95 text-red-600 hover:bg-red-50 shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Drafts, Published Listings & Verification Reports List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Your {theme.name} Listings &amp; Verification Status
          </h2>
          {onOpenVerifyHub && (
            <button
              type="button"
              onClick={onOpenVerifyHub}
              className={`text-xs font-semibold hover:underline inline-flex items-center gap-1 ${theme.accentText}`}
            >
              <Sparkles className="w-3.5 h-3.5" /> Open Verification &amp; Certificates Hub →
            </button>
          )}
        </div>

        {loading ? (
          <div className="h-36 rounded-xl bg-white border border-slate-200 animate-pulse" />
        ) : listings.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
            No {theme.name} drafts or published products yet. Create one above to start uploading.
          </div>
        ) : (
          listings.map((item) => {
            const reports = reportsMap[item.id] || (item.latest_report ? [item.latest_report] : []);
            const latest = reports[0] as
              | {
                  overallStatus?: string;
                  checks?: Array<{ name?: string; passed?: boolean; detail?: string }>;
                  aiReview?: { status?: string; message?: string; analysis?: string };
                  note?: string;
                }
              | undefined;
            const isSelected = activeDraftId === item.id;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-xl border p-5 space-y-4 transition-colors ${
                  isSelected ? `${theme.accentBorder} ring-2 ring-slate-100` : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-500">
                      {item.category} · v{item.version} · Status:{' '}
                      <span
                        className={
                          item.status === 'published' || item.status === 'approved'
                            ? 'text-emerald-700'
                            : item.status === 'changes_requested'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {item.status}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-lg text-slate-900">{item.title}</h3>
                    <p className="text-xs text-slate-600">{item.summary}</p>
                    <div className="text-xs font-mono text-slate-500 pt-1">
                      Price: ₹{(item.price_paise / 100).toLocaleString('en-IN')} · Asset:{' '}
                      {item.artifact_filename ||
                        (item.domain_metadata?.deliveryType === 'secure_endpoint'
                          ? 'Gated HTTPS Endpoint'
                          : 'Not uploaded')}{' '}
                      · Previews: {Array.isArray(item.preview_urls) ? item.preview_urls.length : 0}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => populateFormFromListing(item)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
                    >
                      {isSelected ? 'Editing in Workbench' : 'Edit & Upload Files'}
                    </button>
                    <button
                      type="button"
                      disabled={verifyingId === item.id}
                      onClick={() => void handleSubmitVerification(item.id)}
                      className={`px-3.5 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 ${theme.accentBg}`}
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      {verifyingId === item.id ? 'Scanning...' : 'Submit Verification'}
                    </button>
                    {item.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => void handlePublish(item.id)}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Publish Live
                      </button>
                    )}
                  </div>
                </div>

                {latest && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        Verification Report ({String(latest.overallStatus || 'checked')})
                      </span>
                      {latest.aiReview?.status && (
                        <span className="font-mono text-[11px] text-slate-600">
                          AI Review: {latest.aiReview.status}
                        </span>
                      )}
                    </div>
                    {latest.note && <p className="text-slate-700">{latest.note}</p>}
                    {Array.isArray(latest.checks) && (
                      <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px]">
                        {latest.checks.map((c, idx) => (
                          <li
                            key={idx}
                            className={`rounded px-2.5 py-1.5 border ${
                              c.passed
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-red-50 border-red-200 text-red-800'
                            }`}
                          >
                            <strong>{c.passed ? '✓' : '✗'} {c.name}:</strong> {c.detail}
                          </li>
                        ))}
                      </ul>
                    )}
                    {latest.aiReview?.analysis && (
                      <div className="rounded border border-slate-200 bg-white p-3 text-[11px] text-slate-700 whitespace-pre-wrap">
                        {latest.aiReview.analysis}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Sales Ledger for This Marketplace */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {theme.name} Verified Sales &amp; Fee Ledger
          </h2>
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <KeyRound className="w-3.5 h-3.5" /> 10% VARKYRO Platform Fee
          </span>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Listing</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Gross</th>
              <th className="px-4 py-3 font-semibold text-right">Fee</th>
              <th className="px-4 py-3 font-semibold text-right">Seller Net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sales.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No verified {theme.name} sales recorded yet.
                </td>
              </tr>
            ) : (
              sales.map((s) => (
                <tr key={String(s.id)}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {String(s.listing_title)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-emerald-700">{String(s.status)}</td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums">
                    ₹{(Number(s.amount_paise) / 100).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums text-slate-600">
                    ₹{(Number(s.platform_fee_paise) / 100).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums font-bold text-slate-900">
                    ₹{(Number(s.seller_net_paise) / 100).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
};
