import {useMemo, useState} from 'react';
import {extractProteinChange, getGeneArchitecture} from '../data/geneDomains';
import type {
  AlphaGenomeScoreResult,
  VariantClassification,
  VariantEvidenceEntry,
} from '../types';

export interface PlottedVariantPoint {
  id: string;
  variant: string;
  gene: string;
  hgvs: string;
  aaPosition: number;
  proteinLabel: string;
  tierNumber: number;
  tierLabel: string;
  confidence: number;
  domainName: string;
  isHotspot: boolean;
  alphaGenomeScore: number;
  alphaGenomeMode: string;
  clinvarSig: string;
}

interface GeneLollipopPlotProps {
  evidence: VariantEvidenceEntry[];
  classifications: VariantClassification[];
  selectedVariantId: string | null;
  onSelectVariant: (point: PlottedVariantPoint) => void;
}

function tierColor(tierNumber: number): string {
  if (tierNumber >= 4) return '#B91C1C'; // crimson pathogenic
  if (tierNumber <= 2) return '#047857'; // emerald benign
  return '#D97706'; // amber VUS
}

function inferTierNum(c?: VariantClassification): number {
  if (!c) return 3;
  if (typeof c.tierNumber === 'number') return c.tierNumber;
  const t = c.tier.toLowerCase();
  if (t.includes('likely pathogenic')) return 4;
  if (t.includes('pathogenic')) return 5;
  if (t.includes('likely benign')) return 2;
  if (t.includes('benign')) return 1;
  return 3;
}

export function GeneLollipopPlot({
  evidence,
  classifications,
  selectedVariantId,
  onSelectVariant,
}: GeneLollipopPlotProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const groupedByGene = useMemo(() => {
    const classByKey = new Map<string, VariantClassification>();
    for (const c of classifications) {
      classByKey.set(c.variant, c);
      if (c.id) classByKey.set(c.id, c);
    }

    const groups = new Map<string, PlottedVariantPoint[]>();

    for (const ev of evidence) {
      const cls =
        (ev.variantKey ? classByKey.get(ev.variantKey) : undefined) ||
        classByKey.get(ev.variant);
      const matchedCv = ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
      const gene =
        (cls?.gene && cls.gene !== 'UNKNOWN' ? cls.gene : matchedCv?.genes[0]) || 'GENOMIC LOCUS';
      const arch = getGeneArchitecture(gene);
      const hgvs = cls?.hgvs || matchedCv?.title || `${ev.chrom}:g.${ev.pos}${ev.ref}>${ev.alt}`;
      const parsed = extractProteinChange(hgvs, ev.pos, arch);
      const domainHit = arch.domains.find(
        (d) => parsed.aaPosition >= d.startAa && parsed.aaPosition <= d.endAa,
      );
      const isHotspot = arch.hotspots.some((h) => Math.abs(h - parsed.aaPosition) <= 3);
      const ag: AlphaGenomeScoreResult | undefined = ev.alphaGenome || cls?.alphaGenome;
      const tierNum = inferTierNum(cls);

      const point: PlottedVariantPoint = {
        id: ev.variantKey || ev.variant,
        variant: ev.variant,
        gene,
        hgvs,
        aaPosition: parsed.aaPosition,
        proteinLabel: parsed.label,
        tierNumber: tierNum,
        tierLabel: cls?.tier || `Tier ${tierNum}`,
        confidence: cls?.confidence ?? 0.5,
        domainName: domainHit ? domainHit.name : 'Inter-domain linker',
        isHotspot,
        alphaGenomeScore: ag?.max_abs_score ?? 0,
        alphaGenomeMode: ag?.mode || 'fallback_no_key',
        clinvarSig: matchedCv?.clinical_significance || 'No ClinVar record',
      };

      const existing = groups.get(gene) || [];
      existing.push(point);
      groups.set(gene, existing);
    }

    return Array.from(groups.entries());
  }, [evidence, classifications]);

  const [selectedGene, setSelectedGene] = useState<string>('');
  const activeGene =
    groupedByGene.find(([g]) => g === selectedGene)?.[0] || groupedByGene[0]?.[0] || '';
  const activePoints =
    groupedByGene.find(([g]) => g === activeGene)?.[1] || [];

  if (groupedByGene.length === 0) return null;

  const arch = getGeneArchitecture(activeGene);
  const svgWidth = 860;
  const svgHeight = 200;
  const padLeft = 44;
  const padRight = 32;
  const trackWidth = svgWidth - padLeft - padRight;
  const backboneY = 122;
  const xForAa = (aa: number) =>
    padLeft + (Math.min(arch.lengthAa, Math.max(0, aa)) / arch.lengthAa) * trackWidth;

  const inspectedPoint =
    activePoints.find((p) => p.id === hoveredId) ||
    activePoints.find((p) => p.id === selectedVariantId) ||
    activePoints[0];

  const maxAg = Math.max(0.05, ...activePoints.map((p) => p.alphaGenomeScore));

  // Generate 5 evenly spaced AA ruler ticks
  const rulerTicks = [1, 0.25, 0.5, 0.75, 1].map((f, idx) =>
    idx === 0 ? 1 : Math.round(arch.lengthAa * f),
  );

  return (
    <div className="border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">
            Interactive Gene &amp; Domain Lollipop Track
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {arch.symbol} ({arch.proteinName}) · {arch.lengthAa} AA · {arch.exons} exons · UniProt{' '}
            <span className="font-mono">{arch.uniprotId}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {groupedByGene.length > 1 && (
            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5">
              {groupedByGene.map(([geneName, pts]) => (
                <button
                  key={geneName}
                  type="button"
                  onClick={() => {
                    setSelectedGene(geneName);
                    if (pts[0]) onSelectVariant(pts[0]);
                  }}
                  className={`cursor-pointer whitespace-nowrap px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                    activeGene === geneName
                      ? 'border border-slate-200 bg-white text-slate-900'
                      : 'border border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {geneName} ({pts.length})
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-700" aria-hidden="true" />
              Tier 4–5
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" />
              VUS
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-700" aria-hidden="true" />
              Tier 1–2
            </span>
          </div>
        </div>
      </div>

      {/* Responsive SVG Lollipop Track */}
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-auto w-full min-w-[600px]"
          role="img"
          aria-label={`Gene domain and variant lollipop track for ${arch.symbol}`}
        >
          {/* Exon divider subtle guide ticks */}
          {Array.from({length: arch.exons - 1}).map((_, i) => {
            const exX = padLeft + ((i + 1) / arch.exons) * trackWidth;
            return (
              <line
                key={i}
                x1={exX}
                y1={backboneY - 12}
                x2={exX}
                y2={backboneY + 12}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
            );
          })}

          {/* Polypeptide Backbone Bar */}
          <rect
            x={padLeft}
            y={backboneY - 7}
            width={trackWidth}
            height={14}
            fill="#E2E8F0"
            stroke="#CBD5E1"
            strokeWidth="1"
          />

          {/* Functional Domains */}
          {arch.domains.map((dom) => {
            const x1 = xForAa(dom.startAa);
            const w = Math.max(8, xForAa(dom.endAa) - x1);
            return (
              <g key={dom.name}>
                <rect
                  x={x1}
                  y={backboneY - 11}
                  width={w}
                  height={22}
                  fill={dom.color}
                  fillOpacity={dom.isActiveSite ? 0.92 : 0.72}
                >
                  <title>{`${dom.name} (AA ${dom.startAa}–${dom.endAa}): ${dom.description}`}</title>
                </rect>
                {w >= 46 && (
                  <text
                    x={x1 + w / 2}
                    y={backboneY + 3.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                    fontWeight="600"
                  >
                    {dom.shortName}
                  </text>
                )}
              </g>
            );
          })}

          {/* Hotspot markers along bottom edge */}
          {arch.hotspots.map((aa) => {
            const hx = xForAa(aa);
            return (
              <polygon
                key={aa}
                points={`${hx},${backboneY + 13} ${hx - 3.5},${backboneY + 19} ${hx + 3.5},${backboneY + 19}`}
                fill="#94A3B8"
              >
                <title>{`Known oncology hotspot residue AA ${aa}`}</title>
              </polygon>
            );
          })}

          {/* Amino Acid Scale Ruler */}
          <line
            x1={padLeft}
            y1={174}
            x2={padLeft + trackWidth}
            y2={174}
            stroke="#CBD5E1"
            strokeWidth="1"
          />
          {rulerTicks.map((aa, i) => {
            const tx = xForAa(aa);
            return (
              <g key={`${aa}-${i}`}>
                <line x1={tx} y1={170} x2={tx} y2={178} stroke="#94A3B8" strokeWidth="1" />
                <text
                  x={tx}
                  y={192}
                  textAnchor={i === 0 ? 'start' : i === rulerTicks.length - 1 ? 'end' : 'middle'}
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {aa} AA
                </text>
              </g>
            );
          })}

          {/* AlphaGenome impact spikes below backbone + Variant Lollipop pins above */}
          {activePoints.map((pt, idx) => {
            const px = xForAa(pt.aaPosition);
            const stemHeight = 36 + Math.round(pt.confidence * 34) + (idx % 2) * 10;
            const pinY = backboneY - 12 - stemHeight;
            const color = tierColor(pt.tierNumber);
            const isSelected = inspectedPoint?.id === pt.id;
            const agSpikeLen =
              pt.alphaGenomeScore > 0
                ? Math.max(8, Math.round((pt.alphaGenomeScore / maxAg) * 32))
                : 0;

            return (
              <g
                key={pt.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(pt.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectVariant(pt)}
              >
                {/* AlphaGenome impact spike below backbone */}
                {agSpikeLen > 0 && (
                  <g>
                    <line
                      x1={px}
                      y1={backboneY + 12}
                      x2={px}
                      y2={backboneY + 12 + agSpikeLen}
                      stroke="#2563EB"
                      strokeWidth="3"
                    />
                    <circle cx={px} cy={backboneY + 12 + agSpikeLen} r={2.5} fill="#2563EB" />
                  </g>
                )}

                {/* Lollipop stem */}
                <line
                  x1={px}
                  y1={backboneY - 11}
                  x2={px}
                  y2={pinY + 7}
                  stroke={isSelected ? '#0F172A' : '#64748B'}
                  strokeWidth={isSelected ? 2 : 1.5}
                />

                {/* Selection ring */}
                {isSelected && (
                  <circle
                    cx={px}
                    cy={pinY}
                    r={11}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="2"
                  />
                )}

                {/* Lollipop head */}
                <circle
                  cx={px}
                  cy={pinY}
                  r={7}
                  fill={color}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />

                {/* Label above pin */}
                <text
                  x={px}
                  y={Math.max(14, pinY - 14)}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize="10.5"
                  fontFamily="IBM Plex Mono, monospace"
                  fontWeight={isSelected ? '700' : '500'}
                >
                  {pt.proteinLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected / Hovered Variant Inspection Strip */}
      {inspectedPoint && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono font-semibold text-slate-900">
              {inspectedPoint.variant}
            </span>
            <span className="font-mono text-[#2563EB] font-medium">
              {inspectedPoint.proteinLabel}
            </span>
            <span className="text-slate-600">
              Domain: <span className="font-medium text-slate-900">{inspectedPoint.domainName}</span>
            </span>
            {inspectedPoint.isHotspot && (
              <span className="font-mono text-[11px] font-semibold text-red-800">
                ▲ Known Hotspot
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-600 tabular-nums">
            <span>{inspectedPoint.tierLabel}</span>
            <span aria-hidden="true">·</span>
            <span>ClinVar: {inspectedPoint.clinvarSig}</span>
            <span aria-hidden="true">·</span>
            <span>
              AG ({inspectedPoint.alphaGenomeMode}): {inspectedPoint.alphaGenomeScore.toFixed(4)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
