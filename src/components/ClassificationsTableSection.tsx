import {Fragment, useMemo, useState} from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  Lock,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {AlphaGenomeModeBadge} from './AlphaGenomeModeBadge';
import {AcmgWhatIfSandbox} from './AcmgWhatIfSandbox';
import {TierBreakdownChart} from './EvidenceCharts';
import {
  buildClassificationsCsv,
  parseVariantCoords,
  safeLitVarUrl,
  safePubMedUrl,
  safeUcscBrowserUrl,
} from '../utils/externalLinks';
import {evaluateSomaticTier} from '../utils/somaticClassification';
import type {
  AcmgOverridesMap,
  AcmgVariantOverride,
  ReviewStatus,
} from '../services/caseStore';
import type {VariantClassification} from '../types';

interface ClassificationsTableSectionProps {
  classifications: VariantClassification[];
  caseId?: string;
  sourceFile?: string;
  isLoading: boolean;
  canRun?: boolean;
  onRun?: () => void;
  onGoToInput?: () => void;
  acmgOverrides?: AcmgOverridesMap;
  onChangeOverride?: (variantId: string, override: AcmgVariantOverride | null) => void;
  reviewStatus?: ReviewStatus;
  reviewerName?: string;
  reviewerNotes?: string;
  onChangeReviewerName?: (name: string) => void;
  onChangeReviewerNotes?: (notes: string) => void;
  isSignedIn?: boolean;
  isSavingCase?: boolean;
  saveStatusMessage?: string | null;
  onSignIn?: () => void;
  onSaveReview?: () => void;
  onSignOffCase?: () => void;
}

type TierFilter = 'all' | 'pathogenic' | 'vus' | 'benign';
type FrameworkMode = 'germline' | 'somatic' | 'dual';

const PATHOGENIC_CODES = [
  'PVS1',
  'PS1', 'PS2', 'PS3', 'PS4',
  'PM1', 'PM2', 'PM3', 'PM4', 'PM5', 'PM6',
  'PP1', 'PP2', 'PP3', 'PP4', 'PP5',
];

const BENIGN_CODES = [
  'BA1',
  'BS1', 'BS2', 'BS3', 'BS4',
  'BP1', 'BP2', 'BP3', 'BP4', 'BP5', 'BP6', 'BP7',
];

const TIER_OPTIONS: Array<{tierNumber: number; tierLabel: string}> = [
  {tierNumber: 5, tierLabel: 'Tier 5 · Pathogenic'},
  {tierNumber: 4, tierLabel: 'Tier 4 · Likely Pathogenic'},
  {tierNumber: 3, tierLabel: 'Tier 3 · VUS'},
  {tierNumber: 2, tierLabel: 'Tier 2 · Likely Benign'},
  {tierNumber: 1, tierLabel: 'Tier 1 · Benign'},
];

function inferTierNumber(row: VariantClassification): number {
  if (typeof row.tierNumber === 'number' && row.tierNumber >= 1 && row.tierNumber <= 5) {
    return row.tierNumber;
  }
  const normalized = row.tier.toLowerCase();
  if (normalized.includes('likely pathogenic')) return 4;
  if (normalized.includes('pathogenic')) return 5;
  if (normalized.includes('likely benign')) return 2;
  if (normalized.includes('benign')) return 1;
  return 3;
}

function getTierPresentation(tier: string, tierNumber?: number): {symbol: string; className: string} {
  if (typeof tierNumber === 'number') {
    if (tierNumber >= 4) return {symbol: '▲', className: 'text-red-800 font-semibold'};
    if (tierNumber <= 2) return {symbol: '●', className: 'text-emerald-800 font-semibold'};
    return {symbol: '◆', className: 'text-amber-800 font-semibold'};
  }
  const normalized = tier.toLowerCase();
  if (normalized.includes('pathogenic')) {
    return {symbol: '▲', className: 'text-red-800 font-semibold'};
  }
  if (normalized.includes('benign')) {
    return {symbol: '●', className: 'text-emerald-800 font-semibold'};
  }
  return {symbol: '◆', className: 'text-amber-800 font-semibold'};
}

function reviewStatusLabel(status: ReviewStatus): {label: string; className: string} {
  if (status === 'signed_off') {
    return {label: 'Signed Off (Locked)', className: 'text-emerald-800 font-semibold'};
  }
  if (status === 'in_review') {
    return {label: 'In Review (Saved Draft)', className: 'text-[#2563EB] font-semibold'};
  }
  return {label: 'Pending Expert Review', className: 'text-slate-600 font-medium'};
}

export function ClassificationsTableSection({
  classifications,
  caseId,
  sourceFile,
  isLoading,
  canRun = false,
  onRun,
  onGoToInput,
  acmgOverrides = {},
  onChangeOverride,
  reviewStatus = 'pending_review',
  reviewerName = '',
  reviewerNotes = '',
  onChangeReviewerName,
  onChangeReviewerNotes,
  isSignedIn = false,
  isSavingCase = false,
  saveStatusMessage = null,
  onSignIn,
  onSaveReview,
  onSignOffCase,
}: ClassificationsTableSectionProps) {
  const [filter, setFilter] = useState<TierFilter>('all');
  const [frameworkMode, setFrameworkMode] = useState<FrameworkMode>('germline');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmingSignOff, setConfirmingSignOff] = useState(false);

  const isLocked = reviewStatus === 'signed_off';

  const getEffectiveRow = (row: VariantClassification) => {
    const ov = acmgOverrides[row.id];
    const baseTierNum = inferTierNumber(row);
    const tierNumber = ov ? ov.tierNumber : baseTierNum;
    const tier = ov ? ov.tierLabel : row.tier;
    const acmgCodes = ov ? ov.confirmedCodes : row.acmgCodes;
    const isModified = Boolean(
      ov &&
        (ov.tierNumber !== baseTierNum ||
          ov.note.trim().length > 0 ||
          ov.confirmedCodes.join(',') !== row.acmgCodes.join(',')),
    );
    return {tierNumber, tier, acmgCodes, note: ov?.note || '', isModified};
  };

  const counts = useMemo(() => {
    let pathogenic = 0;
    let vus = 0;
    let benign = 0;
    for (const c of classifications) {
      const ov = acmgOverrides[c.id];
      const tierNum = ov ? ov.tierNumber : inferTierNumber(c);
      if (tierNum >= 4) pathogenic += 1;
      else if (tierNum <= 2) benign += 1;
      else vus += 1;
    }
    return {all: classifications.length, pathogenic, vus, benign};
  }, [classifications, acmgOverrides]);

  const filteredRows = useMemo(() => {
    if (filter === 'all') return classifications;
    return classifications.filter((c) => {
      const ov = acmgOverrides[c.id];
      const tierNum = ov ? ov.tierNumber : inferTierNumber(c);
      if (filter === 'pathogenic') return tierNum >= 4;
      if (filter === 'benign') return tierNum <= 2;
      return tierNum === 3;
    });
  }, [classifications, acmgOverrides, filter]);

  const tabs: Array<{key: TierFilter; label: string; count: number}> = [
    {key: 'all', label: 'All', count: counts.all},
    {key: 'pathogenic', label: 'Pathogenic / LP', count: counts.pathogenic},
    {key: 'vus', label: 'VUS', count: counts.vus},
    {key: 'benign', label: 'Benign / LB', count: counts.benign},
  ];

  const handleToggleAcmgCode = (row: VariantClassification, code: string) => {
    if (isLocked || !onChangeOverride) return;
    const current = getEffectiveRow(row);
    const exists = current.acmgCodes.includes(code);
    const nextCodes = exists
      ? current.acmgCodes.filter((c) => c !== code)
      : [...current.acmgCodes, code];
    onChangeOverride(row.id, {
      confirmedCodes: nextCodes,
      tierNumber: current.tierNumber,
      tierLabel: current.tier,
      note: current.note,
    });
  };

  const handleTierOverride = (row: VariantClassification, nextTierNumber: number) => {
    if (isLocked || !onChangeOverride) return;
    const current = getEffectiveRow(row);
    const option = TIER_OPTIONS.find((o) => o.tierNumber === nextTierNumber) || TIER_OPTIONS[2];
    onChangeOverride(row.id, {
      confirmedCodes: current.acmgCodes,
      tierNumber: option.tierNumber,
      tierLabel: option.tierLabel,
      note: current.note,
    });
  };

  const handleVariantNoteChange = (row: VariantClassification, nextNote: string) => {
    if (isLocked || !onChangeOverride) return;
    const current = getEffectiveRow(row);
    onChangeOverride(row.id, {
      confirmedCodes: current.acmgCodes,
      tierNumber: current.tierNumber,
      tierLabel: current.tier,
      note: nextNote.slice(0, 600),
    });
  };

  const handleExportCsv = () => {
    if (classifications.length === 0) return;
    const csv = buildClassificationsCsv(classifications, acmgOverrides, {
      caseId,
      sourceFile,
      reviewStatus,
      reviewerName,
    });
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(caseId || 'variaiantlens').toLowerCase()}-acmg-classifications.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const statusMeta = reviewStatusLabel(reviewStatus);

  return (
    <section
      id="classifications"
      aria-labelledby="classifications-heading"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="classifications-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            04. Classifications Table
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Scores each variant under ACMG/AMP germline (Tier 1–5) and AMP/ASCO/CAP somatic (Tier I–IV) frameworks with reviewer overrides, CSV export, and sign-off.
          </p>
        </div>

        {classifications.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Dual-Framework Switcher */}
            <div
              role="group"
              aria-label="Clinical interpretation framework"
              className="inline-flex items-center gap-1 bg-slate-100 p-1"
            >
              {(
                [
                  {key: 'germline', label: 'Germline (ACMG)'},
                  {key: 'somatic', label: 'Somatic (AMP/ASCO)'},
                  {key: 'dual', label: 'Dual Side-by-Side'},
                ] as Array<{key: FrameworkMode; label: string}>
              ).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={frameworkMode === m.key}
                  onClick={() => setFrameworkMode(m.key)}
                  className={`whitespace-nowrap shrink-0 cursor-pointer px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    frameworkMode === m.key
                      ? 'bg-white text-[#2563EB] border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div
              role="tablist"
              aria-label="Filter variants by classification tier"
              className="inline-flex items-center gap-1 bg-slate-100 p-1"
            >
              {tabs.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={`whitespace-nowrap shrink-0 cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 ${
                      active
                        ? 'bg-white text-slate-900 border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    {tab.label}
                    <span className="ml-1.5 font-mono tabular-nums text-slate-500">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="border border-slate-200 bg-white px-6 py-8 text-sm text-slate-600">
          Compiling variant classifications table…
        </div>
      ) : classifications.length === 0 ? (
        <div className="border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            {canRun ? 'Ready to run ACMG Classifications' : 'No VCF file loaded yet'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {canRun
              ? 'Start this step to generate structured Tier 1–5 classifications, ACMG codes, confidence scores, and rationale.'
              : 'Upload a .vcf file or load sample demo.vcf in Step 1 before running classifications.'}
          </p>
          <div className="mt-5 flex justify-center">
            {canRun && onRun ? (
              <button
                type="button"
                onClick={onRun}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Classifications
              </button>
            ) : onGoToInput ? (
              <button
                type="button"
                onClick={onGoToInput}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
              >
                Go to Step 1: Input
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Tier 1-5 Visual Breakdown */}
          <TierBreakdownChart classifications={classifications} overrides={acmgOverrides} />

          {/* Interactive ACMG What-If Bayesian Evidence Sandbox */}
          <AcmgWhatIfSandbox
            classifications={classifications}
            overrides={acmgOverrides}
            isLocked={isLocked}
            onApplyOverride={onChangeOverride}
          />

          {/* Classifications Data Table */}
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="min-w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <th scope="col" className="w-8 px-3 py-3">
                    <span className="sr-only">Expand row</span>
                  </th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Variant</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Gene</th>
                  {(frameworkMode === 'germline' || frameworkMode === 'dual') && (
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">ACMG Germline</th>
                  )}
                  {(frameworkMode === 'somatic' || frameworkMode === 'dual') && (
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">AMP/ASCO Somatic</th>
                  )}
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">ACMG Codes</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap text-right">Confidence</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">AlphaGenome Mode</th>
                  <th scope="col" className="px-4 py-3 min-w-[260px]">
                    {frameworkMode === 'somatic' ? 'Therapeutic Actionability & Biomarker Context' : 'Rationale'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 align-top">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={frameworkMode === 'dual' ? 9 : 8} className="px-6 py-8 text-center text-sm text-slate-500">
                      No variants match the selected tier filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const isOpen = expandedId === row.id;
                    const eff = getEffectiveRow(row);
                    const tierStyle = getTierPresentation(eff.tier, eff.tierNumber);
                    const somaticEval = evaluateSomaticTier(row, eff.tier);
                    const coords = parseVariantCoords(row.variant);
                    const pubmedUrl = safePubMedUrl({
                      gene: row.gene,
                      variant: row.variant,
                      hgvs: row.hgvs,
                    });
                    const litvarUrl = safeLitVarUrl({
                      gene: row.gene,
                      variant: row.variant,
                      hgvs: row.hgvs,
                    });
                    const ucscUrl = coords
                      ? safeUcscBrowserUrl({
                          chrom: coords.chrom,
                          pos: coords.pos,
                          assembly: row.assembly,
                        })
                      : null;

                    return (
                      <Fragment key={row.id}>
                        <tr
                          onClick={() => setExpandedId(isOpen ? null : row.id)}
                          className="cursor-pointer transition-colors hover:bg-slate-50"
                        >
                          <td className="px-3 py-3.5 text-slate-400">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              aria-label={isOpen ? `Collapse details for ${row.variant}` : `Expand details for ${row.variant}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedId(isOpen ? null : row.id);
                              }}
                              className="p-0.5 text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
                            >
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                              {row.variant}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {row.assembly} · {row.hgvs}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                            {row.gene}
                          </td>
                          {(frameworkMode === 'germline' || frameworkMode === 'dual') && (
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className={`text-xs ${tierStyle.className}`}>
                                <span className="mr-1.5" aria-hidden="true">{tierStyle.symbol}</span>
                                {eff.tier}
                              </span>
                              {eff.isModified && (
                                <div className="mt-0.5 text-[10px] font-medium text-[#2563EB]">
                                  Reviewer adjusted
                                </div>
                              )}
                            </td>
                          )}
                          {(frameworkMode === 'somatic' || frameworkMode === 'dual') && (
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className={`font-mono text-xs font-semibold ${somaticEval.toneClass}`}>
                                {somaticEval.tierCode}
                              </span>
                              <div className="mt-0.5 text-[11px] text-slate-600 max-w-[200px] truncate">
                                {somaticEval.clinicalSignificance}
                              </div>
                            </td>
                          )}
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-800 whitespace-nowrap">
                            {eff.acmgCodes.length > 0 ? eff.acmgCodes.join(', ') : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {(row.confidence * 100).toFixed(1)}%
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <AlphaGenomeModeBadge mode={row.alphaGenomeMode} />
                            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                              {row.alphaGenome.score_type} · {row.alphaGenome.max_abs_score.toFixed(4)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs leading-relaxed text-slate-700">
                            {frameworkMode === 'somatic' ? (
                              <div className="space-y-1">
                                <p className="font-medium text-slate-900">{somaticEval.therapeuticAxis}</p>
                                <p className="text-[11px] text-slate-600">{somaticEval.biomarkerNote}</p>
                              </div>
                            ) : (
                              row.rationale
                            )}
                          </td>
                        </tr>

                        {isOpen && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={frameworkMode === 'dual' ? 9 : 8} className="px-6 py-5 space-y-6">
                              {/* External Literature & Genome Browser Strip */}
                              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 text-xs">
                                <span className="font-semibold text-slate-800">
                                  External References
                                </span>
                                <div className="flex flex-wrap items-center gap-4">
                                  <a
                                    href={pubmedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline underline-offset-2"
                                  >
                                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                    Search PubMed
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                  <a
                                    href={litvarUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline underline-offset-2"
                                  >
                                    LitVar 2
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                  {ucscUrl && (
                                    <a
                                      href={ucscUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline underline-offset-2"
                                    >
                                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                                      UCSC Genome Browser
                                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                                <div>
                                  <h3 className="text-xs font-semibold text-slate-800">
                                    AlphaGenome Scoring Output
                                  </h3>
                                  <dl className="mt-2.5 divide-y divide-slate-200 text-xs">
                                    <div className="flex items-center justify-between gap-4 py-1.5">
                                      <dt className="text-slate-600">Mode</dt>
                                      <dd>
                                        <AlphaGenomeModeBadge mode={row.alphaGenome.mode} />
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1.5">
                                      <dt className="text-slate-600">Max |Score|</dt>
                                      <dd className="font-mono text-slate-900 tabular-nums">
                                        {row.alphaGenome.max_abs_score.toFixed(6)}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1.5">
                                      <dt className="text-slate-600">Score Type</dt>
                                      <dd className="font-mono text-slate-900">
                                        {row.alphaGenome.score_type}
                                      </dd>
                                    </div>
                                    <div className="flex justify-between gap-4 py-1.5">
                                      <dt className="text-slate-600">Population AF (gnomAD r4)</dt>
                                      <dd className="text-right font-mono text-slate-900 tabular-nums">
                                        {row.gnomadAf}
                                      </dd>
                                    </div>
                                    {row.alphaGenome.note && (
                                      <div className="flex justify-between gap-4 py-1.5">
                                        <dt className="shrink-0 text-slate-600">Note</dt>
                                        <dd className="text-right text-amber-900">
                                          {row.alphaGenome.note}
                                        </dd>
                                      </div>
                                    )}
                                  </dl>

                                  {row.alphaGenome.top_effects.length > 0 && (
                                    <div className="mt-3">
                                      <h4 className="text-[11px] font-semibold text-slate-700">
                                        Top Effects ({row.alphaGenome.top_effects.length})
                                      </h4>
                                      <ul className="mt-1.5 divide-y divide-slate-200 font-mono text-[11px] text-slate-700">
                                        {row.alphaGenome.top_effects.map((effItem, i) => (
                                          <li key={i} className="flex justify-between gap-3 py-1">
                                            <span className="truncate">
                                              {[effItem.output_type, effItem.gene_symbol, effItem.track_name]
                                                .filter(Boolean)
                                                .join(' · ') || `Effect ${i + 1}`}
                                            </span>
                                            <span className="shrink-0 tabular-nums text-slate-900">
                                              {typeof effItem.quantile_score === 'number'
                                                ? effItem.quantile_score.toFixed(4)
                                                : typeof effItem.raw_score === 'number'
                                                  ? effItem.raw_score.toFixed(4)
                                                  : '—'}
                                            </span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>

                                {/* Human-in-the-Loop ACMG Criteria Override */}
                                <div className="space-y-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-xs font-semibold text-slate-800">
                                      Human-in-the-Loop ACMG Review
                                    </h3>
                                    {eff.isModified && !isLocked && onChangeOverride && (
                                      <button
                                        type="button"
                                        onClick={() => onChangeOverride(row.id, null)}
                                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                                      >
                                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                        Reset to AI output
                                      </button>
                                    )}
                                  </div>

                                  <div>
                                    <label
                                      htmlFor={`tier-select-${row.id}`}
                                      className="block text-[11px] font-medium text-slate-700"
                                    >
                                      Reviewer Tier Override
                                    </label>
                                    <select
                                      id={`tier-select-${row.id}`}
                                      value={eff.tierNumber}
                                      disabled={isLocked}
                                      onChange={(e) =>
                                        handleTierOverride(row, Number.parseInt(e.target.value, 10))
                                      }
                                      className="mt-1 w-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                                    >
                                      {TIER_OPTIONS.map((opt) => (
                                        <option key={opt.tierNumber} value={opt.tierNumber}>
                                          {opt.tierLabel}
                                          {opt.tierNumber === inferTierNumber(row) ? ' (AI default)' : ''}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="space-y-2">
                                    <p className="text-[11px] font-medium text-slate-700">
                                      Pathogenic Criteria (click to toggle)
                                    </p>
                                    <div className="flex flex-wrap gap-1">
                                      {PATHOGENIC_CODES.map((code) => {
                                        const active = eff.acmgCodes.includes(code);
                                        return (
                                          <button
                                            key={code}
                                            type="button"
                                            disabled={isLocked}
                                            onClick={() => handleToggleAcmgCode(row, code)}
                                            aria-pressed={active}
                                            className={`cursor-pointer border px-2 py-0.5 font-mono text-[11px] transition-colors disabled:cursor-not-allowed ${
                                              active
                                                ? 'border-red-700 bg-red-50 font-semibold text-red-900'
                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                                            }`}
                                          >
                                            {code}
                                          </button>
                                        );
                                      })}
                                    </div>

                                    <p className="pt-1 text-[11px] font-medium text-slate-700">
                                      Benign Criteria (click to toggle)
                                    </p>
                                    <div className="flex flex-wrap gap-1">
                                      {BENIGN_CODES.map((code) => {
                                        const active = eff.acmgCodes.includes(code);
                                        return (
                                          <button
                                            key={code}
                                            type="button"
                                            disabled={isLocked}
                                            onClick={() => handleToggleAcmgCode(row, code)}
                                            aria-pressed={active}
                                            className={`cursor-pointer border px-2 py-0.5 font-mono text-[11px] transition-colors disabled:cursor-not-allowed ${
                                              active
                                                ? 'border-emerald-700 bg-emerald-50 font-semibold text-emerald-900'
                                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                                            }`}
                                          >
                                            {code}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <label
                                      htmlFor={`variant-note-${row.id}`}
                                      className="block text-[11px] font-medium text-slate-700"
                                    >
                                      Per-Variant Reviewer Note
                                    </label>
                                    <textarea
                                      id={`variant-note-${row.id}`}
                                      rows={2}
                                      disabled={isLocked}
                                      value={eff.note}
                                      onChange={(e) => handleVariantNoteChange(row, e.target.value)}
                                      placeholder="Document orthogonal assays, segregation data, or override rationale…"
                                      className="mt-1 w-full border border-slate-300 bg-white p-2 text-xs text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                                    />
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Case-Level Clinical Review & Sign-Off Panel */}
          <div className="border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                {isLocked ? (
                  <Lock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                )}
                <h3 className="text-sm font-semibold text-slate-900">
                  Clinical Review &amp; Case Sign-Off
                </h3>
              </div>
              <span className={`text-xs ${statusMeta.className}`}>
                {statusMeta.label}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-4">
                <label
                  htmlFor="reviewer-name-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Reviewer Name / Credentials
                </label>
                <input
                  id="reviewer-name-input"
                  type="text"
                  disabled={isLocked}
                  value={reviewerName}
                  onChange={(e) => onChangeReviewerName?.(e.target.value.slice(0, 120))}
                  placeholder="e.g. Dr. A. Patel, FACMG"
                  className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="md:col-span-8">
                <label
                  htmlFor="reviewer-notes-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Tumor Board / Case Review Notes
                </label>
                <input
                  id="reviewer-notes-input"
                  type="text"
                  disabled={isLocked}
                  value={reviewerNotes}
                  onChange={(e) => onChangeReviewerNotes?.(e.target.value.slice(0, 4000))}
                  placeholder="Summary of clinical consensus, follow-up testing, or literature confirmation…"
                  className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                {!isSignedIn ? (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    Sign in with Google to Save &amp; Sign Off
                  </button>
                ) : isLocked ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    This case is signed off and locked in Case History.
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isSavingCase}
                      onClick={onSaveReview}
                      className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {isSavingCase ? 'Saving…' : 'Save Review to History'}
                    </button>

                    {!confirmingSignOff ? (
                      <button
                        type="button"
                        disabled={isSavingCase}
                        onClick={() => setConfirmingSignOff(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Sign Off Case
                      </button>
                    ) : (
                      <div className="inline-flex flex-wrap items-center gap-2 border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs">
                        <span className="font-medium text-emerald-900">
                          Lock final review &amp; sign off?
                        </span>
                        <button
                          type="button"
                          disabled={isSavingCase}
                          onClick={() => {
                            setConfirmingSignOff(false);
                            onSignOffCase?.();
                          }}
                          className="cursor-pointer bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                        >
                          Confirm Sign Off
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingSignOff(false)}
                          className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {saveStatusMessage && (
                <p role="status" className="text-xs font-medium text-slate-700">
                  {saveStatusMessage}
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
