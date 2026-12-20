import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  FlaskConical,
  GitFork,
  HeartHandshake,
  Loader2,
  Lock,
  Mic,
  Play,
  Presentation,
  Printer,
  Save,
  ShieldCheck,
  Users,
  Volume2,
} from 'lucide-react';
import {FamilyPedigreeBuilder} from './FamilyPedigreeBuilder';
import {MarkdownReport} from './MarkdownReport';
import {TumorBoardPresenterModal} from './TumorBoardPresenterModal';
import {
  AudioBriefingBar,
  PatientSummaryPanel,
  TherapiesTrialsPanel,
  VirtualTumorBoardPanel,
} from './TumorBoardStudioPanels';
import {TumorBoardVoiceQa} from './TumorBoardVoiceQa';
import {buildClassificationsCsv} from '../utils/externalLinks';
import type {AcmgOverridesMap, ReviewStatus} from '../services/caseStore';
import type {
  AnalyzeResponse,
  ClinicalTrialMatch,
  SpecialistBoardData,
  TherapyReference,
} from '../types';

type StudioTab = 'dossier' | 'board' | 'voice-qa' | 'pedigree' | 'patient' | 'trials';

function base64ToWavUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], {type: mimeType});
  return URL.createObjectURL(blob);
}

interface TumorBoardReportSectionProps {
  analysisResult: AnalyzeResponse | null;
  isLoading: boolean;
  canRun?: boolean;
  onRun?: () => void;
  onGoToInput?: () => void;
  acmgOverrides?: AcmgOverridesMap;
  reviewStatus?: ReviewStatus;
  reviewerName?: string;
  reviewerNotes?: string;
  isSignedIn?: boolean;
  isSavingCase?: boolean;
  saveStatusMessage?: string | null;
  onSignIn?: () => void;
  onSaveCase?: () => void;
}

export function TumorBoardReportSection({
  analysisResult,
  isLoading,
  canRun = false,
  onRun,
  onGoToInput,
  acmgOverrides = {},
  reviewStatus = 'pending_review',
  reviewerName = '',
  reviewerNotes = '',
  isSignedIn = false,
  isSavingCase = false,
  saveStatusMessage = null,
  onSignIn,
  onSaveCase,
}: TumorBoardReportSectionProps) {
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [activeTab, setActiveTab] = useState<StudioTab>('dossier');
  const [isPresenterOpen, setIsPresenterOpen] = useState(false);

  // Specialist Board & Patient Summary state
  const [boardData, setBoardData] = useState<SpecialistBoardData | null>(null);
  const [isBoardLoading, setIsBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  // Spoken Audio Briefing state
  const [showAudioBar, setShowAudioBar] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioScript, setAudioScript] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Targeted Therapies & Live Clinical Trials state
  const [trialsLoaded, setTrialsLoaded] = useState(false);
  const [queriedGenes, setQueriedGenes] = useState<string[]>([]);
  const [therapies, setTherapies] = useState<TherapyReference[]>([]);
  const [trials, setTrials] = useState<ClinicalTrialMatch[]>([]);
  const [isTrialsLoading, setIsTrialsLoading] = useState(false);
  const [trialsError, setTrialsError] = useState<string | null>(null);

  const report = analysisResult?.tumorBoardReport ?? null;
  const caseSignature = report && analysisResult
    ? `${report.caseId}::${analysisResult.analyzedAt}`
    : '';

  const uniqueGenes = useMemo(() => {
    if (!analysisResult) return [];
    return Array.from(
      new Set(
        analysisResult.classifications
          .map((c) => c.gene?.trim().toUpperCase())
          .filter((g): g is string => Boolean(g && g !== 'UNKNOWN')),
      ),
    );
  }, [analysisResult]);

  // Reset cached studio panels & revoke audio Blob URL when case changes
  useEffect(() => {
    setActiveTab('dossier');
    setBoardData(null);
    setBoardError(null);
    setIsBoardLoading(false);
    setShowAudioBar(false);
    setAudioScript(null);
    setAudioError(null);
    setIsAudioLoading(false);
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    setTrialsLoaded(false);
    setQueriedGenes([]);
    setTherapies([]);
    setTrials([]);
    setTrialsError(null);
    setIsTrialsLoading(false);
  }, [caseSignature]);

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  const fetchSpecialistBoard = useCallback(async (): Promise<SpecialistBoardData | null> => {
    if (!analysisResult || !report) return null;
    setIsBoardLoading(true);
    setBoardError(null);
    try {
      const response = await fetch('/api/studio/specialist-board', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          caseId: report.caseId,
          assembly: analysisResult.assembly,
          sourceFile: analysisResult.sourceFile,
          variants: analysisResult.classifications.map((c) => {
            const ov = acmgOverrides[c.id];
            return {
              variant: c.variant,
              gene: c.gene,
              hgvs: c.hgvs,
              tier: ov?.tierLabel || c.tier,
              acmgCodes: ov?.confirmedCodes || c.acmgCodes,
              confidence: c.confidence,
              alphaGenomeMode: c.alphaGenomeMode,
              gnomadAf: c.gnomadAf,
              rationale: c.rationale,
              reviewerNote: ov?.note || '',
            };
          }),
        }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        board?: SpecialistBoardData;
        error?: string;
      };
      if (!response.ok || !payload.ok || !payload.board) {
        throw new Error(payload.error || `Request failed (${response.status})`);
      }
      setBoardData(payload.board);
      return payload.board;
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Unable to generate Virtual Tumor Board.');
      return null;
    } finally {
      setIsBoardLoading(false);
    }
  }, [analysisResult, report, acmgOverrides]);

  const fetchTrials = useCallback(async () => {
    if (!analysisResult) return;
    setIsTrialsLoading(true);
    setTrialsError(null);
    try {
      const response = await fetch('/api/studio/trials', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({genes: uniqueGenes}),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        queriedGenes?: string[];
        therapies?: TherapyReference[];
        trials?: ClinicalTrialMatch[];
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || `Request failed (${response.status})`);
      }
      setQueriedGenes(payload.queriedGenes || uniqueGenes);
      setTherapies(payload.therapies || []);
      setTrials(payload.trials || []);
      setTrialsLoaded(true);
    } catch (err) {
      setTrialsError(err instanceof Error ? err.message : 'Unable to query clinical trials.');
    } finally {
      setIsTrialsLoading(false);
    }
  }, [analysisResult, uniqueGenes]);

  const handleGenerateAudioBriefing = useCallback(async () => {
    if (!analysisResult || !report) return;
    setShowAudioBar(true);
    setIsAudioLoading(true);
    setAudioError(null);
    try {
      let scriptToSpeak = boardData?.audioScript?.trim() || '';
      if (!scriptToSpeak) {
        const fetched = await fetchSpecialistBoard();
        scriptToSpeak =
          fetched?.audioScript?.trim() ||
          `Tumor Board Briefing for case ${report.caseId}. ${report.headline}. ${report.executiveSummary}`;
      }
      setAudioScript(scriptToSpeak);

      const response = await fetch('/api/studio/audio-briefing', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({script: scriptToSpeak}),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        mimeType?: string;
        audioBase64?: string;
        error?: string;
      };
      if (!response.ok || !payload.ok || !payload.audioBase64) {
        throw new Error(payload.error || `Audio synthesis failed (${response.status})`);
      }
      const nextUrl = base64ToWavUrl(payload.audioBase64, payload.mimeType || 'audio/wav');
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      audioUrlRef.current = nextUrl;
      setAudioUrl(nextUrl);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to synthesize audio briefing.');
    } finally {
      setIsAudioLoading(false);
    }
  }, [analysisResult, report, boardData, fetchSpecialistBoard]);

  const handleTabSelect = (tab: StudioTab) => {
    setActiveTab(tab);
    if ((tab === 'board' || tab === 'patient') && !boardData && !isBoardLoading) {
      void fetchSpecialistBoard();
    }
    if (tab === 'trials' && !trialsLoaded && !isTrialsLoading) {
      void fetchTrials();
    }
  };

  const overrideEntries = Object.entries(acmgOverrides);
  const hasReviewMetadata =
    reviewStatus !== 'pending_review' ||
    reviewerName.trim().length > 0 ||
    reviewerNotes.trim().length > 0 ||
    overrideEntries.length > 0;

  const handleCopyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadJson = () => {
    if (!analysisResult || !report) return;
    const exportPayload = {
      ...analysisResult,
      clinicalReview: {
        reviewStatus,
        reviewerName,
        reviewerNotes,
        acmgOverrides,
      },
      specialistBoard: boardData || undefined,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.caseId.toLowerCase()}-vus-analysis.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    if (!analysisResult || !report) return;
    const csv = buildClassificationsCsv(analysisResult.classifications, acmgOverrides, {
      caseId: report.caseId,
      sourceFile: analysisResult.sourceFile,
      reviewStatus,
      reviewerName,
    });
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.caseId.toLowerCase()}-acmg-classifications.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (activeTab !== 'dossier' && activeTab !== 'patient') {
      setActiveTab('dossier');
    }
    setViewMode('rendered');
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <section
      id="tumor-board-report"
      aria-labelledby="tumor-board-heading"
    >
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="tumor-board-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            05. Tumor Board Studio &amp; Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review the Stage C dossier, convene a 3-specialist Virtual Tumor Board, generate a spoken audio briefing, share a patient summary, or match live ClinicalTrials.gov studies.
          </p>
        </div>

        {report && (
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'dossier' && (
              <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 mr-1">
                <button
                  type="button"
                  onClick={() => setViewMode('rendered')}
                  className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'rendered'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  Rendered
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'raw'
                      ? 'bg-white text-slate-900 border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  Markdown
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsPresenterOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
              Presenter Mode
            </button>

            <button
              type="button"
              onClick={() => void handleGenerateAudioBriefing()}
              disabled={isAudioLoading}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-[#2563EB] bg-white px-3 py-1.5 text-xs font-medium text-[#2563EB] transition-colors hover:bg-blue-50 disabled:opacity-50"
            >
              {isAudioLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Audio Briefing
            </button>

            {isSignedIn && reviewStatus !== 'signed_off' && onSaveCase && (
              <button
                type="button"
                onClick={onSaveCase}
                disabled={isSavingCase}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-[#2563EB] bg-blue-50 px-3 py-1.5 text-xs font-medium text-[#2563EB] transition-colors hover:bg-blue-100 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isSavingCase ? 'Saving…' : 'Save Case'}
              </button>
            )}

            {!isSignedIn && onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in to Save
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Report
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              JSON
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Export PDF / Print
            </button>
          </div>
        )}
      </div>

      {saveStatusMessage && (
        <p role="status" className="no-print mb-4 text-xs font-medium text-emerald-800">
          {saveStatusMessage}
        </p>
      )}

      {isLoading ? (
        <div className="border border-slate-200 bg-white px-6 py-8 text-sm text-slate-600">
          Generating Stage C Tumor Board Report…
        </div>
      ) : !report || !analysisResult ? (
        <div className="border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            {canRun ? 'Ready to generate Tumor Board Report' : 'No VCF file loaded yet'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {canRun
              ? 'Start this step to generate the Markdown Tumor Board Dossier with Summary Table, Evidence Matrix, and Limitations.'
              : 'Upload a .vcf file or load sample demo.vcf in Step 1 before generating the report.'}
          </p>
          <div className="mt-5 flex justify-center">
            {canRun && onRun ? (
              <button
                type="button"
                onClick={onRun}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Generate Report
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
        <div className="space-y-5">
          {/* Studio Tab Navigation */}
          <div
            role="tablist"
            aria-label="Tumor Board Studio views"
            className="no-print flex flex-wrap items-center gap-1 border-b border-slate-200 pb-0"
          >
            {(
              [
                {key: 'dossier', label: 'Dossier Memorandum', icon: FileText},
                {key: 'board', label: 'Virtual Tumor Board', icon: Users},
                {key: 'voice-qa', label: 'Voice Q&A', icon: Mic},
                {key: 'pedigree', label: 'Family Pedigree', icon: GitFork},
                {key: 'patient', label: 'Patient Summary', icon: HeartHandshake},
                {key: 'trials', label: 'Therapies & Trials', icon: FlaskConical},
              ] as Array<{key: StudioTab; label: string; icon: typeof FileText}>
            ).map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => handleTabSelect(tab.key)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors -mb-px ${
                    isSelected
                      ? 'border-[#2563EB] text-[#2563EB] bg-white'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {showAudioBar && (
            <AudioBriefingBar
              audioUrl={audioUrl}
              audioScript={audioScript}
              isGenerating={isAudioLoading}
              error={audioError}
              caseId={report.caseId}
              onRegenerate={() => void handleGenerateAudioBriefing()}
              onClose={() => setShowAudioBar(false)}
            />
          )}

          {activeTab === 'dossier' && (
            <article className="print-dossier border border-slate-200 bg-white p-6 md:p-8">
              <header className="mb-6 border-b border-slate-200 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-500 tabular-nums">
                    <span>{report.caseId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{analysisResult.sourceFile}</span>
                    <span aria-hidden="true">·</span>
                    <span>{analysisResult.assembly}</span>
                    {analysisResult.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{analysisResult.model}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{new Date(analysisResult.analyzedAt).toLocaleString()}</span>
                  </div>

                  {reviewStatus === 'signed_off' && (
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-800">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Signed Off
                    </span>
                  )}
                </div>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">
                  {report.headline}
                </h3>
              </header>

              {/* Printable Clinical Review & Overrides Addendum */}
              {hasReviewMetadata && (
                <div className="mb-6 border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      <ShieldCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                      Clinical Review &amp; ACMG Overrides Addendum
                    </span>
                    <span className="font-mono text-[11px] text-slate-600">
                      Status:{' '}
                      {reviewStatus === 'signed_off'
                        ? 'Signed Off'
                        : reviewStatus === 'in_review'
                          ? 'In Review'
                          : 'Pending Review'}
                      {reviewerName ? ` · Reviewer: ${reviewerName}` : ''}
                    </span>
                  </div>

                  {reviewerNotes.trim() && (
                    <p className="text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">Case Notes: </span>
                      {reviewerNotes}
                    </p>
                  )}

                  {overrideEntries.length > 0 && (
                    <ul className="divide-y divide-slate-200 pt-1">
                      {overrideEntries.map(([variantId, ov]) => (
                        <li key={variantId} className="py-1.5 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-900">{variantId}</span>
                            <span className="font-mono text-slate-800">
                              {ov.tierLabel} · [{ov.confirmedCodes.join(', ') || 'None'}]
                            </span>
                          </div>
                          {ov.note.trim() && (
                            <p className="mt-0.5 text-slate-600">Note: {ov.note}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {viewMode === 'rendered' ? (
                <MarkdownReport markdown={report.markdown} />
              ) : (
                <pre className="overflow-x-auto border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {report.markdown}
                </pre>
              )}
            </article>
          )}

          {activeTab === 'board' && (
            <VirtualTumorBoardPanel
              board={boardData}
              isLoading={isBoardLoading}
              error={boardError}
              onGenerate={() => void fetchSpecialistBoard()}
            />
          )}

          {activeTab === 'voice-qa' && (
            <TumorBoardVoiceQa analysisResult={analysisResult} />
          )}

          {activeTab === 'pedigree' && (
            <FamilyPedigreeBuilder classifications={analysisResult.classifications} />
          )}

          {activeTab === 'patient' && (
            <PatientSummaryPanel
              board={boardData}
              caseId={report.caseId}
              isLoading={isBoardLoading}
              error={boardError}
              onGenerate={() => void fetchSpecialistBoard()}
            />
          )}

          {activeTab === 'trials' && (
            <TherapiesTrialsPanel
              queriedGenes={queriedGenes.length > 0 ? queriedGenes : uniqueGenes}
              therapies={therapies}
              trials={trials}
              isLoading={isTrialsLoading}
              error={trialsError}
              onRefresh={() => void fetchTrials()}
            />
          )}

          <TumorBoardPresenterModal
            isOpen={isPresenterOpen}
            onClose={() => setIsPresenterOpen(false)}
            analysisResult={analysisResult}
            boardData={boardData}
            therapies={therapies}
            trials={trials}
            acmgOverrides={acmgOverrides}
            reviewStatus={reviewStatus}
            reviewerName={reviewerName}
            reviewerNotes={reviewerNotes}
          />
        </div>
      )}
    </section>
  );
}
