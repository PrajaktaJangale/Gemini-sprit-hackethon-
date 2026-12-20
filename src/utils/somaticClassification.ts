import type {VariantClassification} from '../types';

export interface SomaticTierEvaluation {
  tierCode: 'Tier I-A' | 'Tier I-B' | 'Tier II-C' | 'Tier II-D' | 'Tier III' | 'Tier IV';
  tierLabel: string;
  clinicalSignificance: string;
  biomarkerNote: string;
  therapeuticAxis: string;
  toneClass: string;
}

const FDA_LEVEL1_GENES: Record<
  string,
  {therapy: string; note: string; isTumorAgnostic?: boolean}
> = {
  BRCA1: {
    therapy: 'PARP inhibitors (Olaparib, Talazoparib, Rucaparib)',
    note: 'FDA-approved HRR synthetic-lethality biomarker in breast, ovarian, pancreatic, and mCRPC.',
  },
  BRCA2: {
    therapy: 'PARP inhibitors (Olaparib, Talazoparib, Rucaparib)',
    note: 'FDA-approved HRR biomarker across multiple solid tumor indications.',
  },
  EGFR: {
    therapy: 'EGFR TKIs (Osimertinib, Amivantamab, Lazertinib)',
    note: 'FDA-approved sensitizing target in NSCLC.',
  },
  BRAF: {
    therapy: 'BRAF + MEK blockade (Dabrafenib + Trametinib)',
    note: 'FDA tumor-agnostic approval for BRAF V600E solid tumors.',
    isTumorAgnostic: true,
  },
  KRAS: {
    therapy: 'KRAS G12C inhibitors (Sotorasib, Adagrasib) / Pan-RAS trials',
    note: 'FDA-approved for KRAS G12C NSCLC/CRC; investigational trials for G12D/V.',
  },
  PIK3CA: {
    therapy: 'PI3Kα inhibitors (Alpelisib, Inavolisib)',
    note: 'FDA-approved in HR+/HER2- advanced breast cancer.',
  },
  ERBB2: {
    therapy: 'HER2 ADC / TKI (Trastuzumab deruxtecan, Tucatinib)',
    note: 'FDA-approved biomarker for HER2-mutant NSCLC and solid tumors.',
  },
  MLH1: {
    therapy: 'PD-1 checkpoint inhibitors (Pembrolizumab, Dostarlimab)',
    note: 'FDA tumor-agnostic approval for dMMR/MSI-H solid tumors.',
    isTumorAgnostic: true,
  },
  MSH2: {
    therapy: 'PD-1 checkpoint inhibitors (Pembrolizumab, Dostarlimab)',
    note: 'FDA tumor-agnostic approval for dMMR/MSI-H solid tumors.',
    isTumorAgnostic: true,
  },
  PALB2: {
    therapy: 'PARP inhibitors (Olaparib, Talazoparib)',
    note: 'FDA mCRPC HRR panel biomarker & NCCN 2A breast/pancreatic biomarker.',
  },
  ATM: {
    therapy: 'PARP (mCRPC) / ATR inhibitor clinical trials',
    note: 'FDA HRR panel gene in mCRPC; emerging ATR/DDR trial eligibility.',
  },
};

const TIER2_ONCOGENIC_GENES: Record<string, {therapy: string; note: string}> = {
  TP53: {
    therapy: 'WEE1 / ATR checkpoint trials & p53 reactivators (e.g., Rezatapopt for Y220C)',
    note: 'High-impact prognostic/diagnostic tumor suppressor; clinical trial biomarker for Y220C or synthetic-lethality protocols.',
  },
  CHEK2: {
    therapy: 'HRR-selected PARP / DDR clinical trials',
    note: 'Included in HRR biomarker panels with emerging therapeutic significance.',
  },
};

function getAcmgTierNum(v: VariantClassification, overrideTierLabel?: string): number {
  const label = (overrideTierLabel || v.tier || '').toLowerCase();
  if (label.includes('tier 5') || (label.includes('pathogenic') && !label.includes('likely'))) return 5;
  if (label.includes('tier 4') || label.includes('likely pathogenic')) return 4;
  if (label.includes('tier 2') || label.includes('likely benign')) return 2;
  if (label.includes('tier 1') || label.includes('benign')) return 1;
  return typeof v.tierNumber === 'number' ? v.tierNumber : 3;
}

export function evaluateSomaticTier(
  v: VariantClassification,
  overrideTierLabel?: string,
): SomaticTierEvaluation {
  const acmgNum = getAcmgTierNum(v, overrideTierLabel);
  const gene = (v.gene || '').trim().toUpperCase();

  // Benign / Likely Benign -> AMP/ASCO/CAP Tier IV
  if (acmgNum <= 2) {
    return {
      tierCode: 'Tier IV',
      tierLabel: 'Tier IV · Benign / Likely Benign',
      clinicalSignificance: 'Benign or Likely Benign Polymorphism',
      biomarkerNote: 'No somatic therapeutic, prognostic, or diagnostic actionability.',
      therapeuticAxis: 'None — exclude from somatic treatment selection.',
      toneClass: 'text-emerald-800',
    };
  }

  // VUS -> AMP/ASCO/CAP Tier III (Variants of Unknown Clinical Significance)
  if (acmgNum === 3) {
    const fdaMatch = FDA_LEVEL1_GENES[gene];
    return {
      tierCode: 'Tier III',
      tierLabel: 'Tier III · Uncertain Clinical Significance',
      clinicalSignificance: 'Variant of Unknown Clinical Significance (Somatic VUS)',
      biomarkerNote: fdaMatch
        ? `Occurs in actionable gene ${gene}, but functional pathogenicity is unconfirmed — do not use alone for off-label targeted therapy.`
        : 'Insufficient somatic clinical or functional evidence for actionability.',
      therapeuticAxis: fdaMatch
        ? `Consider orthogonal functional/RNA confirmation before ${fdaMatch.therapy}.`
        : 'Monitor in molecular tumor board watchlist; consider clinical trial screening if somatic loss-of-function is confirmed.',
      toneClass: 'text-amber-800',
    };
  }

  // Pathogenic / Likely Pathogenic (acmgNum 4 or 5)
  const fda = FDA_LEVEL1_GENES[gene];
  if (fda) {
    const isTier1A = acmgNum === 5;
    return {
      tierCode: isTier1A ? 'Tier I-A' : 'Tier I-B',
      tierLabel: isTier1A
        ? 'Tier I-A · Strong Clinical Significance (FDA)'
        : 'Tier I-B · Strong Clinical Significance (Guideline)',
      clinicalSignificance: 'Strong Somatic Clinical Significance',
      biomarkerNote: fda.note,
      therapeuticAxis: fda.therapy,
      toneClass: 'text-red-800',
    };
  }

  const tier2 = TIER2_ONCOGENIC_GENES[gene];
  if (tier2) {
    return {
      tierCode: 'Tier II-C',
      tierLabel: 'Tier II-C · Potential Clinical Significance',
      clinicalSignificance: 'Potential Clinical / Prognostic / Trial Significance',
      biomarkerNote: tier2.note,
      therapeuticAxis: tier2.therapy,
      toneClass: 'text-orange-800',
    };
  }

  return {
    tierCode: 'Tier II-D',
    tierLabel: 'Tier II-D · Emerging / Preclinical Significance',
    clinicalSignificance: 'Emerging Oncogenic Significance',
    biomarkerNote: `Deleterious alteration in ${gene || 'locus'} without an established FDA companion diagnostic.`,
    therapeuticAxis: 'Evaluate for basket trials or pathway-directed clinical studies.',
    toneClass: 'text-orange-800',
  };
}
