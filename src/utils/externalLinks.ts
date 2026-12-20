import type {AcmgOverridesMap} from '../services/caseStore';
import type {VariantClassification} from '../types';

const VALID_CHROM_RE = /^(?:chr)?([1-9]|1[0-9]|2[0-2]|X|Y|M|MT)$/i;

export function safeClinVarUrl(uid: string): string | null {
  return /^\d+$/.test(uid)
    ? `https://www.ncbi.nlm.nih.gov/clinvar/variation/${uid}/`
    : null;
}

export function safeGnomadUrl(variantId: string): string | null {
  return /^[0-9XYMT]+-\d+-[ACGT]+-[ACGT]+$/i.test(variantId)
    ? `https://gnomad.broadinstitute.org/variant/${encodeURIComponent(variantId)}?dataset=gnomad_r4`
    : null;
}

export function safeUcscBrowserUrl(params: {
  chrom: string;
  pos: number;
  assembly?: string;
}): string | null {
  const match = params.chrom.trim().match(VALID_CHROM_RE);
  if (!match || !Number.isInteger(params.pos) || params.pos <= 0 || params.pos > 300_000_000) {
    return null;
  }
  const chrom = `chr${match[1].toUpperCase()}`;
  const db = params.assembly?.toUpperCase().includes('37') ? 'hg19' : 'hg38';
  const start = Math.max(1, params.pos - 50);
  const end = params.pos + 50;
  const position = `${chrom}:${start}-${end}`;
  return `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${db}&position=${encodeURIComponent(position)}`;
}

function extractProteinOrCdnaTerm(hgvs?: string): string {
  if (!hgvs) return '';
  const proteinMatch = hgvs.match(/\(p\.[A-Za-z0-9_*=]+\)|p\.[A-Za-z0-9_*=]+/);
  if (proteinMatch) {
    return proteinMatch[0].replace(/[()]/g, '');
  }
  const cdnaMatch = hgvs.match(/c\.[0-9_+-]+[ACGTdelinsdup>]+/);
  if (cdnaMatch) {
    return cdnaMatch[0];
  }
  return '';
}

export function safePubMedUrl(params: {
  gene?: string;
  variant: string;
  hgvs?: string;
}): string {
  const gene = (params.gene || '').replace(/[^A-Za-z0-9_-]/g, '').trim();
  const hgvsTerm = extractProteinOrCdnaTerm(params.hgvs);
  const cleanVariant = params.variant.replace(/[^A-Za-z0-9:>_ -]/g, '').trim();

  let query = '';
  if (gene && gene.toUpperCase() !== 'UNKNOWN' && hgvsTerm) {
    query = `${gene} AND "${hgvsTerm}"`;
  } else if (gene && gene.toUpperCase() !== 'UNKNOWN') {
    query = `${gene} AND "${cleanVariant}"`;
  } else {
    query = `"${cleanVariant}"`;
  }

  return `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(query)}`;
}

export function safeLitVarUrl(params: {
  gene?: string;
  variant: string;
  hgvs?: string;
}): string {
  const gene = (params.gene || '').replace(/[^A-Za-z0-9_-]/g, '').trim();
  const hgvsTerm = extractProteinOrCdnaTerm(params.hgvs);
  const cleanVariant = params.variant.replace(/[^A-Za-z0-9:>_ -]/g, '').trim();

  const query =
    gene && gene.toUpperCase() !== 'UNKNOWN' && hgvsTerm
      ? `${gene} ${hgvsTerm}`
      : gene && gene.toUpperCase() !== 'UNKNOWN'
        ? `${gene} ${cleanVariant}`
        : cleanVariant;

  return `https://www.ncbi.nlm.nih.gov/research/litvar2/?query=${encodeURIComponent(query)}`;
}

export function parseVariantCoords(variant: string): {
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
} | null {
  const match = variant
    .trim()
    .match(/^(?:chr)?([1-9]|1[0-9]|2[0-2]|X|Y|M|MT)[:\-](\d+)\s+([ACGT]+)>([ACGT]+)$/i);
  if (!match) return null;
  const pos = Number.parseInt(match[2], 10);
  if (!Number.isInteger(pos) || pos <= 0) return null;
  return {
    chrom: `chr${match[1].toUpperCase()}`,
    pos,
    ref: match[3].toUpperCase(),
    alt: match[4].toUpperCase(),
  };
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildClassificationsCsv(
  classifications: VariantClassification[],
  overrides: AcmgOverridesMap = {},
  meta?: {
    caseId?: string;
    sourceFile?: string;
    reviewStatus?: string;
    reviewerName?: string;
  },
): string {
  const headers = [
    'Case ID',
    'Source VCF',
    'Variant',
    'Assembly',
    'Gene',
    'HGVS',
    'AI Tier',
    'Effective Tier',
    'AI ACMG Codes',
    'Reviewed ACMG Codes',
    'Confidence (%)',
    'gnomAD r4 AF',
    'AlphaGenome Mode',
    'AlphaGenome Max |Score|',
    'AlphaGenome Score Type',
    'Rationale',
    'Reviewer Note',
    'Review Status',
    'Reviewer',
  ];

  const rows = classifications.map((row) => {
    const ov = overrides[row.id];
    const effectiveTier = ov ? ov.tierLabel : row.tier;
    const reviewedCodes = ov ? ov.confirmedCodes : row.acmgCodes;
    return [
      meta?.caseId || '',
      meta?.sourceFile || '',
      row.variant,
      row.assembly,
      row.gene,
      row.hgvs,
      row.tier,
      effectiveTier,
      row.acmgCodes.join('; '),
      reviewedCodes.join('; '),
      (row.confidence * 100).toFixed(1),
      row.gnomadAf,
      row.alphaGenomeMode,
      row.alphaGenome.max_abs_score.toFixed(6),
      row.alphaGenome.score_type,
      row.rationale,
      ov?.note || '',
      meta?.reviewStatus || 'pending_review',
      meta?.reviewerName || '',
    ].map(escapeCsvCell);
  });

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}
