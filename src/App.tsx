import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent, DragEvent} from 'react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  FileUp,
  Loader2,
  PanelLeft,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {DEMO_VCF_CONTENT, DEMO_VCF_FILENAME, parseVcfPreview} from './data/demoVcf';
import {AgentTraceSection} from './components/AgentTraceSection';
import {AlphaGenomeCacheUploader} from './components/AlphaGenomeCacheUploader';
import {CaseHistoryView} from './components/CaseHistoryView';
import {ClassificationsTableSection} from './components/ClassificationsTableSection';
import {DashboardView} from './components/DashboardView';
import {EvidencePreviewSection} from './components/EvidencePreviewSection';
import {Sidebar, type AppView} from './components/Sidebar';
import {TumorBoardReportSection} from './components/TumorBoardReportSection';
import {VariAIntLensLogo} from './components/VariAIntLensLogo';
import {
  WORKFLOW_STEPS,
  WorkflowProgressBar,
  type WorkflowStepId,
} from './components/WorkflowProgressBar';
import {auth, signInWithGoogle, signOutUser} from './firebase';
import {
  deleteSavedCase,
  listSavedCases,
  saveNewCase,
  updateSavedCaseReview,
  type AcmgOverridesMap,
  type AcmgVariantOverride,
  type ReviewStatus,
  type SavedCaseRecord,
} from './services/caseStore';
import type {AnalyzeResponse} from './types';

function makeVariantKey(chrom: string, pos: number, ref: string, alt: string): string {
  const cleanChrom = chrom.trim().toLowerCase().startsWith('chr')
    ? `chr${chrom.trim().slice(3).toUpperCase()}`
    : `chr${chrom.trim().toUpperCase()}`;
  return `${cleanChrom}-${pos}-${ref.trim().toUpperCase()}-${alt.trim().toUpperCase()}`;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filename, setFilename] = useState<string>('');
  const [vcfContent, setVcfContent] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<'parsed' | 'raw'>('parsed');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [completedResultSteps, setCompletedResultSteps] = useState<Set<WorkflowStepId>>(
    () => new Set(),
  );
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [activeStepId, setActiveStepId] = useState<WorkflowStepId>('input');
  const [runningStepId, setRunningStepId] = useState<WorkflowStepId | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [cacheUpdatedSinceRun, setCacheUpdatedSinceRun] = useState<boolean>(false);

  // Firebase Auth & Case History state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [savedCases, setSavedCases] = useState<SavedCaseRecord[]>([]);
  const [isLoadingCases, setIsLoadingCases] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Active case clinical review state
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [acmgOverrides, setAcmgOverrides] = useState<AcmgOverridesMap>({});
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('pending_review');
  const [reviewerName, setReviewerName] = useState<string>('');
  const [reviewerNotes, setReviewerNotes] = useState<string>('');
  const [isSavingCase, setIsSavingCase] = useState<boolean>(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    if (!auth.currentUser) {
      setSavedCases([]);
      return;
    }
    setIsLoadingCases(true);
    setHistoryError(null);
    try {
      const records = await listSavedCases();
      setSavedCases(records);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Unable to load saved cases from Firestore.',
      );
    } finally {
      setIsLoadingCases(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setReviewerName((prev) => prev || nextUser.displayName || nextUser.email || '');
        void loadCases();
      } else {
        setSavedCases([]);
        setActiveCaseId(null);
      }
    });
    return () => unsubscribe();
  }, [loadCases]);

  const handleSignIn = useCallback(async () => {
    setHistoryError(null);
    setSaveStatusMessage(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in was cancelled or failed.';
      setHistoryError(message);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      setActiveCaseId(null);
      setSaveStatusMessage(null);
    } catch {
      // ignore sign-out error
    }
  }, []);

  const preview = useMemo(() => {
    if (!vcfContent.trim()) return null;
    return parseVcfPreview(vcfContent);
  }, [vcfContent]);

  const hasVcf = vcfContent.trim().length > 0;
  const hasLoadedCase = hasVcf || result !== null;

  const suggestedVariantKeys = useMemo(() => {
    if (preview && preview.variants.length > 0) {
      return preview.variants.map((v) => makeVariantKey(v.chrom, v.pos, v.ref, v.alt));
    }
    if (result && result.evidence.length > 0) {
      return result.evidence.map(
        (ev) => ev.variantKey || makeVariantKey(ev.chrom, ev.pos, ev.ref, ev.alt),
      );
    }
    return [];
  }, [preview, result]);

  const completedStepIds = useMemo(() => {
    const done = new Set<WorkflowStepId>(completedResultSteps);
    if (hasLoadedCase) {
      done.add('input');
    }
    return done;
  }, [hasLoadedCase, completedResultSteps]);

  const activeStepIndex = useMemo(
    () => WORKFLOW_STEPS.findIndex((step) => step.id === activeStepId),
    [activeStepId],
  );
  const prevStep = activeStepIndex > 0 ? WORKFLOW_STEPS[activeStepIndex - 1] : null;
  const nextStep =
    activeStepIndex >= 0 && activeStepIndex < WORKFLOW_STEPS.length - 1
      ? WORKFLOW_STEPS[activeStepIndex + 1]
      : null;

  const closeMobileSidebar = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen(false);
    }
  }, []);

  const handleSelectDashboard = useCallback(() => {
    setActiveView('dashboard');
    closeMobileSidebar();
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, [closeMobileSidebar]);

  const handleSelectHistory = useCallback(() => {
    setActiveView('history');
    closeMobileSidebar();
    window.scrollTo({top: 0, behavior: 'smooth'});
    if (auth.currentUser) {
      void loadCases();
    }
  }, [closeMobileSidebar, loadCases]);

  const handleSelectStep = useCallback(
    (stepId: WorkflowStepId) => {
      setActiveView('analysis');
      setActiveStepId(stepId);
      closeMobileSidebar();
      window.scrollTo({top: 0, behavior: 'smooth'});
    },
    [closeMobileSidebar],
  );

  const resetReviewState = useCallback(() => {
    setActiveCaseId(null);
    setAcmgOverrides({});
    setReviewStatus('pending_review');
    setReviewerNotes('');
    setSaveStatusMessage(null);
  }, []);

  const applyVcfFile = (name: string, content: string) => {
    setFilename(name);
    setVcfContent(content);
    setResult(null);
    setCompletedResultSteps(new Set());
    setRunningStepId(null);
    setErrorMessage(null);
    setCacheUpdatedSinceRun(false);
    resetReviewState();
    setPreviewMode('parsed');
  };

  const handleLoadSample = () => {
    applyVcfFile(DEMO_VCF_FILENAME, DEMO_VCF_CONTENT);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      applyVcfFile(file.name, text);
    } catch {
      setErrorMessage('Could not read the selected VCF file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      applyVcfFile(file.name, text);
    } catch {
      setErrorMessage('Could not read the dropped file.');
    }
  };

  const handleClear = () => {
    setFilename('');
    setVcfContent('');
    setResult(null);
    setCompletedResultSteps(new Set());
    setRunningStepId(null);
    setErrorMessage(null);
    setCacheUpdatedSinceRun(false);
    resetReviewState();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRunStep = async (stepId: WorkflowStepId, forceFresh = false) => {
    if (!vcfContent.trim() && (!result || forceFresh)) {
      setErrorMessage('Upload a .vcf file or click "Load sample demo.vcf" before running this step.');
      setActiveStepId('input');
      return;
    }

    if (isAnalyzing) return;

    setIsAnalyzing(true);
    setRunningStepId(stepId);
    setErrorMessage(null);

    try {
      if (!result || forceFresh) {
        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            filename: filename || 'uploaded.vcf',
            content: vcfContent,
          }),
        });

        if (!response.ok) {
          let serverErr = `Request failed with status ${response.status}`;
          try {
            const errPayload = (await response.json()) as {error?: string};
            if (errPayload?.error) serverErr = errPayload.error;
          } catch {
            // keep status message
          }
          throw new Error(serverErr);
        }

        const data: AnalyzeResponse = await response.json();
        setResult(data);
        setCacheUpdatedSinceRun(false);
        if (forceFresh) {
          resetReviewState();
        }
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }

      setCompletedResultSteps((prev) => {
        const next = new Set(prev);
        next.add(stepId);
        return next;
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected network error during analysis.';
      setErrorMessage(`Unable to analyze VCF (${message}).`);
    } finally {
      setIsAnalyzing(false);
      setRunningStepId(null);
    }
  };

  const handleAnalyze = async () => {
    if (!vcfContent.trim()) {
      setErrorMessage('Upload a .vcf file or click "Load sample demo.vcf" before running analysis.');
      return;
    }

    setActiveView('analysis');
    setActiveStepId('agent-trace');
    window.scrollTo({top: 0, behavior: 'smooth'});
    await handleRunStep('agent-trace', cacheUpdatedSinceRun);
  };

  const handleChangeAcmgOverride = useCallback(
    (variantId: string, override: AcmgVariantOverride | null) => {
      setAcmgOverrides((prev) => {
        const next = {...prev};
        if (!override) {
          delete next[variantId];
        } else {
          next[variantId] = override;
        }
        return next;
      });
      setSaveStatusMessage(null);
    },
    [],
  );

  const handlePersistReview = useCallback(
    async (targetStatus: 'in_review' | 'signed_off') => {
      if (!result) return;
      if (!user) {
        await handleSignIn();
        return;
      }

      setIsSavingCase(true);
      setSaveStatusMessage(null);
      try {
        const effectiveReviewer = reviewerName.trim() || user.displayName || user.email || '';
        if (!activeCaseId) {
          const newId = await saveNewCase(result, {
            reviewerName: effectiveReviewer,
            reviewerNotes,
            acmgOverrides,
            reviewStatus: 'in_review',
          });
          if (targetStatus === 'signed_off') {
            await updateSavedCaseReview(newId, {
              reviewStatus: 'signed_off',
              reviewerName: effectiveReviewer,
              reviewerNotes,
              acmgOverrides,
            });
          }
          setActiveCaseId(newId);
        } else {
          await updateSavedCaseReview(activeCaseId, {
            reviewStatus: targetStatus,
            reviewerName: effectiveReviewer,
            reviewerNotes,
            acmgOverrides,
          });
        }

        setReviewStatus(targetStatus);
        setSaveStatusMessage(
          targetStatus === 'signed_off'
            ? 'Case signed off and locked in Case History.'
            : 'Saved review to Case History.',
        );
        await loadCases();
      } catch (err) {
        setSaveStatusMessage(
          err instanceof Error ? err.message : 'Unable to save case to Firestore.',
        );
      } finally {
        setIsSavingCase(false);
      }
    },
    [
      result,
      user,
      reviewerName,
      reviewerNotes,
      acmgOverrides,
      activeCaseId,
      handleSignIn,
      loadCases,
    ],
  );

  const handleOpenSavedCase = useCallback(
    (record: SavedCaseRecord) => {
      setResult(record.analysisPayload);
      setFilename(record.sourceFile);
      setVcfContent('');
      setActiveCaseId(record.id);
      setAcmgOverrides(record.acmgOverrides || {});
      setReviewStatus(record.reviewStatus || 'pending_review');
      setReviewerName(record.reviewerName || user?.displayName || '');
      setReviewerNotes(record.reviewerNotes || '');
      setSaveStatusMessage(null);
      setErrorMessage(null);
      setCacheUpdatedSinceRun(false);
      setCompletedResultSteps(
        new Set<WorkflowStepId>([
          'input',
          'agent-trace',
          'evidence-preview',
          'classifications',
          'tumor-board-report',
        ]),
      );
      setActiveView('analysis');
      setActiveStepId('classifications');
      window.scrollTo({top: 0, behavior: 'smooth'});
    },
    [user],
  );

  const handleDeleteSavedCase = useCallback(
    async (caseId: string) => {
      await deleteSavedCase(caseId);
      setSavedCases((prev) => prev.filter((item) => item.id !== caseId));
      if (activeCaseId === caseId) {
        setActiveCaseId(null);
        setReviewStatus('pending_review');
        setSaveStatusMessage(null);
      }
    },
    [activeCaseId],
  );

  const handleDownloadJson = () => {
    if (!result) return;
    const exportPayload = {
      ...result,
      clinicalReview: {
        reviewStatus,
        reviewerName,
        reviewerNotes,
        acmgOverrides,
      },
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${result.tumorBoardReport.caseId.toLowerCase()}-vus-analysis.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const hasFallbackVariants = useMemo(
    () => Boolean(result?.classifications.some((c) => c.alphaGenomeMode === 'fallback_no_key')),
    [result],
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        isOpen={isSidebarOpen}
        activeView={activeView}
        savedCasesCount={savedCases.length}
        userDisplayName={user?.displayName ?? null}
        userEmail={user?.email ?? null}
        isSignedIn={Boolean(user)}
        onSelectDashboard={handleSelectDashboard}
        onSelectAnalysis={() => handleSelectStep(activeStepId)}
        onSelectHistory={handleSelectHistory}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div
        className={`print-main-shell flex min-h-screen flex-col transition-[padding] duration-200 ease-out ${
          isSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
        }`}
      >
        {/* Top Header Bar */}
        <header className="no-print border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsSidebarOpen((open) => !open)}
                aria-label={isSidebarOpen ? 'Hide sidebar' : 'Open sidebar'}
                aria-expanded={isSidebarOpen}
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleSelectDashboard}
                className="inline-flex cursor-pointer items-center gap-2.5 text-lg font-semibold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <VariAIntLensLogo className="h-7 w-7 sm:h-9 sm:w-9 shrink-0 object-contain" />
                <span>
                  Vari<span className="text-[#2563EB]">(AI)</span>ntLens
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadJson}
              disabled={!result}
              className="whitespace-nowrap shrink-0 cursor-pointer border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              Download JSON
            </button>
          </div>
        </header>

        {/* Interactive 5-Step Workflow Progress Bar (shown in Analysis view) */}
        {activeView === 'analysis' && (
          <WorkflowProgressBar
            activeStepId={activeStepId}
            completedStepIds={completedStepIds}
            runningStepId={runningStepId}
            onSelectStep={handleSelectStep}
          />
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 md:py-10 space-y-8">
          {/* Dashboard View */}
          {activeView === 'dashboard' && (
            <DashboardView
              result={result}
              savedCasesCount={savedCases.length}
              onStartAnalysis={() => handleSelectStep('input')}
              onViewReport={() => handleSelectStep('tumor-board-report')}
              onOpenHistory={handleSelectHistory}
            />
          )}

          {/* Case History View */}
          {activeView === 'history' && (
            <CaseHistoryView
              isSignedIn={Boolean(user)}
              authReady={authReady}
              userEmail={user?.email ?? null}
              cases={savedCases}
              activeCaseId={activeCaseId}
              isLoading={isLoadingCases}
              errorMessage={historyError}
              onSignIn={() => void handleSignIn()}
              onRefresh={() => void loadCases()}
              onOpenCase={handleOpenSavedCase}
              onDeleteCase={handleDeleteSavedCase}
              onStartNewAnalysis={() => handleSelectStep('input')}
            />
          )}

          {/* Analysis Workflow Views */}
          {activeView === 'analysis' && (
            <>
              {/* Step 1: Input */}
              {activeStepId === 'input' && (
                <section id="input" aria-labelledby="input-heading" className="space-y-6">
                  <div>
                    <h1
                      id="input-heading"
                      className="text-xl font-semibold tracking-tight text-slate-900"
                    >
                      01. VCF Input
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Upload a GRCh37/GRCh38 <span className="font-mono">.vcf</span> file or load the sample{' '}
                      <span className="font-mono">demo.vcf</span> locus to start the multi-agent pipeline.
                    </p>
                  </div>

                  {/* Input Controls & VCF Preview Split */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
                    {/* Left: Upload + Actions */}
                    <div className="flex flex-col justify-between border border-slate-200 bg-white p-6 lg:col-span-5">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">VCF Input</h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Accepts plain-text <span className="font-mono">.vcf</span> files up to 5 MB.
                        </p>

                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                          }}
                          onDragLeave={() => setIsDragging(false)}
                          onDrop={handleDrop}
                          className={`mt-4 border border-dashed p-5 text-center transition-colors ${
                            isDragging
                              ? 'border-blue-700 bg-blue-50/40'
                              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
                          }`}
                        >
                          <FileUp className="mx-auto h-5 w-5 text-slate-500" aria-hidden="true" />
                          <label
                            htmlFor="vcf-file-input"
                            className="mt-2 block cursor-pointer text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline underline-offset-2"
                          >
                            Choose a .vcf file
                          </label>
                          <p className="mt-1 text-xs text-slate-500">
                            or drag and drop a variant call file here
                          </p>
                          <input
                            ref={fileInputRef}
                            id="vcf-file-input"
                            type="file"
                            accept=".vcf,.txt,text/plain"
                            onChange={handleFileChange}
                            className="sr-only"
                          />
                        </div>

                        {filename && (
                          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-700">
                            <span className="truncate font-mono font-medium">{filename}</span>
                            <button
                              type="button"
                              onClick={handleClear}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Clear
                            </button>
                          </div>
                        )}

                        {errorMessage && (
                          <p
                            role="alert"
                            className="mt-3 text-xs font-medium text-red-700"
                          >
                            {errorMessage}
                          </p>
                        )}
                      </div>

                      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-5">
                        <button
                          type="button"
                          onClick={handleLoadSample}
                          disabled={isAnalyzing}
                          className="whitespace-nowrap shrink-0 cursor-pointer border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                        >
                          Load sample demo.vcf
                        </button>
                        <button
                          type="button"
                          onClick={handleAnalyze}
                          disabled={isAnalyzing}
                          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap shrink-0 bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                        >
                          {isAnalyzing ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              Analyzing…
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              Analyze
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Right: Live VCF Preview */}
                    <div className="flex flex-col border border-slate-200 bg-white lg:col-span-7">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
                        <div className="text-xs text-slate-600">
                          <span className="font-semibold text-slate-900">Input Preview</span>
                          {preview && (
                            <span className="font-mono text-slate-500 tabular-nums">
                              {' · '}
                              {preview.assembly}
                              {' · '}
                              {preview.variants.length}{' '}
                              {preview.variants.length === 1 ? 'variant' : 'variants'}
                              {' · '}
                              {preview.headerLines} header lines
                            </span>
                          )}
                        </div>

                        {preview && (
                          <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5">
                            <button
                              type="button"
                              onClick={() => setPreviewMode('parsed')}
                              className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                                previewMode === 'parsed'
                                  ? 'bg-white text-slate-900 border border-slate-200'
                                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
                              }`}
                            >
                              Parsed loci
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewMode('raw')}
                              className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                                previewMode === 'raw'
                                  ? 'bg-white text-slate-900 border border-slate-200'
                                  : 'text-slate-600 hover:text-slate-900 border border-transparent'
                              }`}
                            >
                              Raw VCF
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 overflow-auto p-5">
                        {!preview ? (
                          <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
                            <p className="text-sm font-medium text-slate-800">
                              {result ? `Loaded saved case (${filename})` : 'No VCF loaded'}
                            </p>
                            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                              {result
                                ? 'Switch to Steps 2–5 to inspect the saved analysis, or upload a new .vcf file to start a fresh run.'
                                : 'Select Load sample demo.vcf to inspect GRCh38 chr17:7675088 C>T, or upload your own file.'}
                            </p>
                          </div>
                        ) : previewMode === 'parsed' ? (
                          preview.variants.length === 0 ? (
                            <p className="text-xs text-amber-800">
                              No variant rows detected in the uploaded file. Analysis will fall back to the default demo record on the server.
                            </p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="min-w-full border-collapse text-left text-xs">
                                <thead>
                                  <tr className="border-b border-slate-200 text-slate-500">
                                    <th scope="col" className="pb-2 pr-4 font-medium">Chrom</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">Pos</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">Ref &gt; Alt</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">Filter</th>
                                    <th scope="col" className="pb-2 font-medium">Info</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-slate-800">
                                  {preview.variants.map((v, idx) => (
                                    <tr key={`${v.chrom}-${v.pos}-${v.ref}-${v.alt}-${idx}`}>
                                      <td className="py-2 pr-4 whitespace-nowrap">{v.chrom}</td>
                                      <td className="py-2 pr-4 whitespace-nowrap">{v.pos}</td>
                                      <td className="py-2 pr-4 whitespace-nowrap font-medium text-slate-900">
                                        {v.ref}&gt;{v.alt}
                                      </td>
                                      <td className="py-2 pr-4 whitespace-nowrap text-slate-600">{v.filter}</td>
                                      <td className="py-2 text-slate-600 break-all">{v.info}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )
                        ) : (
                          <pre className="max-h-56 overflow-auto font-mono text-xs leading-relaxed text-slate-700 whitespace-pre">
                            {vcfContent}
                          </pre>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* In-App AlphaGenome Cache Uploader */}
                  <AlphaGenomeCacheUploader
                    suggestedVariantKeys={suggestedVariantKeys}
                    onCacheUpdated={() => setCacheUpdatedSinceRun(true)}
                  />
                </section>
              )}

              {/* Error Banner for Steps 2-5 */}
              {errorMessage && activeStepId !== 'input' && (
                <div
                  role="alert"
                  className="border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
                >
                  {errorMessage}
                </div>
              )}

              {/* Step 2: Agent Trace */}
              {activeStepId === 'agent-trace' && (
                <div className="space-y-6">
                  <AgentTraceSection
                    steps={completedResultSteps.has('agent-trace') ? (result?.agentTrace ?? []) : []}
                    isLoading={runningStepId === 'agent-trace'}
                    model={completedResultSteps.has('agent-trace') ? result?.model : undefined}
                    canRun={hasLoadedCase}
                    onRun={() => void handleRunStep('agent-trace')}
                    onGoToInput={() => handleSelectStep('input')}
                  />

                  {completedResultSteps.has('agent-trace') && (
                    <div className="space-y-3">
                      {cacheUpdatedSinceRun && hasVcf && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950">
                          <span>
                            AlphaGenome cache was updated. Re-run analysis to score variants using the new cache files.
                          </span>
                          <button
                            type="button"
                            disabled={isAnalyzing}
                            onClick={() => void handleRunStep('agent-trace', true)}
                            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Re-run with Updated Cache
                          </button>
                        </div>
                      )}
                      <AlphaGenomeCacheUploader
                        suggestedVariantKeys={suggestedVariantKeys}
                        defaultExpanded={hasFallbackVariants}
                        onCacheUpdated={() => setCacheUpdatedSinceRun(true)}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Step 3: Evidence Preview (Live ClinVar + gnomAD r4 + Charts + Links) */}
              {activeStepId === 'evidence-preview' && (
                <EvidencePreviewSection
                  evidence={completedResultSteps.has('evidence-preview') ? (result?.evidence ?? []) : []}
                  classifications={
                    completedResultSteps.has('evidence-preview') ? (result?.classifications ?? []) : []
                  }
                  assembly={result?.assembly || 'GRCh38'}
                  isLoading={runningStepId === 'evidence-preview'}
                  canRun={hasLoadedCase}
                  onRun={() => void handleRunStep('evidence-preview')}
                  onGoToInput={() => handleSelectStep('input')}
                />
              )}

              {/* Step 4: Classifications Table (ACMG + Human-in-the-Loop Review + CSV) */}
              {activeStepId === 'classifications' && (
                <div className="space-y-8">
                  {completedResultSteps.has('classifications') && result && (
                    <section
                      aria-label="Analysis summary"
                      className="grid grid-cols-1 border border-slate-200 bg-white divide-y divide-slate-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
                    >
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
                    </section>
                  )}

                  <ClassificationsTableSection
                    classifications={
                      completedResultSteps.has('classifications') ? (result?.classifications ?? []) : []
                    }
                    caseId={result?.tumorBoardReport.caseId}
                    sourceFile={result?.sourceFile}
                    isLoading={runningStepId === 'classifications'}
                    canRun={hasLoadedCase}
                    onRun={() => void handleRunStep('classifications')}
                    onGoToInput={() => handleSelectStep('input')}
                    acmgOverrides={acmgOverrides}
                    onChangeOverride={handleChangeAcmgOverride}
                    reviewStatus={reviewStatus}
                    reviewerName={reviewerName}
                    reviewerNotes={reviewerNotes}
                    onChangeReviewerName={setReviewerName}
                    onChangeReviewerNotes={setReviewerNotes}
                    isSignedIn={Boolean(user)}
                    isSavingCase={isSavingCase}
                    saveStatusMessage={saveStatusMessage}
                    onSignIn={() => void handleSignIn()}
                    onSaveReview={() => void handlePersistReview('in_review')}
                    onSignOffCase={() => void handlePersistReview('signed_off')}
                  />
                </div>
              )}

              {/* Step 5: Tumor Board Report (Stage C Markdown + PDF/CSV/JSON + Save) */}
              {activeStepId === 'tumor-board-report' && (
                <TumorBoardReportSection
                  analysisResult={completedResultSteps.has('tumor-board-report') ? result : null}
                  isLoading={runningStepId === 'tumor-board-report'}
                  canRun={hasLoadedCase}
                  onRun={() => void handleRunStep('tumor-board-report')}
                  onGoToInput={() => handleSelectStep('input')}
                  acmgOverrides={acmgOverrides}
                  reviewStatus={reviewStatus}
                  reviewerName={reviewerName}
                  reviewerNotes={reviewerNotes}
                  isSignedIn={Boolean(user)}
                  isSavingCase={isSavingCase}
                  saveStatusMessage={saveStatusMessage}
                  onSignIn={() => void handleSignIn()}
                  onSaveCase={() => void handlePersistReview('in_review')}
                />
              )}

              {/* Step-by-Step Footer Navigation */}
              <div className="no-print flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
                <div>
                  {prevStep && (
                    <button
                      type="button"
                      onClick={() => handleSelectStep(prevStep.id)}
                      className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Previous: {prevStep.label}
                    </button>
                  )}
                </div>

                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  Step {activeStepIndex + 1} of {WORKFLOW_STEPS.length}
                </span>

                <div>
                  {nextStep ? (
                    <button
                      type="button"
                      onClick={() => handleSelectStep(nextStep.id)}
                      className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    >
                      Next: {nextStep.label}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectStep('input')}
                      className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"
                    >
                      Back to Input
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </main>

        <footer className="no-print mt-auto border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:px-6">
            <span>Vari(AI)ntLens · Multi-Agent ACMG &amp; Tumor Board Studio</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
