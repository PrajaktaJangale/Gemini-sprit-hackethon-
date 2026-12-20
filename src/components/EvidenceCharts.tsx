import type {AcmgOverridesMap} from '../services/caseStore';
import type {
  AlphaGenomeScoreResult,
  VariantClassification,
  VariantEvidenceEntry,
} from '../types';

function formatShortAf(af: number | null | undefined): string {
  if (typeof af !== 'number' || !Number.isFinite(af)) return 'Absent';
  if (af === 0) return '0 (Absent)';
  if (af < 0.0001) return af.toExponential(2);
  return af.toFixed(5);
}

/**
 * Maps an allele frequency onto a 0..100% log10 bar width spanning 1e-6 to 1.0.
 */
function afToLogPercent(af: number | null | undefined): number {
  if (typeof af !== 'number' || !Number.isFinite(af) || af <= 0) return 0;
  const clamped = Math.min(1, Math.max(1e-6, af));
  const logVal = Math.log10(clamped); // -6 .. 0
  return Math.round(((logVal + 6) / 6) * 1000) / 10;
}

interface GnomadAfChartProps {
  evidence: VariantEvidenceEntry[];
}

export function GnomadAfChart({evidence}: GnomadAfChartProps) {
  if (evidence.length === 0) return null;

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            gnomAD r4 Allele Frequency Profile (Log10 Scale)
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Compares Genome and Exome population frequencies against ACMG rarity (1e-4) and common (1e-2) thresholds.
          </p>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 bg-[#2563EB]" aria-hidden="true" />
            Genome AF
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 bg-slate-700" aria-hidden="true" />
            Exome AF
          </span>
        </div>
      </div>

      {/* Reference ticks */}
      <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
        <div className="hidden sm:block sm:col-span-3" />
        <div className="relative flex justify-between font-mono text-[10px] text-slate-400 tabular-nums sm:col-span-9">
          <span>1e-6</span>
          <span>1e-4 (Rare)</span>
          <span>1e-2 (Common)</span>
          <span>1.0</span>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {evidence.map((entry) => {
          const genomeAf = entry.gnomad.genome?.af ?? null;
          const exomeAf = entry.gnomad.exome?.af ?? null;
          const genomePct = afToLogPercent(genomeAf);
          const exomePct = afToLogPercent(exomeAf);

          return (
            <div
              key={entry.variant}
              className="grid grid-cols-1 gap-2 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-12 sm:items-center"
            >
              <div className="min-w-0 sm:col-span-3">
                <div className="truncate font-mono text-xs font-medium text-slate-900 tabular-nums">
                  {entry.variant}
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  {entry.gnomad.found ? 'Observed in r4' : 'Absent in r4'}
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-9">
                {/* Genome Bar */}
                <div className="flex items-center gap-3">
                  <div className="relative h-2.5 flex-1 bg-slate-100">
                    {/* Reference vertical guide lines at 1e-4 (33.3%) and 1e-2 (66.7%) */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-[33.33%] w-px bg-slate-300"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-[66.67%] w-px bg-slate-300"
                    />
                    {genomePct > 0 && (
                      <div
                        className="h-full bg-[#2563EB]"
                        style={{width: `${Math.max(2, genomePct)}%`}}
                      />
                    )}
                  </div>
                  <span className="w-24 shrink-0 text-right font-mono text-[11px] text-slate-700 tabular-nums">
                    G: {formatShortAf(genomeAf)}
                  </span>
                </div>

                {/* Exome Bar */}
                <div className="flex items-center gap-3">
                  <div className="relative h-2.5 flex-1 bg-slate-100">
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-[33.33%] w-px bg-slate-300"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-[66.67%] w-px bg-slate-300"
                    />
                    {exomePct > 0 && (
                      <div
                        className="h-full bg-slate-700"
                        style={{width: `${Math.max(2, exomePct)}%`}}
                      />
                    )}
                  </div>
                  <span className="w-24 shrink-0 text-right font-mono text-[11px] text-slate-700 tabular-nums">
                    E: {formatShortAf(exomeAf)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AlphaGenomeEffectsChartProps {
  variantLabel: string;
  alphaGenome: AlphaGenomeScoreResult;
}

export function AlphaGenomeEffectsChart({
  variantLabel,
  alphaGenome,
}: AlphaGenomeEffectsChartProps) {
  const scoredEffects = alphaGenome.top_effects
    .map((eff, idx) => {
      const score =
        typeof eff.quantile_score === 'number' && Number.isFinite(eff.quantile_score)
          ? eff.quantile_score
          : typeof eff.raw_score === 'number' && Number.isFinite(eff.raw_score)
            ? eff.raw_score
            : null;
      return {eff, score, idx};
    })
    .filter((item): item is {eff: (typeof alphaGenome.top_effects)[number]; score: number; idx: number} =>
      item.score !== null,
    )
    .slice(0, 8);

  if (scoredEffects.length === 0) {
    return null;
  }

  const maxMagnitude = Math.max(
    0.0001,
    ...scoredEffects.map((item) => Math.abs(item.score)),
  );

  return (
    <div className="border-t border-slate-200 bg-slate-50/40 px-5 py-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-slate-900">
            AlphaGenome Regulatory Impact ({variantLabel})
          </h4>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            mode={alphaGenome.mode} · {alphaGenome.score_type} · max |score|={alphaGenome.max_abs_score.toFixed(6)}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 bg-rose-700" aria-hidden="true" />
            Negative delta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 bg-[#2563EB]" aria-hidden="true" />
            Positive delta
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {scoredEffects.map(({eff, score, idx}) => {
          const pct = Math.min(100, (Math.abs(score) / maxMagnitude) * 100);
          const isPositive = score >= 0;
          const label =
            [eff.gene_symbol, eff.output_type].filter(Boolean).join(' · ') ||
            `Effect ${idx + 1}`;
          const subLabel = eff.track_name || eff.ontology_curie || '';

          return (
            <div
              key={`${label}-${idx}`}
              className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 sm:items-center"
            >
              <div className="min-w-0 sm:col-span-5">
                <div className="truncate font-mono text-[11px] font-medium text-slate-900">
                  {label}
                </div>
                {subLabel && (
                  <div className="truncate font-mono text-[10px] text-slate-500" title={subLabel}>
                    {subLabel}
                  </div>
                )}
              </div>

              {/* Diverging bar centered at 0 */}
              <div className="flex items-center gap-2 sm:col-span-5">
                <div className="flex h-3 flex-1 items-center bg-slate-200/70">
                  <div className="flex h-full w-1/2 justify-end border-r border-slate-400">
                    {!isPositive && (
                      <div
                        className="h-full bg-rose-700"
                        style={{width: `${Math.max(4, pct)}%`}}
                      />
                    )}
                  </div>
                  <div className="flex h-full w-1/2 justify-start">
                    {isPositive && (
                      <div
                        className="h-full bg-[#2563EB]"
                        style={{width: `${Math.max(4, pct)}%`}}
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right font-mono text-[11px] font-semibold tabular-nums sm:col-span-2">
                <span className={isPositive ? 'text-[#2563EB]' : 'text-rose-800'}>
                  {isPositive ? '+' : ''}
                  {score.toFixed(5)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface TierBreakdownChartProps {
  classifications: VariantClassification[];
  overrides?: AcmgOverridesMap;
}

const TIER_BUCKETS = [
  {tier: 5, label: 'Tier 5 · Pathogenic', barClass: 'bg-red-700', textClass: 'text-red-800'},
  {tier: 4, label: 'Tier 4 · Likely Pathogenic', barClass: 'bg-orange-600', textClass: 'text-orange-800'},
  {tier: 3, label: 'Tier 3 · VUS', barClass: 'bg-amber-500', textClass: 'text-amber-800'},
  {tier: 2, label: 'Tier 2 · Likely Benign', barClass: 'bg-teal-600', textClass: 'text-teal-800'},
  {tier: 1, label: 'Tier 1 · Benign', barClass: 'bg-emerald-700', textClass: 'text-emerald-800'},
];

function inferTierNumber(row: VariantClassification): number {
  if (typeof row.tierNumber === 'number' && row.tierNumber >= 1 && row.tierNumber <= 5) {
    return row.tierNumber;
  }
  const t = row.tier.toLowerCase();
  if (t.includes('likely pathogenic')) return 4;
  if (t.includes('pathogenic')) return 5;
  if (t.includes('likely benign')) return 2;
  if (t.includes('benign')) return 1;
  return 3;
}

export function TierBreakdownChart({classifications, overrides = {}}: TierBreakdownChartProps) {
  if (classifications.length === 0) return null;

  const counts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);

  let overriddenCount = 0;
  for (const row of classifications) {
    const ov = overrides[row.id];
    const effectiveTier = ov ? ov.tierNumber : inferTierNumber(row);
    if (ov && ov.tierNumber !== inferTierNumber(row)) {
      overriddenCount += 1;
    }
    counts.set(effectiveTier, (counts.get(effectiveTier) || 0) + 1);
  }

  const total = classifications.length;

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-900">
          ACMG Tier 1–5 Distribution
        </h3>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {total} {total === 1 ? 'variant' : 'variants'}
          {overriddenCount > 0 ? ` · ${overriddenCount} reviewer-adjusted` : ''}
        </span>
      </div>

      {/* Stacked horizontal bar */}
      <div
        className="flex h-3 w-full overflow-hidden bg-slate-100"
        role="img"
        aria-label="ACMG tier distribution across evaluated variants"
      >
        {TIER_BUCKETS.map((bucket) => {
          const count = counts.get(bucket.tier) || 0;
          if (count === 0) return null;
          const pct = (count / total) * 100;
          return (
            <div
              key={bucket.tier}
              className={`${bucket.barClass} h-full border-r border-white last:border-r-0`}
              style={{width: `${pct}%`}}
              title={`${bucket.label}: ${count} (${pct.toFixed(0)}%)`}
            />
          );
        })}
      </div>

      {/* Exact tabular breakdown */}
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-5">
        {TIER_BUCKETS.map((bucket) => {
          const count = counts.get(bucket.tier) || 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <div key={bucket.tier} className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 truncate text-slate-700">
                <span className={`h-2 w-2 shrink-0 ${bucket.barClass}`} aria-hidden="true" />
                <span className="truncate">T{bucket.tier}</span>
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  count > 0 ? bucket.textClass : 'text-slate-400'
                }`}
              >
                {count} <span className="text-[10px] font-normal text-slate-400">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
