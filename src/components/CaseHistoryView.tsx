import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  GitCompareArrows,
  Loader2,
  Lock,
  LogIn,
  Radar,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {CohortOncoPrintHeatmap} from './CohortOncoPrintHeatmap';
import type {ReviewStatus, SavedCaseRecord} from '../services/caseStore';
import type {GnomadEvidence, WatchlistRecheckResponse} from '../types';

interface CaseHistoryViewProps {
  isSignedIn: boolean;
  authReady: boolean;
  userEmail: string | null;
  cases: SavedCaseRecord[];
  activeCaseId: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  onSignIn: () => void;
  onRefresh: () => void;
  onOpenCase: (record: SavedCaseRecord) => void;
  onDeleteCase: (caseId: string) => Promise<void>;
  onStartNewAnalysis: () => void;
}

type StatusFilter = 'all' | ReviewStatus;

function statusPresentation(status: ReviewStatus): {label: string; className: string} {
  if (status === 'signed_off') {
    return {label: 'Signed Off', className: 'text-emerald-800 font-semibold'};
  }
  if (status === 'in_review') {
    return {label: 'In Review', className: 'text-[#2563EB] font-semibold'};
  }
  return {label: 'Pending Review', className: 'text-slate-600 font-medium'};
}

function summarizeAlphaGenomeModes(record: SavedCaseRecord): string {
  const list = record.analysisPayload?.classifications || [];
  if (list.length === 0) return '—';
  const counts: Record<string, number> = {};
  for (const c of list) {
    const m = c.alphaGenomeMode || 'fallback_no_key';
    counts[m] = (counts[m] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([mode, count]) => `${count} ${mode}`)
    .join(', ');
}

function formatSavedGnomadAf(gnomad: GnomadEvidence | undefined): string {
  if (!gnomad) return 'Unknown';
  if (gnomad.error) return 'Unavailable';
  if (!gnomad.found) return 'Not present in gnomAD r4';
  const parts: string[] = [];
  if (gnomad.genome && typeof gnomad.genome.af === 'number') {
    const af = gnomad.genome.af;
    parts.push(`Genome AF ${af < 0.0001 ? af.toExponential(2) : af.toFixed(6)}`);
  }
  if (gnomad.exome && typeof gnomad.exome.af === 'number') {
    const af = gnomad.exome.af;
    parts.push(`Exome AF ${af < 0.0001 ? af.toExponential(2) : af.toFixed(6)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Present (no AF)';
}

export function CaseHistoryView({
  isSignedIn,
  authReady,
  userEmail,
  cases,
  activeCaseId,
  isLoading,
  errorMessage,
  onSignIn,
  onRefresh,
  onOpenCase,
  onDeleteCase,
  onStartNewAnalysis,
}: CaseHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // VUS Upgrade Watchlist state
  const [recheckingId, setRecheckingId] = useState<string | null>(null);
  const [recheckResults, setRecheckResults] = useState<
    Record<string, WatchlistRecheckResponse>
  >({});
  const [recheckError, setRecheckError] = useState<string | null>(null);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string | null>(null);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'all' && c.reviewStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const genes = (c.analysisPayload?.classifications || [])
        .map((item) => item.gene)
        .join(' ')
        .toLowerCase();
      return (
        c.caseId.toLowerCase().includes(q) ||
        c.sourceFile.toLowerCase().includes(q) ||
        c.headline.toLowerCase().includes(q) ||
        c.reviewerName.toLowerCase().includes(q) ||
        genes.includes(q)
      );
    });
  }, [cases, searchQuery, statusFilter]);

  const comparedRecords = useMemo(
    () =>
      compareIds
        .map((id) => cases.find((c) => c.id === id))
        .filter((item): item is SavedCaseRecord => Boolean(item)),
    [compareIds, cases],
  );

  const handleToggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 2) {
        return [prev[1], id];
      }
      return [...prev, id];
    });
  };

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteCase(id);
      setCompareIds((prev) => prev.filter((item) => item !== id));
      if (activeWatchlistId === id) {
        setActiveWatchlistId(null);
      }
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const handleRecheckCase = async (record: SavedCaseRecord) => {
    const evidenceList = record.analysisPayload?.evidence || [];
    if (evidenceList.length === 0) {
      setRecheckError(`No stored GRCh38 variant coordinates found for ${record.caseId}.`);
      return;
    }

    setRecheckingId(record.id);
    setRecheckError(null);
    try {
      const variants = evidenceList.slice(0, 10).map((ev) => ({
        variant: ev.variant,
        chrom: ev.chrom,
        pos: ev.pos,
        ref: ev.ref,
        alt: ev.alt,
        previousClinvarSig:
          ev.clinvar?.records?.[0]?.clinical_significance || 'No ClinVar record',
        previousClinvarCount: ev.clinvar?.count ?? 0,
        previousGnomadAf: formatSavedGnomadAf(ev.gnomad),
      }));

      const response = await fetch('/api/studio/recheck', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({variants}),
      });
      const payload = (await response.json()) as WatchlistRecheckResponse & {error?: string};
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || `Watchlist re-check failed (${response.status})`);
      }

      setRecheckResults((prev) => ({...prev, [record.id]: payload}));
      setActiveWatchlistId(record.id);
    } catch (err) {
      setRecheckError(
        err instanceof Error ? err.message : 'Unable to re-check live ClinVar and gnomAD evidence.',
      );
    } finally {
      setRecheckingId(null);
    }
  };

  const activeWatchlistRecord = activeWatchlistId
    ? cases.find((c) => c.id === activeWatchlistId) || null
    : null;
  const activeWatchlistResult = activeWatchlistId
    ? recheckResults[activeWatchlistId] || null
    : null;

  return (
    <section aria-labelledby="case-history-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1
            id="case-history-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            Case History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Reopen, search, compare, and audit your saved VCF reclassification cases and reviewer sign-offs.
          </p>
        </div>

        {isSignedIn && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onStartNewAnalysis}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              New Analysis
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {!authReady ? (
        <div className="border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-600">
          Checking sign-in status…
        </div>
      ) : !isSignedIn ? (
        <div className="border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-base font-semibold text-slate-900">
            Sign in to access Case History
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Save completed VCF analyses, ACMG reviewer overrides, and signed-off Tumor Board dossiers securely to your account.
          </p>
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in with Google
            </button>
          </div>
        </div>
      ) : (
        <>
          {(errorMessage || recheckError) && (
            <div
              role="alert"
              className="border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
            >
              {errorMessage || recheckError}
            </div>
          )}

          {/* VUS Re-Analysis Watchlist Diff Drawer */}
          {activeWatchlistRecord && activeWatchlistResult && (
            <div className="border border-slate-200 bg-white p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeWatchlistResult.anyAlerts ? (
                    <AlertTriangle className="h-4 w-4 text-red-700" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  )}
                  <h2 className="text-sm font-semibold text-slate-900">
                    VUS Upgrade Watchlist · {activeWatchlistRecord.caseId}
                  </h2>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      activeWatchlistResult.anyAlerts
                        ? 'text-red-700'
                        : activeWatchlistResult.anyChanges
                          ? 'text-[#2563EB]'
                          : 'text-emerald-800'
                    }`}
                  >
                    {activeWatchlistResult.anyAlerts
                      ? 'Alert: ClinVar Assertion Shifted'
                      : activeWatchlistResult.anyChanges
                        ? 'Live Evidence Count / AF Updated'
                        : 'Up to Date with Live ClinVar & gnomAD r4'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Checked {new Date(activeWatchlistResult.checkedAt).toLocaleTimeString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRecheckCase(activeWatchlistRecord)}
                    disabled={recheckingId === activeWatchlistRecord.id}
                    className="inline-flex cursor-pointer items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${recheckingId === activeWatchlistRecord.id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Re-run
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveWatchlistId(null)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Close
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th scope="col" className="px-3 py-2 font-semibold">Variant</th>
                      <th scope="col" className="px-3 py-2 font-semibold">ClinVar (Saved → Live)</th>
                      <th scope="col" className="px-3 py-2 font-semibold text-right whitespace-nowrap">Records</th>
                      <th scope="col" className="px-3 py-2 font-semibold">gnomAD r4 (Saved → Live)</th>
                      <th scope="col" className="px-3 py-2 font-semibold text-right whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeWatchlistResult.diffs.map((diff, idx) => (
                      <tr key={`${diff.variant}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 align-top font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {diff.variant}
                          {diff.currentAccession && (
                            <div className="mt-0.5 font-normal text-[11px] text-slate-500">
                              {diff.currentAccession}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-top text-slate-700">
                          <div>
                            <span className="text-slate-500">{diff.previousClinvarSig}</span>
                            <span className="mx-1.5 text-slate-400">→</span>
                            <span
                              className={
                                diff.upgradeAlert
                                  ? 'font-semibold text-red-700'
                                  : 'font-medium text-slate-900'
                              }
                            >
                              {diff.currentClinvarSig}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">{diff.note}</p>
                        </td>
                        <td className="px-3 py-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                          {diff.previousClinvarCount} →{' '}
                          <span className="font-semibold text-slate-900">
                            {diff.currentClinvarCount}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 align-top font-mono text-[11px] text-slate-700">
                          <div>{diff.previousGnomadAf}</div>
                          <div className="mt-0.5 text-slate-900">→ {diff.currentGnomadAf}</div>
                        </td>
                        <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                          {diff.upgradeAlert ? (
                            <span className="font-mono text-xs font-semibold text-red-700">
                              Upgrade Alert
                            </span>
                          ) : diff.hasChanged ? (
                            <span className="font-mono text-xs font-semibold text-[#2563EB]">
                              Updated
                            </span>
                          ) : (
                            <span className="font-mono text-xs font-medium text-emerald-800">
                              Current
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Side-by-Side Comparison Matrix when 2 cases are selected */}
          {comparedRecords.length === 2 && (
            <div className="border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <GitCompareArrows className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Side-by-Side Case Comparison
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear comparison
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th scope="col" className="pb-2 pr-4 font-medium">Metric</th>
                      <th scope="col" className="pb-2 pr-4 font-mono font-semibold text-slate-900">
                        {comparedRecords[0].caseId} ({comparedRecords[0].sourceFile})
                      </th>
                      <th scope="col" className="pb-2 font-mono font-semibold text-slate-900">
                        {comparedRecords[1].caseId} ({comparedRecords[1].sourceFile})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Review Status</td>
                      <td className="py-2 pr-4">
                        <span className={statusPresentation(comparedRecords[0].reviewStatus).className}>
                          {statusPresentation(comparedRecords[0].reviewStatus).label}
                        </span>
                      </td>
                      <td className="py-2">
                        <span className={statusPresentation(comparedRecords[1].reviewStatus).className}>
                          {statusPresentation(comparedRecords[1].reviewStatus).label}
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Total Variants</td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-900">
                        {comparedRecords[0].totalVariants}
                      </td>
                      <td className="py-2 font-mono tabular-nums text-slate-900">
                        {comparedRecords[1].totalVariants}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Pathogenic / LP (Tier 4–5)</td>
                      <td className="py-2 pr-4 font-mono font-semibold tabular-nums text-red-800">
                        {comparedRecords[0].pathogenicOrLikely}
                      </td>
                      <td className="py-2 font-mono font-semibold tabular-nums text-red-800">
                        {comparedRecords[1].pathogenicOrLikely}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">VUS (Tier 3)</td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-amber-800">
                        {comparedRecords[0].vus}
                      </td>
                      <td className="py-2 font-mono tabular-nums text-amber-800">
                        {comparedRecords[1].vus}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Mean Confidence</td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-900">
                        {(comparedRecords[0].meanConfidence * 100).toFixed(1)}%
                      </td>
                      <td className="py-2 font-mono tabular-nums text-slate-900">
                        {(comparedRecords[1].meanConfidence * 100).toFixed(1)}%
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">AlphaGenome Modes</td>
                      <td className="py-2 pr-4 font-mono text-slate-800">
                        {summarizeAlphaGenomeModes(comparedRecords[0])}
                      </td>
                      <td className="py-2 font-mono text-slate-800">
                        {summarizeAlphaGenomeModes(comparedRecords[1])}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Reviewer Overrides</td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-800">
                        {Object.keys(comparedRecords[0].acmgOverrides || {}).length}
                      </td>
                      <td className="py-2 font-mono tabular-nums text-slate-800">
                        {Object.keys(comparedRecords[1].acmgOverrides || {}).length}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-slate-600">Last Updated</td>
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-600">
                        {new Date(comparedRecords[0].updatedAtMs).toLocaleString()}
                      </td>
                      <td className="py-2 font-mono tabular-nums text-slate-600">
                        {new Date(comparedRecords[1].updatedAtMs).toLocaleString()}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Multi-Sample Cohort OncoPrint Heatmap */}
          <CohortOncoPrintHeatmap cases={cases} onOpenCase={onOpenCase} />

          {/* Search & Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-4 py-3">
            <div className="relative min-w-[220px] flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Case ID, VCF filename, gene, or reviewer…"
                aria-label="Search saved cases"
                className="w-full border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5">
                {(
                  [
                    {key: 'all', label: 'All'},
                    {key: 'pending_review', label: 'Pending'},
                    {key: 'in_review', label: 'In Review'},
                    {key: 'signed_off', label: 'Signed Off'},
                  ] as Array<{key: StatusFilter; label: string}>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                      statusFilter === tab.key
                        ? 'border border-slate-200 bg-white text-slate-900'
                        : 'border border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {userEmail && (
                <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                  {userEmail}
                </span>
              )}
            </div>
          </div>

          {/* Saved Cases Table */}
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 border border-slate-200 bg-white px-6 py-10 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
              Loading saved cases…
            </div>
          ) : filteredCases.length === 0 ? (
            <div className="border border-slate-200 bg-white px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                {cases.length === 0
                  ? 'No saved cases yet'
                  : 'No saved cases match your current search or filter'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {cases.length === 0
                  ? 'Run a VCF analysis in Analysis Workflow and save or sign off the case to keep it in Case History.'
                  : 'Clear the search box or switch the review status filter to view all saved cases.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                    <th scope="col" className="w-10 px-3 py-3 text-center whitespace-nowrap">
                      Cmp
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">Case ID &amp; VCF</th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap text-right">Variants</th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap text-right">P / LP</th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap text-right">VUS</th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">Review Status</th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">Updated</th>
                    <th scope="col" className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredCases.map((rec) => {
                    const isSelectedCompare = compareIds.includes(rec.id);
                    const statusMeta = statusPresentation(rec.reviewStatus);
                    const isActive = activeCaseId === rec.id;

                    return (
                      <tr
                        key={rec.id}
                        className={`transition-colors hover:bg-slate-50 ${
                          isActive ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelectedCompare}
                            onChange={() => handleToggleCompare(rec.id)}
                            aria-label={`Select ${rec.caseId} for comparison`}
                            className="h-3.5 w-3.5 cursor-pointer accent-[#2563EB]"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {rec.caseId}
                            </span>
                            {isActive && (
                              <span className="font-mono text-[10px] font-medium text-[#2563EB]">
                                (Open)
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {rec.sourceFile} · {rec.assembly}
                            {rec.reviewerName ? ` · ${rec.reviewerName}` : ''}
                          </div>
                          {recheckResults[rec.id] && (
                            <button
                              type="button"
                              onClick={() => setActiveWatchlistId(rec.id)}
                              className={`mt-1 inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] font-semibold hover:underline ${
                                recheckResults[rec.id].anyAlerts
                                  ? 'text-red-700'
                                  : recheckResults[rec.id].anyChanges
                                    ? 'text-[#2563EB]'
                                    : 'text-emerald-800'
                              }`}
                            >
                              {recheckResults[rec.id].anyAlerts
                                ? 'VUS Upgrade Alert — View Live Diff'
                                : recheckResults[rec.id].anyChanges
                                  ? 'Live Evidence Updated — View Diff'
                                  : 'Live Verified (Current)'}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {rec.totalVariants}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-red-800">
                          {rec.pathogenicOrLikely}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-800">
                          {rec.vus}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 ${statusMeta.className}`}>
                            {rec.reviewStatus === 'signed_off' && (
                              <Lock className="h-3 w-3" aria-hidden="true" />
                            )}
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(rec.updatedAtMs).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {confirmDeleteId === rec.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === rec.id}
                                onClick={() => void handleConfirmDelete(rec.id)}
                                className="cursor-pointer bg-red-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-800 disabled:opacity-50"
                              >
                                {deletingId === rec.id ? 'Deleting…' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="cursor-pointer border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={recheckingId === rec.id}
                                onClick={() => void handleRecheckCase(rec)}
                                title="Re-query live NCBI ClinVar and gnomAD r4 for VUS upgrade alerts"
                                className="inline-flex cursor-pointer items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-50"
                              >
                                {recheckingId === rec.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Radar className="h-3 w-3" aria-hidden="true" />
                                )}
                                {recheckingId === rec.id ? 'Checking…' : 'Re-check Live'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenCase(rec)}
                                className="inline-flex cursor-pointer items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                              >
                                <FolderOpen className="h-3 w-3" aria-hidden="true" />
                                Open
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(rec.id)}
                                aria-label={`Delete case ${rec.caseId}`}
                                className="inline-flex cursor-pointer items-center justify-center border border-slate-200 p-1 text-slate-500 transition-colors hover:border-red-300 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {cases.length >= 2 && comparedRecords.length < 2 && (
            <p className="text-xs text-slate-500">
              Tip: Check any 2 cases in the <span className="font-mono">Cmp</span> column to compare variant counts, confidence, and AlphaGenome modes side by side.
            </p>
          )}
        </>
      )}
    </section>
  );
}
