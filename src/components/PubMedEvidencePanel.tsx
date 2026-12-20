import {useState} from 'react';
import {BookOpen, ExternalLink, Loader2, RefreshCw, Sparkles} from 'lucide-react';
import type {PubMedEvidenceResponse, VariantClassification} from '../types';

function isSafePubMedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'pubmed.ncbi.nlm.nih.gov' &&
      /^\/\d{5,10}\/?$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

interface PubMedEvidencePanelProps {
  classification: VariantClassification | null;
}

export function PubMedEvidencePanel({classification}: PubMedEvidencePanelProps) {
  const [cacheByKey, setCacheByKey] = useState<Record<string, PubMedEvidenceResponse>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!classification) return null;

  const gene = (classification.gene || '').trim().toUpperCase();
  const key = `${gene}::${classification.hgvs || classification.variant}`;
  const data = cacheByKey[key] || null;
  const isLoading = loadingKey === key;

  const handleSynthesize = async () => {
    if (!gene || gene === 'UNKNOWN') {
      setErrorMsg('No HGNC gene symbol available for this locus.');
      return;
    }
    setLoadingKey(key);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/studio/pubmed-evidence', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          gene,
          hgvs: classification.hgvs || '',
          variant: classification.variant,
        }),
      });
      const payload = (await response.json()) as PubMedEvidenceResponse & {error?: string};
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || `PubMed synthesis failed (${response.status})`);
      }
      setCacheByKey((prev) => ({...prev, [key]: payload}));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch PubMed literature.');
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Live PubMed Literature &amp; PS3 / PS4 Evidence Synthesizer
            </h3>
            {gene && gene !== 'UNKNOWN' && (
              <span className="font-mono text-xs text-slate-500">
                · {gene} {classification.hgvs || ''}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Queries live NCBI PubMed abstracts and extracts structured functional assay (PS3) and clinical cohort (PS4) citations strictly anchored to verified PMIDs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSynthesize()}
          disabled={isLoading || !gene || gene === 'UNKNOWN'}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : data ? (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {isLoading
            ? 'Fetching PubMed…'
            : data
              ? 'Refresh Literature'
              : 'Synthesize PubMed Evidence'}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {!data && !isLoading && (
        <div className="px-5 py-5 text-xs text-slate-500">
          Select any variant above and click <span className="font-semibold text-slate-700">Synthesize PubMed Evidence</span> to retrieve live functional assay and case-control abstracts from NCBI PubMed.
        </div>
      )}

      {data && (
        <div className="divide-y divide-slate-200">
          <div className="bg-slate-50/70 px-5 py-3.5">
            <p className="text-xs font-medium text-slate-900 leading-relaxed">
              {data.overallTakeaway}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-500">
              Query: {data.queryUsed} · {data.articles.length} PubMed records retrieved
            </p>
          </div>

          {data.synthesizedEvidence.length > 0 && (
            <div className="p-5 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Extracted ACMG Literature Evidence (PS3 / PS4 / PM1 / BS3)
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.synthesizedEvidence.map((item, idx) => (
                  <div key={`${item.pmid}-${idx}`} className="border border-slate-200 bg-white p-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="font-semibold text-[#2563EB]">{item.acmgCriterion}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-700">{item.strength}</span>
                      </div>
                      {isSafePubMedUrl(item.url) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#2563EB] hover:underline"
                        >
                          PMID:{item.pmid}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-900">{item.assayOrCohort}</p>
                    <p className="text-xs leading-relaxed text-slate-600">{item.evidenceSummary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.articles.length > 0 && (
            <div className="p-5 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Verified NCBI PubMed Source Abstracts
              </p>
              <ul className="divide-y divide-slate-200 border border-slate-200 bg-white">
                {data.articles.map((art) => (
                  <li key={art.pmid} className="p-3.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      {isSafePubMedUrl(art.url) ? (
                        <a
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-[#2563EB]"
                        >
                          {art.title}
                          <ExternalLink className="h-3 w-3 shrink-0 text-[#2563EB]" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-semibold text-slate-900">{art.title}</span>
                      )}
                      <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        PMID:{art.pmid}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-500">
                      {[art.firstAuthor, art.journal, art.pubDate].filter(Boolean).join(' · ')}
                    </p>
                    {art.abstractSnippet && (
                      <p className="text-slate-600 leading-relaxed line-clamp-3">
                        {art.abstractSnippet}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
