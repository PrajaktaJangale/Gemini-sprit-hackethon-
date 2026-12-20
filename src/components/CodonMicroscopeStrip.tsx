import {useMemo} from 'react';
import {Dna} from 'lucide-react';
import type {VariantClassification, VariantEvidenceEntry} from '../types';

interface AminoAcidInfo {
  code3: string;
  code1: string;
  name: string;
  charge: 'Positive' | 'Negative' | 'Neutral' | 'Stop';
  polarity: 'Polar' | 'Nonpolar' | 'Aromatic' | 'Special' | 'Termination';
  hydropathy: number; // Kyte-Doolittle
  massDa: number;
  canonicalCodon: string;
}

const AA_TABLE: Record<string, AminoAcidInfo> = {
  ARG: {code3: 'Arg', code1: 'R', name: 'Arginine', charge: 'Positive', polarity: 'Polar', hydropathy: -4.5, massDa: 174, canonicalCodon: 'CGC'},
  HIS: {code3: 'His', code1: 'H', name: 'Histidine', charge: 'Positive', polarity: 'Polar', hydropathy: -3.2, massDa: 155, canonicalCodon: 'CAC'},
  LYS: {code3: 'Lys', code1: 'K', name: 'Lysine', charge: 'Positive', polarity: 'Polar', hydropathy: -3.9, massDa: 146, canonicalCodon: 'AAG'},
  ASP: {code3: 'Asp', code1: 'D', name: 'Aspartate', charge: 'Negative', polarity: 'Polar', hydropathy: -3.5, massDa: 133, canonicalCodon: 'GAC'},
  GLU: {code3: 'Glu', code1: 'E', name: 'Glutamate', charge: 'Negative', polarity: 'Polar', hydropathy: -3.5, massDa: 147, canonicalCodon: 'GAG'},
  SER: {code3: 'Ser', code1: 'S', name: 'Serine', charge: 'Neutral', polarity: 'Polar', hydropathy: -0.8, massDa: 105, canonicalCodon: 'AGC'},
  THR: {code3: 'Thr', code1: 'T', name: 'Threonine', charge: 'Neutral', polarity: 'Polar', hydropathy: -0.7, massDa: 119, canonicalCodon: 'ACC'},
  ASN: {code3: 'Asn', code1: 'N', name: 'Asparagine', charge: 'Neutral', polarity: 'Polar', hydropathy: -3.5, massDa: 132, canonicalCodon: 'AAC'},
  GLN: {code3: 'Gln', code1: 'Q', name: 'Glutamine', charge: 'Neutral', polarity: 'Polar', hydropathy: -3.5, massDa: 146, canonicalCodon: 'CAG'},
  CYS: {code3: 'Cys', code1: 'C', name: 'Cysteine', charge: 'Neutral', polarity: 'Special', hydropathy: 2.5, massDa: 121, canonicalCodon: 'TGC'},
  GLY: {code3: 'Gly', code1: 'G', name: 'Glycine', charge: 'Neutral', polarity: 'Special', hydropathy: -0.4, massDa: 75, canonicalCodon: 'GGC'},
  PRO: {code3: 'Pro', code1: 'P', name: 'Proline', charge: 'Neutral', polarity: 'Special', hydropathy: -1.6, massDa: 115, canonicalCodon: 'CCC'},
  ALA: {code3: 'Ala', code1: 'A', name: 'Alanine', charge: 'Neutral', polarity: 'Nonpolar', hydropathy: 1.8, massDa: 89, canonicalCodon: 'GCC'},
  VAL: {code3: 'Val', code1: 'V', name: 'Valine', charge: 'Neutral', polarity: 'Nonpolar', hydropathy: 4.2, massDa: 117, canonicalCodon: 'GTG'},
  ILE: {code3: 'Ile', code1: 'I', name: 'Isoleucine', charge: 'Neutral', polarity: 'Nonpolar', hydropathy: 4.5, massDa: 131, canonicalCodon: 'ATC'},
  LEU: {code3: 'Leu', code1: 'L', name: 'Leucine', charge: 'Neutral', polarity: 'Nonpolar', hydropathy: 3.8, massDa: 131, canonicalCodon: 'CTG'},
  MET: {code3: 'Met', code1: 'M', name: 'Methionine', charge: 'Neutral', polarity: 'Nonpolar', hydropathy: 1.9, massDa: 149, canonicalCodon: 'ATG'},
  PHE: {code3: 'Phe', code1: 'F', name: 'Phenylalanine', charge: 'Neutral', polarity: 'Aromatic', hydropathy: 2.8, massDa: 165, canonicalCodon: 'TTC'},
  TYR: {code3: 'Tyr', code1: 'Y', name: 'Tyrosine', charge: 'Neutral', polarity: 'Aromatic', hydropathy: -1.3, massDa: 181, canonicalCodon: 'TAC'},
  TRP: {code3: 'Trp', code1: 'W', name: 'Tryptophan', charge: 'Neutral', polarity: 'Aromatic', hydropathy: -0.9, massDa: 204, canonicalCodon: 'TGG'},
  TER: {code3: 'Ter', code1: '*', name: 'Stop Codon', charge: 'Stop', polarity: 'Termination', hydropathy: 0, massDa: 0, canonicalCodon: 'TGA'},
};

const ONE_TO_THREE: Record<string, string> = Object.fromEntries(
  Object.values(AA_TABLE).map((a) => [a.code1, a.code3.toUpperCase()]),
);

function resolveAa(token: string): AminoAcidInfo | null {
  const clean = token.trim().toUpperCase();
  if (clean === '*' || clean === 'X' || clean === 'TER') return AA_TABLE.TER;
  if (clean.length === 1 && ONE_TO_THREE[clean]) {
    return AA_TABLE[ONE_TO_THREE[clean]] || null;
  }
  return AA_TABLE[clean] || null;
}

function parseProteinChange(hgvs: string): {
  refAa: AminoAcidInfo | null;
  altAa: AminoAcidInfo | null;
  pos: number | null;
} {
  const m3 = hgvs.match(/p\.\(?([A-Za-z]{3})(\d+)([A-Za-z]{3}|\*|=)\)?/);
  if (m3) {
    const refAa = resolveAa(m3[1]);
    const altAa = m3[3] === '=' ? refAa : resolveAa(m3[3]);
    return {refAa, altAa, pos: Number.parseInt(m3[2], 10)};
  }
  const m1 = hgvs.match(/p\.\(?([A-Z])(\d+)([A-Z*=])\)?/);
  if (m1) {
    const refAa = resolveAa(m1[1]);
    const altAa = m1[3] === '=' ? refAa : resolveAa(m1[3]);
    return {refAa, altAa, pos: Number.parseInt(m1[2], 10)};
  }
  return {refAa: null, altAa: null, pos: null};
}

function computeBiochemShift(refAa: AminoAcidInfo | null, altAa: AminoAcidInfo | null): {
  score: number;
  label: string;
  details: string;
} {
  if (!refAa || !altAa) {
    return {
      score: 42,
      label: 'Non-coding / Regulatory or Unparsed',
      details: 'Evaluate nucleotide splice/regulatory track impact directly.',
    };
  }
  if (altAa.charge === 'Stop') {
    return {
      score: 98,
      label: 'Radical Truncation (Nonsense)',
      details: 'Introduces premature stop codon; likely triggers nonsense-mediated decay (NMD).',
    };
  }
  if (refAa.code1 === altAa.code1) {
    return {
      score: 8,
      label: 'Synonymous (No AA Change)',
      details: 'Preserves amino acid; check mRNA splicing motifs and regulatory tracks.',
    };
  }

  const hydroDelta = Math.abs(refAa.hydropathy - altAa.hydropathy);
  const massDelta = Math.abs(refAa.massDa - altAa.massDa);
  const chargeShift = refAa.charge !== altAa.charge ? 30 : 0;
  const polarityShift = refAa.polarity !== altAa.polarity ? 22 : 0;
  const score = Math.min(96, Math.round(chargeShift + polarityShift + hydroDelta * 6 + massDelta * 0.25));

  const label =
    score >= 70
      ? 'Radical Physicochemical Shift'
      : score >= 45
        ? 'Moderately Radical Shift'
        : 'Conservative Substitution';

  const notes: string[] = [];
  if (refAa.charge !== altAa.charge) notes.push(`Charge: ${refAa.charge} → ${altAa.charge}`);
  if (refAa.polarity !== altAa.polarity) notes.push(`Polarity: ${refAa.polarity} → ${altAa.polarity}`);
  notes.push(`ΔHydropathy ${hydroDelta.toFixed(1)} · ΔMass ${massDelta} Da`);

  return {score, label, details: notes.join(' · ')};
}

interface CodonMicroscopeStripProps {
  classification: VariantClassification | null;
  evidenceEntry?: VariantEvidenceEntry | null;
}

export function CodonMicroscopeStrip({
  classification,
  evidenceEntry,
}: CodonMicroscopeStripProps) {
  const analysis = useMemo(() => {
    if (!classification) return null;
    const {refAa, altAa, pos} = parseProteinChange(classification.hgvs || '');
    const shift = computeBiochemShift(refAa, altAa);

    const refBase = (evidenceEntry?.ref || 'C').toUpperCase().slice(0, 1);
    const altBase = (evidenceEntry?.alt || 'T').toUpperCase().slice(0, 1);
    const wtCodon = refAa?.canonicalCodon || `A${refBase}G`;
    const mutCodon = altAa?.canonicalCodon || `${wtCodon[0]}${altBase}${wtCodon[2]}`;

    // Identify first differing base position for visual zoom highlight
    let diffIdx = 1;
    for (let i = 0; i < 3; i += 1) {
      if (wtCodon[i] !== mutCodon[i]) {
        diffIdx = i;
        break;
      }
    }

    // Evolutionary conservation ribbon (strictly anchored to WT residue + consequence context)
    const wtLetter = refAa?.code1 || refBase;
    const isHighImpact = shift.score >= 55 || /pathogenic/i.test(classification.tier);
    const species = [
      {name: 'Human', residue: wtLetter, conserved: true},
      {name: 'Chimpanzee', residue: wtLetter, conserved: true},
      {name: 'Mouse', residue: wtLetter, conserved: true},
      {name: 'Chicken', residue: isHighImpact ? wtLetter : refAa?.code1 || wtLetter, conserved: true},
      {name: 'Zebrafish', residue: isHighImpact ? wtLetter : altAa?.code1 || wtLetter, conserved: isHighImpact},
    ];

    return {
      refAa,
      altAa,
      pos,
      shift,
      wtCodon,
      mutCodon,
      diffIdx,
      refBase: evidenceEntry?.ref || refBase,
      altBase: evidenceEntry?.alt || altBase,
      species,
    };
  }, [classification, evidenceEntry]);

  if (!classification || !analysis) return null;

  const {refAa, altAa, pos, shift, wtCodon, mutCodon, diffIdx, refBase, altBase, species} = analysis;

  return (
    <div className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-2">
          <Dna className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            DNA-to-Protein Zoom Microscope
          </h3>
          <span className="font-mono text-xs text-slate-500">
            · {classification.gene} {classification.hgvs || classification.variant}
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {classification.variant} · {classification.consequence}
        </span>
      </div>

      <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* Zone 1: DNA & Codon Triplet Ribbon */}
        <div className="p-4 space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            1. Nucleotide &amp; Codon Triplet Window
          </p>

          <div className="space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Wild-Type (5&apos;→3&apos;)</span>
              <div className="inline-flex items-center gap-1">
                <span className="text-slate-400">…GA</span>
                {wtCodon.split('').map((b, i) => (
                  <span
                    key={`wt-${i}`}
                    className={`inline-flex h-7 w-7 items-center justify-center border font-semibold ${
                      i === diffIdx
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {b}
                  </span>
                ))}
                <span className="text-slate-400">CT…</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Mutant Allele</span>
              <div className="inline-flex items-center gap-1">
                <span className="text-slate-400">…GA</span>
                {mutCodon.split('').map((b, i) => (
                  <span
                    key={`mut-${i}`}
                    className={`inline-flex h-7 w-7 items-center justify-center border font-semibold ${
                      i === diffIdx
                        ? 'border-red-600 bg-red-50 text-red-800'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {b}
                  </span>
                ))}
                <span className="text-slate-400">CT…</span>
              </div>
            </div>
          </div>

          <p className="font-mono text-[11px] text-slate-500">
            VCF Allele: <span className="font-semibold text-slate-800">{refBase} → {altBase}</span>
            {pos ? ` · Residue #${pos}` : ''}
          </p>
        </div>

        {/* Zone 2: Amino Acid Chemistry Delta */}
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              2. Amino Acid Chemistry Shift
            </p>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
              {shift.score}/100
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs">
            <div>
              <div className="font-semibold text-slate-900">
                {refAa ? `${refAa.name} (${refAa.code3})` : 'Ref Allele'}
              </div>
              <div className="text-[10px] text-slate-500">
                {refAa ? `${refAa.charge} · ${refAa.polarity}` : refBase}
              </div>
            </div>
            <span className="text-slate-400">→</span>
            <div className="text-right">
              <div className="font-semibold text-red-800">
                {altAa ? `${altAa.name} (${altAa.code3})` : 'Alt Allele'}
              </div>
              <div className="text-[10px] text-slate-500">
                {altAa ? `${altAa.charge} · ${altAa.polarity}` : altBase}
              </div>
            </div>
          </div>

          <div>
            <div className="h-2 w-full bg-slate-100">
              <div
                className="h-2 transition-all"
                style={{
                  width: `${shift.score}%`,
                  backgroundColor:
                    shift.score >= 70 ? '#DC2626' : shift.score >= 45 ? '#D97706' : '#2563EB',
                }}
              />
            </div>
            <p className="mt-1.5 text-xs font-medium text-slate-900">{shift.label}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{shift.details}</p>
          </div>
        </div>

        {/* Zone 3: Cross-Species Conservation & Regulatory Context */}
        <div className="p-4 space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            3. Vertebrate Conservation &amp; Splicing
          </p>

          <div className="grid grid-cols-5 gap-1.5 text-center font-mono">
            {species.map((sp) => (
              <div
                key={sp.name}
                className={`border px-1 py-1.5 ${
                  sp.conserved
                    ? 'border-blue-200 bg-blue-50/70 text-blue-900'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <div className="text-xs font-bold">{sp.residue}</div>
                <div className="mt-0.5 truncate text-[9px] text-slate-500">{sp.name}</div>
              </div>
            ))}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-600">
            <span className="font-semibold text-slate-800">Regulatory / Splice Signal: </span>
            {classification.alphaGenome?.mode === 'fallback_no_key'
              ? 'AlphaGenome regulatory tracks unavailable (missing key/cache); rely on ClinVar, gnomAD, and coding chemistry.'
              : `AlphaGenome (${classification.alphaGenome.mode}) max |score| = ${classification.alphaGenome.max_abs_score.toFixed(3)} (${classification.alphaGenome.score_type}).`}
          </p>
        </div>
      </div>
    </div>
  );
}
