import {useMemo, useState} from 'react';
import {GitBranch, Sparkles, Target} from 'lucide-react';
import type {VariantClassification} from '../types';

interface PathwayNode {
  id: string;
  label: string;
  pathway: 'HRR' | 'P53' | 'MAPK_PI3K' | 'MMR';
  x: number;
  y: number;
  kind: 'gene' | 'therapy';
  role: string;
  targetMechanism?: string;
}

interface PathwayEdge {
  from: string;
  to: string;
  style?: 'solid' | 'synthetic';
}

const PATHWAY_NODES: PathwayNode[] = [
  // Track 1: Homologous Recombination Repair (HRR)
  {id: 'ATM', label: 'ATM', pathway: 'HRR', x: 75, y: 58, kind: 'gene', role: 'DNA double-strand break sensor kinase'},
  {id: 'CHEK2', label: 'CHEK2', pathway: 'HRR', x: 195, y: 58, kind: 'gene', role: 'Checkpoint effector signaling to BRCA1 & p53'},
  {id: 'BRCA1', label: 'BRCA1', pathway: 'HRR', x: 320, y: 58, kind: 'gene', role: 'HRR scaffold & DNA end-resection complex'},
  {id: 'PALB2', label: 'PALB2', pathway: 'HRR', x: 445, y: 58, kind: 'gene', role: 'Bridges BRCA1 and BRCA2 onto chromatin'},
  {id: 'BRCA2', label: 'BRCA2', pathway: 'HRR', x: 570, y: 58, kind: 'gene', role: 'Loads RAD51 onto single-stranded DNA breaks'},
  {
    id: 'PARP_SL',
    label: 'PARP Inhibitor',
    pathway: 'HRR',
    x: 745,
    y: 58,
    kind: 'therapy',
    role: 'Synthetic Lethality Target (Olaparib / Talazoparib)',
    targetMechanism: 'Blocks single-strand break repair; lethal in HRR-deficient cells harboring pathogenic BRCA1/2 or PALB2 loss.',
  },

  // Track 2: p53 Genomic Stability Checkpoint
  {id: 'MDM2', label: 'MDM2', pathway: 'P53', x: 135, y: 146, kind: 'gene', role: 'E3 ubiquitin ligase regulating p53 turnover'},
  {id: 'TP53', label: 'TP53', pathway: 'P53', x: 320, y: 146, kind: 'gene', role: 'Master tumor suppressor controlling G1 arrest & apoptosis'},
  {id: 'CDKN1A', label: 'p21 / G1 Arrest', pathway: 'P53', x: 515, y: 146, kind: 'gene', role: 'Downstream CDK inhibitor enforcing cell-cycle pause'},
  {
    id: 'WEE1_SL',
    label: 'p53 / WEE1 Axis',
    pathway: 'P53',
    x: 745,
    y: 146,
    kind: 'therapy',
    role: 'G2/M Vulnerability & p53 Reactivator Trials',
    targetMechanism: 'TP53-deficient tumors rely on G2/M checkpoint (WEE1/ATR) or conformation-stabilizing reactivators (e.g. Y220C).',
  },

  // Track 3: MAPK / PI3K Oncogenic Signaling
  {id: 'EGFR', label: 'EGFR', pathway: 'MAPK_PI3K', x: 75, y: 238, kind: 'gene', role: 'Receptor tyrosine kinase driving proliferation'},
  {id: 'KRAS', label: 'KRAS', pathway: 'MAPK_PI3K', x: 220, y: 218, kind: 'gene', role: 'GTPase molecular switch activating RAF-MEK-ERK'},
  {id: 'BRAF', label: 'BRAF', pathway: 'MAPK_PI3K', x: 365, y: 218, kind: 'gene', role: 'Serine/threonine kinase in MAPK cascade'},
  {id: 'PIK3CA', label: 'PIK3CA', pathway: 'MAPK_PI3K', x: 295, y: 274, kind: 'gene', role: 'p110α catalytic subunit of PI3K/AKT/mTOR axis'},
  {id: 'ERBB2', label: 'ERBB2', pathway: 'MAPK_PI3K', x: 515, y: 244, kind: 'gene', role: 'HER2 receptor dimerization & kinase driver'},
  {
    id: 'TKI_SL',
    label: 'Kinase / MAPK TKI',
    pathway: 'MAPK_PI3K',
    x: 745,
    y: 238,
    kind: 'therapy',
    role: 'Targeted Kinase Inhibition (Osimertinib / BRAF+MEK / Alpelisib)',
    targetMechanism: 'Direct inhibition of mutant oncogenic kinases or allele-specific KRAS G12C lock-in.',
  },

  // Track 4: DNA Mismatch Repair (MMR)
  {id: 'MLH1', label: 'MLH1', pathway: 'MMR', x: 195, y: 334, kind: 'gene', role: 'MutL homolog 1 mismatch repair core complex'},
  {id: 'MSH2', label: 'MSH2', pathway: 'MMR', x: 365, y: 334, kind: 'gene', role: 'MutS homolog 2 mismatch recognition sensor'},
  {id: 'MSI_H', label: 'dMMR / Neoantigens', pathway: 'MMR', x: 540, y: 334, kind: 'gene', role: 'Microsatellite instability & elevated tumor mutation burden'},
  {
    id: 'PD1_SL',
    label: 'PD-1 Blockade',
    pathway: 'MMR',
    x: 745,
    y: 334,
    kind: 'therapy',
    role: 'Tumor-Agnostic Checkpoint Immunotherapy (Pembrolizumab)',
    targetMechanism: 'dMMR/MSI-H tumors display high neoantigen load, conferring durable sensitivity to PD-1/PD-L1 blockade.',
  },
];

const PATHWAY_EDGES: PathwayEdge[] = [
  {from: 'ATM', to: 'CHEK2'},
  {from: 'CHEK2', to: 'BRCA1'},
  {from: 'CHEK2', to: 'TP53'},
  {from: 'BRCA1', to: 'PALB2'},
  {from: 'PALB2', to: 'BRCA2'},
  {from: 'BRCA2', to: 'PARP_SL', style: 'synthetic'},
  {from: 'MDM2', to: 'TP53'},
  {from: 'TP53', to: 'CDKN1A'},
  {from: 'CDKN1A', to: 'WEE1_SL', style: 'synthetic'},
  {from: 'EGFR', to: 'KRAS'},
  {from: 'EGFR', to: 'PIK3CA'},
  {from: 'KRAS', to: 'BRAF'},
  {from: 'BRAF', to: 'ERBB2'},
  {from: 'PIK3CA', to: 'ERBB2'},
  {from: 'ERBB2', to: 'TKI_SL', style: 'synthetic'},
  {from: 'MLH1', to: 'MSH2'},
  {from: 'MSH2', to: 'MSI_H'},
  {from: 'MSI_H', to: 'PD1_SL', style: 'synthetic'},
];

function getTierNumber(c: VariantClassification): number {
  if (typeof c.tierNumber === 'number') return c.tierNumber;
  const t = c.tier.toLowerCase();
  if (t.includes('tier 5') || (t.includes('pathogenic') && !t.includes('likely'))) return 5;
  if (t.includes('tier 4') || t.includes('likely pathogenic')) return 4;
  if (t.includes('tier 2') || t.includes('likely benign')) return 2;
  if (t.includes('tier 1') || t.includes('benign')) return 1;
  return 3;
}

function tierColors(tierNum: number): {fill: string; stroke: string; text: string; label: string} {
  if (tierNum === 5) return {fill: '#FEF2F2', stroke: '#DC2626', text: '#991B1B', label: 'Tier 5 Pathogenic'};
  if (tierNum === 4) return {fill: '#FFF7ED', stroke: '#EA580C', text: '#9A3412', label: 'Tier 4 Likely Pathogenic'};
  if (tierNum === 3) return {fill: '#FFFBEB', stroke: '#D97706', text: '#92400E', label: 'Tier 3 VUS'};
  return {fill: '#ECFDF5', stroke: '#059669', text: '#065F46', label: 'Tier 1–2 Benign'};
}

interface PathwayNetworkMapProps {
  classifications: VariantClassification[];
  selectedVariantId?: string | null;
  onSelectVariant?: (variantId: string) => void;
}

export function PathwayNetworkMap({
  classifications,
  selectedVariantId,
  onSelectVariant,
}: PathwayNetworkMapProps) {
  const variantsByGene = useMemo(() => {
    const map: Record<string, VariantClassification[]> = {};
    for (const c of classifications) {
      const g = (c.gene || '').trim().toUpperCase();
      if (!g || g === 'UNKNOWN') continue;
      if (!map[g]) map[g] = [];
      map[g].push(c);
    }
    return map;
  }, [classifications]);

  const activePathways = useMemo(() => {
    const active = new Set<string>();
    for (const node of PATHWAY_NODES) {
      if (node.kind === 'gene' && variantsByGene[node.id]?.length) {
        active.add(node.pathway);
      }
    }
    return active;
  }, [variantsByGene]);

  const defaultSelectedNodeId = useMemo(() => {
    if (selectedVariantId) {
      const found = classifications.find((c) => c.id === selectedVariantId);
      const gene = found?.gene?.trim().toUpperCase();
      if (gene && PATHWAY_NODES.some((n) => n.id === gene)) return gene;
    }
    const firstMutated = PATHWAY_NODES.find((n) => n.kind === 'gene' && variantsByGene[n.id]?.length);
    return firstMutated?.id || 'TP53';
  }, [selectedVariantId, classifications, variantsByGene]);

  const [selectedNodeId, setSelectedNodeId] = useState<string>(defaultSelectedNodeId);
  const selectedNode =
    PATHWAY_NODES.find((n) => n.id === selectedNodeId) ||
    PATHWAY_NODES.find((n) => n.id === defaultSelectedNodeId) ||
    PATHWAY_NODES[0];

  const nodeMap = useMemo(() => {
    const m: Record<string, PathwayNode> = {};
    for (const n of PATHWAY_NODES) m[n.id] = n;
    return m;
  }, []);

  const nodeVariants = variantsByGene[selectedNode.id] || [];
  const otherGenes = Object.keys(variantsByGene).filter(
    (g) => !PATHWAY_NODES.some((n) => n.id === g),
  );

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Interactive Oncology Signaling &amp; Synthetic-Lethality Network
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Maps detected variants onto core DNA repair, checkpoint, proliferation, and mismatch-repair axes. Click any node to inspect therapeutic vulnerability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-red-600 bg-red-50" />
            P / LP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-amber-600 bg-amber-50" />
            VUS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-[#2563EB] bg-blue-50" />
            Lit Therapy Target
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Interactive SVG Pathway Graph */}
        <div className="overflow-x-auto p-4 lg:col-span-8 lg:border-r lg:border-slate-200">
          <svg
            viewBox="0 0 855 385"
            className="h-auto w-full min-w-[660px]"
            role="img"
            aria-label="Molecular signaling pathway and synthetic lethality map"
          >
            {/* Subtle pathway lane backdrops */}
            {[
              {y: 18, h: 78, title: 'DNA DAMAGE REPAIR (HRR)', active: activePathways.has('HRR')},
              {y: 108, h: 76, title: 'p53 CELL-CYCLE CHECKPOINT', active: activePathways.has('P53')},
              {y: 194, h: 100, title: 'MAPK / PI3K PROLIFERATION', active: activePathways.has('MAPK_PI3K')},
              {y: 302, h: 68, title: 'MISMATCH REPAIR (MMR)', active: activePathways.has('MMR')},
            ].map((lane) => (
              <g key={lane.title}>
                <rect
                  x={10}
                  y={lane.y}
                  width={835}
                  height={lane.h}
                  fill={lane.active ? '#F8FAFF' : '#F8FAFC'}
                  stroke={lane.active ? '#BFDBFE' : '#E2E8F0'}
                  strokeWidth={1}
                />
                <text
                  x={20}
                  y={lane.y + 14}
                  fontSize="9"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  fontWeight={600}
                  fill={lane.active ? '#1D4ED8' : '#64748B'}
                >
                  {lane.title}
                </text>
              </g>
            ))}

            {/* Edges */}
            {PATHWAY_EDGES.map((edge, idx) => {
              const src = nodeMap[edge.from];
              const dst = nodeMap[edge.to];
              if (!src || !dst) return null;
              const isActive = activePathways.has(src.pathway) && activePathways.has(dst.pathway);
              return (
                <line
                  key={`${edge.from}-${edge.to}-${idx}`}
                  x1={src.x}
                  y1={src.y}
                  x2={dst.x}
                  y2={dst.y}
                  stroke={
                    edge.style === 'synthetic'
                      ? isActive
                        ? '#2563EB'
                        : '#94A3B8'
                      : isActive
                        ? '#3B82F6'
                        : '#CBD5E1'
                  }
                  strokeWidth={isActive ? 2 : 1.25}
                  strokeDasharray={edge.style === 'synthetic' ? '5 3' : undefined}
                />
              );
            })}

            {/* Nodes */}
            {PATHWAY_NODES.map((node) => {
              const matched = variantsByGene[node.id] || [];
              const maxTier = matched.reduce((acc, v) => Math.max(acc, getTierNumber(v)), 0);
              const isSelected = selectedNode.id === node.id;
              const isTherapyLit = node.kind === 'therapy' && activePathways.has(node.pathway);

              let fill = '#FFFFFF';
              let stroke = '#CBD5E1';
              let textColor = '#334155';
              let strokeWidth = 1.25;

              if (node.kind === 'therapy') {
                fill = isTherapyLit ? '#EFF6FF' : '#F8FAFC';
                stroke = isTherapyLit ? '#2563EB' : '#CBD5E1';
                textColor = isTherapyLit ? '#1E40AF' : '#64748B';
                strokeWidth = isTherapyLit ? 2 : 1.25;
              } else if (matched.length > 0) {
                const c = tierColors(maxTier);
                fill = c.fill;
                stroke = c.stroke;
                textColor = c.text;
                strokeWidth = 2;
              }

              if (isSelected) {
                strokeWidth = 2.75;
              }

              const boxW = node.kind === 'therapy' ? 132 : 92;
              const boxH = 34;

              return (
                <g
                  key={node.id}
                  onClick={() => {
                    setSelectedNodeId(node.id);
                    if (matched.length > 0 && onSelectVariant) {
                      onSelectVariant(matched[0].id);
                    }
                  }}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${node.label} pathway node`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedNodeId(node.id);
                    }
                  }}
                >
                  <rect
                    x={node.x - boxW / 2}
                    y={node.y - boxH / 2}
                    width={boxW}
                    height={boxH}
                    rx={2}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                  />
                  <text
                    x={node.x}
                    y={node.y + (matched.length > 0 ? -1 : 4)}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fontWeight={matched.length > 0 || isTherapyLit ? 700 : 500}
                    fill={textColor}
                  >
                    {node.label}
                  </text>
                  {matched.length > 0 && (
                    <text
                      x={node.x}
                      y={node.y + 11}
                      textAnchor="middle"
                      fontSize="9"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                      fill={textColor}
                    >
                      {matched.length} var · T{maxTier}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Node Inspector Side Panel */}
        <div className="flex flex-col justify-between bg-slate-50/70 p-5 lg:col-span-4">
          <div className="space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-slate-900">
                  {selectedNode.label}
                </span>
                <span className="font-mono text-[11px] text-[#2563EB]">
                  {selectedNode.kind === 'therapy' ? 'Therapeutic Node' : `${selectedNode.pathway} Axis`}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {selectedNode.role}
              </p>
            </div>

            {selectedNode.targetMechanism && (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <Target className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                  Synthetic-Lethality / Actionability
                </div>
                <p className="text-xs leading-relaxed text-slate-700">
                  {selectedNode.targetMechanism}
                </p>
              </div>
            )}

            {selectedNode.kind === 'gene' && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Case Variants in {selectedNode.label}
                </p>
                {nodeVariants.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Wild-type in this VCF sample (no variants detected in {selectedNode.label}).
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 border border-slate-200 bg-white">
                    {nodeVariants.map((v) => {
                      const t = tierColors(getTierNumber(v));
                      return (
                        <li key={v.id} className="p-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => onSelectVariant?.(v.id)}
                            className="w-full cursor-pointer text-left hover:text-[#2563EB]"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-mono font-semibold text-slate-900">
                                {v.hgvs || v.variant}
                              </span>
                              <span className="font-mono text-[11px]" style={{color: t.text}}>
                                {t.label}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {v.variant} · [{v.acmgCodes.join(', ') || 'No codes'}]
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 border-t border-slate-200 pt-3 text-[11px] text-slate-500 space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
              Active Perturbed Pathways:{' '}
              <span className="font-mono text-slate-900">
                {activePathways.size > 0 ? Array.from(activePathways).join(', ') : 'None mapped'}
              </span>
            </div>
            {otherGenes.length > 0 && (
              <p>
                Additional sample genes outside core 4-axis map:{' '}
                <span className="font-mono text-slate-700">{otherGenes.join(', ')}</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
