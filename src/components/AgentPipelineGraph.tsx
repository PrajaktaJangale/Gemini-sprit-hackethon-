import {Cpu, Database, Dna, FileCode2, FileText, Sparkles} from 'lucide-react';
import type {AgentTraceStep} from '../types';

export type PipelineNodeFilter =
  | 'all'
  | 'vcf_parser'
  | 'fetch_evidence'
  | 'score_with_alphagenome'
  | 'gemini_stage_a'
  | 'gemini_stage_b'
  | 'gemini_stage_c';

interface AgentPipelineGraphProps {
  steps: AgentTraceStep[];
  isLoading: boolean;
  selectedNode: PipelineNodeFilter;
  onSelectNode: (node: PipelineNodeFilter) => void;
}

interface NodeStats {
  count: number;
  totalSec: number;
  modeLabel: string;
  done: boolean;
}

function summarizeNode(steps: AgentTraceStep[], matcher: (s: AgentTraceStep) => boolean): NodeStats {
  const matched = steps.filter(matcher);
  const totalSec = matched.reduce(
    (sum, s) => sum + (typeof s.elapsedSeconds === 'number' ? s.elapsedSeconds : s.durationMs / 1000),
    0,
  );
  const modes = Array.from(new Set(matched.map((m) => m.mode || m.status).filter(Boolean)));
  return {
    count: matched.length,
    totalSec,
    modeLabel: modes.join(' / ') || 'Ready',
    done: matched.length > 0,
  };
}

export function AgentPipelineGraph({
  steps,
  isLoading,
  selectedNode,
  onSelectNode,
}: AgentPipelineGraphProps) {
  const vcfStats = summarizeNode(steps, (s) => s.agent.includes('vcf_parser'));
  const evStats = summarizeNode(steps, (s) => s.agent.includes('fetch_evidence'));
  const agStats = summarizeNode(steps, (s) => s.agent.includes('score_with_alphagenome'));
  const stageAStats = summarizeNode(steps, (s) => s.agent.includes('gemini_stage_a'));
  const stageBStats = summarizeNode(steps, (s) => s.agent.includes('gemini_stage_b'));
  const stageCStats = summarizeNode(
    steps,
    (s) => s.agent.includes('gemini_stage_c') || s.stage.toLowerCase().includes('stage c'),
  );

  const toggle = (key: PipelineNodeFilter) => {
    onSelectNode(selectedNode === key ? 'all' : key);
  };

  const renderNodeCard = (params: {
    id: PipelineNodeFilter;
    title: string;
    subtitle: string;
    stats: NodeStats;
    icon: typeof Dna;
    highlightActive?: boolean;
  }) => {
    const Icon = params.icon;
    const isSelected = selectedNode === params.id;
    const isDone = params.stats.done;
    const activeRing = isSelected
      ? 'border-[#2563EB] bg-blue-50/70'
      : isDone
        ? 'border-slate-300 bg-white hover:border-[#2563EB]'
        : isLoading && params.highlightActive
          ? 'border-[#2563EB] bg-blue-50/40'
          : 'border-slate-200 bg-slate-50/60';

    return (
      <button
        type="button"
        onClick={() => toggle(params.id)}
        aria-pressed={isSelected}
        className={`group flex w-full cursor-pointer flex-col justify-between border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${activeRing}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center border ${
                isDone || isSelected
                  ? 'border-blue-200 bg-blue-50 text-[#2563EB]'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900">
                {params.title}
              </div>
              <div className="truncate text-[10px] text-slate-500">
                {params.subtitle}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2 font-mono text-[10px] tabular-nums">
          <span
            className={
              params.stats.modeLabel.includes('fallback')
                ? 'font-medium text-amber-800'
                : isDone
                  ? 'font-medium text-[#2563EB]'
                  : 'text-slate-400'
            }
          >
            {isLoading && !isDone
              ? 'Running…'
              : isDone
                ? `${params.stats.count} call${params.stats.count === 1 ? '' : 's'} · ${params.stats.modeLabel}`
                : 'Idle'}
          </span>
          <span className="text-slate-500">
            {isDone ? `${params.stats.totalSec.toFixed(2)}s` : '—'}
          </span>
        </div>
      </button>
    );
  };

  const connectorColor = isLoading
    ? '#2563EB'
    : steps.length > 0
      ? '#2563EB'
      : '#CBD5E1';

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            Multi-Agent Orchestration Graph
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Click any agent node to filter its live execution events in the trace log below.
          </p>
        </div>

        {selectedNode !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectNode('all')}
            className="cursor-pointer border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            Show all agents ({steps.length})
          </button>
        )}
      </div>

      {/* Desktop horizontal flow diagram */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-11 lg:items-center">
        {/* Col 1: VCF Intake */}
        <div className="lg:col-span-2">
          {renderNodeCard({
            id: 'vcf_parser',
            title: 'VCF Intake',
            subtitle: 'GRCh38 Parser',
            stats: vcfStats,
            icon: FileCode2,
            highlightActive: true,
          })}
        </div>

        {/* Arrow 1 -> 2 */}
        <div className="hidden lg:flex lg:col-span-1 justify-center" aria-hidden="true">
          <svg width="48" height="72" viewBox="0 0 48 72" fill="none">
            <path
              d="M0 36 H22 V16 H44"
              stroke={connectorColor}
              strokeWidth="1.5"
              strokeDasharray={isLoading ? '4 4' : undefined}
            />
            <path
              d="M0 36 H22 V56 H44"
              stroke={connectorColor}
              strokeWidth="1.5"
              strokeDasharray={isLoading ? '4 4' : undefined}
            />
            <polygon points="48,16 42,12.5 42,19.5" fill={connectorColor} />
            <polygon points="48,56 42,52.5 42,59.5" fill={connectorColor} />
          </svg>
        </div>

        {/* Col 2: Parallel Tool Agents (ClinVar+gnomAD & AlphaGenome) */}
        <div className="space-y-2.5 lg:col-span-3">
          {renderNodeCard({
            id: 'fetch_evidence',
            title: 'ClinVar + gnomAD r4',
            subtitle: 'Live E-utilities & GraphQL',
            stats: evStats,
            icon: Database,
            highlightActive: true,
          })}
          {renderNodeCard({
            id: 'score_with_alphagenome',
            title: 'AlphaGenome Agent',
            subtitle: 'Regulatory / Splice Scoring',
            stats: agStats,
            icon: Dna,
            highlightActive: true,
          })}
        </div>

        {/* Arrow 2 -> 3 */}
        <div className="hidden lg:flex lg:col-span-1 justify-center" aria-hidden="true">
          <svg width="48" height="72" viewBox="0 0 48 72" fill="none">
            <path
              d="M0 16 H24 V36 H44"
              stroke={connectorColor}
              strokeWidth="1.5"
              strokeDasharray={isLoading ? '4 4' : undefined}
            />
            <path
              d="M0 56 H24 V36 H44"
              stroke={connectorColor}
              strokeWidth="1.5"
              strokeDasharray={isLoading ? '4 4' : undefined}
            />
            <polygon points="48,36 42,32.5 42,39.5" fill={connectorColor} />
          </svg>
        </div>

        {/* Col 3: Gemini Stage A + B + C */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
          {renderNodeCard({
            id: 'gemini_stage_a',
            title: 'Stage A · Tool Orchestrator',
            subtitle: 'Gemini Function Calling',
            stats: stageAStats,
            icon: Cpu,
            highlightActive: true,
          })}
          {renderNodeCard({
            id: 'gemini_stage_b',
            title: 'Stage B · ACMG Synthesizer',
            subtitle: 'Structured Tier 1–5 JSON',
            stats: stageBStats,
            icon: Sparkles,
            highlightActive: true,
          })}
          {renderNodeCard({
            id: 'gemini_stage_c',
            title: 'Stage C · Dossier Writer',
            subtitle: 'Tumor Board Memorandum',
            stats: stageCStats,
            icon: FileText,
          })}
        </div>
      </div>
    </div>
  );
}
