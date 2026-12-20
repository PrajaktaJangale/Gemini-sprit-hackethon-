export type WorkflowStepId =
  | 'input'
  | 'agent-trace'
  | 'evidence-preview'
  | 'classifications'
  | 'tumor-board-report';

export interface WorkflowStepConfig {
  step: number;
  id: WorkflowStepId;
  label: string;
}

export const WORKFLOW_STEPS: readonly WorkflowStepConfig[] = [
  {step: 1, id: 'input', label: 'Input'},
  {step: 2, id: 'agent-trace', label: 'Agent Trace'},
  {step: 3, id: 'evidence-preview', label: 'Evidence'},
  {step: 4, id: 'classifications', label: 'Classifications'},
  {step: 5, id: 'tumor-board-report', label: 'Report'},
] as const;

type StepStatus = 'Completed' | 'In Progress' | 'Pending';

interface WorkflowProgressBarProps {
  activeStepId: WorkflowStepId;
  completedStepIds: ReadonlySet<WorkflowStepId>;
  runningStepId: WorkflowStepId | null;
  onSelectStep: (stepId: WorkflowStepId) => void;
}

export function WorkflowProgressBar({
  activeStepId,
  completedStepIds,
  runningStepId,
  onSelectStep,
}: WorkflowProgressBarProps) {
  const runningIndex = runningStepId
    ? WORKFLOW_STEPS.findIndex((s) => s.id === runningStepId)
    : -1;

  let highestCompletedIndex = -1;
  WORKFLOW_STEPS.forEach((s, idx) => {
    if (completedStepIds.has(s.id)) {
      highestCompletedIndex = idx;
    }
  });

  const furthestIndex = Math.max(runningIndex, highestCompletedIndex, 0);
  const fillRatio = furthestIndex / (WORKFLOW_STEPS.length - 1);

  return (
    <nav
      aria-label="Analysis workflow progress"
      className="no-print border-b border-slate-200 bg-white/95 backdrop-blur-xs md:sticky md:top-0 z-30"
    >
      <div className="mx-auto max-w-7xl px-3 py-3.5 sm:px-6">
        <ol className="relative grid grid-cols-5 items-start gap-1 sm:gap-2">
          {/* Background Connector Rail */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[20px] sm:top-[22px] left-[10%] right-[10%] h-[2px] bg-slate-200"
          >
            <div
              className="h-full w-full origin-left bg-[#2563EB] transition-transform duration-300 ease-out"
              style={{transform: `scaleX(${fillRatio})`}}
            />
          </div>

          {WORKFLOW_STEPS.map((item) => {
            const isActive = item.id === activeStepId;
            const isRunning = item.id === runningStepId;
            const isCompleted = completedStepIds.has(item.id);
            const isFilled = isActive || isRunning || isCompleted;

            const status: StepStatus = isRunning
              ? 'In Progress'
              : isCompleted
                ? 'Completed'
                : item.id === 'input' && isActive
                  ? 'In Progress'
                  : 'Pending';

            const statusClass =
              status === 'Completed'
                ? 'text-emerald-700'
                : status === 'In Progress'
                  ? 'text-[#2563EB]'
                  : 'text-slate-400';

            return (
              <li key={item.id} className="relative z-10 flex justify-center">
                <button
                  type="button"
                  onClick={() => onSelectStep(item.id)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`Step ${item.step}: ${item.label} — ${status}`}
                  className="group flex min-h-[44px] w-full max-w-[160px] cursor-pointer flex-col items-center px-1 py-0.5 text-center transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  {/* Blue Number Circle */}
                  <span className="relative flex items-center justify-center">
                    {isRunning && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-[#2563EB] border-t-transparent animate-spin"
                      />
                    )}
                    <span
                      className={`flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border-2 border-[#2563EB] font-mono text-sm sm:text-base font-bold tabular-nums transition-transform duration-150 group-hover:scale-105 ${
                        isFilled
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-blue-50 text-[#2563EB] group-hover:bg-[#2563EB] group-hover:text-white'
                      } ${isActive || isRunning ? 'ring-4 ring-blue-100' : ''}`}
                    >
                      {item.step}
                    </span>
                  </span>

                  {/* Process Name */}
                  <span
                    className={`mt-2 text-[11px] sm:text-xs font-semibold leading-tight tracking-tight transition-colors ${
                      isActive || isRunning
                        ? 'text-slate-950'
                        : 'text-slate-700 group-hover:text-slate-950'
                    }`}
                  >
                    {item.label}
                  </span>

                  {/* Dynamic Step Status */}
                  <span
                    className={`mt-0.5 text-[10px] sm:text-[11px] font-medium leading-tight whitespace-nowrap transition-colors ${statusClass}`}
                  >
                    {status}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
