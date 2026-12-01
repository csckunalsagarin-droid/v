import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Play, RefreshCw } from 'lucide-react';
import { AiModelEntry, api, AuthUser } from '../lib/api';

interface AiRegistryViewProps {
  user: AuthUser | null;
  onRequireAuth: () => void;
}

export const AiRegistryView: React.FC<AiRegistryViewProps> = ({ user, onRequireAuth }) => {
  const [models, setModels] = useState<AiModelEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedModel, setSelectedModel] = useState<AiModelEntry | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [invokeOutput, setInvokeOutput] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAiRegistry();
      const safeModels = Array.isArray(res?.models) ? res.models : [];
      setModels(safeModels);
      setSelectedModel((prev) =>
        prev ? safeModels.find((m) => m.id === prev.id) || safeModels[0] : safeModels[0] || null
      );
    } catch {
      setModels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRegistry();
  }, [loadRegistry]);

  const handleTest = async (modelId: string) => {
    if (!user || user.isDemo) {
      setActionError('Sign in with a verified account (not Demo Workspace) to run live AI connection tests.');
      if (!user) onRequireAuth();
      return;
    }
    setActionError(null);
    setBusyId(modelId);
    try {
      await api.testAiModel(modelId);
      await loadRegistry();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Connectivity test failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInvoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModel) return;
    if (!user || user.isDemo) {
      setActionError('Live AI invocations are disabled in Demo Workspace.');
      if (!user) onRequireAuth();
      return;
    }
    setActionError(null);
    setInvokeOutput(null);
    setBusyId(selectedModel.id);
    try {
      const res = await api.invokeAiModel(selectedModel.id, promptInput);
      setInvokeOutput(
        `Model: ${res.result.modelIdentifier} (${res.result.provider})\nLatency: ${res.result.latencyMs}ms · Tokens: ${res.result.tokens.input} in / ${res.result.tokens.output} out · Est. Cost: $${res.result.estimatedCostUsd}\n\n${res.result.output}`
      );
      await loadRegistry();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Invocation failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-8 space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Eight AI Model Services Registry
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Each AI role requires real server-side provider credentials and a verified connectivity
            test before activation. Unconfigured roles display Setup Required without simulated
            results.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadRegistry()}
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Registry
        </button>
      </div>

      {actionError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
            {models.map((m) => (
              <div
                key={m.id}
                onClick={() => {
                  setSelectedModel(m);
                  setInvokeOutput(null);
                  setActionError(null);
                }}
                className={`cursor-pointer bg-white rounded-xl border p-4 space-y-3 transition-all ${
                  selectedModel?.id === m.id
                    ? 'border-violet-600 ring-2 ring-violet-100'
                    : 'border-slate-200 hover:shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      0{m.slot} · {m.id}
                    </div>
                    <h3 className="font-display font-bold text-sm text-slate-900 mt-0.5">
                      {m.name}
                    </h3>
                  </div>
                  {m.active ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{m.documentedPurpose}</p>

                <div className="text-[11px] font-mono text-slate-500 space-y-0.5 border-t border-slate-100 pt-2">
                  <div>
                    Provider: {m.provider} · Model: {m.modelIdentifier}
                  </div>
                  <div>Endpoint: {m.endpoint}</div>
                  <div className="tabular-nums">
                    Calls: {m.usage.invocations} · Tokens:{' '}
                    {m.usage.totalInputTokens + m.usage.totalOutputTokens} · Cost: $
                    {m.usage.estimatedCostUsd.toFixed(4)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span
                    className={`text-[11px] font-semibold ${
                      m.active ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {m.statusMessage}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleTest(m.id);
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold shrink-0 disabled:opacity-50"
                  >
                    {busyId === m.id ? 'Testing...' : 'Test Connection'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5">
            {selectedModel && (
              <div className="bg-white rounded-xl border border-slate-200 p-6 sticky top-20 space-y-4">
                <div className="flex items-center gap-2 text-violet-700">
                  <Cpu className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wide">
                    Slot 0{selectedModel.slot} Console
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {selectedModel.name}
                </h2>
                <p className="text-xs text-slate-600">{selectedModel.documentedPurpose}</p>

                {user?.isDemo ? (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 p-4 text-xs text-sky-900 space-y-2">
                    <div className="font-bold">Demo Workspace — Live AI Keys Disabled</div>
                    <p>
                      Demo sessions cannot invoke production AI provider keys. Exit Demo and sign in
                      with a verified account to run live connectivity checks and prompts.
                    </p>
                  </div>
                ) : !selectedModel.active ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                    <div className="font-bold">Setup Required — AI model is not configured.</div>
                    <p>
                      Configure <code className="font-mono">GEMINI_API_KEY</code> (or{' '}
                      <code className="font-mono">
                        AI_MODEL_{selectedModel.slot}_PROVIDER / _ENDPOINT / _API_KEY
                      </code>
                      ) on the server, then click <strong>Test Connection</strong> to activate.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleInvoke} className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Validated Input Prompt
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder={`Send technical input to ${selectedModel.id}...`}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
                    />
                    <button
                      type="submit"
                      disabled={busyId === selectedModel.id}
                      className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {busyId === selectedModel.id ? 'Executing...' : 'Invoke Active Model'}
                    </button>
                  </form>
                )}

                {invokeOutput && (
                  <pre className="text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg p-3 whitespace-pre-wrap max-h-72 overflow-y-auto text-slate-800">
                    {invokeOutput}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
