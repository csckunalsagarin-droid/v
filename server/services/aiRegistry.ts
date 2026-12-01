import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { isRealEnvValue, SetupRequiredError } from '../config/env.ts';

export type AiProviderType =
  | 'google-gemini'
  | 'openai-compatible'
  | 'anthropic-compatible'
  | 'huggingface-inference';

export interface AiModelUsageStats {
  invocations: number;
  successCount: number;
  errorCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  lastLatencyMs: number | null;
  lastInvokedAt: string | null;
}

export interface AiModelRegistryEntry {
  slot: number;
  id: string;
  name: string;
  role: string;
  documentedPurpose: string;
  defaultProvider: AiProviderType;
  defaultModel: string;
  endpoint: string;
  inputMaxChars: number;
  costPer1MTokensUsd: number;
}

export interface AiModelRuntimeState extends AiModelRegistryEntry {
  provider: AiProviderType;
  modelIdentifier: string;
  configured: boolean;
  tested: boolean;
  active: boolean;
  statusMessage: string;
  lastTestedAt: string | null;
  lastTestError: string | null;
  usage: AiModelUsageStats;
}

const REGISTRY_DEFINITIONS: AiModelRegistryEntry[] = [
  {
    slot: 1,
    id: 'code-security-auditor',
    name: 'Code & Dependency Security Auditor',
    role: 'Software Verification',
    documentedPurpose:
      'Reviews software manifests, dependency trees, license compatibility, and static security posture prior to marketplace approval.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-hydrogen',
    endpoint: '/api/ai/models/code-security-auditor/invoke',
    inputMaxChars: 12000,
    costPer1MTokensUsd: 0.30,
  },
  {
    slot: 2,
    id: 'model-card-evaluator',
    name: 'AI Model Card & Benchmark Evaluator',
    role: 'AI Model Verification',
    documentedPurpose:
      'Audits submitted AI model architectures, parameter declarations, quantization specs, and benchmark reproducibility claims.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-hydrogen',
    endpoint: '/api/ai/models/model-card-evaluator/invoke',
    inputMaxChars: 12000,
    costPer1MTokensUsd: 0.30,
  },
  {
    slot: 3,
    id: 'dataset-schema-profiler',
    name: 'Dataset Schema & PII Compliance Profiler',
    role: 'Data Marketplace Verification',
    documentedPurpose:
      'Inspects dataset column schemas, format consistency, and potential PII exposure risks before dataset publication.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-3.1-flash-lite',
    endpoint: '/api/ai/models/dataset-schema-profiler/invoke',
    inputMaxChars: 12000,
    costPer1MTokensUsd: 0.15,
  },
  {
    slot: 4,
    id: 'listing-compliance-gate',
    name: 'Marketplace Policy & Compliance Gate',
    role: 'Policy Classification',
    documentedPurpose:
      'Evaluates product descriptions, license terms, and metadata completeness against VARKYRO trust and safety policies.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-3.1-flash-lite',
    endpoint: '/api/ai/models/listing-compliance-gate/invoke',
    inputMaxChars: 8000,
    costPer1MTokensUsd: 0.15,
  },
  {
    slot: 5,
    id: 'semantic-catalog-embedder',
    name: 'Cross-Marketplace Semantic Embedder',
    role: 'Search & Discovery',
    documentedPurpose:
      'Generates high-dimensional embeddings for Software, AI Models, and Datasets to enable semantic discovery.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-embedding-2',
    endpoint: '/api/ai/models/semantic-catalog-embedder/invoke',
    inputMaxChars: 4000,
    costPer1MTokensUsd: 0.05,
  },
  {
    slot: 6,
    id: 'documentation-synthesizer',
    name: 'Technical Documentation & Changelog Advisor',
    role: 'Seller Assistance',
    documentedPurpose:
      'Helps sellers structure clear release notes, integration guides, and license summaries from technical metadata.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-hydrogen',
    endpoint: '/api/ai/models/documentation-synthesizer/invoke',
    inputMaxChars: 8000,
    costPer1MTokensUsd: 0.30,
  },
  {
    slot: 7,
    id: 'pricing-market-analyst',
    name: 'License Tier & Pricing Benchmark Analyst',
    role: 'Commercial Insights',
    documentedPurpose:
      'Analyzes comparable software, model, and dataset license tiers to provide transparent commercial pricing guidance.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-hydrogen',
    endpoint: '/api/ai/models/pricing-market-analyst/invoke',
    inputMaxChars: 6000,
    costPer1MTokensUsd: 0.30,
  },
  {
    slot: 8,
    id: 'verification-remediation-coach',
    name: 'Verification Remediation Coach',
    role: 'Seller Issue Resolution',
    documentedPurpose:
      'Translates detected verification findings into step-by-step remediation instructions for sellers before re-submission.',
    defaultProvider: 'google-gemini',
    defaultModel: 'gemini-4-hydrogen',
    endpoint: '/api/ai/models/verification-remediation-coach/invoke',
    inputMaxChars: 10000,
    costPer1MTokensUsd: 0.30,
  },
];

interface InternalRuntimeRecord {
  tested: boolean;
  lastTestedAt: string | null;
  lastTestError: string | null;
  usage: AiModelUsageStats;
}

const runtimeRecords = new Map<string, InternalRuntimeRecord>();

function getOrCreateRecord(id: string): InternalRuntimeRecord {
  let rec = runtimeRecords.get(id);
  if (!rec) {
    rec = {
      tested: false,
      lastTestedAt: null,
      lastTestError: null,
      usage: {
        invocations: 0,
        successCount: 0,
        errorCount: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        estimatedCostUsd: 0,
        lastLatencyMs: null,
        lastInvokedAt: null,
      },
    };
    runtimeRecords.set(id, rec);
  }
  return rec;
}

function resolveModelEnvConfig(entry: AiModelRegistryEntry): {
  provider: AiProviderType;
  modelIdentifier: string;
  apiKey: string | null;
  customEndpoint: string | null;
  configured: boolean;
} {
  const prefix = `AI_MODEL_${entry.slot}_`;
  const envProvider = process.env[`${prefix}PROVIDER`]?.trim() as AiProviderType | undefined;
  const provider: AiProviderType =
    envProvider &&
    ['google-gemini', 'openai-compatible', 'anthropic-compatible', 'huggingface-inference'].includes(
      envProvider
    )
      ? envProvider
      : entry.defaultProvider;

  const envModel = process.env[`${prefix}MODEL`];
  const modelIdentifier = isRealEnvValue(envModel) ? envModel.trim() : entry.defaultModel;

  const slotApiKey = process.env[`${prefix}API_KEY`];
  const slotEndpoint = process.env[`${prefix}ENDPOINT`];

  if (provider === 'google-gemini') {
    const key = isRealEnvValue(slotApiKey)
      ? slotApiKey.trim()
      : isRealEnvValue(process.env.GEMINI_API_KEY)
        ? process.env.GEMINI_API_KEY.trim()
        : null;
    return {
      provider,
      modelIdentifier,
      apiKey: key,
      customEndpoint: null,
      configured: Boolean(key),
    };
  }

  const key = isRealEnvValue(slotApiKey) ? slotApiKey.trim() : null;
  const endpoint = isRealEnvValue(slotEndpoint) ? slotEndpoint.trim() : null;
  return {
    provider,
    modelIdentifier,
    apiKey: key,
    customEndpoint: endpoint,
    configured: Boolean(key && endpoint),
  };
}

function validateExternalEndpoint(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom AI endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('Private or loopback AI endpoint addresses are blocked.');
  }
  return parsed;
}

export function listAiModelStates(): AiModelRuntimeState[] {
  return REGISTRY_DEFINITIONS.map((entry) => {
    const resolved = resolveModelEnvConfig(entry);
    const rec = getOrCreateRecord(entry.id);
    const active = resolved.configured && rec.tested;
    let statusMessage = 'Setup Required — AI model is not configured.';
    if (resolved.configured && !rec.tested) {
      statusMessage = 'Configured — Run connectivity test to activate.';
    } else if (active) {
      statusMessage = 'Active — Configured and verified.';
    }
    return {
      ...entry,
      provider: resolved.provider,
      modelIdentifier: resolved.modelIdentifier,
      configured: resolved.configured,
      tested: rec.tested,
      active,
      statusMessage,
      lastTestedAt: rec.lastTestedAt,
      lastTestError: rec.lastTestError,
      usage: { ...rec.usage },
    };
  });
}

export function getAiModelState(modelId: string): AiModelRuntimeState | null {
  const all = listAiModelStates();
  return all.find((m) => m.id === modelId) ?? null;
}

async function executeProviderCall(
  entry: AiModelRegistryEntry,
  prompt: string,
  systemInstruction?: string
): Promise<{ outputText: string; inputTokens: number; outputTokens: number; rawMeta?: unknown }> {
  const cfg = resolveModelEnvConfig(entry);
  if (!cfg.configured || !cfg.apiKey) {
    throw new SetupRequiredError(
      entry.name,
      'Setup Required — AI model is not configured.'
    );
  }

  if (cfg.provider === 'google-gemini') {
    const ai = new GoogleGenAI({
      apiKey: cfg.apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    if (cfg.modelIdentifier === 'gemini-embedding-2') {
      const embedRes = await ai.models.embedContent({
        model: cfg.modelIdentifier,
        contents: prompt,
      });
      const values = embedRes.embeddings?.[0]?.values ?? [];
      return {
        outputText: JSON.stringify({
          dimensions: values.length,
          preview: values.slice(0, 8),
        }),
        inputTokens: Math.ceil(prompt.length / 4),
        outputTokens: 0,
        rawMeta: { dimensions: values.length },
      };
    }

    const supportsThinking =
      cfg.modelIdentifier.startsWith('gemini-4-') || cfg.modelIdentifier.startsWith('gemini-3');

    const response = await ai.models.generateContent({
      model: cfg.modelIdentifier,
      contents: prompt,
      config: {
        systemInstruction:
          systemInstruction ||
          `You are ${entry.name} for VARKYRO marketplace. Provide concise, factual technical analysis in structured plain text or JSON.`,
        ...(supportsThinking && cfg.modelIdentifier.startsWith('gemini-4-')
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });

    const text = response.text ?? '';
    const usageMeta = response.usageMetadata;
    const inputTokens = usageMeta?.promptTokenCount ?? Math.ceil(prompt.length / 4);
    const outputTokens = usageMeta?.candidatesTokenCount ?? Math.ceil(text.length / 4);
    return { outputText: text, inputTokens, outputTokens };
  }

  if (!cfg.customEndpoint) {
    throw new SetupRequiredError(entry.name, 'Setup Required — AI model is not configured.');
  }
  const safeUrl = validateExternalEndpoint(cfg.customEndpoint);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.modelIdentifier,
        messages: [
          ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Provider HTTP ${res.status}: ${errBody.slice(0, 240)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content ?? JSON.stringify(json).slice(0, 1500);
    return {
      outputText: text,
      inputTokens: json.usage?.prompt_tokens ?? Math.ceil(prompt.length / 4),
      outputTokens: json.usage?.completion_tokens ?? Math.ceil(text.length / 4),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function testAiModelConnection(modelId: string): Promise<AiModelRuntimeState> {
  const entry = REGISTRY_DEFINITIONS.find((m) => m.id === modelId);
  if (!entry) {
    throw new Error(`Unknown AI model identifier: ${modelId}`);
  }
  const cfg = resolveModelEnvConfig(entry);
  const rec = getOrCreateRecord(entry.id);
  if (!cfg.configured) {
    rec.tested = false;
    rec.lastTestedAt = new Date().toISOString();
    rec.lastTestError = 'Setup Required — AI model is not configured.';
    throw new SetupRequiredError(entry.name, 'Setup Required — AI model is not configured.');
  }

  const start = Date.now();
  try {
    const result = await executeProviderCall(
      entry,
      'Connectivity health check: respond with OK.',
      'Respond with OK.'
    );
    const latency = Date.now() - start;
    rec.tested = true;
    rec.lastTestedAt = new Date().toISOString();
    rec.lastTestError = null;
    rec.usage.invocations += 1;
    rec.usage.successCount += 1;
    rec.usage.totalInputTokens += result.inputTokens;
    rec.usage.totalOutputTokens += result.outputTokens;
    rec.usage.estimatedCostUsd = Number(
      (
        rec.usage.estimatedCostUsd +
        ((result.inputTokens + result.outputTokens) / 1_000_000) * entry.costPer1MTokensUsd
      ).toFixed(6)
    );
    rec.usage.lastLatencyMs = latency;
    rec.usage.lastInvokedAt = rec.lastTestedAt;
    return getAiModelState(modelId)!;
  } catch (err) {
    rec.tested = false;
    rec.lastTestedAt = new Date().toISOString();
    rec.lastTestError = err instanceof Error ? err.message : String(err);
    rec.usage.invocations += 1;
    rec.usage.errorCount += 1;
    throw err;
  }
}

export async function invokeAiModel(
  modelId: string,
  input: { prompt: string; context?: Record<string, unknown> }
): Promise<{
  modelId: string;
  provider: AiProviderType;
  modelIdentifier: string;
  output: string;
  latencyMs: number;
  tokens: { input: number; output: number };
  estimatedCostUsd: number;
}> {
  const entry = REGISTRY_DEFINITIONS.find((m) => m.id === modelId);
  if (!entry) {
    throw new Error(`Unknown AI model identifier: ${modelId}`);
  }
  const cfg = resolveModelEnvConfig(entry);
  const rec = getOrCreateRecord(entry.id);

  if (!cfg.configured || !rec.tested) {
    throw new SetupRequiredError(
      entry.name,
      'Setup Required — AI model is not configured.'
    );
  }

  if (typeof input.prompt !== 'string' || input.prompt.trim().length < 3) {
    throw new Error('Input validation failed: prompt must be at least 3 characters.');
  }

  const combinedPrompt = input.context
    ? `${input.prompt.trim()}\n\nStructured Context:\n${JSON.stringify(input.context)}`
    : input.prompt.trim();

  if (combinedPrompt.length > entry.inputMaxChars) {
    throw new Error(
      `Input validation failed: payload exceeds ${entry.inputMaxChars} character limit for ${entry.id}.`
    );
  }

  const start = Date.now();
  try {
    const result = await executeProviderCall(entry, combinedPrompt);
    const latencyMs = Date.now() - start;
    const callCost =
      ((result.inputTokens + result.outputTokens) / 1_000_000) * entry.costPer1MTokensUsd;

    rec.usage.invocations += 1;
    rec.usage.successCount += 1;
    rec.usage.totalInputTokens += result.inputTokens;
    rec.usage.totalOutputTokens += result.outputTokens;
    rec.usage.estimatedCostUsd = Number((rec.usage.estimatedCostUsd + callCost).toFixed(6));
    rec.usage.lastLatencyMs = latencyMs;
    rec.usage.lastInvokedAt = new Date().toISOString();

    return {
      modelId: entry.id,
      provider: cfg.provider,
      modelIdentifier: cfg.modelIdentifier,
      output: result.outputText,
      latencyMs,
      tokens: { input: result.inputTokens, output: result.outputTokens },
      estimatedCostUsd: Number(callCost.toFixed(6)),
    };
  } catch (err) {
    rec.usage.invocations += 1;
    rec.usage.errorCount += 1;
    throw err;
  }
}
