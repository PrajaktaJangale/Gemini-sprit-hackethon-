import {useMemo, useState} from 'react';
import {GitFork, Plus, RotateCcw} from 'lucide-react';
import type {VariantClassification} from '../types';

type PedigreeSex = 'M' | 'F';
type MemberStatus = 'untested' | 'affected' | 'carrier' | 'negative';
type InheritanceMode = 'AD' | 'AR';

interface PedigreeMember {
  id: string;
  label: string;
  relation: 'father' | 'mother' | 'proband' | 'sibling' | 'child';
  sex: PedigreeSex;
  status: MemberStatus;
}

const INITIAL_MEMBERS: PedigreeMember[] = [
  {id: 'father', label: 'Father', relation: 'father', sex: 'M', status: 'untested'},
  {id: 'mother', label: 'Mother', relation: 'mother', sex: 'F', status: 'affected'},
  {id: 'proband', label: 'Proband (Patient)', relation: 'proband', sex: 'F', status: 'carrier'},
  {id: 'sib-1', label: 'Sister', relation: 'sibling', sex: 'F', status: 'untested'},
  {id: 'sib-2', label: 'Brother', relation: 'sibling', sex: 'M', status: 'untested'},
  {id: 'child-1', label: 'Daughter', relation: 'child', sex: 'F', status: 'untested'},
];

const STATUS_CYCLE: MemberStatus[] = ['untested', 'affected', 'carrier', 'negative'];

function statusLabel(s: MemberStatus): string {
  if (s === 'affected') return 'Clinically Affected';
  if (s === 'carrier') return 'Confirmed Carrier (+)';
  if (s === 'negative') return 'Tested Negative (−)';
  return 'Untested';
}

function estimateRisk(
  member: PedigreeMember,
  mode: InheritanceMode,
  fatherStatus: MemberStatus,
  motherStatus: MemberStatus,
): {prob: string; recommendation: string} {
  if (member.relation === 'proband') {
    return {
      prob: '100% (Index)',
      recommendation: 'Index case — confirm germline status on orthogonal sample if tumor-only VCF.',
    };
  }
  if (member.status === 'carrier') {
    return {
      prob: '100% Confirmed',
      recommendation: 'Confirmed variant carrier; enroll in gene-specific NCCN high-risk surveillance.',
    };
  }
  if (member.status === 'negative') {
    return {
      prob: '0% (True Negative)',
      recommendation: 'Variant absent; return to general population screening unless other family risks exist.',
    };
  }

  if (mode === 'AD') {
    if (member.relation === 'father' || member.relation === 'mother') {
      const otherParentPositive =
        member.relation === 'father'
          ? motherStatus === 'carrier' || motherStatus === 'affected'
          : fatherStatus === 'carrier' || fatherStatus === 'affected';
      if (otherParentPositive) {
        return {
          prob: 'Low (Other parent likely source)',
          recommendation: 'Test affected/carrier parent first; test this parent only if other parent tests negative.',
        };
      }
      return {
        prob: '50% Prior (unless de novo)',
        recommendation: 'Offer single-site targeted cascade testing to establish parental origin.',
      };
    }
    return {
      prob: '50% First-Degree Risk',
      recommendation: 'High-priority single-site cascade genetic testing recommended (autosomal dominant).',
    };
  }

  // Autosomal Recessive
  if (member.relation === 'father' || member.relation === 'mother') {
    return {
      prob: 'Obligate Carrier (~100%)',
      recommendation: 'Parents of biallelic proband are obligate carriers; counsel on reproductive recurrence (25%).',
    };
  }
  if (member.relation === 'sibling') {
    return {
      prob: '25% Affected · 50% Carrier',
      recommendation: 'Recommend targeted sibling testing for both familial alleles.',
    };
  }
  return {
    prob: 'Obligate Carrier (if biallelic)',
    recommendation: 'Offer reproductive partner carrier screening prior to family planning.',
  };
}

interface FamilyPedigreeBuilderProps {
  classifications: VariantClassification[];
}

export function FamilyPedigreeBuilder({classifications}: FamilyPedigreeBuilderProps) {
  const candidateGenes = useMemo(() => {
    const genes = Array.from(
      new Set(
        classifications
          .map((c) => c.gene?.trim().toUpperCase())
          .filter((g): g is string => Boolean(g && g !== 'UNKNOWN')),
      ),
    );
    return genes.length > 0 ? genes : ['BRCA1'];
  }, [classifications]);

  const [selectedGene, setSelectedGene] = useState<string>(candidateGenes[0]);
  const [inheritanceMode, setInheritanceMode] = useState<InheritanceMode>('AD');
  const [members, setMembers] = useState<PedigreeMember[]>(INITIAL_MEMBERS);

  const activeGene = candidateGenes.includes(selectedGene) ? selectedGene : candidateGenes[0];

  const handleCycleStatus = (id: string) => {
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const nextIdx = (STATUS_CYCLE.indexOf(m.status) + 1) % STATUS_CYCLE.length;
        return {...m, status: STATUS_CYCLE[nextIdx]};
      }),
    );
  };

  const handleAddRelative = (relation: 'sibling' | 'child') => {
    setMembers((prev) => {
      const existing = prev.filter((m) => m.relation === relation);
      if (existing.length >= 4) return prev;
      const idx = existing.length + 1;
      const sex: PedigreeSex = idx % 2 === 0 ? 'M' : 'F';
      const label =
        relation === 'sibling'
          ? sex === 'F'
            ? `Sister ${idx}`
            : `Brother ${idx}`
          : sex === 'F'
            ? `Daughter ${idx}`
            : `Son ${idx}`;
      return [
        ...prev,
        {
          id: `${relation}-${Date.now()}`,
          label,
          relation,
          sex,
          status: 'untested',
        },
      ];
    });
  };

  const father = members.find((m) => m.relation === 'father')!;
  const mother = members.find((m) => m.relation === 'mother')!;
  const gen2 = members.filter((m) => m.relation === 'proband' || m.relation === 'sibling');
  const gen3 = members.filter((m) => m.relation === 'child');

  // Layout coordinates for clean 3-generation clinical pedigree SVG
  const gen2Spacing = Math.min(155, 520 / Math.max(1, gen2.length));
  const gen2StartX = 360 - ((gen2.length - 1) * gen2Spacing) / 2;
  const gen2Coords = gen2.map((m, idx) => ({
    member: m,
    x: gen2StartX + idx * gen2Spacing,
    y: 158,
  }));
  const probandCoord = gen2Coords.find((c) => c.member.relation === 'proband') || gen2Coords[0];

  const gen3Spacing = Math.min(145, 420 / Math.max(1, gen3.length));
  const gen3StartX = probandCoord.x - ((gen3.length - 1) * gen3Spacing) / 2;
  const gen3Coords = gen3.map((m, idx) => ({
    member: m,
    x: Math.max(70, Math.min(650, gen3StartX + idx * gen3Spacing)),
    y: 266,
  }));

  const renderPedigreeSymbol = (m: PedigreeMember, x: number, y: number) => {
    const r = 18;
    const isMale = m.sex === 'M';
    const isAffected = m.status === 'affected';
    const isCarrier = m.status === 'carrier';
    const isNeg = m.status === 'negative';

    return (
      <g
        key={m.id}
        onClick={() => handleCycleStatus(m.id)}
        className="cursor-pointer"
        role="button"
        tabIndex={0}
        aria-label={`${m.label}: ${statusLabel(m.status)}. Click to cycle status.`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCycleStatus(m.id);
          }
        }}
      >
        {isMale ? (
          <>
            <rect
              x={x - r}
              y={y - r}
              width={r * 2}
              height={r * 2}
              fill={isAffected ? '#0F172A' : '#FFFFFF'}
              stroke={isCarrier ? '#2563EB' : isNeg ? '#059669' : '#0F172A'}
              strokeWidth={2}
            />
            {isCarrier && (
              <rect x={x - r} y={y - r} width={r} height={r * 2} fill="#2563EB" />
            )}
          </>
        ) : (
          <>
            <circle
              cx={x}
              cy={y}
              r={r}
              fill={isAffected ? '#0F172A' : '#FFFFFF'}
              stroke={isCarrier ? '#2563EB' : isNeg ? '#059669' : '#0F172A'}
              strokeWidth={2}
            />
            {isCarrier && (
              <path
                d={`M ${x} ${y - r} A ${r} ${r} 0 0 0 ${x} ${y + r} Z`}
                fill="#2563EB"
              />
            )}
          </>
        )}

        {isNeg && (
          <text
            x={x}
            y={y + 4}
            textAnchor="middle"
            fontSize="13"
            fontWeight={700}
            fill="#059669"
          >
            −
          </text>
        )}

        {/* Proband arrow */}
        {m.relation === 'proband' && (
          <g>
            <line x1={x - 36} y1={y + 26} x2={x - 21} y2={y + 13} stroke="#2563EB" strokeWidth={2} />
            <polygon points={`${x - 20},${y + 12} ${x - 28},${y + 14} ${x - 23},${y + 20}`} fill="#2563EB" />
          </g>
        )}

        <text
          x={x}
          y={y + 33}
          textAnchor="middle"
          fontSize="11"
          fontWeight={m.relation === 'proband' ? 700 : 500}
          fill="#0F172A"
        >
          {m.label}
        </text>
        <text
          x={x}
          y={y + 46}
          textAnchor="middle"
          fontSize="9.5"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          fill={
            isAffected ? '#0F172A' : isCarrier ? '#1D4ED8' : isNeg ? '#047857' : '#64748B'
          }
        >
          {m.status === 'affected'
            ? 'Affected'
            : m.status === 'carrier'
              ? 'Carrier (+)'
              : m.status === 'negative'
                ? 'Neg (−)'
                : 'Untested'}
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <GitFork className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Interactive Family Pedigree &amp; Cascade Risk Visualizer
            </h3>
          </div>
          <select
            aria-label="Target hereditary gene"
            value={activeGene}
            onChange={(e) => setSelectedGene(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-[#2563EB] focus:outline-none"
          >
            {candidateGenes.map((g) => (
              <option key={g} value={g}>
                Gene: {g}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5">
            {(
              [
                {key: 'AD', label: 'Autosomal Dominant'},
                {key: 'AR', label: 'Autosomal Recessive'},
              ] as Array<{key: InheritanceMode; label: string}>
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setInheritanceMode(opt.key)}
                className={`cursor-pointer whitespace-nowrap px-2.5 py-1 text-xs font-medium transition-colors ${
                  inheritanceMode === opt.key
                    ? 'border border-slate-200 bg-white text-[#2563EB]'
                    : 'border border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddRelative('sibling')}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Sibling
          </button>
          <button
            type="button"
            onClick={() => handleAddRelative('child')}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Child
          </button>
          <button
            type="button"
            onClick={() => setMembers(INITIAL_MEMBERS)}
            className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Pedigree SVG */}
        <div className="border border-slate-200 bg-white p-4 lg:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Click any family symbol to cycle status (Untested → Affected → Carrier → Negative).</span>
            <span className="font-mono">Square = Male · Circle = Female</span>
          </div>

          <div className="overflow-x-auto">
            <svg
              viewBox="0 0 720 330"
              className="h-auto w-full min-w-[540px]"
              role="img"
              aria-label={`Three-generation clinical family pedigree for ${activeGene}`}
            >
              {/* Generation labels */}
              <text x={16} y={56} fontSize="10" fontFamily="ui-monospace, monospace" fill="#64748B">I</text>
              <text x={16} y={162} fontSize="10" fontFamily="ui-monospace, monospace" fill="#64748B">II</text>
              <text x={16} y={270} fontSize="10" fontFamily="ui-monospace, monospace" fill="#64748B">III</text>

              {/* Marriage line between Father (280,52) and Mother (440,52) */}
              <line x1={298} y1={52} x2={422} y2={52} stroke="#0F172A" strokeWidth={1.75} />
              {/* Vertical descent from parents to Gen II sibship bar */}
              <line x1={360} y1={52} x2={360} y2={112} stroke="#0F172A" strokeWidth={1.75} />

              {/* Gen II sibship horizontal bar */}
              {gen2Coords.length > 1 && (
                <line
                  x1={gen2Coords[0].x}
                  y1={112}
                  x2={gen2Coords[gen2Coords.length - 1].x}
                  y2={112}
                  stroke="#0F172A"
                  strokeWidth={1.75}
                />
              )}
              {gen2Coords.map((c) => (
                <line
                  key={`drop2-${c.member.id}`}
                  x1={c.x}
                  y1={112}
                  x2={c.x}
                  y2={c.y - 18}
                  stroke="#0F172A"
                  strokeWidth={1.75}
                />
              ))}

              {/* Descent from Proband to Gen III children */}
              {gen3Coords.length > 0 && (
                <>
                  <line
                    x1={probandCoord.x}
                    y1={probandCoord.y + 18}
                    x2={probandCoord.x}
                    y2={224}
                    stroke="#0F172A"
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                  />
                  {gen3Coords.length > 1 && (
                    <line
                      x1={gen3Coords[0].x}
                      y1={224}
                      x2={gen3Coords[gen3Coords.length - 1].x}
                      y2={224}
                      stroke="#0F172A"
                      strokeWidth={1.5}
                    />
                  )}
                  {gen3Coords.map((c) => (
                    <line
                      key={`drop3-${c.member.id}`}
                      x1={c.x}
                      y1={224}
                      x2={c.x}
                      y2={c.y - 18}
                      stroke="#0F172A"
                      strokeWidth={1.5}
                    />
                  ))}
                </>
              )}

              {/* Symbols */}
              {renderPedigreeSymbol(father, 280, 52)}
              {renderPedigreeSymbol(mother, 440, 52)}
              {gen2Coords.map((c) => renderPedigreeSymbol(c.member, c.x, c.y))}
              {gen3Coords.map((c) => renderPedigreeSymbol(c.member, c.x, c.y))}
            </svg>
          </div>
        </div>

        {/* Cascade Testing & Mendelian Probability Table */}
        <div className="border border-slate-200 bg-white p-5 lg:col-span-5">
          <h4 className="border-b border-slate-200 pb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
            Cascade Genetic Testing Guidance ({activeGene} · {inheritanceMode})
          </h4>
          <ul className="mt-3 divide-y divide-slate-200 text-xs">
            {members.map((m) => {
              const risk = estimateRisk(m, inheritanceMode, father.status, mother.status);
              return (
                <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-slate-900">{m.label}</span>
                    <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                      {risk.prob}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                    {risk.recommendation}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
