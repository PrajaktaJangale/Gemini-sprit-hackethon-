export interface ProteinDomain {
  name: string;
  shortName: string;
  startAa: number;
  endAa: number;
  color: string;
  isActiveSite?: boolean;
  description: string;
}

export interface GeneArchitecture {
  symbol: string;
  proteinName: string;
  uniprotId: string;
  lengthAa: number;
  exons: number;
  domains: ProteinDomain[];
  hotspots: number[];
}

const CURATED_GENES: Record<string, GeneArchitecture> = {
  TP53: {
    symbol: 'TP53',
    proteinName: 'Cellular tumor antigen p53',
    uniprotId: 'P04637',
    lengthAa: 393,
    exons: 11,
    hotspots: [175, 245, 248, 249, 273, 282],
    domains: [
      {
        name: 'Transactivation Domain (TAD1/2)',
        shortName: 'TAD',
        startAa: 1,
        endAa: 67,
        color: '#64748B',
        description: 'Recruits transcriptional coactivators (p300/CBP) and MDM2.',
      },
      {
        name: 'Proline-Rich Region',
        shortName: 'PRR',
        startAa: 68,
        endAa: 98,
        color: '#94A3B8',
        description: 'Stabilizes p53 conformation and apoptotic signaling.',
      },
      {
        name: 'DNA-Binding Domain (Core)',
        shortName: 'DNA-Binding Core',
        startAa: 102,
        endAa: 292,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Sequence-specific DNA binding groove; harbors >80% of tumor-associated missense mutations.',
      },
      {
        name: 'Tetramerization Domain',
        shortName: 'TET',
        startAa: 325,
        endAa: 356,
        color: '#0D9488',
        description: 'Mediates active p53 homotetramer assembly.',
      },
      {
        name: 'C-Terminal Regulatory Domain',
        shortName: 'CTD',
        startAa: 363,
        endAa: 393,
        color: '#475569',
        description: 'Non-specific DNA binding and post-translational modification hub.',
      },
    ],
  },
  BRCA1: {
    symbol: 'BRCA1',
    proteinName: 'Breast cancer type 1 susceptibility protein',
    uniprotId: 'P38398',
    lengthAa: 1863,
    exons: 24,
    hotspots: [61, 1699, 1775, 1813],
    domains: [
      {
        name: 'RING Finger Domain',
        shortName: 'RING',
        startAa: 1,
        endAa: 109,
        color: '#2563EB',
        isActiveSite: true,
        description: 'BARD1 heterodimerization and E3 ubiquitin ligase catalytic core.',
      },
      {
        name: 'DNA-Binding & RAD51 Interaction',
        shortName: 'RAD51 / DNA',
        startAa: 452,
        endAa: 1079,
        color: '#0D9488',
        description: 'Binds branched DNA structures and coordinates homologous recombination.',
      },
      {
        name: 'Serine Cluster Domain',
        shortName: 'SCD',
        startAa: 1280,
        endAa: 1524,
        color: '#64748B',
        description: 'Phosphorylated by ATM/ATR kinases during DNA damage response.',
      },
      {
        name: 'BRCT Tandem Repeats',
        shortName: 'BRCT 1/2',
        startAa: 1642,
        endAa: 1855,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Phosphopeptide recognition cleft essential for tumor suppressor function.',
      },
    ],
  },
  BRCA2: {
    symbol: 'BRCA2',
    proteinName: 'Breast cancer type 2 susceptibility protein',
    uniprotId: 'P51587',
    lengthAa: 3418,
    exons: 27,
    hotspots: [2623, 2723, 3052],
    domains: [
      {
        name: 'PALB2-Binding Domain',
        shortName: 'PALB2',
        startAa: 10,
        endAa: 40,
        color: '#0D9488',
        description: 'Anchors BRCA2 to PALB2 at sites of DNA double-strand breaks.',
      },
      {
        name: 'BRC Repeats (RAD51 Binding)',
        shortName: 'BRC1–8',
        startAa: 1002,
        endAa: 2085,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Eight conserved BRC motifs that load RAD51 onto ssDNA.',
      },
      {
        name: 'Helical & OB-Fold DNA Binding',
        shortName: 'DBD (OB1–3)',
        startAa: 2481,
        endAa: 3186,
        color: '#1D4ED8',
        isActiveSite: true,
        description: 'Single-stranded DNA binding fold critical for HR repair.',
      },
    ],
  },
  EGFR: {
    symbol: 'EGFR',
    proteinName: 'Epidermal growth factor receptor',
    uniprotId: 'P00533',
    lengthAa: 1210,
    exons: 28,
    hotspots: [719, 746, 790, 858],
    domains: [
      {
        name: 'Extracellular Ligand Binding',
        shortName: 'ECD',
        startAa: 25,
        endAa: 645,
        color: '#64748B',
        description: 'EGF/TGF-alpha binding and receptor dimerization arm.',
      },
      {
        name: 'Transmembrane Helix',
        shortName: 'TM',
        startAa: 646,
        endAa: 668,
        color: '#94A3B8',
        description: 'Single-pass transmembrane anchor.',
      },
      {
        name: 'Protein Tyrosine Kinase Domain',
        shortName: 'Kinase Core',
        startAa: 712,
        endAa: 979,
        color: '#2563EB',
        isActiveSite: true,
        description: 'ATP-binding catalytic pocket; target of Osimertinib and EGFR TKIs.',
      },
    ],
  },
  KRAS: {
    symbol: 'KRAS',
    proteinName: 'GTPase KRas',
    uniprotId: 'P01116',
    lengthAa: 189,
    exons: 5,
    hotspots: [12, 13, 61, 146],
    domains: [
      {
        name: 'P-Loop (GTP Binding)',
        shortName: 'P-Loop',
        startAa: 10,
        endAa: 17,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Phosphate-binding loop harboring G12/G13 oncogenic hotspots.',
      },
      {
        name: 'Switch I & II Effector Loops',
        shortName: 'Switch I/II',
        startAa: 30,
        endAa: 76,
        color: '#0D9488',
        isActiveSite: true,
        description: 'GTP-dependent conformational switch engaging RAF and PI3K.',
      },
      {
        name: 'G-Domain Core',
        shortName: 'G-Domain',
        startAa: 77,
        endAa: 166,
        color: '#475569',
        description: 'Guanine nucleotide binding fold.',
      },
    ],
  },
  BRAF: {
    symbol: 'BRAF',
    proteinName: 'Serine/threonine-protein kinase B-raf',
    uniprotId: 'P15056',
    lengthAa: 766,
    exons: 18,
    hotspots: [466, 469, 594, 600],
    domains: [
      {
        name: 'RAS-Binding Domain',
        shortName: 'RBD',
        startAa: 155,
        endAa: 227,
        color: '#0D9488',
        description: 'Interacts with active GTP-bound RAS at the plasma membrane.',
      },
      {
        name: 'Cysteine-Rich Domain',
        shortName: 'CRD',
        startAa: 234,
        endAa: 280,
        color: '#64748B',
        description: 'Stabilizes membrane localization and autoinhibition.',
      },
      {
        name: 'Ser/Thr Kinase Domain',
        shortName: 'Kinase Core',
        startAa: 457,
        endAa: 717,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Catalytic kinase domain containing the V600 activation segment.',
      },
    ],
  },
  PIK3CA: {
    symbol: 'PIK3CA',
    proteinName: 'PI3-kinase catalytic subunit alpha',
    uniprotId: 'P42336',
    lengthAa: 1068,
    exons: 21,
    hotspots: [542, 545, 1047],
    domains: [
      {
        name: 'Adaptor-Binding Domain',
        shortName: 'ABD',
        startAa: 16,
        endAa: 105,
        color: '#64748B',
        description: 'Binds regulatory p85 subunit.',
      },
      {
        name: 'Helical Domain',
        shortName: 'Helical',
        startAa: 517,
        endAa: 694,
        color: '#0D9488',
        isActiveSite: true,
        description: 'Harbors E542K/E545K charge-reversal hotspots.',
      },
      {
        name: 'PI3K Catalytic Kinase Domain',
        shortName: 'Kinase Core',
        startAa: 765,
        endAa: 1051,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Lipid kinase active site containing the H1047R hotspot.',
      },
    ],
  },
};

export function getGeneArchitecture(symbol: string): GeneArchitecture {
  const key = symbol.trim().toUpperCase();
  if (CURATED_GENES[key]) {
    return CURATED_GENES[key];
  }
  const clean = key && key !== 'UNKNOWN' ? key : 'GENOMIC LOCUS';
  return {
    symbol: clean,
    proteinName: `${clean} encoded polypeptide`,
    uniprotId: 'GRCh38',
    lengthAa: 600,
    exons: 12,
    hotspots: [240, 380],
    domains: [
      {
        name: 'N-Terminal Regulatory Region',
        shortName: 'N-Term',
        startAa: 20,
        endAa: 145,
        color: '#64748B',
        description: 'N-terminal signaling and interaction segment.',
      },
      {
        name: 'Conserved Functional Core',
        shortName: 'Core Domain',
        startAa: 175,
        endAa: 430,
        color: '#2563EB',
        isActiveSite: true,
        description: 'Primary conserved structural and catalytic fold.',
      },
      {
        name: 'C-Terminal Interaction Motif',
        shortName: 'C-Term',
        startAa: 465,
        endAa: 575,
        color: '#0D9488',
        description: 'C-terminal complex assembly and localization motif.',
      },
    ],
  };
}

export interface ParsedProteinChange {
  aaPosition: number;
  label: string;
  isExactProteinCoord: boolean;
}

export function extractProteinChange(
  hgvs: string,
  genomicPos: number,
  arch: GeneArchitecture,
): ParsedProteinChange {
  // Match standard 3-letter or 1-letter protein HGVS e.g. p.Arg175His, p.R175H, p.Val600Glu
  const threeLetter = hgvs.match(/p\.([A-Z][a-z]{2})(\d+)([A-Z][a-z]{2}|Ter|\*|fs|del|ins)/);
  if (threeLetter) {
    const pos = Math.min(arch.lengthAa, Math.max(1, Number.parseInt(threeLetter[2], 10)));
    return {
      aaPosition: pos,
      label: `p.${threeLetter[1]}${threeLetter[2]}${threeLetter[3]}`,
      isExactProteinCoord: true,
    };
  }
  const oneLetter = hgvs.match(/p\.([A-Z])(\d+)([A-Z\*]|fs)/);
  if (oneLetter) {
    const pos = Math.min(arch.lengthAa, Math.max(1, Number.parseInt(oneLetter[2], 10)));
    return {
      aaPosition: pos,
      label: `p.${oneLetter[1]}${oneLetter[2]}${oneLetter[3]}`,
      isExactProteinCoord: true,
    };
  }
  // Known demo TP53 chr17:7675088 C>T => p.Arg175His; chr17:7674220 C>T => p.Arg248Gln
  if (arch.symbol === 'TP53') {
    if (genomicPos === 7675088) {
      return {aaPosition: 175, label: 'p.Arg175His', isExactProteinCoord: true};
    }
    if (genomicPos === 7674220) {
      return {aaPosition: 248, label: 'p.Arg248Gln', isExactProteinCoord: true};
    }
    if (genomicPos === 7673802) {
      return {aaPosition: 273, label: 'p.Arg273His', isExactProteinCoord: true};
    }
  }
  // Deterministic proportional position along the functional region
  const frac = 0.25 + ((Math.abs(genomicPos) % 1000) / 1000) * 0.52;
  const approxAa = Math.min(arch.lengthAa - 5, Math.max(5, Math.round(arch.lengthAa * frac)));
  return {
    aaPosition: approxAa,
    label: `~AA ${approxAa}`,
    isExactProteinCoord: false,
  };
}
