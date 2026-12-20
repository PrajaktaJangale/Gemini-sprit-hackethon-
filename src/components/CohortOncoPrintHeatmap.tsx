import {useMemo, useState} from 'react';
import {FolderOpen, Grid3X3} from 'lucide-react';
import type {SavedCaseRecord} from '../services/caseStore';

interface CohortCell {
  caseId: string;
  recordId: string | null;
  sourceFile: string;
  gene: string;
  tierNum: number;
  tierLabel: string;
  hgvs: string;
  acmgCodes: string[];
}

interface CohortSample {
  id: string;
  record: SavedCaseRecord | null;
  caseId: string;
  sourceFile: string;
  variantsByGene: Record<string, CohortCell>;
}

const REFERENCE_COHORT_SAMPLES: CohortSample[] = [
  {
    id: 'ref-1',
    record: null,
    caseId: 'REF-BR-01',
    sourceFile: 'breast_panel_01.vcf',
    variantsByGene: {
      BRCA1: {caseId: 'REF-BR-01', recordId: null, sourceFile: 'breast_panel_01.vcf', gene: 'BRCA1', tierNum: 5, tierLabel: 'Tier 5 · Pathogenic', hgvs: 'p.Gln1756ProfsTer74', acmgCodes: ['PVS1', 'PM2', 'PP5']},
      TP53: {caseId: 'REF-BR-01', recordId: null, sourceFile: 'breast_panel_01.vcf', gene: 'TP53', tierNum: 5, tierLabel: 'Tier 5 · Pathogenic', hgvs: 'p.Arg175His', acmgCodes: ['PS3', 'PM1', 'PM2', 'PP3']},
      PIK3CA: {caseId: 'REF-BR-01', recordId: null, sourceFile: 'breast_panel_01.vcf', gene: 'PIK3CA', tierNum: 3, tierLabel: 'Tier 3 · VUS', hgvs: 'p.Glu453Lys', acmgCodes: ['PM2', 'PP3']},
    },
  },
  {
    id: 'ref-2',
    record: null,
    caseId: 'REF-LU-02',
    sourceFile: 'nsclc_biopsy_02.vcf',
    variantsByGene: {
      EGFR: {caseId: 'REF-LU-02', recordId: null, sourceFile: 'nsclc_biopsy_02.vcf', gene: 'EGFR', tierNum: 5, tierLabel: 'Tier 5 · Pathogenic', hgvs: 'p.Leu858Arg', acmgCodes: ['PS3', 'PS4', 'PM1', 'PM2']},
      TP53: {caseId: 'REF-LU-02', recordId: null, sourceFile: 'nsclc_biopsy_02.vcf', gene: 'TP53', tierNum: 4, tierLabel: 'Tier 4 · Likely Pathogenic', hgvs: 'p.Arg248Gln', acmgCodes: ['PM1', 'PM2', 'PM5', 'PP3']},
    },
  },
  {
    id: 'ref-3',
    record: null,
    caseId: 'REF-OV-03',
    sourceFile: 'ovarian_hrr_03.vcf',
    variantsByGene: {
      BRCA2: {caseId: 'REF-OV-03', recordId: null, sourceFile: 'ovarian_hrr_03.vcf', gene: 'BRCA2', tierNum: 4, tierLabel: 'Tier 4 · Likely Pathogenic', hgvs: 'p.Ser1982ArgfsTer22', acmgCodes: ['PVS1', 'PM2']},
      ATM: {caseId: 'REF-OV-03', recordId: null, sourceFile: 'ovarian_hrr_03.vcf', gene: 'ATM', tierNum: 3, tierLabel: 'Tier 3 · VUS', hgvs: 'p.Val2424Gly', acmgCodes: ['PM2']},
      TP53: {caseId: 'REF-OV-03', recordId: null, sourceFile: 'ovarian_hrr_03.vcf', gene: 'TP53', tierNum: 5, tierLabel: 'Tier 5 · Pathogenic', hgvs: 'p.Arg273His', acmgCodes: ['PS3', 'PM1', 'PM2']},
    },
  },
];

function inferTierNumber(tier: string, num?: number): number {
  if (typeof num === 'number' && num >= 1 && num <= 5) return num;
  const s = tier.toLowerCase();
  if (s.includes('likely pathogenic')) return 4;
  if (s.includes('pathogenic')) return 5;
  if (s.includes('likely benign')) return 2;
  if (s.includes('benign')) return 1;
  return 3;
}

function cellColor(tierNum: number | null): string {
  if (tierNum === null) return '#F1F5F9';
  if (tierNum === 5) return '#DC2626';
  if (tierNum === 4) return '#EA580C';
  if (tierNum === 3) return '#D97706';
  return '#059669';
}

interface CohortOncoPrintHeatmapProps {
  cases: SavedCaseRecord[];
  onOpenCase: (record: SavedCaseRecord) => void;
}

export function CohortOncoPrintHeatmap({
  cases,
  onOpenCase,
}: CohortOncoPrintHeatmapProps) {
  const [includeRefCohort, setIncludeRefCohort] = useState(cases.length < 2);
  const [selectedCell, setSelectedCell] = useState<CohortCell | null>(null);

  const samples = useMemo<CohortSample[]>(() => {
    const savedSamples: CohortSample[] = cases.slice(0, 10).map((rec) => {
      const variantsByGene: Record<string, CohortCell> = {};
      for (const c of rec.analysisPayload?.classifications || []) {
        const gene = (c.gene || '').trim().toUpperCase();
        if (!gene || gene === 'UNKNOWN') continue;
        const ov = rec.acmgOverrides?.[c.id];
        const tierNum = ov ? ov.tierNumber : inferTierNumber(c.tier, c.tierNumber);
        const tierLabel = ov ? ov.tierLabel : c.tier;
        const acmgCodes = ov ? ov.confirmedCodes : c.acmgCodes;
        // Keep highest severity tier if multiple variants in same gene
        if (!variantsByGene[gene] || tierNum > variantsByGene[gene].tierNum) {
          variantsByGene[gene] = {
            caseId: rec.caseId,
            recordId: rec.id,
            sourceFile: rec.sourceFile,
            gene,
            tierNum,
            tierLabel,
            hgvs: c.hgvs || c.variant,
            acmgCodes,
          };
        }
      }
      return {
        id: rec.id,
        record: rec,
        caseId: rec.caseId,
        sourceFile: rec.sourceFile,
        variantsByGene,
      };
    });

    return includeRefCohort ? [...savedSamples, ...REFERENCE_COHORT_SAMPLES] : savedSamples;
  }, [cases, includeRefCohort]);

  const rankedGenes = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of samples) {
      for (const gene of Object.keys(s.variantsByGene)) {
        counts[gene] = (counts[gene] || 0) + 1;
      }
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([gene, mutatedCount]) => ({
        gene,
        mutatedCount,
        pct: samples.length > 0 ? Math.round((mutatedCount / samples.length) * 100) : 0,
      }));
  }, [samples]);

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Cohort OncoPrint Mutation Matrix
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              · {rankedGenes.length} genes × {samples.length} cases
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Cross-case genomic alteration heatmap color-coded by highest ACMG tier per gene. Click any mutated cell to inspect HGVS and criteria.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeRefCohort}
              onChange={(e) => setIncludeRefCohort(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-[#2563EB]"
            />
            Include reference cohort samples
          </label>
        </div>
      </div>

      {samples.length === 0 || rankedGenes.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-slate-500">
          Save one or more cases or enable reference cohort samples above to view the multi-sample OncoPrint heatmap.
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-slate-600">
            {[
              {color: '#DC2626', label: 'Tier 5 Pathogenic'},
              {color: '#EA580C', label: 'Tier 4 Likely Pathogenic'},
              {color: '#D97706', label: 'Tier 3 VUS'},
              {color: '#059669', label: 'Tier 1–2 Benign'},
              {color: '#F1F5F9', label: 'Wild-Type'},
            ].map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 border border-slate-300"
                  style={{backgroundColor: item.color}}
                />
                {item.label}
              </span>
            ))}
          </div>

          {/* OncoPrint Matrix Grid */}
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th scope="col" className="py-2 pr-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                    Gene
                  </th>
                  <th scope="col" className="py-2 pr-4 font-mono text-right whitespace-nowrap">
                    Alt %
                  </th>
                  {samples.map((s) => (
                    <th
                      key={s.id}
                      scope="col"
                      className="px-1.5 py-2 text-center font-mono text-[10px] font-semibold text-slate-700 whitespace-nowrap"
                      title={s.sourceFile}
                    >
                      {s.caseId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rankedGenes.map((row) => (
                  <tr key={row.gene}>
                    <td className="py-1.5 pr-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.gene}
                    </td>
                    <td className="py-1.5 pr-4 text-right font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                      {row.pct}%
                    </td>
                    {samples.map((s) => {
                      const cell = s.variantsByGene[row.gene] || null;
                      const isSel =
                        selectedCell &&
                        cell &&
                        selectedCell.caseId === cell.caseId &&
                        selectedCell.gene === cell.gene;
                      return (
                        <td key={`${row.gene}-${s.id}`} className="px-1 py-1 text-center">
                          <button
                            type="button"
                            disabled={!cell}
                            onClick={() => cell && setSelectedCell(cell)}
                            title={
                              cell
                                ? `${cell.caseId} · ${cell.gene} ${cell.hgvs} (${cell.tierLabel})`
                                : `${s.caseId} · ${row.gene}: Wild-Type`
                            }
                            aria-label={
                              cell
                                ? `Inspect ${cell.gene} in ${cell.caseId}: ${cell.tierLabel}`
                                : `${row.gene} wild-type in ${s.caseId}`
                            }
                            className={`h-6 w-full min-w-[44px] transition-opacity ${
                              cell ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                            } ${isSel ? 'ring-2 ring-[#2563EB] ring-offset-1' : ''}`}
                            style={{backgroundColor: cellColor(cell ? cell.tierNum : null)}}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Selected Cell Detail Strip */}
          {selectedCell && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="font-semibold text-slate-900">{selectedCell.caseId}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-semibold text-[#2563EB]">{selectedCell.gene}</span>
                  <span className="text-slate-800">{selectedCell.hgvs}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-semibold text-slate-900">{selectedCell.tierLabel}</span>
                </div>
                <p className="font-mono text-[11px] text-slate-500">
                  {selectedCell.sourceFile} · ACMG Codes: [{selectedCell.acmgCodes.join(', ') || 'None'}]
                </p>
              </div>
              {selectedCell.recordId && (
                <button
                  type="button"
                  onClick={() => {
                    const rec = cases.find((c) => c.id === selectedCell.recordId);
                    if (rec) onOpenCase(rec);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Case
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
