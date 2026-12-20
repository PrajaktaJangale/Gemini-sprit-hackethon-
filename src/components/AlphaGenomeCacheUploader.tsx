import {useCallback, useEffect, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {CheckCircle2, ChevronDown, ChevronRight, Database, FileJson, Upload} from 'lucide-react';
import type {CachedVariantInfo} from '../types';

interface AlphaGenomeCacheUploaderProps {
  suggestedVariantKeys?: string[];
  onCacheUpdated?: (savedKeys: string[]) => void;
  defaultExpanded?: boolean;
}

const VARIANT_KEY_RE = /^(?:chr)?([1-9]|1[0-9]|2[0-2]|X|Y|M|MT)-(\d+)-([ACGT]{1,50})-([ACGT]{1,50})$/i;

function inferKeyFromFilename(filename: string): string {
  const base = filename.replace(/\.json$/i, '').trim();
  return VARIANT_KEY_RE.test(base) ? base : '';
}

export function AlphaGenomeCacheUploader({
  suggestedVariantKeys = [],
  onCacheUpdated,
  defaultExpanded = false,
}: AlphaGenomeCacheUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isOpen, setIsOpen] = useState(defaultExpanded);
  const [cachedItems, setCachedItems] = useState<CachedVariantInfo[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [variantKeyInput, setVariantKeyInput] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{type: 'success' | 'error'; text: string} | null>(
    null,
  );

  const loadCacheList = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const resp = await fetch('/api/cache');
      if (!resp.ok) return;
      const data = (await resp.json()) as {ok?: boolean; items?: CachedVariantInfo[]};
      if (data.ok && Array.isArray(data.items)) {
        setCachedItems(data.items);
      }
    } catch {
      // Keep existing list on transient network error
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadCacheList();
  }, [loadCacheList]);

  useEffect(() => {
    if (!variantKeyInput && suggestedVariantKeys.length > 0) {
      const cachedSet = new Set(cachedItems.map((i) => i.variantKey.toLowerCase()));
      const uncached = suggestedVariantKeys.find((k) => !cachedSet.has(k.toLowerCase()));
      setVariantKeyInput(uncached || suggestedVariantKeys[0]);
    }
  }, [suggestedVariantKeys, cachedItems, variantKeyInput]);

  const submitCachePayload = async (body: Record<string, unknown>) => {
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const resp = await fetch('/api/cache', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        saved?: string[];
        items?: CachedVariantInfo[];
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `Upload failed (${resp.status})`);
      }
      if (Array.isArray(data.items)) {
        setCachedItems(data.items);
      } else {
        await loadCacheList();
      }
      const saved = data.saved ?? [];
      setStatusMessage({
        type: 'success',
        text: `Saved ${saved.join(', ')} to AlphaGenome cache. Re-run analysis to use cache mode.`,
      });
      setJsonText('');
      onCacheUpdated?.(saved);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save AlphaGenome cache.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('JSON file must contain an object.');
      }
      const obj = parsed as Record<string, unknown>;
      const inferredKey = inferKeyFromFilename(file.name);
      const looksLikeSingleScore =
        'max_abs_score' in obj || 'top_effects' in obj || 'score_type' in obj;

      if (looksLikeSingleScore) {
        const keyToUse = inferredKey || variantKeyInput.trim();
        if (!keyToUse) {
          setJsonText(text);
          setStatusMessage({
            type: 'error',
            text: 'Enter the variant key (e.g. chr17-7674220-C-T) and click Save Cache JSON.',
          });
          return;
        }
        await submitCachePayload({variantKey: keyToUse, payload: obj});
      } else {
        // Multi-variant map { "chr17-7674220-C-T": { ... } }
        await submitCachePayload(obj);
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid JSON file.',
      });
    } finally {
      event.target.value = '';
    }
  };

  const handleSavePastedJson = async () => {
    setStatusMessage(null);
    if (!jsonText.trim()) {
      setStatusMessage({type: 'error', text: 'Paste AlphaGenome JSON output first.'});
      return;
    }
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Pasted content must be a valid JSON object.');
      }
      const obj = parsed as Record<string, unknown>;
      const looksLikeSingleScore =
        'max_abs_score' in obj || 'top_effects' in obj || 'score_type' in obj;

      if (looksLikeSingleScore) {
        if (!variantKeyInput.trim()) {
          throw new Error('Specify a GRCh38 variant key (e.g. chr17-7674220-C-T) for single-variant JSON.');
        }
        await submitCachePayload({variantKey: variantKeyInput.trim(), payload: obj});
      } else {
        await submitCachePayload(obj);
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not parse JSON.',
      });
    }
  };

  return (
    <div className="border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2563EB]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Database className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-900">
              AlphaGenome Cache Manager
            </span>
            <span className="ml-2 font-mono text-[11px] text-slate-500 tabular-nums">
              {isLoadingList
                ? 'Loading…'
                : `${cachedItems.length} cached ${cachedItems.length === 1 ? 'variant' : 'variants'}`}
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] whitespace-nowrap shrink-0">
          {isOpen ? 'Hide' : 'Upload / Paste JSON'}
          {isOpen ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-slate-200 p-5 space-y-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Upload a Colab-generated AlphaGenome <span className="font-mono">.json</span> file (named{' '}
            <span className="font-mono">chr17-7675088-C-T.json</span> or a multi-variant dictionary) or paste the JSON output below. Saved variants switch automatically from{' '}
            <span className="font-mono">fallback_no_key</span> to <span className="font-mono">cache</span> mode on the next analysis run.
          </p>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Upload & Paste Form */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[200px] flex-1">
                  <label
                    htmlFor="ag-variant-key"
                    className="block text-[11px] font-medium text-slate-700"
                  >
                    Variant key (required for single-variant JSON)
                  </label>
                  <input
                    id="ag-variant-key"
                    type="text"
                    value={variantKeyInput}
                    onChange={(e) => setVariantKeyInput(e.target.value)}
                    placeholder="chr17-7674220-C-T"
                    className="mt-1 w-full border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ag-cache-file"
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload .json
                  </label>
                  <input
                    ref={fileInputRef}
                    id="ag-cache-file"
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </div>
              </div>

              {suggestedVariantKeys.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Loaded VCF loci:</span>
                  {suggestedVariantKeys.map((k) => {
                    const isCached = cachedItems.some(
                      (item) => item.variantKey.toLowerCase() === k.toLowerCase(),
                    );
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setVariantKeyInput(k)}
                        className={`cursor-pointer border px-2 py-0.5 font-mono transition-colors ${
                          variantKeyInput.toLowerCase() === k.toLowerCase()
                            ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {k}
                        {isCached ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label
                  htmlFor="ag-cache-json"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  Paste AlphaGenome JSON
                </label>
                <textarea
                  id="ag-cache-json"
                  rows={5}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  placeholder='{"mode": "cache", "max_abs_score": 0.020879, "score_type": "raw_score", "top_effects": [...]}'
                  className="mt-1 w-full border border-slate-300 bg-slate-50/50 p-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleSavePastedJson()}
                  disabled={isSaving}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSaving ? 'Saving…' : 'Save Cache JSON'}
                </button>

                {statusMessage && (
                  <p
                    role="status"
                    className={`flex items-center gap-1.5 text-xs ${
                      statusMessage.type === 'success'
                        ? 'font-medium text-emerald-800'
                        : 'font-medium text-red-700'
                    }`}
                  >
                    {statusMessage.type === 'success' && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{statusMessage.text}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Right: Cached Variants Inventory */}
            <div className="border border-slate-200 bg-slate-50/60 p-4 lg:col-span-5">
              <h4 className="text-xs font-semibold text-slate-900">
                Cached Variants on Server
              </h4>
              {cachedItems.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No cached AlphaGenome JSON files stored yet.
                </p>
              ) : (
                <ul className="mt-2.5 divide-y divide-slate-200 text-xs">
                  {cachedItems.map((item) => (
                    <li
                      key={item.variantKey}
                      className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono font-medium text-slate-900">
                          {item.variantKey}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.score_type} · {item.topEffectsCount} effects
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-blue-800 tabular-nums">
                        {item.max_abs_score.toFixed(4)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
