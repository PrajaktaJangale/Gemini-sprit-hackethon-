import {useState} from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  HeartHandshake,
  Loader2,
  Microscope,
  Pill,
  RefreshCw,
  Stethoscope,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ClinicalTrialMatch,
  SpecialistBoardData,
  SpecialistPerspective,
  TherapyReference,
} from '../types';

function isSafeClinicalTrialsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'clinicaltrials.gov' &&
      /^\/study\/NCT\d{6,10}$/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

interface AudioBriefingBarProps {
  audioUrl: string | null;
  audioScript: string | null;
  isGenerating: boolean;
  error: string | null;
  caseId: string;
  onRegenerate: () => void;
  onClose: () => void;
}

export function AudioBriefingBar({
  audioUrl,
  audioScript,
  isGenerating,
  error,
  caseId,
  onRegenerate,
  onClose,
}: AudioBriefingBarProps) {
  const [showTranscript, setShowTranscript] = useState(false);

  return (
    <div className="no-print mb-5 border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-900">
            Spoken Tumor Board Audio Briefing
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            · {caseId}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {audioScript && (
            <button
              type="button"
              onClick={() => setShowTranscript((prev) => !prev)}
              className="cursor-pointer whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              {showTranscript ? 'Hide Script' : 'View Script'}
            </button>
          )}
          {audioUrl && (
            <a
              href={audioUrl}
              download={`${caseId.toLowerCase()}-tumor-board-briefing.wav`}
              className="inline-flex items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              Download WAV
            </a>
          )}
          <button
            type="button"
            onClick={onRegenerate}
            disabled={isGenerating}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isGenerating ? 'Synthesizing…' : 'Regenerate'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio briefing player"
            className="inline-flex cursor-pointer items-center justify-center p-1 text-slate-500 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {isGenerating && (
        <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" aria-hidden="true" />
          Synthesizing clinical voice briefing (WAV)…
        </div>
      )}

      {error && !isGenerating && (
        <p role="alert" className="mt-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {audioUrl && !isGenerating && (
        <div className="mt-3">
          <audio controls src={audioUrl} className="h-9 w-full">
            Your browser does not support embedded audio playback.
          </audio>
        </div>
      )}

      {showTranscript && audioScript && (
        <p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-700">
          {audioScript}
        </p>
      )}
    </div>
  );
}

interface VirtualTumorBoardPanelProps {
  board: SpecialistBoardData | null;
  isLoading: boolean;
  error: string | null;
  onGenerate: () => void;
}

function SpecialistCard({
  roleTitle,
  roleSubtitle,
  icon,
  perspective,
}: {
  roleTitle: string;
  roleSubtitle: string;
  icon: React.ReactNode;
  perspective: SpecialistPerspective;
}) {
  return (
    <div className="flex flex-col justify-between border border-slate-200 bg-white p-5">
      <div>
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">{roleTitle}</h4>
            <p className="text-[11px] text-slate-500">{roleSubtitle}</p>
          </div>
          <span className="text-[#2563EB] shrink-0">{icon}</span>
        </div>

        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Clinical Assessment
          </p>
          <p className="mt-1 text-xs font-medium leading-relaxed text-slate-900">
            {perspective.verdict}
          </p>
        </div>

        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Key Evidence &amp; Reasoning
          </p>
          <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-slate-700">
            {perspective.keyPoints.map((pt, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 bg-[#2563EB]" aria-hidden="true" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-5 border-t border-slate-200 pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Recommended Next Step
        </p>
        <p className="mt-1 text-xs font-medium text-slate-900">
          {perspective.recommendedNextStep}
        </p>
      </div>
    </div>
  );
}

export function VirtualTumorBoardPanel({
  board,
  isLoading,
  error,
  onGenerate,
}: VirtualTumorBoardPanelProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-slate-200 bg-white px-6 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
        Convening Molecular Geneticist, Medical Oncologist, and Genetic Counselor…
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-slate-200 bg-white p-6">
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry Panel Synthesis
        </button>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="border border-slate-200 bg-white px-6 py-10 text-center">
        <Users className="mx-auto h-6 w-6 text-[#2563EB]" aria-hidden="true" />
        <h3 className="mt-2 text-sm font-semibold text-slate-900">
          Multi-Specialist Virtual Tumor Board
        </h3>
        <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
          Synthesize independent assessments from a Molecular Geneticist, Medical Oncologist, and Genetic Counselor grounded strictly in this case&apos;s live ACMG/AMP evidence.
        </p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-5 inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          Convene Virtual Tumor Board
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Consensus Summary */}
      <div className="border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#2563EB]">
              Multidisciplinary Consensus
            </p>
            <h3 className="mt-1 text-base font-semibold text-slate-900">
              {board.consensusHeadline}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              <span className="font-semibold text-slate-900">Agreed Action Plan: </span>
              {board.consensusAction}
            </p>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            className="no-print inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Regenerate
          </button>
        </div>
      </div>

      {/* Three Specialist Columns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SpecialistCard
          roleTitle="Molecular Geneticist"
          roleSubtitle="ACMG/AMP Criteria & Functional Assays"
          icon={<Microscope className="h-4 w-4" aria-hidden="true" />}
          perspective={board.specialists.molecularGeneticist}
        />
        <SpecialistCard
          roleTitle="Medical Oncologist"
          roleSubtitle="Therapeutic Actionability & Biomarkers"
          icon={<Stethoscope className="h-4 w-4" aria-hidden="true" />}
          perspective={board.specialists.medicalOncologist}
        />
        <SpecialistCard
          roleTitle="Genetic Counselor"
          roleSubtitle="Hereditary Risk & Family Communication"
          icon={<HeartHandshake className="h-4 w-4" aria-hidden="true" />}
          perspective={board.specialists.geneticCounselor}
        />
      </div>
    </div>
  );
}

interface PatientSummaryPanelProps {
  board: SpecialistBoardData | null;
  caseId: string;
  isLoading: boolean;
  error: string | null;
  onGenerate: () => void;
}

export function PatientSummaryPanel({
  board,
  caseId,
  isLoading,
  error,
  onGenerate,
}: PatientSummaryPanelProps) {
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-slate-200 bg-white px-6 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
        Drafting plain-language patient summary…
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-slate-200 bg-white p-6">
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry Patient Summary
        </button>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="border border-slate-200 bg-white px-6 py-10 text-center">
        <HeartHandshake className="mx-auto h-6 w-6 text-[#2563EB]" aria-hidden="true" />
        <h3 className="mt-2 text-sm font-semibold text-slate-900">
          Patient-Friendly Plain-Language Summary
        </h3>
        <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
          Translate technical ACMG variant classifications into an accessible, compassionate overview with practical questions for the patient&apos;s care team.
        </p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-5 inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
        >
          Generate Patient Summary
        </button>
      </div>
    );
  }

  const ps = board.patientSummary;

  const handleCopy = async () => {
    const plain = [
      `Patient Genomic Summary (${caseId})`,
      '',
      ps.headline,
      '',
      'What Was Found:',
      ps.plainExplanation,
      '',
      'What This Means for Your Care:',
      ps.whatThisMeansForYou,
      '',
      'Questions to Ask Your Doctor:',
      ...ps.questionsForYourDoctor.map((q, i) => `${i + 1}. ${q}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(plain);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="print-dossier border border-slate-200 bg-white p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#2563EB]">
            Patient-Friendly Guide · {caseId}
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            {ps.headline}
          </h3>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="no-print inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Copied Handout
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy Summary
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            What the Genetic Test Found
          </h4>
          <p className="text-sm leading-relaxed text-slate-800">
            {ps.plainExplanation}
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            What This Means for Your Care
          </h4>
          <p className="text-sm leading-relaxed text-slate-800">
            {ps.whatThisMeansForYou}
          </p>
        </div>
      </div>

      <div className="border-t border-slate-200 pt-5">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Checklist: Questions to Ask Your Doctor or Genetic Counselor
        </h4>
        <ul className="mt-3 space-y-2.5">
          {ps.questionsForYourDoctor.map((question, idx) => {
            const isChecked = Boolean(checkedQuestions[idx]);
            return (
              <li key={idx} className="flex items-start gap-2.5">
                <input
                  id={`patient-q-${idx}`}
                  type="checkbox"
                  checked={isChecked}
                  onChange={() =>
                    setCheckedQuestions((prev) => ({...prev, [idx]: !prev[idx]}))
                  }
                  className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[#2563EB]"
                />
                <label
                  htmlFor={`patient-q-${idx}`}
                  className={`cursor-pointer text-sm leading-relaxed ${
                    isChecked ? 'line-through text-slate-400' : 'text-slate-800'
                  }`}
                >
                  {question}
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

interface TherapiesTrialsPanelProps {
  queriedGenes: string[];
  therapies: TherapyReference[];
  trials: ClinicalTrialMatch[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function TherapiesTrialsPanel({
  queriedGenes,
  therapies,
  trials,
  isLoading,
  error,
  onRefresh,
}: TherapiesTrialsPanelProps) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 border border-slate-200 bg-white px-6 py-12 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" aria-hidden="true" />
        Querying FDA biomarker references and live ClinicalTrials.gov v2 recruiting studies…
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-slate-200 bg-white p-6">
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry Trials Lookup
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900">Biomarker Scope:</span>
          <span className="font-mono text-slate-700">
            {queriedGenes.length > 0 ? queriedGenes.join(', ') : 'No HGNC gene symbols detected'}
          </span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span className="font-mono text-slate-600 tabular-nums">
            {therapies.length} therapy classes · {trials.length} recruiting trials
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Live Trials
        </button>
      </div>

      {/* Section A: FDA & Biomarker Targeted Therapy Reference */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Pill className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Targeted Therapy &amp; Biomarker Reference
          </h3>
        </div>

        {therapies.length === 0 ? (
          <div className="border border-slate-200 bg-white px-5 py-6 text-xs text-slate-600">
            No curated FDA biomarker drug classes matched the current gene list ({queriedGenes.join(', ') || 'none'}). See live recruiting studies below.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {therapies.map((t, idx) => (
              <div key={`${t.gene}-${idx}`} className="border border-slate-200 bg-white p-5 space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {t.gene}
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      {t.drugClass}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-[#2563EB]">
                    {t.evidenceLevel}
                  </span>
                </div>

                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Agents: </span>
                  <span className="font-mono text-slate-800">{t.agents.join(', ')}</span>
                </div>

                <div className="text-xs text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">Indication: </span>
                  {t.indication}
                </div>

                <div className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">Mechanism: </span>
                  {t.mechanism}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section B: Live ClinicalTrials.gov v2 Recruiting Studies */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Live Recruiting Studies (ClinicalTrials.gov v2)
          </h3>
        </div>

        {trials.length === 0 ? (
          <div className="border border-slate-200 bg-white px-5 py-6 text-xs text-slate-600">
            No actively recruiting biomarker studies were returned from ClinicalTrials.gov for the detected genes.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="min-w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">NCT ID &amp; Gene</th>
                  <th scope="col" className="px-4 py-3">Study Title &amp; Conditions</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap">Phase</th>
                  <th scope="col" className="px-4 py-3">Interventions</th>
                  <th scope="col" className="px-4 py-3 whitespace-nowrap text-right">Registry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {trials.map((trial) => {
                  const safeLink = isSafeClinicalTrialsUrl(trial.url);
                  return (
                    <tr key={trial.nctId} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {trial.nctId}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#2563EB]">
                          {trial.gene} · {trial.status}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top max-w-md">
                        <p className="font-medium text-slate-900 leading-snug">
                          {trial.title}
                        </p>
                        {trial.conditions.length > 0 && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            {trial.conditions.join(' · ')}
                          </p>
                        )}
                        {trial.sponsor && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Sponsor: {trial.sponsor}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {trial.phases.length > 0 ? trial.phases.join(', ') : 'N/A'}
                      </td>
                      <td className="px-4 py-3 align-top text-slate-700 max-w-xs">
                        {trial.interventions.length > 0
                          ? trial.interventions.join(', ')
                          : '—'}
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        {safeLink ? (
                          <a
                            href={trial.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
                          >
                            View
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
