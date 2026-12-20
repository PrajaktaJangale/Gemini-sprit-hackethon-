import {useEffect, useMemo, useState} from 'react';
import {Check, ChevronDown, ChevronRight, RotateCcw, SlidersHorizontal} from 'lucide-react';
import type {AcmgOverridesMap, AcmgVariantOverride} from '../services/caseStore';
import type {VariantClassification} from '../types';

interface AcmgWhatIfSandboxProps {
  classifications: VariantClassification[];
  overrides: AcmgOverridesMap;
  isLocked: boolean;
  onApplyOverride?: (variantId: string, override: AcmgVariantOverride) => void;
}

interface AcmgRuleDef {
  code: string;
  points: number;
  strength: 'Very Strong' | 'Strong' | 'Moderate' | 'Supporting' | 'Stand-Alone';
  direction: 'pathogenic' | 'benign';
  hint: string;
}

const ACMG_RULES: AcmgRuleDef[] = [
  {code: 'PVS1', points: 8, strength: 'Very Strong', direction: 'pathogenic', hint: 'Null variant in LOF gene'},
  {code: 'PS1', points: 4, strength: 'Strong', direction: 'pathogenic', hint: 'Same AA change as known pathogenic'},
  {code: 'PS2', points: 4, strength: 'Strong', direction: 'pathogenic', hint: 'De novo confirmed'},
  {code: 'PS3', points: 4, strength: 'Strong', direction: 'pathogenic', hint: 'Well-established functional assay'},
  {code: 'PS4', points: 4, strength: 'Strong', direction: 'pathogenic', hint: 'Enriched in affected cohorts'},
  {code: 'PM1', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Mutational hotspot / functional domain'},
  {code: 'PM2', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Absent / ultra-rare in gnomAD'},
  {code: 'PM3', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Detected in trans with pathogenic'},
  {code: 'PM4', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Protein length change'},
  {code: 'PM5', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Novel missense at pathogenic residue'},
  {code: 'PM6', points: 2, strength: 'Moderate', direction: 'pathogenic', hint: 'Assumed de novo'},
  {code: 'PP1', points: 1, strength: 'Supporting', direction: 'pathogenic', hint: 'Co-segregation in family'},
  {code: 'PP2', points: 1, strength: 'Supporting', direction: 'pathogenic', hint: 'Missense-constrained gene'},
  {code: 'PP3', points: 1, strength: 'Supporting', direction: 'pathogenic', hint: 'Computational (AlphaGenome / in silico)'},
  {code: 'PP4', points: 1, strength: 'Supporting', direction: 'pathogenic', hint: 'Specific phenotype match'},
  {code: 'PP5', points: 1, strength: 'Supporting', direction: 'pathogenic', hint: 'Reputable source pathogenic'},
  {code: 'BA1', points: -8, strength: 'Stand-Alone', direction: 'benign', hint: 'Allele frequency >5% in gnomAD'},
  {code: 'BS1', points: -4, strength: 'Strong', direction: 'benign', hint: 'AF greater than expected for disorder'},
  {code: 'BS2', points: -4, strength: 'Strong', direction: 'benign', hint: 'Observed in healthy adult'},
  {code: 'BS3', points: -4, strength: 'Strong', direction: 'benign', hint: 'Functional study shows no effect'},
  {code: 'BS4', points: -4, strength: 'Strong', direction: 'benign', hint: 'Lack of segregation in family'},
  {code: 'BP1', points: -1, strength: 'Supporting', direction: 'benign', hint: 'Missense in truncating-only gene'},
  {code: 'BP3', points: -1, strength: 'Supporting', direction: 'benign', hint: 'In-frame indel in repeat region'},
  {code: 'BP4', points: -1, strength: 'Supporting', direction: 'benign', hint: 'Computational predicts benign'},
  {code: 'BP5', points: -1, strength: 'Supporting', direction: 'benign', hint: 'Alternate molecular basis found'},
  {code: 'BP6', points: -1, strength: 'Supporting', direction: 'benign', hint: 'Reputable source benign'},
  {code: 'BP7', points: -1, strength: 'Supporting', direction: 'benign', hint: 'Synonymous with no splice impact'},
];

const RULE_BY_CODE = new Map(ACMG_RULES.map((r) => [r.code, r]));

/**
 * Tavtigian et al. (2018/2020) Bayesian ACMG/AMP posterior calculation:
 * Prior = 0.10, O_PVSt = 350, exp = points / 8.
 */
function evaluateBayesianAcmg(codes: string[]) {
  const hasBa1 = codes.includes('BA1');
  let points = 0;
  for (const code of codes) {
    const rule = RULE_BY_CODE.get(code.toUpperCase());
    if (rule) points += rule.points;
  }

  const prior = 0.1;
  const oddsPath = hasBa1 ? 0.0005 : Math.pow(350, points / 8);
  const posterior = (oddsPath * prior) / ((oddsPath - 1) * prior + 1);
  const posteriorPct = Math.min(99.99, Math.max(0.01, posterior * 100));

  let tierNumber = 3;
  let tierLabel = 'Tier 3 · VUS';
  let toneClass = 'text-amber-800';
  let barColor = 'bg-amber-500';

  if (hasBa1 || points <= -7 || posterior < 0.001) {
    tierNumber = 1;
    tierLabel = 'Tier 1 · Benign';
    toneClass = 'text-emerald-800';
    barColor = 'bg-emerald-700';
  } else if (points <= -1 || posterior < 0.1) {
    tierNumber = 2;
    tierLabel = 'Tier 2 · Likely Benign';
    toneClass = 'text-teal-800';
    barColor = 'bg-teal-600';
  } else if (points >= 10 || posterior > 0.99) {
    tierNumber = 5;
    tierLabel = 'Tier 5 · Pathogenic';
    toneClass = 'text-red-800';
    barColor = 'bg-red-700';
  } else if (points >= 6 || posterior >= 0.9) {
    tierNumber = 4;
    tierLabel = 'Tier 4 · Likely Pathogenic';
    toneClass = 'text-orange-800';
    barColor = 'bg-orange-600';
  }

  // Exact missing evidence delta to flip classification
  const ptsToLp = Math.max(0, 6 - points);
  const ptsToPath = Math.max(0, 10 - points);
  const ptsToLb = Math.max(0, points - -1);

  return {
    points,
    oddsPath,
    posteriorPct,
    tierNumber,
    tierLabel,
    toneClass,
    barColor,
    ptsToLp,
    ptsToPath,
    ptsToLb,
  };
}

function describePointDelta(pts: number, direction: 'pathogenic' | 'benign'): string {
  if (pts <= 0) return 'Threshold already reached.';
  if (direction === 'pathogenic') {
    if (pts === 1) return '+1 pt (1 Supporting criterion, e.g. PP1 segregation or PP3 computational)';
    if (pts === 2) return '+2 pts (1 Moderate criterion, e.g. PM1 domain or PM2 rarity, or 2 Supporting)';
    if (pts <= 4) return `+${pts} pts (1 Strong criterion such as PS3 functional assay, or 2 Moderate)`;
    if (pts <= 6) return `+${pts} pts (1 Strong + 1 Moderate, e.g. PS3 functional + PM2 rarity)`;
    return `+${pts} pts (1 Very Strong PVS1 or 2 Strong criteria)`;
  }
  if (pts === 1) return '-1 pt (1 Benign Supporting criterion, e.g. BP4 computational or BP7 synonymous)';
  if (pts <= 4) return `-${pts} pts (1 Benign Strong criterion, e.g. BS3 normal functional assay or BS1 population AF)`;
  return `-${pts} pts (2 Benign Strong criteria or BA1 stand-alone AF > 5%)`;
}

export function AcmgWhatIfSandbox({
  classifications,
  overrides,
  isLocked,
  onApplyOverride,
}: AcmgWhatIfSandboxProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [simulatedCodes, setSimulatedCodes] = useState<string[]>([]);
  const [appliedFlash, setAppliedFlash] = useState(false);

  const activeVariant = useMemo(() => {
    if (classifications.length === 0) return null;
    const found = classifications.find((c) => c.id === selectedId);
    if (found) return found;
    // Prefer a VUS by default so the What-If flipper shines immediately
    return (
      classifications.find((c) => c.tierNumber === 3 || c.tier.toLowerCase().includes('vus')) ||
      classifications[0]
    );
  }, [classifications, selectedId]);

  useEffect(() => {
    if (!activeVariant) return;
    const ov = overrides[activeVariant.id];
    setSimulatedCodes(ov ? [...ov.confirmedCodes] : [...activeVariant.acmgCodes]);
    setAppliedFlash(false);
  }, [activeVariant, overrides]);

  if (!activeVariant) return null;

  const evalResult = evaluateBayesianAcmg(simulatedCodes);
  const pathogenicRules = ACMG_RULES.filter((r) => r.direction === 'pathogenic');
  const benignRules = ACMG_RULES.filter((r) => r.direction === 'benign');

  const toggleCode = (code: string) => {
    setAppliedFlash(false);
    setSimulatedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const handleReset = () => {
    setSimulatedCodes([...activeVariant.acmgCodes]);
    setAppliedFlash(false);
  };

  const handleApplyToReview = () => {
    if (!onApplyOverride || isLocked) return;
    const existingNote = overrides[activeVariant.id]?.note || '';
    onApplyOverride(activeVariant.id, {
      confirmedCodes: simulatedCodes,
      tierNumber: evalResult.tierNumber,
      tierLabel: evalResult.tierLabel,
      note:
        existingNote ||
        `Simulated via ACMG Bayesian Sandbox (${evalResult.points >= 0 ? '+' : ''}${evalResult.points} pts, ${evalResult.posteriorPct.toFixed(1)}% posterior).`,
    });
    setAppliedFlash(true);
    window.setTimeout(() => setAppliedFlash(false), 2500);
  };

  return (
    <div className="border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2563EB]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-900">
              Interactive ACMG &ldquo;What-If&rdquo; Bayesian Sandbox
            </span>
            <span className="ml-2 text-[11px] text-slate-500">
              Simulate adding or removing ACMG criteria to see what evidence flips a VUS
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] whitespace-nowrap shrink-0">
          {isOpen ? 'Hide' : 'Open Sandbox'}
          {isOpen ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-slate-200 p-5 space-y-5">
          {/* Top selector & live Bayesian gauge */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div>
                <label
                  htmlFor="sandbox-variant-select"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  Select Variant to Simulate
                </label>
                <select
                  id="sandbox-variant-select"
                  value={activeVariant.id}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="mt-1 w-full border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#2563EB] focus:outline-none"
                >
                  {classifications.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.gene} · {c.variant} ({c.tier})
                    </option>
                  ))}
                </select>
              </div>

              <div className="border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-slate-500">Simulated Classification</span>
                  <span className={`font-semibold ${evalResult.toneClass}`}>
                    {evalResult.tierLabel}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="text-slate-500">Tavtigian ACMG Score</span>
                  <span className="font-semibold text-slate-900">
                    {evalResult.points >= 0 ? '+' : ''}
                    {evalResult.points} pts
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="text-slate-500">Bayesian Posterior P(Path)</span>
                  <span className="font-semibold text-slate-900">
                    {evalResult.posteriorPct.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset to AI Codes
                </button>

                {onApplyOverride && !isLocked && (
                  <button
                    type="button"
                    onClick={handleApplyToReview}
                    className="inline-flex cursor-pointer items-center gap-1.5 bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    {appliedFlash ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Applied to Review
                      </>
                    ) : (
                      'Apply to Reviewer Override'
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Right: Probability Spectrum + What Would Flip This Variant */}
            <div className="space-y-4 lg:col-span-7">
              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                  <span>Benign (0%)</span>
                  <span>Likely Benign (10%)</span>
                  <span>VUS (10–90%)</span>
                  <span>LP (90%)</span>
                  <span>Path (99%+)</span>
                </div>
                <div className="relative h-5 w-full overflow-hidden border border-slate-300 bg-slate-100">
                  {/* Threshold zones */}
                  <div className="absolute inset-y-0 left-0 w-[10%] bg-emerald-100/70 border-r border-slate-300" />
                  <div className="absolute inset-y-0 left-[10%] w-[80%] bg-amber-50/70 border-r border-slate-300" />
                  <div className="absolute inset-y-0 left-[90%] w-[10%] bg-red-100/80" />

                  {/* Animated filled posterior bar */}
                  <div
                    className={`relative h-full transition-all duration-300 ${evalResult.barColor}`}
                    style={{width: `${Math.max(1.5, evalResult.posteriorPct)}%`}}
                  />
                </div>
              </div>

              {/* Minimum Evidence Delta Card */}
              <div className="border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <h4 className="font-semibold text-slate-900">
                  Evidence Threshold Analysis (What Would Flip This Variant?)
                </h4>
                {evalResult.tierNumber === 3 ? (
                  <div className="space-y-1.5 text-slate-700">
                    <p>
                      <span className="font-semibold text-red-800">To reach Likely Pathogenic (≥90%): </span>
                      {describePointDelta(evalResult.ptsToLp, 'pathogenic')}
                    </p>
                    <p>
                      <span className="font-semibold text-emerald-800">To reach Likely Benign (≤10%): </span>
                      {describePointDelta(evalResult.ptsToLb, 'benign')}
                    </p>
                  </div>
                ) : evalResult.tierNumber === 4 ? (
                  <p className="text-slate-700">
                    <span className="font-semibold text-red-800">To reach Pathogenic (&gt;99%): </span>
                    {describePointDelta(evalResult.ptsToPath, 'pathogenic')}
                  </p>
                ) : evalResult.tierNumber === 5 ? (
                  <p className="text-red-800 font-medium">
                    Exceeds definitive Pathogenic threshold (&gt;99% Bayesian posterior, ≥10 ACMG points).
                  </p>
                ) : (
                  <p className="text-emerald-800 font-medium">
                    Currently in Benign / Likely Benign range (&lt;10% posterior). Toggle pathogenic criteria below to test conflicting evidence scenarios.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Criteria Toggle Matrix */}
          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-semibold text-slate-800">
                Pathogenic Evidence (+8 Very Strong · +4 Strong · +2 Moderate · +1 Supporting)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {pathogenicRules.map((rule) => {
                  const active = simulatedCodes.includes(rule.code);
                  return (
                    <button
                      key={rule.code}
                      type="button"
                      title={`${rule.code} (+${rule.points} pts, ${rule.strength}): ${rule.hint}`}
                      onClick={() => toggleCode(rule.code)}
                      aria-pressed={active}
                      className={`cursor-pointer border px-2 py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? 'border-red-700 bg-red-600 font-semibold text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-red-400 hover:bg-red-50/40'
                      }`}
                    >
                      {rule.code}
                      <span className={`ml-1 text-[10px] ${active ? 'text-red-100' : 'text-slate-400'}`}>
                        +{rule.points}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold text-slate-800">
                Benign Evidence (-8 Stand-Alone · -4 Strong · -1 Supporting)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {benignRules.map((rule) => {
                  const active = simulatedCodes.includes(rule.code);
                  return (
                    <button
                      key={rule.code}
                      type="button"
                      title={`${rule.code} (${rule.points} pts, ${rule.strength}): ${rule.hint}`}
                      onClick={() => toggleCode(rule.code)}
                      aria-pressed={active}
                      className={`cursor-pointer border px-2 py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? 'border-emerald-700 bg-emerald-700 font-semibold text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/40'
                      }`}
                    >
                      {rule.code}
                      <span className={`ml-1 text-[10px] ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {rule.points}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
