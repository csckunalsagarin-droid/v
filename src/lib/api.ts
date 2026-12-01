// In-memory auth token store (never persisted to localStorage or sessionStorage)
let activeAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  activeAuthToken = token;
}

export function getAuthToken(): string | null {
  return activeAuthToken;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly isSetupRequired: boolean;
  public readonly service?: string;

  constructor(message: string, status: number, isSetupRequired = false, service?: string) {
    super(message);
    this.status = status;
    this.isSetupRequired = isSetupRequired;
    this.service = service;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (activeAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeAuthToken}`);
  }
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const isGet = !init.method || init.method.toUpperCase() === 'GET';
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (networkErr) {
    if (isGet) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        res = await fetch(url, { ...init, headers });
      } catch {
        throw new ApiError(
          'Backend API server is unreachable right now. Inspect Setup Status to verify server connectivity.',
          0
        );
      }
    } else {
      throw new ApiError(
        networkErr instanceof Error && !/failed to fetch/i.test(networkErr.message)
          ? networkErr.message
          : 'Unable to reach VARKYRO API server. Please try again shortly.',
        0
      );
    }
  }

  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  let parseFailed = false;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parseFailed = true;
    data = { error: text };
  }

  if (!res.ok) {
    const isSetupRequired = res.status === 503 && data?.status === 'setup_required';
    throw new ApiError(
      String(data?.error || `Request failed with HTTP ${res.status}`),
      res.status,
      isSetupRequired,
      data?.service ? String(data.service) : undefined
    );
  }

  if (parseFailed || !data) {
    throw new ApiError('Unexpected non-JSON response from API server.', res.status);
  }

  return data as T;
}

function uploadMultipartWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    if (activeAuthToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${activeAuthToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      const text = xhr.responseText || '';
      let data: Record<string, unknown> | null = null;
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        data = { error: text };
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        resolve(data as T);
        return;
      }
      const isSetupRequired = xhr.status === 503 && data?.status === 'setup_required';
      reject(
        new ApiError(
          String(data?.error || `Upload failed with HTTP ${xhr.status}`),
          xhr.status,
          isSetupRequired,
          data?.service ? String(data.service) : undefined
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiError('Unable to reach VARKYRO API server during file upload.', 0)
      );
    };

    xhr.send(formData);
  });
}

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  mobileVerified?: boolean;
  activeRole?: 'buyer' | 'seller' | 'both';
  provider: 'firebase' | 'varkyro_session' | 'demo_sandbox';
  isDemo?: boolean;
}

export interface SafeDatasetSamplePreview {
  format: 'csv' | 'tsv' | 'json' | 'jsonl';
  columns: string[];
  rows: Array<Record<string, string>>;
  totalSampledRows: number;
  previewText: string;
}

export interface MarketplaceListing {
  id: string;
  seller_uid: string;
  seller_name: string;
  marketplace_type: 'software' | 'ai_model' | 'data';
  category: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  price_paise: number;
  currency: string;
  version: string;
  license_type: string;
  status: 'draft' | 'pending_verification' | 'changes_requested' | 'approved' | 'published' | 'suspended';
  mongo_metadata_id?: string;
  preview_urls: string[];
  artifact_filename?: string;
  artifact_checksum?: string;
  artifact_size_bytes?: number;
  domain_metadata?: Record<string, unknown> | null;
  latest_report?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface AiModelEntry {
  slot: number;
  id: string;
  name: string;
  role: string;
  documentedPurpose: string;
  provider: string;
  modelIdentifier: string;
  endpoint: string;
  configured: boolean;
  tested: boolean;
  active: boolean;
  statusMessage: string;
  lastTestedAt: string | null;
  lastTestError: string | null;
  usage: {
    invocations: number;
    successCount: number;
    errorCount: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedCostUsd: number;
    lastLatencyMs: number | null;
    lastInvokedAt: string | null;
  };
}

export interface SystemReadinessResponse {
  checkedAt: string;
  productionReady: boolean;
  domain?: {
    canonicalBaseUrl: string;
    productionDomainConfigured: boolean;
    domainSource: string;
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
  };
  oauth?: {
    google: {
      configured: boolean;
      clientIdConfigured: boolean;
      clientSecretConfigured: boolean;
      firebasePopupFallbackConfigured: boolean;
      authorizedOrigin: string;
      redirectUri: string;
      firebaseHandlerUri: string | null;
      verifiedLoginSucceeded: boolean;
      lastVerifiedAt: string | null;
      lastError: string | null;
      statusLabel: string;
      missingRequirements: string[];
    };
    microsoft: {
      configured: boolean;
      clientIdConfigured: boolean;
      clientSecretConfigured: boolean;
      tenantId: string;
      authorizedOrigin: string;
      redirectUri: string;
      firebaseHandlerUri: string | null;
      verifiedLoginSucceeded: boolean;
      lastVerifiedAt: string | null;
      lastError: string | null;
      statusLabel: string;
      missingRequirements: string[];
    };
  };
  databases: {
    firebaseFirestore: {
      configured: boolean;
      connected: boolean;
      message: string;
      projectId: string | null;
      firestoreDatabaseId: string | null;
      owns: string[];
      freeTierLimits: string;
    };
    supabasePostgres: {
      configured: boolean;
      connected: boolean;
      message: string;
      owns: string[];
      freeTierLimits: string;
    };
    mongodbAtlas: {
      configured: boolean;
      connected: boolean;
      message: string;
      owns: string[];
      freeTierLimits: string;
    };
  };
  payments: {
    provider: string;
    configured: boolean;
    webhookConfigured: boolean;
    publicKeyId: string | null;
    statusMessage: string;
  };
  storage: {
    configured: boolean;
    maxUploadBytes: number;
    statusMessage: string;
  };
  emailNotifications?: {
    configured: boolean;
    provider: string;
    statusMessage: string;
  };
  aiRegistry: {
    totalModels: number;
    activeCount: number;
    configuredCount: number;
    models: AiModelEntry[];
  };
}

export const api = {
  getReadiness: () => requestJson<SystemReadinessResponse>('/api/system/readiness'),
  getHealth: () => requestJson<{ ok: boolean; service: string; timestamp: string }>('/api/health'),
  getOAuthUrl: (provider: 'google' | 'microsoft', role: 'buyer' | 'seller' | 'both' = 'both') =>
    requestJson<{ url: string; redirectUri: string }>(
      `/api/auth/oauth/${provider}/url?role=${encodeURIComponent(role)}`
    ),
  startDemoSession: () =>
    requestJson<{ demoSession: boolean; token: string; user: AuthUser; notice: string }>(
      '/api/auth/demo-session',
      { method: 'POST' }
    ),

  register: (payload: {
    email: string;
    password: string;
    displayName: string;
    mobileNumber?: string;
    role?: string;
  }) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    requestJson<{ sent: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  syncFirebaseSession: (idToken: string, activeRole = 'both') =>
    requestJson<{ user: AuthUser }>('/api/auth/session/firebase', {
      method: 'POST',
      body: JSON.stringify({ idToken, activeRole }),
    }),

  getMe: () =>
    requestJson<{ user: AuthUser; sellerVerification: Record<string, unknown> | null }>(
      '/api/auth/me'
    ),

  verifyContact: (payload: { channel: 'email' | 'mobile'; mobileNumber?: string }) =>
    requestJson<{ verified: boolean; channel: string }>('/api/auth/verify-contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProfile: (payload: {
    displayName?: string;
    contactVisibility?: 'after_purchase' | 'hidden';
    supportEmail?: string;
    supportPhone?: string;
    activeRole?: 'buyer' | 'seller' | 'both';
  }) =>
    requestJson<{ updated: boolean }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getMarketplaceListings: (params: {
    type?: string;
    q?: string;
    category?: string;
    maxPriceInr?: number;
    sort?: string;
    modelType?: string;
    format?: string;
    capability?: string;
    datasetFormat?: string;
  } = {}) => {
    const sp = new URLSearchParams();
    if (params.type && params.type !== 'all') sp.set('type', params.type);
    if (params.q) sp.set('q', params.q);
    if (params.category && params.category !== 'all') sp.set('category', params.category);
    if (params.maxPriceInr && params.maxPriceInr > 0) sp.set('maxPriceInr', String(params.maxPriceInr));
    if (params.sort) sp.set('sort', params.sort);
    if (params.modelType && params.modelType !== 'all') sp.set('modelType', params.modelType);
    if (params.format && params.format !== 'all') sp.set('format', params.format);
    if (params.capability && params.capability !== 'all') sp.set('capability', params.capability);
    if (params.datasetFormat && params.datasetFormat !== 'all') sp.set('datasetFormat', params.datasetFormat);
    const qs = sp.toString();
    return requestJson<{ listings: MarketplaceListing[] }>(
      `/api/marketplace/listings${qs ? `?${qs}` : ''}`
    );
  },

  getListingDetail: (id: string) =>
    requestJson<{
      listing: MarketplaceListing;
      metadata: Record<string, unknown> | null;
      verificationReport: Record<string, unknown> | null;
    }>(`/api/marketplace/listings/${id}`),

  getSellerListings: () =>
    requestJson<{ listings: MarketplaceListing[] }>('/api/seller/listings'),

  getSellerSales: () =>
    requestJson<{ sales: Array<Record<string, unknown>> }>('/api/seller/sales'),

  createListing: (payload: {
    marketplaceType: 'software' | 'ai_model' | 'data';
    category: string;
    title: string;
    summary: string;
    description: string;
    priceInr: number;
    version: string;
    licenseType: string;
    metadata: Record<string, unknown>;
  }) =>
    requestJson<{ listing: MarketplaceListing }>('/api/seller/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateListing: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ listing: MarketplaceListing }>(`/api/seller/listings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  uploadArtifact: (
    kind: 'software' | 'ai_model' | 'data',
    listingId: string,
    file: File,
    onProgress?: (percent: number) => void
  ) => {
    const fd = new FormData();
    fd.append('listingId', listingId);
    fd.append('file', file);
    const route =
      kind === 'software'
        ? '/api/seller/upload/software'
        : kind === 'ai_model'
          ? '/api/seller/upload/ai-model'
          : '/api/seller/upload/dataset';
    return uploadMultipartWithProgress<{
      uploaded: boolean;
      filename: string;
      sizeBytes: number;
      checksumSha256: string;
      securityScan?: Record<string, unknown>;
    }>(route, fd, onProgress);
  },

  uploadDatasetSample: (
    listingId: string,
    file: File,
    onProgress?: (percent: number) => void
  ) => {
    const fd = new FormData();
    fd.append('listingId', listingId);
    fd.append('file', file);
    return uploadMultipartWithProgress<{
      uploaded: boolean;
      sampleFilename: string;
      sizeBytes: number;
      checksumSha256: string;
      safeSamplePreview: SafeDatasetSamplePreview;
    }>('/api/seller/upload/dataset-sample', fd, onProgress);
  },

  uploadPreview: (
    listingId: string,
    file: File,
    onProgress?: (percent: number) => void
  ) => {
    const fd = new FormData();
    fd.append('listingId', listingId);
    fd.append('file', file);
    return uploadMultipartWithProgress<{
      uploaded: boolean;
      previewUrl: string;
      previewUrls: string[];
      mimeSignature?: string;
      sizeBytes?: number;
    }>('/api/seller/upload/preview', fd, onProgress);
  },

  removeListingArtifact: (listingId: string) =>
    requestJson<{ removed: boolean; listing: MarketplaceListing }>(
      `/api/seller/listings/${listingId}/artifact`,
      { method: 'DELETE' }
    ),

  removeListingPreview: (listingId: string, previewUrl: string) =>
    requestJson<{ removed: boolean; previewUrls: string[]; listing: MarketplaceListing }>(
      `/api/seller/listings/${listingId}/preview`,
      {
        method: 'DELETE',
        body: JSON.stringify({ previewUrl }),
      }
    ),

  removeDatasetSample: (listingId: string) =>
    requestJson<{ removed: boolean }>(
      `/api/seller/listings/${listingId}/dataset-sample`,
      { method: 'DELETE' }
    ),

  submitForVerification: (listingId: string) =>
    requestJson<{ report: Record<string, unknown>; status: string }>(
      `/api/verification/submit/${listingId}`,
      { method: 'POST' }
    ),

  getVerificationReports: (listingId: string) =>
    requestJson<{ reports: Array<Record<string, unknown>> }>(
      `/api/verification/reports/${listingId}`
    ),

  getMyVerificationReports: () =>
    requestJson<{ reports: Array<Record<string, unknown>> }>('/api/verification/my-reports'),

  runAiListingAnalysis: (listingId: string, modelId?: string) =>
    requestJson<{
      analysis: {
        modelId: string;
        provider: string;
        modelIdentifier: string;
        output: string;
        latencyMs: number;
        tokens: { input: number; output: number };
        estimatedCostUsd: number;
      };
    }>(`/api/verification/ai-analyze/${listingId}`, {
      method: 'POST',
      body: JSON.stringify({ modelId }),
    }),

  publishListing: (listingId: string) =>
    requestJson<{ listing: MarketplaceListing }>(`/api/seller/listings/${listingId}/publish`, {
      method: 'POST',
    }),

  createRazorpayOrder: (listingId: string) =>
    requestJson<{
      orderId: string;
      razorpayOrderId: string;
      razorpayKeyId: string;
      amountPaise: number;
      currency: string;
      listingTitle: string;
    }>('/api/payments/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify({ listingId }),
    }),

  verifyRazorpayPayment: (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) =>
    requestJson<{
      verified: boolean;
      orderId: string;
      buyerCertNum?: string;
      sellerCertNum?: string;
    }>('/api/payments/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBuyerOrders: () =>
    requestJson<{ orders: Array<Record<string, unknown>> }>('/api/buyer/orders'),

  getBuyerPurchases: () =>
    requestJson<{ purchases: Array<Record<string, unknown>> }>('/api/buyer/purchases'),

  getSellerContact: (listingId: string) =>
    requestJson<{
      disclosed: boolean;
      sellerName?: string;
      supportEmail?: string;
      supportPhone?: string | null;
      reason?: string;
    }>(`/api/seller-contact/${listingId}`),

  getPurchasedAccessDetails: (listingId: string) =>
    requestJson<{
      accessGranted: boolean;
      listingId: string;
      title: string;
      version: string;
      marketplaceType: 'software' | 'ai_model' | 'data';
      downloadAvailable: boolean;
      artifactFilename: string | null;
      artifactChecksum: string | null;
      endpointAccess: {
        deliveryType: string;
        endpointUrl: string | null;
        repositoryAccessUrl: string | null;
        endpointAuthInstructions: string | null;
        apiKeyHeaderHint: string | null;
        accessNotes: string | null;
      } | null;
    }>(`/api/purchases/${listingId}/access`),

  downloadPurchasedArtifact: async (listingId: string, fallbackFilename: string) => {
    const headers = new Headers();
    if (activeAuthToken) headers.set('Authorization', `Bearer ${activeAuthToken}`);
    const res = await fetch(`/api/purchases/${listingId}/download`, { headers });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFilename || 'varkyro-asset';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getCertificates: () =>
    requestJson<{ certificates: Array<Record<string, unknown>> }>('/api/certificates'),

  verifyCertificate: (certificateNumber: string) =>
    requestJson<{ valid: boolean; certificate?: Record<string, unknown> }>(
      `/api/certificates/verify/${encodeURIComponent(certificateNumber)}`
    ),

  getNotifications: () =>
    requestJson<{ notifications: Array<Record<string, unknown>> }>('/api/notifications'),

  markNotificationRead: (id: string) =>
    requestJson<{ read: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),

  getAiRegistry: () => requestJson<{ models: AiModelEntry[] }>('/api/ai/registry'),

  testAiModel: (modelId: string) =>
    requestJson<{ tested: boolean; model: AiModelEntry }>(`/api/ai/models/${modelId}/test`, {
      method: 'POST',
    }),

  invokeAiModel: (modelId: string, prompt: string, context?: Record<string, unknown>) =>
    requestJson<{
      result: {
        modelId: string;
        provider: string;
        modelIdentifier: string;
        output: string;
        latencyMs: number;
        tokens: { input: number; output: number };
        estimatedCostUsd: number;
      };
    }>(`/api/ai/models/${modelId}/invoke`, {
      method: 'POST',
      body: JSON.stringify({ prompt, context }),
    }),
};
