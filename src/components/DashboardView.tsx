import {ArrowRight, FileText, History} from 'lucide-react';
import type {AnalyzeResponse} from '../types';

interface DashboardViewProps {
  result: AnalyzeResponse | null;
  savedCasesCount?: number;
  onStartAnalysis: () => void;
  onViewReport: () => void;
  onOpenHistory?: () => void;
}

export function DashboardView({
  result,
  savedCasesCount = 0,
  onStartAnalysis,
  onViewReport,
  onOpenHistory,
}: DashboardViewProps) {
  return (
    <section aria-labelledby="dashboard-heading" className="space-y-8">
      {/* Main Overview Block */}
      <div className="border border-slate-200 bg-white p-6 sm:p-8">
        <div className="max-w-3xl">
          <h1
            id="dashboard-heading"
            className="text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl"
          >
            Vari<span className="text-[#2563EB]">(AI)</span>ntLens
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            Multi-Agent ACMG &amp; Tumor Board Studio
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
            Reclassifies genomic Variants of Uncertain Significance (VUS) using live clinical,
            population, and regulatory evidence in one auditable ACMG workflow.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartAnalysis}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              {result ? 'Open Analysis Workflow' : 'Start Variant Analysis'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            {result && (
              <button
                type="button"
                onClick={onViewReport}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
              >
                <FileText className="h-4 w-4 text-slate-600" aria-hidden="true" />
                View Latest Report
              </button>
            )}

            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
              >
                <History className="h-4 w-4 text-slate-600" aria-hidden="true" />
                Case History
                {savedCasesCount > 0 && (
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    ({savedCasesCount})
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Core Capabilities Grid */}
      <div className="grid grid-cols-1 border border-slate-200 bg-white divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Unified Evidence Synthesis
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Automatically queries NCBI ClinVar assertions, gnomAD r4 allele frequencies, and
            AlphaGenome regulatory scores for every uploaded locus.
          </p>
        </div>

        <div className="p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Transparent ACMG Rigor
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Produces reproducible Tier 1–5 classifications with explicit ACMG/AMP codes, strict
            computational bounds, and a step-by-step agent trace.
          </p>
        </div>

        <div className="p-6">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Tumor Board Ready
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Eliminates hours of manual curation by generating concise, review-ready Markdown
            dossiers and structured JSON exports.
          </p>
        </div>
      </div>

      {/* Latest Run Snapshot (when an analysis has been completed) */}
      {result && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-slate-500">Latest Analysis Summary</h2>
          <div className="grid grid-cols-2 border border-slate-200 bg-white divide-x divide-y divide-slate-200 md:grid-cols-4 md:divide-y-0">
            <div className="p-5">
              <p className="text-xs text-slate-500">Variants evaluated</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {result.summary.totalVariants}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Pathogenic / Likely Pathogenic</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-red-800 tabular-nums">
                {result.summary.pathogenicOrLikely}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Mean confidence</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {(result.summary.meanConfidence * 100).toFixed(1)}
                <span className="ml-1 text-xs font-normal text-slate-500">%</span>
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500">Pipeline &amp; source</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {result.summary.pipelineMode}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {result.assembly} · {result.sourceFile}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
