import {useEffect, useMemo, useState} from 'react';
import {BookOpen, ExternalLink, Globe, Play} from 'lucide-react';
import {AlphaGenomeEffectsChart, GnomadAfChart} from './EvidenceCharts';
import {CodonMicroscopeStrip} from './CodonMicroscopeStrip';
import {GeneLollipopPlot, type PlottedVariantPoint} from './GeneLollipopPlot';
import {PathwayNetworkMap} from './PathwayNetworkMap';
import {ProteinViewer3D} from './ProteinViewer3D';
import {PubMedEvidencePanel} from './PubMedEvidencePanel';
import {extractProteinChange, getGeneArchitecture} from '../data/geneDomains';
import {
  safeClinVarUrl,
  safeGnomadUrl,
  safeLitVarUrl,
  safePubMedUrl,
  safeUcscBrowserUrl,
} from '../utils/externalLinks';
import type {
  GnomadSubCounts,
  VariantClassification,
  VariantEvidenceEntry,
} from '../types';

interface EvidencePreviewSectionProps {
  evidence: VariantEvidenceEntry[];
  classifications?: VariantClassification[];
  assembly?: string;
  isLoading: boolean;
  canRun?: boolean;
  onRun?: () => void;
  onGoToInput?: () => void;
}

function formatNumber(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US');
}

function formatAf(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  if (val === 0) return '0';
  if (val < 0.0001) return val.toExponential(3);
  return val.toFixed(6);
}

function getSigClass(sig: string): string {
  const s = sig.toLowerCase();
  if (s.includes('pathogenic')) return 'text-red-800 font-semibold';
  if (s.includes('benign')) return 'text-emerald-800 font-semibold';
  return 'text-amber-800 font-semibold';
}

function renderGnomadRow(label: string, block: GnomadSubCounts | null) {
  return (
    <tr key={label}>
      <td className="py-2 pr-4 font-medium text-slate-700 whitespace-nowrap">{label}</td>
      <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-900">
        {block ? formatNumber(block.ac) : '—'}
      </td>
      <td className="py-2 pr-4 text-right font-mono tabular-nums text-slate-900">
        {block ? formatNumber(block.an) : '—'}
      </td>
      <td className="py-2 text-right font-mono tabular-nums text-slate-900">
        {block ? formatAf(block.af) : '—'}
      </td>
    </tr>
  );
}

export function EvidencePreviewSection({
  evidence,
  classifications = [],
  assembly = 'GRCh38',
  isLoading,
  canRun = false,
  onRun,
  onGoToInput,
}: EvidencePreviewSectionProps) {
  const classificationByVariant = useMemo(() => {
    const map = new Map<string, VariantClassification>();
    for (const c of classifications) {
      map.set(c.variant, c);
      if (c.id) map.set(c.id, c);
    }
    return map;
  }, [classifications]);

  const defaultSelectedPoint = useMemo<PlottedVariantPoint | null>(() => {
    const ev = evidence[0];
    if (!ev) return null;
    const cls =
      (ev.variantKey ? classificationByVariant.get(ev.variantKey) : undefined) ||
      classificationByVariant.get(ev.variant);
    const matchedCv = ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
    const gene =
      (cls?.gene && cls.gene !== 'UNKNOWN' ? cls.gene : matchedCv?.genes[0]) || 'GENOMIC LOCUS';
    const arch = getGeneArchitecture(gene);
    const hgvs = cls?.hgvs || matchedCv?.title || `${ev.chrom}:g.${ev.pos}${ev.ref}>${ev.alt}`;
    const parsed = extractProteinChange(hgvs, ev.pos, arch);
    const domainHit = arch.domains.find(
      (d) => parsed.aaPosition >= d.startAa && parsed.aaPosition <= d.endAa,
    );
    const ag = ev.alphaGenome || cls?.alphaGenome;
    return {
      id: ev.variantKey || ev.variant,
      variant: ev.variant,
      gene,
      hgvs,
      aaPosition: parsed.aaPosition,
      proteinLabel: parsed.label,
      tierNumber: typeof cls?.tierNumber === 'number' ? cls.tierNumber : 3,
      tierLabel: cls?.tier || 'Tier 3 · VUS',
      confidence: cls?.confidence ?? 0.5,
      domainName: domainHit ? domainHit.name : 'Inter-domain linker',
      isHotspot: arch.hotspots.some((h) => Math.abs(h - parsed.aaPosition) <= 3),
      alphaGenomeScore: ag?.max_abs_score ?? 0,
      alphaGenomeMode: ag?.mode || 'fallback_no_key',
      clinvarSig: matchedCv?.clinical_significance || 'No ClinVar record',
    };
  }, [evidence, classificationByVariant]);

  const [selectedLollipop, setSelectedLollipop] = useState<PlottedVariantPoint | null>(null);

  useEffect(() => {
    setSelectedLollipop(defaultSelectedPoint);
  }, [defaultSelectedPoint]);

  const active3DVariant = selectedLollipop || defaultSelectedPoint;

  const activeClassification = useMemo(() => {
    if (!active3DVariant) return classifications[0] || null;
    return (
      classificationByVariant.get(active3DVariant.id) ||
      classificationByVariant.get(active3DVariant.variant) ||
      classifications[0] ||
      null
    );
  }, [active3DVariant, classificationByVariant, classifications]);

  const activeEvidenceEntry = useMemo(() => {
    if (!active3DVariant) return evidence[0] || null;
    return (
      evidence.find(
        (e) =>
          (e.variantKey && e.variantKey === active3DVariant.id) ||
          e.variant === active3DVariant.variant,
      ) ||
      evidence[0] ||
      null
    );
  }, [active3DVariant, evidence]);

  const handleSelectByVariantId = (variantId: string) => {
    const cls = classificationByVariant.get(variantId);
    const ev =
      evidence.find((e) => e.variantKey === variantId || e.variant === cls?.variant) ||
      evidence[0];
    if (!ev) return;
    const matchedCv = ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
    const gene =
      (cls?.gene && cls.gene !== 'UNKNOWN' ? cls.gene : matchedCv?.genes[0]) || 'GENOMIC LOCUS';
    const arch = getGeneArchitecture(gene);
    const hgvs = cls?.hgvs || matchedCv?.title || `${ev.chrom}:g.${ev.pos}${ev.ref}>${ev.alt}`;
    const parsed = extractProteinChange(hgvs, ev.pos, arch);
    const domainHit = arch.domains.find(
      (d) => parsed.aaPosition >= d.startAa && parsed.aaPosition <= d.endAa,
    );
    const ag = ev.alphaGenome || cls?.alphaGenome;
    setSelectedLollipop({
      id: ev.variantKey || ev.variant,
      variant: ev.variant,
      gene,
      hgvs,
      aaPosition: parsed.aaPosition,
      proteinLabel: parsed.label,
      tierNumber: typeof cls?.tierNumber === 'number' ? cls.tierNumber : 3,
      tierLabel: cls?.tier || 'Tier 3 · VUS',
      confidence: cls?.confidence ?? 0.5,
      domainName: domainHit ? domainHit.name : 'Inter-domain linker',
      isHotspot: arch.hotspots.some((h) => Math.abs(h - parsed.aaPosition) <= 3),
      alphaGenomeScore: ag?.max_abs_score ?? 0,
      alphaGenomeMode: ag?.mode || 'fallback_no_key',
      clinvarSig: matchedCv?.clinical_significance || 'No ClinVar record',
    });
  };

  return (
    <section
      id="evidence-preview"
      aria-labelledby="evidence-preview-heading"
    >
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2
            id="evidence-preview-heading"
            className="text-xl font-semibold tracking-tight text-slate-900"
          >
            03. Evidence Preview
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Checks each variant against ClinVar clinical assertions, gnomAD r4 population frequencies, and AlphaGenome regulatory scores.
          </p>
        </div>
        {evidence.length > 0 && (
          <div className="text-xs font-mono text-slate-500 tabular-nums">
            <span>{evidence.length} {evidence.length === 1 ? 'locus' : 'loci'}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Dataset: gnomad_r4</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="border border-slate-200 bg-white px-6 py-8 text-sm text-slate-600">
          Querying NCBI ClinVar E-utilities and gnomAD r4 GraphQL API…
        </div>
      ) : evidence.length === 0 ? (
        <div className="border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            {canRun ? 'Ready to run Evidence Lookup' : 'No VCF file loaded yet'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {canRun
              ? 'Start this step to retrieve real-time NCBI ClinVar summaries and gnomAD r4 genome/exome allele counts.'
              : 'Upload a .vcf file or load sample demo.vcf in Step 1 before fetching live evidence.'}
          </p>
          <div className="mt-5 flex justify-center">
            {canRun && onRun ? (
              <button
                type="button"
                onClick={onRun}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Evidence Lookup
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
        <div className="space-y-6">
          {/* Interactive Gene & Domain Lollipop Track */}
          <GeneLollipopPlot
            evidence={evidence}
            classifications={classifications}
            selectedVariantId={active3DVariant?.id ?? null}
            onSelectVariant={setSelectedLollipop}
          />

          {/* DNA-to-Protein Zoom Microscope Strip */}
          <CodonMicroscopeStrip
            classification={activeClassification}
            evidenceEntry={activeEvidenceEntry}
          />

          {/* Interactive 3D Protein Structure & Mutation Viewer */}
          <ProteinViewer3D selectedVariant={active3DVariant} />

          {/* Oncology Signaling & Synthetic-Lethality Pathway Network */}
          {classifications.length > 0 && (
            <PathwayNetworkMap
              classifications={classifications}
              selectedVariantId={activeClassification?.id ?? null}
              onSelectVariant={handleSelectByVariantId}
            />
          )}

          {/* Live PubMed Literature & PS3/PS4 Evidence Synthesizer */}
          <PubMedEvidencePanel classification={activeClassification} />

          {/* Population Allele Frequency Log-Scale Comparison Chart */}
          <GnomadAfChart evidence={evidence} />

          {evidence.map((entry) => {
            const gnomadUrl = safeGnomadUrl(entry.gnomad.variant_id);
            const matchedClassification =
              (entry.variantKey ? classificationByVariant.get(entry.variantKey) : undefined) ||
              classificationByVariant.get(entry.variant);
            const alphaGenome = entry.alphaGenome || matchedClassification?.alphaGenome;
            const matchedClinVar =
              entry.clinvar.records.find((r) => r.matches_allele) || entry.clinvar.records[0];
            const geneSymbol =
              matchedClassification?.gene || matchedClinVar?.genes[0] || '';
            const hgvsText = matchedClassification?.hgvs || matchedClinVar?.title || '';

            const pubmedUrl = safePubMedUrl({
              gene: geneSymbol,
              variant: entry.variant,
              hgvs: hgvsText,
            });
            const litvarUrl = safeLitVarUrl({
              gene: geneSymbol,
              variant: entry.variant,
              hgvs: hgvsText,
            });
            const ucscUrl = safeUcscBrowserUrl({
              chrom: entry.chrom,
              pos: entry.pos,
              assembly,
            });

            const totalAc =
              (entry.gnomad.genome?.ac ?? 0) + (entry.gnomad.exome?.ac ?? 0);
            const totalAn =
              (entry.gnomad.genome?.an ?? 0) + (entry.gnomad.exome?.an ?? 0);
            const totalBlock: GnomadSubCounts | null =
              entry.gnomad.found && totalAn > 0
                ? {ac: totalAc, an: totalAn, af: totalAc / totalAn}
                : null;

            return (
              <div
                key={entry.variant}
                className="border border-slate-200 bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <h3 className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {entry.variant}
                    </h3>
                    {geneSymbol && geneSymbol !== 'UNKNOWN' && (
                      <span className="font-mono text-xs font-medium text-[#2563EB]">
                        {geneSymbol}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={pubmedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-blue-700 hover:underline underline-offset-2"
                      >
                        <BookOpen className="h-3 w-3" aria-hidden="true" />
                        PubMed
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                      <a
                        href={litvarUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-blue-700 hover:underline underline-offset-2"
                      >
                        LitVar 2
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                      {ucscUrl && (
                        <a
                          href={ucscUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-blue-700 hover:underline underline-offset-2"
                        >
                          <Globe className="h-3 w-3" aria-hidden="true" />
                          UCSC ({assembly === 'GRCh37' ? 'hg19' : 'hg38'})
                          <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <span className="hidden text-slate-300 sm:inline" aria-hidden="true">|</span>

                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>ClinVar {entry.clinvar.durationMs} ms</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>gnomAD {entry.gnomad.durationMs} ms</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                  {/* Left: ClinVar */}
                  <div className="p-5 lg:col-span-7">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-900">
                        ClinVar (NCBI E-utilities)
                      </h4>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {entry.clinvar.query} · {entry.clinvar.count} total
                      </span>
                    </div>

                    {entry.clinvar.error ? (
                      <p className="text-xs text-red-700">{entry.clinvar.error}</p>
                    ) : entry.clinvar.records.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No ClinVar submissions found at this GRCh38 coordinate.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 text-xs">
                        {entry.clinvar.records.map((rec) => {
                          const cvUrl = safeClinVarUrl(rec.uid);
                          return (
                            <li key={rec.uid} className="py-3 first:pt-0 last:pb-0">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                <div className="font-medium text-slate-900">
                                  {cvUrl ? (
                                    <a
                                      href={cvUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline underline-offset-2"
                                    >
                                      {rec.accession || `UID ${rec.uid}`}
                                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span className="font-mono">{rec.accession || rec.uid}</span>
                                  )}
                                  {rec.matches_allele && (
                                    <span className="ml-2 text-[11px] font-normal text-emerald-800">
                                      · Exact allele match
                                    </span>
                                  )}
                                </div>
                                <span className={getSigClass(rec.clinical_significance)}>
                                  {rec.clinical_significance}
                                </span>
                              </div>

                              <p className="mt-1 font-mono text-[11px] text-slate-700">
                                {rec.title}
                              </p>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                                {rec.genes.length > 0 && <span>Gene: {rec.genes.join(', ')}</span>}
                                {rec.review_status && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{rec.review_status}</span>
                                  </>
                                )}
                                {rec.last_evaluated && rec.last_evaluated !== '1/01/01 00:00' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      Evaluated {rec.last_evaluated.split(' ')[0]}
                                    </span>
                                  </>
                                )}
                              </div>

                              {rec.traits.length > 0 && (
                                <p className="mt-1 text-[11px] text-slate-600">
                                  Traits: {rec.traits.join(', ')}
                                </p>
                              )}

                              {rec.canonical_spdi && (
                                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                  SPDI: {rec.canonical_spdi}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* Right: gnomAD r4 */}
                  <div className="p-5 lg:col-span-5">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-900">
                        gnomAD r4 (Population Frequency)
                      </h4>
                      {gnomadUrl ? (
                        <a
                          href={gnomadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-blue-700 hover:underline underline-offset-2"
                        >
                          {entry.gnomad.variant_id}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-500">
                          {entry.gnomad.variant_id}
                        </span>
                      )}
                    </div>

                    {entry.gnomad.error ? (
                      <p className="text-xs text-red-700">{entry.gnomad.error}</p>
                    ) : !entry.gnomad.found ? (
                      <p className="text-xs text-slate-500">
                        Variant not observed in dataset <span className="font-mono">gnomad_r4</span>.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="min-w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th scope="col" className="pb-2 pr-4 font-medium">Subset</th>
                              <th scope="col" className="pb-2 pr-4 text-right font-medium">AC</th>
                              <th scope="col" className="pb-2 pr-4 text-right font-medium">AN</th>
                              <th scope="col" className="pb-2 text-right font-medium">AF</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {renderGnomadRow('Genome', entry.gnomad.genome)}
                            {renderGnomadRow('Exome', entry.gnomad.exome)}
                            {totalBlock && renderGnomadRow('Total (sum)', totalBlock)}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                {/* AlphaGenome Regulatory Effects Diverging Bar Chart */}
                {alphaGenome && alphaGenome.top_effects.length > 0 && (
                  <AlphaGenomeEffectsChart
                    variantLabel={entry.variant}
                    alphaGenome={alphaGenome}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
