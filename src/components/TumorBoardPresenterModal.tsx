import {useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight, Lock, Presentation, X} from 'lucide-react';
import {evaluateSomaticTier} from '../utils/somaticClassification';
import type {AcmgOverridesMap, ReviewStatus} from '../services/caseStore';
import type {
  AnalyzeResponse,
  ClinicalTrialMatch,
  SpecialistBoardData,
  TherapyReference,
} from '../types';

interface TumorBoardPresenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  analysisResult: AnalyzeResponse;
  boardData: SpecialistBoardData | null;
  therapies: TherapyReference[];
  trials: ClinicalTrialMatch[];
  acmgOverrides: AcmgOverridesMap;
  reviewStatus: ReviewStatus;
  reviewerName: string;
  reviewerNotes: string;
}

const SLIDE_TITLES = [
  'Case Overview',
  'Germline & Somatic Matrix',
  'Multidisciplinary Consensus',
  'Therapies & Clinical Trials',
  'Sign-Off & Limitations',
];

export function TumorBoardPresenterModal({
  isOpen,
  onClose,
  analysisResult,
  boardData,
  therapies,
  trials,
  acmgOverrides,
  reviewStatus,
  reviewerName,
  reviewerNotes,
}: TumorBoardPresenterModalProps) {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setSlideIdx(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setSlideIdx((prev) => Math.min(SLIDE_TITLES.length - 1, prev + 1));
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const report = analysisResult.tumorBoardReport;
  const overrideList = Object.entries(acmgOverrides);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Molecular Tumor Board Presenter Mode"
      className="no-print fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
    >
      {/* Top Presenter Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <Presentation className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
          <span className="truncate font-mono text-xs font-semibold text-slate-200">
            Vari(AI)ntLens · {report.caseId} · {analysisResult.sourceFile}
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-1" aria-label="Slide jump navigation">
          {SLIDE_TITLES.map((title, idx) => (
            <button
              key={title}
              type="button"
              onClick={() => setSlideIdx(idx)}
              className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                slideIdx === idx
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {idx + 1}. {title}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Exit (Esc)
        </button>
      </header>

      {/* Main Slide Canvas */}
      <main className="flex flex-1 items-center justify-center overflow-y-auto p-6 md:p-10">
        <div className="w-full max-w-5xl border border-slate-200 bg-white p-8 text-slate-900 md:p-12">
          {/* Slide 1: Case Overview */}
          {slideIdx === 0 && (
            <div className="space-y-8">
              <div className="border-b border-slate-200 pb-5">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                  Slide 01 · Molecular Tumor Board Briefing · {report.caseId}
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">
                  {report.headline}
                </h2>
                <p className="mt-2 font-mono text-xs text-slate-500">
                  {analysisResult.sourceFile} · {analysisResult.assembly} ·{' '}
                  {new Date(analysisResult.analyzedAt).toLocaleString()}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-px border border-slate-200 bg-slate-200 md:grid-cols-4">
                <div className="bg-white p-5">
                  <p className="text-xs text-slate-500">Total Variants</p>
                  <p className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
                    {analysisResult.summary.totalVariants}
                  </p>
                </div>
                <div className="bg-white p-5">
                  <p className="text-xs text-slate-500">Pathogenic / LP</p>
                  <p className="mt-1 font-mono text-3xl font-semibold text-red-800 tabular-nums">
                    {analysisResult.summary.pathogenicOrLikely}
                  </p>
                </div>
                <div className="bg-white p-5">
                  <p className="text-xs text-slate-500">VUS (Tier 3)</p>
                  <p className="mt-1 font-mono text-3xl font-semibold text-amber-800 tabular-nums">
                    {analysisResult.summary.vus}
                  </p>
                </div>
                <div className="bg-white p-5">
                  <p className="text-xs text-slate-500">Mean Confidence</p>
                  <p className="mt-1 font-mono text-3xl font-semibold text-[#2563EB] tabular-nums">
                    {(analysisResult.summary.meanConfidence * 100).toFixed(1)}%
                  </p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-700">
                {report.executiveSummary}
              </p>
            </div>
          )}

          {/* Slide 2: Dual-Framework Matrix */}
          {slideIdx === 1 && (
            <div className="space-y-5">
              <div className="border-b border-slate-200 pb-4">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                  Slide 02 · Variant Classification Matrix
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-slate-900">
                  ACMG/AMP Germline &amp; AMP/ASCO/CAP Somatic Tiers
                </h2>
              </div>

              <div className="overflow-x-auto border border-slate-200">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                      <th className="px-4 py-3">Gene &amp; HGVS</th>
                      <th className="px-4 py-3">ACMG Germline</th>
                      <th className="px-4 py-3">AMP/ASCO Somatic</th>
                      <th className="px-4 py-3">ACMG Codes</th>
                      <th className="px-4 py-3 text-right">Conf.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {analysisResult.classifications.map((c) => {
                      const ov = acmgOverrides[c.id];
                      const effTier = ov?.tierLabel || c.tier;
                      const effCodes = ov?.confirmedCodes || c.acmgCodes;
                      const somatic = evaluateSomaticTier(c, effTier);
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{c.gene}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {c.hgvs || c.variant}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">{effTier}</td>
                          <td className={`px-4 py-3 font-mono font-semibold ${somatic.toneClass}`}>
                            {somatic.tierCode}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {effCodes.join(', ') || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                            {(c.confidence * 100).toFixed(0)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Slide 3: Multidisciplinary Consensus */}
          {slideIdx === 2 && (
            <div className="space-y-6">
              <div className="border-b border-slate-200 pb-4">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                  Slide 03 · Multidisciplinary Assessment
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-slate-900">
                  {boardData ? boardData.consensusHeadline : 'Key Findings & Clinical Recommendations'}
                </h2>
              </div>

              {boardData ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {[
                    {title: 'Molecular Geneticist', data: boardData.specialists.molecularGeneticist},
                    {title: 'Medical Oncologist', data: boardData.specialists.medicalOncologist},
                    {title: 'Genetic Counselor', data: boardData.specialists.geneticCounselor},
                  ].map((s) => (
                    <div key={s.title} className="border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-[#2563EB]">
                        {s.title}
                      </h3>
                      <p className="text-xs font-medium text-slate-900 leading-relaxed">
                        {s.data.verdict}
                      </p>
                      <p className="border-t border-slate-200 pt-2 text-[11px] text-slate-700">
                        <span className="font-semibold text-slate-900">Next Step: </span>
                        {s.data.recommendedNextStep}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Key Findings
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-800">
                      {report.keyFindings.map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-[#2563EB]" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Recommendations
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-800">
                      {report.recommendations.map((r, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 bg-emerald-700" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Slide 4: Therapies & Clinical Trials */}
          {slideIdx === 3 && (
            <div className="space-y-6">
              <div className="border-b border-slate-200 pb-4">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                  Slide 04 · Therapeutic Actionability &amp; Trials
                </p>
                <h2 className="mt-1 text-2xl font-semibold text-slate-900">
                  Biomarker-Matched Agents &amp; Recruiting Clinical Studies
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {therapies.length > 0
                  ? therapies.map((t, idx) => (
                      <div key={idx} className="border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {t.gene} · {t.drugClass}
                          </span>
                          <span className="font-mono text-[11px] text-[#2563EB]">
                            {t.evidenceLevel}
                          </span>
                        </div>
                        <p className="font-mono text-xs text-slate-800">{t.agents.join(', ')}</p>
                        <p className="text-xs text-slate-600">{t.indication}</p>
                      </div>
                    ))
                  : analysisResult.classifications.slice(0, 4).map((c) => {
                      const som = evaluateSomaticTier(c, acmgOverrides[c.id]?.tierLabel);
                      return (
                        <div key={c.id} className="border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono text-sm font-semibold text-slate-900">
                              {c.gene} ({c.hgvs || c.variant})
                            </span>
                            <span className={`font-mono text-xs font-semibold ${som.toneClass}`}>
                              {som.tierCode}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-800">{som.therapeuticAxis}</p>
                          <p className="text-[11px] text-slate-600">{som.biomarkerNote}</p>
                        </div>
                      );
                    })}
              </div>

              {trials.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Active Recruiting ClinicalTrials.gov Matches ({trials.length})
                  </h3>
                  <ul className="divide-y divide-slate-200 border border-slate-200 text-xs">
                    {trials.slice(0, 4).map((tr) => (
                      <li key={tr.nctId} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                        <span className="font-medium text-slate-900 truncate">{tr.title}</span>
                        <span className="font-mono text-[#2563EB] shrink-0">
                          {tr.nctId} · {tr.gene}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Slide 5: Clinical Review & Limitations */}
          {slideIdx === 4 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                    Slide 05 · Governance &amp; Limitations
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-slate-900">
                    Clinical Review Sign-Off &amp; Analytical Boundaries
                  </h2>
                </div>
                {reviewStatus === 'signed_off' && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-800">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Signed Off{reviewerName ? ` · ${reviewerName}` : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="border border-slate-200 bg-slate-50 p-5 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Reviewer Notes &amp; Overrides ({overrideList.length})
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-800">
                    {reviewerNotes.trim() || 'No custom case-level reviewer notes entered yet.'}
                  </p>
                  {overrideList.length > 0 && (
                    <ul className="divide-y divide-slate-200 pt-2 font-mono text-[11px] text-slate-700">
                      {overrideList.map(([id, ov]) => (
                        <li key={id} className="py-1">
                          {id}: {ov.tierLabel} [{ov.confirmedCodes.join(', ')}]
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50 p-5 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Methodological Limitations
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {report.limitations}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Slide Footer Controls */}
      <footer className="flex items-center justify-between border-t border-slate-800 px-6 py-3">
        <span className="font-mono text-xs text-slate-400 tabular-nums">
          Slide {slideIdx + 1} / {SLIDE_TITLES.length} · Use ← / → arrow keys
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((p) => Math.max(0, p - 1))}
            className="inline-flex cursor-pointer items-center gap-1 border border-slate-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Previous
          </button>
          <button
            type="button"
            disabled={slideIdx === SLIDE_TITLES.length - 1}
            onClick={() => setSlideIdx((p) => Math.min(SLIDE_TITLES.length - 1, p + 1))}
            className="inline-flex cursor-pointer items-center gap-1 bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
}
