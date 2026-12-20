import {useMemo, useState} from 'react';
import {ChevronDown, ChevronRight, Play} from 'lucide-react';
import {AlphaGenomeModeBadge} from './AlphaGenomeModeBadge';
import {AgentPipelineGraph, type PipelineNodeFilter} from './AgentPipelineGraph';
import type {AgentTraceStep, AlphaGenomeMode} from '../types';

interface AgentTraceSectionProps {
  steps: AgentTraceStep[];
  isLoading: boolean;
  model?: string;
  canRun?: boolean;
  onRun?: () => void;
  onGoToInput?: () => void;
}

function isAlphaGenomeMode(mode: string | undefined): mode is AlphaGenomeMode {
  return mode === 'live' || mode === 'cache' || mode === 'fallback_no_key';
}

export function AgentTraceSection({
  steps,
  isLoading,
  model,
  canRun = false,
  onRun,
  onGoToInput,
}: AgentTraceSectionProps) {
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [selectedNode, setSelectedNode] = useState<PipelineNodeFilter>('all');

  const totalSeconds = steps.reduce(
    (acc, s) => acc + (typeof s.elapsedSeconds === 'number' ? s.elapsedSeconds : s.durationMs / 1000),
    0,
  );

  const visibleSteps = useMemo(() => {
    if (selectedNode === 'all') return steps;
    return steps.filter((s) => {
      if (selectedNode === 'gemini_stage_c') {
        return s.agent.includes('gemini_stage_c') || s.stage.toLowerCase().includes('stage c');
      }
      return s.agent.includes(selectedNode);
    });
  }, [steps, selectedNode]);

  return (
    <section
      id="agent-trace"
      aria-labelledby="agent-trace-heading"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2
            id="agent-trace-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            02. Agent Trace
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Logs every automated database lookup, variant scoring call, and reasoning step in order.
          </p>
        </div>
        {steps.length > 0 && (
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            <span>{steps.length} events</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{totalSeconds.toFixed(2)}s cumulative</span>
            {model && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="text-slate-700">{model}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Live Interactive Multi-Agent Pipeline Flow Graph */}
      {(steps.length > 0 || isLoading) && (
        <AgentPipelineGraph
          steps={steps}
          isLoading={isLoading}
          selectedNode={selectedNode}
          onSelectNode={setSelectedNode}
        />
      )}

      {isLoading ? (
        <div className="border border-slate-200 bg-white px-6 py-8 text-sm text-slate-600">
          Running Stage A tool calls (ClinVar, gnomAD r4, AlphaGenome) and Stage B Gemini ACMG classification via{' '}
          <span className="font-mono">POST /api/analyze</span>…
        </div>
      ) : steps.length === 0 ? (
        <div className="border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            {canRun ? 'Ready to run Agent Trace' : 'No VCF file loaded yet'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {canRun
              ? 'Start this step to inspect live tool calling and multi-agent execution events for your loaded VCF.'
              : 'Upload a .vcf file or load sample demo.vcf in Step 1 before starting Agent Trace.'}
          </p>
          <div className="mt-5 flex justify-center">
            {canRun && onRun ? (
              <button
                type="button"
                onClick={onRun}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Agent Trace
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
        <ol className="border border-slate-200 bg-white divide-y divide-slate-200">
          {visibleSteps.length === 0 ? (
            <li className="px-5 py-6 text-center text-xs text-slate-500">
              No trace events recorded for this agent node. Click &ldquo;Show all agents&rdquo; above to view the complete trace.
            </li>
          ) : (
            visibleSteps.map((item) => {
              const isOpen = expandedStep === item.step;
              const elapsedSec =
                typeof item.elapsedSeconds === 'number'
                  ? item.elapsedSeconds
                  : item.durationMs / 1000;
              const showDirectModeBadge =
                item.agent === 'score_with_alphagenome' && isAlphaGenomeMode(item.mode);

              return (
                <li key={item.step} className="transition-colors hover:bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setExpandedStep(isOpen ? null : item.step)}
                    aria-expanded={isOpen}
                    className="flex w-full cursor-pointer items-start gap-4 px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-700"
                  >
                    <span className="w-7 shrink-0 pt-0.5 font-mono text-xs font-medium text-slate-500 tabular-nums">
                      {String(item.step).padStart(2, '0')}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {item.stage}
                          </h3>
                          {showDirectModeBadge && (
                            <AlphaGenomeModeBadge mode={item.mode as AlphaGenomeMode} />
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                          {!showDirectModeBadge && (
                            <>
                              <span>{item.mode || item.status}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{elapsedSec.toFixed(3)}s</span>
                        </div>
                      </div>

                      <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                        {item.summary}
                      </p>

                      {!showDirectModeBadge && item.variantModes && item.variantModes.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                          {item.variantModes.map((vm) => (
                            <div
                              key={vm.variant}
                              className="inline-flex items-center gap-2 text-xs"
                            >
                              <span className="font-mono text-slate-700 tabular-nums">
                                {vm.variant}
                              </span>
                              <AlphaGenomeModeBadge mode={vm.mode} />
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-500">
                        <span>agent: {item.agent}</span>
                        {item.variantKey && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>variant: {item.variantKey}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span className="shrink-0 pt-0.5 text-slate-400" aria-hidden="true">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-100 bg-slate-50/80 px-5 py-3 pl-16 font-mono text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                      {item.details}
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ol>
      )}
    </section>
  );
}
