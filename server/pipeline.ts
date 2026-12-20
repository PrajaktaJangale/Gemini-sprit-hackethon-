import {GoogleGenAI} from '@google/genai';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CLINVAR_ESEARCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi';
const CLINVAR_ESUMMARY_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi';
const GNOMAD_API_URL = 'https://gnomad.broadinstitute.org/api';
const GNOMAD_DATASET = 'gnomad_r4';
const INGEST_LIMIT = 5;
const UPSTREAM_TIMEOUT_MS = 9000;
const MAX_STAGE_A_TURNS = 6;

const ALPHAGENOME_SCRIPT_PATH = path.resolve(ROOT_DIR, 'app', 'alphagenome_agent.py');
const ALPHAGENOME_CACHE_DIR = path.resolve(ROOT_DIR, 'samples', 'cache');
const ALPHAGENOME_FALLBACK_NOTE =
  'ALPHAGENOME_API_KEY not configured; treated as missing computational evidence';

const VALID_CHROM_RE = /^(?:[1-9]|1[0-9]|2[0-2]|X|Y|M|MT)$/i;
const VALID_ALLELE_RE = /^[ACGT]+$/i;

const GNOMAD_QUERY = `
query VariantEvidence($variantId: String!) {
  variant(variantId: $variantId, dataset: gnomad_r4) {
    variant_id
    genome {
      ac
      an
      af
    }
    exome {
      ac
      an
      af
    }
  }
}
`;

export const SYSTEM_INSTRUCTION = `You are a clinical-genomics research assistant classifying human GRCh38 variants using ACMG/AMP 2015 standards (research use only; not a clinical diagnosis).

Mandatory evidence rules:
1. Treat AlphaGenome strictly as computational evidence (PP3 / BP4 supporting level) only. Never elevate an AlphaGenome score alone to strong or moderate functional evidence (PS3/PM1).
2. If alphagenome_mode is "fallback_no_key", do NOT fabricate, infer, or estimate splice or regulatory scores. Treat computational AlphaGenome evidence as missing, and keep variants with conflicting or thin evidence at Tier 3 (VUS).
3. Ground every ACMG code (e.g., PVS1, PS1, PM1, PM2, PP3, PP5, BA1, BS1, BP4) strictly in the fetched ClinVar, gnomAD r4, and AlphaGenome outputs.
4. Use the 5-tier ACMG scale consistently:
   - Tier 5: Pathogenic
   - Tier 4: Likely Pathogenic
   - Tier 3: VUS (Variant of Uncertain Significance)
   - Tier 2: Likely Benign
   - Tier 1: Benign
5. Confidence must be a calibrated float in [0.0, 1.0] reflecting evidence strength and completeness.`;

export type AlphaGenomeMode = 'live' | 'cache' | 'fallback_no_key';

export interface ParsedVariantRecord {
  chrom: string;
  pos: number;
  id: string;
  ref: string;
  alt: string;
  qual: string;
  filter: string;
  info: string;
}

export interface ClinVarRecord {
  uid: string;
  accession: string;
  title: string;
  genes: string[];
  canonical_spdi: string;
  clinical_significance: string;
  review_status: string;
  last_evaluated: string;
  traits: string[];
  matches_allele: boolean;
}

export interface ClinVarEvidence {
  source: 'clinvar';
  query: string;
  count: number;
  records: ClinVarRecord[];
  durationMs: number;
  error: string | null;
}

export interface GnomadSubCounts {
  ac: number | null;
  an: number | null;
  af: number | null;
}

export interface GnomadEvidence {
  source: 'gnomad';
  dataset: string;
  variant_id: string;
  found: boolean;
  genome: GnomadSubCounts | null;
  exome: GnomadSubCounts | null;
  durationMs: number;
  error: string | null;
}

export interface AlphaGenomeEffect {
  output_type?: string;
  gene_symbol?: string;
  track_name?: string;
  ontology_curie?: string;
  raw_score?: number | null;
  quantile_score?: number | null;
  [key: string]: unknown;
}

export interface AlphaGenomeScoreResult {
  mode: AlphaGenomeMode;
  max_abs_score: number;
  score_type: string;
  note?: string;
  top_effects: AlphaGenomeEffect[];
  durationMs: number;
}

export interface VariantEvidenceEntry {
  variant: string;
  variantKey: string;
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
  clinvar: ClinVarEvidence;
  gnomad: GnomadEvidence;
  alphaGenome?: AlphaGenomeScoreResult;
}

export interface TraceVariantMode {
  variant: string;
  variantKey: string;
  mode: AlphaGenomeMode;
  maxAbsScore: number;
  scoreType: string;
}

export interface AgentTraceStep {
  step: number;
  stage: string;
  agent: string;
  variantKey: string;
  mode: string;
  elapsedSeconds: number;
  durationMs: number;
  status: string;
  summary: string;
  details: string;
  variantModes?: TraceVariantMode[];
}

export interface BatchACMGResult {
  variant: string;
  gene: string;
  acmg_codes: string[];
  tier: number;
  classification: string;
  rationale: string;
  confidence: number;
  alphagenome_mode: AlphaGenomeMode;
}

const DEFAULT_DEMO_VARIANT: ParsedVariantRecord = {
  chrom: 'chr17',
  pos: 7675088,
  id: '.',
  ref: 'C',
  alt: 'T',
  qual: '.',
  filter: 'PASS',
  info: 'GENOME=GRCh38;SYMBOL=TP53',
};

let cachedAi: GoogleGenAI | null = null;
function getGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  }
  return cachedAi;
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
let resolvedFallbackModel: string | null = null;

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (resolvedFallbackModel && configured === DEFAULT_GEMINI_MODEL) {
    return resolvedFallbackModel;
  }
  return configured;
}

function isUnavailableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b404\b|NOT_FOUND|no longer available/i.test(msg);
}

function normalizeChrom(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.toLowerCase().startsWith('chr')) {
    return `chr${cleaned.slice(3).toUpperCase()}`;
  }
  return `chr${cleaned.toUpperCase()}`;
}

function bareChrom(raw: string): string {
  const cleaned = raw.trim();
  const bare = cleaned.toLowerCase().startsWith('chr') ? cleaned.slice(3) : cleaned;
  return bare.toUpperCase();
}

function makeVariantKey(chrom: string, pos: number, ref: string, alt: string): string {
  return `${normalizeChrom(chrom)}-${pos}-${ref.trim().toUpperCase()}-${alt.trim().toUpperCase()}`;
}

function makeVariantDisplay(chrom: string, pos: number, ref: string, alt: string): string {
  return `${normalizeChrom(chrom)}:${pos} ${ref.trim().toUpperCase()}>${alt.trim().toUpperCase()}`;
}

export function parseVcfContent(
  rawText: string,
  limit = INGEST_LIMIT,
): {
  assembly: string;
  variants: ParsedVariantRecord[];
} {
  const lines = rawText.split(/\r?\n/);
  let assembly = 'GRCh38';
  const variants: ParsedVariantRecord[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('##')) {
      const refMatch = line.match(/##reference=.*?(GRCh3[78]|hg(?:19|38))/i);
      if (refMatch) {
        const token = refMatch[1].toUpperCase();
        assembly = token === 'HG19' ? 'GRCh37' : token === 'HG38' ? 'GRCh38' : refMatch[1];
      }
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    const cols = rawLine.replace(/\r?\n$/, '').split('\t');
    if (cols.length < 5) continue;

    const chrom = normalizeChrom(cols[0]);
    const pos = Number.parseInt(cols[1], 10);
    if (!Number.isInteger(pos) || pos <= 0) continue;

    const id = cols[2]?.trim() || '.';
    const ref = cols[3]?.trim().toUpperCase() || '';
    const altList = (cols[4] || '')
      .split(',')
      .map((a) => a.trim().toUpperCase())
      .filter(Boolean);
    const qual = cols[5]?.trim() || '.';
    const filter = cols[6]?.trim() || '.';
    const info = cols[7]?.trim() || '.';

    if (!ref || altList.length === 0) continue;

    for (const alt of altList) {
      variants.push({chrom, pos, id, ref, alt, qual, filter, info});
      if (variants.length >= limit) {
        return {assembly, variants};
      }
    }
  }

  return {assembly, variants};
}

function normalizeAlphaGenomeMode(mode: unknown): AlphaGenomeMode {
  if (mode === 'live' || mode === 'cache' || mode === 'fallback_no_key') {
    return mode;
  }
  return 'fallback_no_key';
}

function fallbackAlphaGenomeResult(durationMs: number): AlphaGenomeScoreResult {
  return {
    mode: 'fallback_no_key',
    max_abs_score: 0.0,
    score_type: 'unavailable',
    note: ALPHAGENOME_FALLBACK_NOTE,
    top_effects: [],
    durationMs,
  };
}

function loadAlphaGenomeCacheNode(
  chrom: string,
  pos: number,
  ref: string,
  alt: string,
  durationMs: number,
): AlphaGenomeScoreResult | null {
  const bare = bareChrom(chrom);
  const norm = normalizeChrom(chrom);
  const refUp = ref.trim().toUpperCase();
  const altUp = alt.trim().toUpperCase();

  if (
    !VALID_CHROM_RE.test(bare) ||
    !Number.isInteger(pos) ||
    pos <= 0 ||
    !VALID_ALLELE_RE.test(refUp) ||
    !VALID_ALLELE_RE.test(altUp)
  ) {
    return null;
  }

  const candidates = [
    `${norm}-${pos}-${refUp}-${altUp}.json`,
    `${bare}-${pos}-${refUp}-${altUp}.json`,
  ];

  for (const candidateName of candidates) {
    const resolved = path.resolve(ALPHAGENOME_CACHE_DIR, candidateName);
    if (!resolved.startsWith(ALPHAGENOME_CACHE_DIR + path.sep)) {
      continue;
    }
    if (!fs.existsSync(resolved)) {
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      return {
        mode: 'cache',
        max_abs_score:
          typeof parsed.max_abs_score === 'number' && Number.isFinite(parsed.max_abs_score)
            ? parsed.max_abs_score
            : 0.0,
        score_type: typeof parsed.score_type === 'string' ? parsed.score_type : 'cached',
        note: typeof parsed.note === 'string' ? parsed.note : undefined,
        top_effects: Array.isArray(parsed.top_effects)
          ? (parsed.top_effects as AlphaGenomeEffect[])
          : [],
        durationMs,
      };
    } catch {
      continue;
    }
  }

  return null;
}

async function scoreAlphaGenome(
  chrom: string,
  pos: number,
  ref: string,
  alt: string,
): Promise<AlphaGenomeScoreResult> {
  const started = Date.now();
  const bare = bareChrom(chrom);
  const norm = normalizeChrom(chrom);
  const refUp = ref.trim().toUpperCase();
  const altUp = alt.trim().toUpperCase();

  if (
    !VALID_CHROM_RE.test(bare) ||
    !Number.isInteger(pos) ||
    pos <= 0 ||
    !VALID_ALLELE_RE.test(refUp) ||
    !VALID_ALLELE_RE.test(altUp)
  ) {
    return fallbackAlphaGenomeResult(Math.max(1, Date.now() - started));
  }

  if (fs.existsSync(ALPHAGENOME_SCRIPT_PATH)) {
    try {
      const {stdout} = await execFileAsync(
        'python3',
        [ALPHAGENOME_SCRIPT_PATH, norm, String(pos), refUp, altUp],
        {
          timeout: 15000,
          maxBuffer: 1024 * 1024,
          env: process.env,
        },
      );
      const parsed = JSON.parse(stdout.trim()) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          mode: normalizeAlphaGenomeMode(parsed.mode),
          max_abs_score:
            typeof parsed.max_abs_score === 'number' && Number.isFinite(parsed.max_abs_score)
              ? parsed.max_abs_score
              : 0.0,
          score_type: typeof parsed.score_type === 'string' ? parsed.score_type : 'unavailable',
          note: typeof parsed.note === 'string' ? parsed.note : undefined,
          top_effects: Array.isArray(parsed.top_effects)
            ? (parsed.top_effects as AlphaGenomeEffect[])
            : [],
          durationMs: Math.max(1, Date.now() - started),
        };
      }
    } catch {
      // Fall back to Node cache/fallback check below.
    }
  }

  const elapsed = Math.max(1, Date.now() - started);
  const cached = loadAlphaGenomeCacheNode(norm, pos, refUp, altUp, elapsed);
  if (cached) return cached;
  return fallbackAlphaGenomeResult(elapsed);
}

function spdiMatchesAllele(canonicalSpdi: string, pos: number, ref: string, alt: string): boolean {
  if (!canonicalSpdi) return false;
  const parts = canonicalSpdi.split(':');
  if (parts.length !== 4) return false;
  const spdiPos = Number.parseInt(parts[1], 10);
  const spdiRef = parts[2].toUpperCase();
  const spdiAlt = parts[3].toUpperCase();
  return spdiPos === pos - 1 && spdiRef === ref.toUpperCase() && spdiAlt === alt.toUpperCase();
}

async function fetchClinVarEvidence(
  chrom: string,
  pos: number,
  ref: string,
  alt: string,
): Promise<ClinVarEvidence> {
  const started = Date.now();
  const bare = bareChrom(chrom);
  const queryTerm = `${bare}[chr] AND ${pos}[chrpos38]`;

  if (!VALID_CHROM_RE.test(bare) || !Number.isInteger(pos) || pos <= 0) {
    return {
      source: 'clinvar',
      query: queryTerm,
      count: 0,
      records: [],
      durationMs: Date.now() - started,
      error: 'Invalid GRCh38 chromosome or position.',
    };
  }

  try {
    const searchUrl = new URL(CLINVAR_ESEARCH_URL);
    searchUrl.searchParams.set('db', 'clinvar');
    searchUrl.searchParams.set('term', queryTerm);
    searchUrl.searchParams.set('retmode', 'json');
    searchUrl.searchParams.set('retmax', '10');

    const searchResp = await fetch(searchUrl, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {Accept: 'application/json'},
    });
    if (!searchResp.ok) {
      throw new Error(`esearch HTTP ${searchResp.status}`);
    }
    const searchData = (await searchResp.json()) as {
      esearchresult?: {idlist?: string[]; count?: string};
    };

    const idList = (searchData.esearchresult?.idlist || [])
      .map((id) => String(id))
      .filter((id) => /^\d+$/.test(id));
    const totalCount =
      Number.parseInt(searchData.esearchresult?.count || String(idList.length), 10) || 0;

    if (idList.length === 0) {
      return {
        source: 'clinvar',
        query: queryTerm,
        count: totalCount,
        records: [],
        durationMs: Date.now() - started,
        error: null,
      };
    }

    const summaryUrl = new URL(CLINVAR_ESUMMARY_URL);
    summaryUrl.searchParams.set('db', 'clinvar');
    summaryUrl.searchParams.set('id', idList.join(','));
    summaryUrl.searchParams.set('retmode', 'json');

    const summaryResp = await fetch(summaryUrl, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {Accept: 'application/json'},
    });
    if (!summaryResp.ok) {
      throw new Error(`esummary HTTP ${summaryResp.status}`);
    }
    const summaryData = (await summaryResp.json()) as {
      result?: Record<string, Record<string, unknown>>;
    };

    const resultMap = summaryData.result || {};
    const records: ClinVarRecord[] = [];

    for (const uid of idList) {
      const entry = resultMap[uid];
      if (!entry || typeof entry !== 'object') continue;

      const germline = (entry.germline_classification || {}) as {
        description?: string;
        review_status?: string;
        last_evaluated?: string;
        trait_set?: Array<{trait_name?: string}>;
      };
      const variationSet = Array.isArray(entry.variation_set) ? entry.variation_set : [];
      const firstVar =
        variationSet[0] && typeof variationSet[0] === 'object'
          ? (variationSet[0] as {canonical_spdi?: string})
          : {};
      const genesRaw = Array.isArray(entry.genes) ? entry.genes : [];
      const genes = genesRaw
        .map((g) => (g && typeof g === 'object' ? String((g as {symbol?: string}).symbol || '') : ''))
        .filter(Boolean);
      const traits = (germline.trait_set || [])
        .map((t) => (t && typeof t === 'object' ? String(t.trait_name || '') : ''))
        .filter(Boolean);
      const canonicalSpdi = typeof firstVar.canonical_spdi === 'string' ? firstVar.canonical_spdi : '';

      records.push({
        uid,
        accession: String(entry.accession_version || entry.accession || ''),
        title: String(entry.title || ''),
        genes,
        canonical_spdi: canonicalSpdi,
        clinical_significance: germline.description || 'Not provided',
        review_status: germline.review_status || '',
        last_evaluated: germline.last_evaluated || '',
        traits,
        matches_allele: spdiMatchesAllele(canonicalSpdi, pos, ref, alt),
      });
    }

    records.sort((a, b) => Number(b.matches_allele) - Number(a.matches_allele));

    return {
      source: 'clinvar',
      query: queryTerm,
      count: totalCount,
      records,
      durationMs: Date.now() - started,
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return {
      source: 'clinvar',
      query: queryTerm,
      count: 0,
      records: [],
      durationMs: Date.now() - started,
      error: `ClinVar request failed: ${message}`,
    };
  }
}

async function fetchGnomadEvidence(
  chrom: string,
  pos: number,
  ref: string,
  alt: string,
): Promise<GnomadEvidence> {
  const started = Date.now();
  const bare = bareChrom(chrom);
  const refUp = ref.trim().toUpperCase();
  const altUp = alt.trim().toUpperCase();
  const variantId = `${bare}-${pos}-${refUp}-${altUp}`;

  if (
    !VALID_CHROM_RE.test(bare) ||
    !Number.isInteger(pos) ||
    pos <= 0 ||
    !VALID_ALLELE_RE.test(refUp) ||
    !VALID_ALLELE_RE.test(altUp)
  ) {
    return {
      source: 'gnomad',
      dataset: GNOMAD_DATASET,
      variant_id: variantId,
      found: false,
      genome: null,
      exome: null,
      durationMs: Date.now() - started,
      error: 'Invalid variant coordinates or alleles for gnomAD query.',
    };
  }

  try {
    const resp = await fetch(GNOMAD_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: GNOMAD_QUERY,
        variables: {variantId},
      }),
    });

    if (!resp.ok) {
      throw new Error(`gnomAD HTTP ${resp.status}`);
    }

    const payload = (await resp.json()) as {
      errors?: Array<{message?: string}>;
      data?: {
        variant?: {
          variant_id?: string;
          genome?: {ac?: number | null; an?: number | null; af?: number | null} | null;
          exome?: {ac?: number | null; an?: number | null; af?: number | null} | null;
        } | null;
      };
    };

    if (payload.errors && payload.errors.length > 0) {
      return {
        source: 'gnomad',
        dataset: GNOMAD_DATASET,
        variant_id: variantId,
        found: false,
        genome: null,
        exome: null,
        durationMs: Date.now() - started,
        error: payload.errors[0]?.message || 'GraphQL query error',
      };
    }

    const variant = payload.data?.variant;
    if (!variant) {
      return {
        source: 'gnomad',
        dataset: GNOMAD_DATASET,
        variant_id: variantId,
        found: false,
        genome: null,
        exome: null,
        durationMs: Date.now() - started,
        error: null,
      };
    }

    const extractCounts = (
      block: {ac?: number | null; an?: number | null; af?: number | null} | null | undefined,
    ): GnomadSubCounts | null => {
      if (!block || typeof block !== 'object') return null;
      return {
        ac: typeof block.ac === 'number' ? block.ac : null,
        an: typeof block.an === 'number' ? block.an : null,
        af: typeof block.af === 'number' ? block.af : null,
      };
    };

    return {
      source: 'gnomad',
      dataset: GNOMAD_DATASET,
      variant_id: variant.variant_id || variantId,
      found: true,
      genome: extractCounts(variant.genome),
      exome: extractCounts(variant.exome),
      durationMs: Date.now() - started,
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return {
      source: 'gnomad',
      dataset: GNOMAD_DATASET,
      variant_id: variantId,
      found: false,
      genome: null,
      exome: null,
      durationMs: Date.now() - started,
      error: `gnomAD request failed: ${message}`,
    };
  }
}

async function getEvidence(
  chrom: string,
  pos: number,
  ref: string,
  alt: string,
): Promise<{clinvar: ClinVarEvidence; gnomad: GnomadEvidence}> {
  const [clinvar, gnomad] = await Promise.all([
    fetchClinVarEvidence(chrom, pos, ref, alt),
    fetchGnomadEvidence(chrom, pos, ref, alt),
  ]);
  return {clinvar, gnomad};
}

function formatAf(af: number | null | undefined): string {
  if (typeof af !== 'number' || !Number.isFinite(af)) return '—';
  if (af === 0) return '0';
  if (af < 0.0001) return af.toExponential(2);
  return af.toFixed(6);
}

function formatCombinedGnomadSummary(gnomad: GnomadEvidence): string {
  if (gnomad.error) return `Unavailable (${gnomad.error})`;
  if (!gnomad.found) return 'Not present in gnomAD r4';
  const parts: string[] = [];
  if (gnomad.genome && gnomad.genome.an !== null) {
    parts.push(`Genome AF ${formatAf(gnomad.genome.af)} (${gnomad.genome.ac ?? 0}/${gnomad.genome.an})`);
  }
  if (gnomad.exome && gnomad.exome.an !== null) {
    parts.push(`Exome AF ${formatAf(gnomad.exome.af)} (${gnomad.exome.ac ?? 0}/${gnomad.exome.an})`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Present (no allele counts)';
}

function canonicalClassificationForTier(tier: number, fallback: string): string {
  if (fallback && fallback.trim()) return fallback.trim();
  switch (tier) {
    case 5:
      return 'Pathogenic';
    case 4:
      return 'Likely Pathogenic';
    case 3:
      return 'VUS';
    case 2:
      return 'Likely Benign';
    case 1:
      return 'Benign';
    default:
      return 'VUS';
  }
}

function roundSeconds(ms: number): number {
  return Math.round((ms / 1000) * 1000) / 1000;
}

const STAGE_A_TOOLS = [
  {
    type: 'function' as const,
    name: 'fetch_evidence',
    description:
      'Fetch live NCBI ClinVar summaries and gnomAD r4 population allele counts (genome and exome AC/AN/AF) for a GRCh38 variant.',
    parameters: {
      type: 'object',
      properties: {
        chrom: {type: 'string', description: 'GRCh38 chromosome, e.g. chr17'},
        pos: {type: 'integer', description: '1-based GRCh38 genomic position'},
        ref: {type: 'string', description: 'Reference allele (A/C/G/T)'},
        alt: {type: 'string', description: 'Alternate allele (A/C/G/T)'},
      },
      required: ['chrom', 'pos', 'ref', 'alt'],
    },
  },
  {
    type: 'function' as const,
    name: 'score_with_alphagenome',
    description:
      'Score a GRCh38 variant with the AlphaGenome agent, returning mode (live, cache, or fallback_no_key), max_abs_score, score_type, and top_effects.',
    parameters: {
      type: 'object',
      properties: {
        chrom: {type: 'string', description: 'GRCh38 chromosome, e.g. chr17'},
        pos: {type: 'integer', description: '1-based GRCh38 genomic position'},
        ref: {type: 'string', description: 'Reference allele (A/C/G/T)'},
        alt: {type: 'string', description: 'Alternate allele (A/C/G/T)'},
      },
      required: ['chrom', 'pos', 'ref', 'alt'],
    },
  },
];

const BATCH_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      description: 'Ordered ACMG classification results corresponding to each input variant.',
      items: {
        type: 'object',
        properties: {
          variant: {
            type: 'string',
            description: 'Variant coordinate string, e.g. chr17:7675088 C>T',
          },
          gene: {
            type: 'string',
            description: 'HGNC gene symbol (e.g. TP53) or UNKNOWN',
          },
          acmg_codes: {
            type: 'array',
            items: {type: 'string'},
            description: 'Applied ACMG/AMP evidence codes',
          },
          tier: {
            type: 'integer',
            description: 'ACMG tier 1-5 (5=Pathogenic, 4=Likely Pathogenic, 3=VUS, 2=Likely Benign, 1=Benign)',
          },
          classification: {
            type: 'string',
            description: 'Pathogenic, Likely Pathogenic, VUS, Likely Benign, or Benign',
          },
          rationale: {
            type: 'string',
            description: 'Concise evidence-grounded rationale for tumor board review',
          },
          confidence: {
            type: 'number',
            description: 'Calibrated confidence between 0.0 and 1.0',
          },
          alphagenome_mode: {
            type: 'string',
            enum: ['live', 'cache', 'fallback_no_key'],
            description: 'Exact AlphaGenome mode returned by score_with_alphagenome',
          },
        },
        required: [
          'variant',
          'gene',
          'acmg_codes',
          'tier',
          'classification',
          'rationale',
          'confidence',
          'alphagenome_mode',
        ],
      },
    },
  },
  required: ['results'],
};

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = /\b(429|500|502|503|504|UNAVAILABLE|DEADLINE_EXCEEDED)\b/i.test(msg);
      if (!transient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

function parseArgsRecord(args: unknown): {
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
} | null {
  if (!args || typeof args !== 'object') return null;
  const obj = args as Record<string, unknown>;
  const chrom = typeof obj.chrom === 'string' ? obj.chrom : '';
  const pos = typeof obj.pos === 'number' ? Math.trunc(obj.pos) : Number.parseInt(String(obj.pos ?? ''), 10);
  const ref = typeof obj.ref === 'string' ? obj.ref : '';
  const alt = typeof obj.alt === 'string' ? obj.alt : '';
  if (!chrom || !Number.isInteger(pos) || pos <= 0 || !ref || !alt) return null;
  return {chrom, pos, ref, alt};
}

export async function runPipeline(rawText: string, filename: string) {
  let activeModel = getGeminiModel();
  const ai = getGenAiClient();

  const trace: AgentTraceStep[] = [];
  const nextStep = () => trace.length + 1;

  // Step 1: Parse VCF (GRCh38, limit=5)
  const parseStart = Date.now();
  const {assembly, variants: parsed} = parseVcfContent(rawText, INGEST_LIMIT);
  const effectiveVariants = parsed.length > 0 ? parsed : [DEFAULT_DEMO_VARIANT];
  const usedFallback = parsed.length === 0;
  const parseMs = Math.max(1, Date.now() - parseStart);
  const allVariantKeys = effectiveVariants
    .map((v) => makeVariantKey(v.chrom, v.pos, v.ref, v.alt))
    .join(', ');

  trace.push({
    step: nextStep(),
    stage: 'VCF Intake & Normalization',
    agent: 'vcf_parser',
    variantKey: allVariantKeys,
    mode: 'live',
    elapsedSeconds: roundSeconds(parseMs),
    durationMs: parseMs,
    status: 'live',
    summary: usedFallback
      ? `No tab-separated data rows parsed from ${filename}; substituted GRCh38 chr17:7675088 C>T demo record.`
      : `Parsed ${effectiveVariants.length} GRCh38 tab-separated variant record(s) from ${filename} (limit=${INGEST_LIMIT}).`,
    details: effectiveVariants
      .map((v) => `${v.chrom}:${v.pos} ${v.ref}>${v.alt} (filter=${v.filter})`)
      .join('\n'),
  });

  const evidenceMap = new Map<string, VariantEvidenceEntry>();
  const alphaGenomeMap = new Map<string, AlphaGenomeScoreResult>();

  const runFetchEvidenceTool = async (chrom: string, pos: number, ref: string, alt: string) => {
    const vKey = makeVariantKey(chrom, pos, ref, alt);
    const vDisplay = makeVariantDisplay(chrom, pos, ref, alt);
    const t0 = Date.now();
    const {clinvar, gnomad} = await getEvidence(chrom, pos, ref, alt);
    const elapsedMs = Math.max(1, Date.now() - t0);

    const entry: VariantEvidenceEntry = {
      variant: vDisplay,
      variantKey: vKey,
      chrom: normalizeChrom(chrom),
      pos,
      ref: ref.trim().toUpperCase(),
      alt: alt.trim().toUpperCase(),
      clinvar,
      gnomad,
    };
    evidenceMap.set(vKey, entry);

    const toolMode = clinvar.error && gnomad.error ? 'unavailable' : 'live';
    const cvTop = clinvar.records[0];
    trace.push({
      step: nextStep(),
      stage: 'Tool Call · fetch_evidence',
      agent: 'fetch_evidence',
      variantKey: vKey,
      mode: toolMode,
      elapsedSeconds: roundSeconds(elapsedMs),
      durationMs: elapsedMs,
      status: toolMode,
      summary: `ClinVar: ${clinvar.records.length} record(s)${cvTop ? ` (${cvTop.accession} ${cvTop.clinical_significance})` : ''} · gnomAD r4: ${formatCombinedGnomadSummary(gnomad)}.`,
      details: [
        `ClinVar query: ${clinvar.query} (${clinvar.durationMs} ms)${clinvar.error ? ` · error=${clinvar.error}` : ''}`,
        ...clinvar.records.map(
          (r) =>
            `  - ${r.accession}: ${r.clinical_significance}${r.matches_allele ? ' [exact allele match]' : ''} (${r.title})`,
        ),
        `gnomAD r4 [${gnomad.variant_id}] (${gnomad.durationMs} ms): ${formatCombinedGnomadSummary(gnomad)}`,
      ].join('\n'),
    });

    return {clinvar, gnomad};
  };

  const runScoreAlphaGenomeTool = async (chrom: string, pos: number, ref: string, alt: string) => {
    const vKey = makeVariantKey(chrom, pos, ref, alt);
    const vDisplay = makeVariantDisplay(chrom, pos, ref, alt);
    const t0 = Date.now();
    const ag = await scoreAlphaGenome(chrom, pos, ref, alt);
    const elapsedMs = Math.max(1, Date.now() - t0);
    alphaGenomeMap.set(vKey, ag);

    trace.push({
      step: nextStep(),
      stage: 'Tool Call · score_with_alphagenome',
      agent: 'score_with_alphagenome',
      variantKey: vKey,
      mode: ag.mode,
      elapsedSeconds: roundSeconds(elapsedMs),
      durationMs: elapsedMs,
      status: ag.mode,
      summary: `AlphaGenome scored ${vDisplay}: mode=${ag.mode}, max_abs_score=${ag.max_abs_score}, score_type=${ag.score_type}.`,
      details: [
        `variant_key=${vKey}`,
        `mode=${ag.mode} | max_abs_score=${ag.max_abs_score} | score_type=${ag.score_type} | top_effects=${ag.top_effects.length}`,
        ...(ag.note ? [`note: ${ag.note}`] : []),
      ].join('\n'),
      variantModes: [
        {
          variant: vDisplay,
          variantKey: vKey,
          mode: ag.mode,
          maxAbsScore: ag.max_abs_score,
          scoreType: ag.score_type,
        },
      ],
    });

    return ag;
  };

  // Stage A: Gemini function calling with fetch_evidence and score_with_alphagenome
  const stageAStarted = Date.now();
  const stageAPrompt = [
    'You are executing Stage A (evidence gathering) for GRCh38 VUS reclassification.',
    'For every variant listed below, invoke BOTH fetch_evidence(chrom, pos, ref, alt) and score_with_alphagenome(chrom, pos, ref, alt).',
    'After receiving all tool outputs, write a brief factual synthesis of ClinVar, gnomAD r4, and AlphaGenome results without fabricating any scores.',
    '',
    'Input variants:',
    JSON.stringify(
      effectiveVariants.map((v) => ({
        chrom: v.chrom,
        pos: v.pos,
        ref: v.ref,
        alt: v.alt,
        info: v.info,
      })),
      null,
      2,
    ),
  ].join('\n');

  let conversationInput: Array<Record<string, unknown>> = [
    {type: 'user_input', content: [{type: 'text', text: stageAPrompt}]},
  ];
  let stageASummaryText = '';
  let stageAToolCallsExecuted = 0;

  for (let turn = 0; turn < MAX_STAGE_A_TURNS; turn += 1) {
    let interaction;
    try {
      interaction = await withRetry(() =>
        ai.interactions.create({
          model: activeModel,
          input: (turn === 0 ? stageAPrompt : conversationInput) as never,
          system_instruction: SYSTEM_INSTRUCTION,
          tools: STAGE_A_TOOLS,
          store: false,
        }),
      );
    } catch (err) {
      if (activeModel !== FALLBACK_GEMINI_MODEL && isUnavailableModelError(err)) {
        activeModel = FALLBACK_GEMINI_MODEL;
        resolvedFallbackModel = FALLBACK_GEMINI_MODEL;
        interaction = await withRetry(() =>
          ai.interactions.create({
            model: activeModel,
            input: (turn === 0 ? stageAPrompt : conversationInput) as never,
            system_instruction: SYSTEM_INSTRUCTION,
            tools: STAGE_A_TOOLS,
            store: false,
          }),
        );
      } else {
        throw err;
      }
    }

    const steps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
    const functionCalls = steps.filter((s) => s.type === 'function_call');

    if (functionCalls.length === 0) {
      stageASummaryText = interaction.output_text?.trim() || '';
      break;
    }

    const resultSteps = await Promise.all(
      functionCalls.map(async (call) => {
        stageAToolCallsExecuted += 1;
        const callId = String(call.id ?? '');
        const callName = String(call.name ?? '');
        const parsedArgs = parseArgsRecord(call.arguments);

        if (!parsedArgs) {
          return {
            type: 'function_result' as const,
            call_id: callId,
            name: callName,
            result: JSON.stringify({error: 'Invalid tool arguments.'}),
          };
        }

        if (callName === 'fetch_evidence') {
          const out = await runFetchEvidenceTool(
            parsedArgs.chrom,
            parsedArgs.pos,
            parsedArgs.ref,
            parsedArgs.alt,
          );
          return {
            type: 'function_result' as const,
            call_id: callId,
            name: callName,
            result: JSON.stringify(out),
          };
        }

        if (callName === 'score_with_alphagenome') {
          const out = await runScoreAlphaGenomeTool(
            parsedArgs.chrom,
            parsedArgs.pos,
            parsedArgs.ref,
            parsedArgs.alt,
          );
          return {
            type: 'function_result' as const,
            call_id: callId,
            name: callName,
            result: JSON.stringify(out),
          };
        }

        return {
          type: 'function_result' as const,
          call_id: callId,
          name: callName,
          result: JSON.stringify({error: `Unknown tool: ${callName}`}),
        };
      }),
    );

    conversationInput = [...conversationInput, ...steps, ...resultSteps];
  }

  // Ensure every variant has both evidence and AlphaGenome outputs even if Gemini skipped a call
  for (const v of effectiveVariants) {
    const vKey = makeVariantKey(v.chrom, v.pos, v.ref, v.alt);
    if (!evidenceMap.has(vKey)) {
      await runFetchEvidenceTool(v.chrom, v.pos, v.ref, v.alt);
    }
    if (!alphaGenomeMap.has(vKey)) {
      await runScoreAlphaGenomeTool(v.chrom, v.pos, v.ref, v.alt);
    }
  }

  const stageAMs = Math.max(1, Date.now() - stageAStarted);
  trace.push({
    step: nextStep(),
    stage: 'Stage A · Gemini Function Calling',
    agent: `gemini_stage_a (${activeModel})`,
    variantKey: allVariantKeys,
    mode: 'live',
    elapsedSeconds: roundSeconds(stageAMs),
    durationMs: stageAMs,
    status: 'live',
    summary: `Gemini Stage A orchestrated ${stageAToolCallsExecuted} tool call(s) across ${effectiveVariants.length} variant(s) in ${roundSeconds(stageAMs).toFixed(2)}s.`,
    details: stageASummaryText || 'Stage A tool calls completed and evidence dossier assembled.',
  });

  // Build ordered evidence & AlphaGenome arrays
  const alphaGenomeScores: AlphaGenomeScoreResult[] = effectiveVariants.map((v) => {
    const vKey = makeVariantKey(v.chrom, v.pos, v.ref, v.alt);
    return alphaGenomeMap.get(vKey)!;
  });
  const evidence: VariantEvidenceEntry[] = effectiveVariants.map((v, idx) => {
    const vKey = makeVariantKey(v.chrom, v.pos, v.ref, v.alt);
    return {
      ...evidenceMap.get(vKey)!,
      alphaGenome: alphaGenomeScores[idx],
    };
  });

  // Stage B: Separate Gemini call with strict JSON response_format matching Batch schema
  const dossier = effectiveVariants.map((v, idx) => {
    const ev = evidence[idx];
    const ag = alphaGenomeScores[idx];
    return {
      variant_key: ev.variantKey,
      variant: ev.variant,
      assembly,
      vcf_info: v.info,
      clinvar: {
        count: ev.clinvar.count,
        error: ev.clinvar.error,
        records: ev.clinvar.records.slice(0, 5),
      },
      gnomad_r4: {
        variant_id: ev.gnomad.variant_id,
        found: ev.gnomad.found,
        genome: ev.gnomad.genome,
        exome: ev.gnomad.exome,
        error: ev.gnomad.error,
      },
      alphagenome: {
        mode: ag.mode,
        max_abs_score: ag.max_abs_score,
        score_type: ag.score_type,
        note: ag.note ?? null,
        top_effects: ag.top_effects.slice(0, 5),
      },
    };
  });

  const stageBPrompt = [
    'Classify every variant in the dossier below under ACMG/AMP 2015 rules and return JSON matching the Batch schema (`{ "results": [ACMGResult, ...] }`).',
    'Requirements:',
    '- Return exactly one ACMGResult per input variant in the same order, preserving the exact `variant` string and exact `alphagenome_mode` value from the dossier.',
    '- Treat AlphaGenome strictly as computational evidence (PP3/BP4 level) only.',
    '- When alphagenome_mode is "fallback_no_key", do NOT fabricate splice or regulatory scores, and keep conflicting or thin evidence at Tier 3 (VUS).',
    '- Tier scale: 5 = Pathogenic, 4 = Likely Pathogenic, 3 = VUS, 2 = Likely Benign, 1 = Benign.',
    '',
    stageASummaryText ? `Stage A Summary:\n${stageASummaryText}\n` : '',
    'Variant Evidence Dossier:',
    JSON.stringify(dossier, null, 2),
  ].join('\n');

  const stageBStarted = Date.now();
  let stageBInteraction;
  try {
    stageBInteraction = await withRetry(() =>
      ai.interactions.create({
        model: activeModel,
        input: stageBPrompt,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BATCH_RESPONSE_SCHEMA,
        },
      }),
    );
  } catch (err) {
    if (activeModel !== FALLBACK_GEMINI_MODEL && isUnavailableModelError(err)) {
      activeModel = FALLBACK_GEMINI_MODEL;
      resolvedFallbackModel = FALLBACK_GEMINI_MODEL;
      stageBInteraction = await withRetry(() =>
        ai.interactions.create({
          model: activeModel,
          input: stageBPrompt,
          system_instruction: SYSTEM_INSTRUCTION,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: BATCH_RESPONSE_SCHEMA,
          },
        }),
      );
    } else {
      throw err;
    }
  }
  const stageBMs = Math.max(1, Date.now() - stageBStarted);

  const rawJson = stageBInteraction.output_text?.trim() || '';
  let parsedBatch: {results?: BatchACMGResult[]};
  try {
    parsedBatch = JSON.parse(rawJson) as {results?: BatchACMGResult[]};
  } catch (err) {
    throw new Error(
      `Stage B returned invalid JSON from ${activeModel}: ${err instanceof Error ? err.message : 'parse error'}`,
    );
  }

  const batchItems = Array.isArray(parsedBatch?.results) ? parsedBatch.results : [];
  if (batchItems.length === 0) {
    throw new Error(`Stage B returned an empty Batch from ${activeModel}.`);
  }

  trace.push({
    step: nextStep(),
    stage: 'Stage B · Structured ACMG Synthesis',
    agent: `gemini_stage_b (${activeModel})`,
    variantKey: allVariantKeys,
    mode: 'live',
    elapsedSeconds: roundSeconds(stageBMs),
    durationMs: stageBMs,
    status: 'live',
    summary: `Classified ${batchItems.length} variant(s) via structured Batch JSON schema in ${roundSeconds(stageBMs).toFixed(2)}s.`,
    details: batchItems
      .map(
        (r) =>
          `${r.variant} (${r.gene}) -> Tier ${r.tier} ${r.classification} [${(r.acmg_codes || []).join(', ')}] · conf=${Math.round((Number(r.confidence) || 0) * 100)}% · ag=${r.alphagenome_mode}`,
      )
      .join('\n'),
  });

  // Merge Stage B structured ACMG results with live evidence + AlphaGenome outputs
  const classifications = effectiveVariants.map((v, idx) => {
    const ev = evidence[idx];
    const ag = alphaGenomeScores[idx];
    const llm =
      batchItems.find(
        (item) =>
          item.variant?.replace(/\s+/g, '').toLowerCase() ===
          ev.variant.replace(/\s+/g, '').toLowerCase(),
      ) || batchItems[idx] || batchItems[0];

    const tierNum = Math.min(5, Math.max(1, Math.round(Number(llm?.tier) || 3)));
    const classificationLabel = canonicalClassificationForTier(
      tierNum,
      typeof llm?.classification === 'string' ? llm.classification : '',
    );
    const confidence = Math.min(
      1,
      Math.max(0, typeof llm?.confidence === 'number' && Number.isFinite(llm.confidence) ? llm.confidence : 0.5),
    );
    const acmgCodes = Array.isArray(llm?.acmg_codes)
      ? llm.acmg_codes.map((c) => String(c).trim()).filter(Boolean)
      : [];
    const matchedClinVar =
      ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
    const gene =
      (typeof llm?.gene === 'string' && llm.gene.trim()) ||
      matchedClinVar?.genes[0] ||
      'UNKNOWN';
    const gnomadSummary = formatCombinedGnomadSummary(ev.gnomad);

    return {
      id: ev.variantKey,
      variant: ev.variant,
      assembly,
      gene,
      hgvs: matchedClinVar?.title || `${v.chrom}:g.${v.pos}${v.ref}>${v.alt}`,
      consequence: matchedClinVar?.review_status || 'GRCh38 variant',
      tierNumber: tierNum,
      tier: `Tier ${tierNum} · ${classificationLabel}`,
      classification: classificationLabel,
      previousStatus: 'Input VCF',
      acmgCodes,
      confidence,
      alphaGenomeMode: ag.mode,
      alphaGenome: ag,
      gnomadAf: gnomadSummary,
      rationale:
        (typeof llm?.rationale === 'string' && llm.rationale.trim()) ||
        'No rationale returned by model.',
      evidenceBreakdown: acmgCodes.map((code) => ({
        code,
        summary: `Assigned by Gemini (${activeModel}) from live ClinVar, gnomAD r4, and AlphaGenome (${ag.mode}) evidence.`,
      })),
    };
  });

  const primary = classifications[0];
  const analyzedAt = new Date().toISOString();
  const caseId = `MTB-${String(Math.abs(effectiveVariants[0].pos % 10000)).padStart(4, '0')}`;

  const pathogenicCount = classifications.filter((c) => c.tierNumber >= 4).length;
  const vusCount = classifications.filter((c) => c.tierNumber === 3).length;
  const benignCount = classifications.filter((c) => c.tierNumber <= 2).length;
  const meanConfidence =
    classifications.reduce((sum, c) => sum + c.confidence, 0) / classifications.length;

  const totalClinvarRecords = evidence.reduce((sum, e) => sum + e.clinvar.records.length, 0);
  const gnomadFoundCount = evidence.filter((e) => e.gnomad.found).length;
  const modeCounts = alphaGenomeScores.reduce(
    (acc, a) => {
      acc[a.mode] += 1;
      return acc;
    },
    {live: 0, cache: 0, fallback_no_key: 0} as Record<AlphaGenomeMode, number>,
  );
  const agModeSummary = Object.entries(modeCounts)
    .filter(([, count]) => count > 0)
    .map(([mode, count]) => `${count} ${mode}`)
    .join(', ');

  const keyFindings = classifications.map((c, idx) => {
    const ev = evidence[idx];
    const matchedCv = ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
    const cvText = ev.clinvar.error
      ? 'ClinVar unavailable'
      : matchedCv
        ? `ClinVar ${matchedCv.accession} (${matchedCv.clinical_significance})`
        : 'ClinVar no hit';
    return `${c.variant} (${c.gene}) — ${c.tier} [${c.acmgCodes.join(', ') || 'None'}] (${(c.confidence * 100).toFixed(0)}% confidence); ${cvText}; gnomAD r4: ${formatCombinedGnomadSummary(ev.gnomad)}; AlphaGenome: ${c.alphaGenomeMode}.`;
  });

  const recommendations = [
    'Verify germline vs. somatic origin, read depth, and orthogonal confirmation before any downstream clinical consideration.',
    'Review allele-specific ClinVar expert panel assertions (canonical SPDI match) and primary functional literature during tumor board review.',
    ...(modeCounts.fallback_no_key > 0
      ? [
          'Configure ALPHAGENOME_API_KEY (or supply samples/cache/<chrom>-<pos>-<ref>-<alt>.json) to evaluate AlphaGenome computational predictions instead of fallback_no_key.',
        ]
      : [
          'Inspect AlphaGenome top_effects strictly as PP3/BP4 supporting computational evidence alongside orthogonal functional studies.',
        ]),
  ];

  const limitations = `Classifications were generated by ${activeModel} from live NCBI ClinVar E-utilities, gnomAD r4, and AlphaGenome (${agModeSummary}) inputs under strict PP3/BP4 computational-evidence bounds.`;

  const executiveSummary = `Gemini (${activeModel}) completed two-stage function calling and structured ACMG/AMP classification for ${classifications.length} variant(s) from ${filename} (${assembly}): ${pathogenicCount} Tier 4–5 (Pathogenic/LP), ${vusCount} Tier 3 (VUS), and ${benignCount} Tier 1–2 (Benign/LB), backed by ${totalClinvarRecords} ClinVar record(s), ${gnomadFoundCount} gnomAD r4 hit(s), and AlphaGenome modes (${agModeSummary}).`;

  const reportTitle = '# Vari(AI)ntLens — Tumor Board Dossier';
  const fallbackVariants = classifications
    .filter((c) => c.alphaGenomeMode === 'fallback_no_key')
    .map((c) => c.variant);

  const stageCInput = {
    case_id: caseId,
    source_file: filename,
    assembly,
    model: activeModel,
    fallback_no_key_variants: fallbackVariants,
    classifications: classifications.map((c) => ({
      variant: c.variant,
      gene: c.gene,
      tier: c.tierNumber,
      classification: c.classification,
      acmg_codes: c.acmgCodes,
      confidence: c.confidence,
      alphagenome_mode: c.alphaGenomeMode,
      rationale: c.rationale,
    })),
    evidence_matrix: evidence.map((ev, idx) => {
      const ag = alphaGenomeScores[idx];
      const matchedCv = ev.clinvar.records.find((r) => r.matches_allele) || ev.clinvar.records[0];
      return {
        variant: ev.variant,
        clinvar: ev.clinvar.error
          ? `Error: ${ev.clinvar.error}`
          : matchedCv
            ? `${matchedCv.accession}: ${matchedCv.clinical_significance}${matchedCv.review_status ? ` (${matchedCv.review_status})` : ''}`
            : 'No ClinVar record',
        gnomad_r4: formatCombinedGnomadSummary(ev.gnomad),
        alphagenome: `mode=${ag.mode}; max_abs_score=${ag.max_abs_score}; score_type=${ag.score_type}${ag.note ? `; note=${ag.note}` : ''}`,
      };
    }),
  };

  const stageCPrompt = [
    'Generate a concise Markdown Tumor Board Dossier for Vari(AI)ntLens grounded strictly in the JSON payload below.',
    'Do NOT wrap the entire output in a markdown code fence. Output clean Markdown directly using these exact sections:',
    `1. Title line: ${reportTitle}`,
    '2. `## Summary Table` — Markdown table with columns: Variant | Gene | Tier | Classification | ACMG Codes | Confidence | AlphaGenome Mode',
    '3. `## Per-Variant Evidence Matrix` — Markdown table with columns: Variant | ClinVar | gnomAD r4 | AlphaGenome (+ Mode) | Tier | Rationale',
    '4. `## Tier & Rationale` — concise bulleted breakdown per variant explaining the ACMG Tier and evidence rationale',
    '5. `## Limitations` — explicitly note if any variant used `fallback_no_key` (naming the variant(s) and clarifying that AlphaGenome computational evidence was unavailable and not fabricated).',
    '',
    'Input Payload:',
    JSON.stringify(stageCInput, null, 2),
  ].join('\n');

  const stageCStarted = Date.now();
  let stageCInteraction;
  try {
    stageCInteraction = await withRetry(() =>
      ai.interactions.create({
        model: activeModel,
        input: stageCPrompt,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
      }),
    );
  } catch (err) {
    if (activeModel !== FALLBACK_GEMINI_MODEL && isUnavailableModelError(err)) {
      activeModel = FALLBACK_GEMINI_MODEL;
      resolvedFallbackModel = FALLBACK_GEMINI_MODEL;
      stageCInteraction = await withRetry(() =>
        ai.interactions.create({
          model: activeModel,
          input: stageCPrompt,
          system_instruction: SYSTEM_INSTRUCTION,
          store: false,
        }),
      );
    } else {
      throw err;
    }
  }
  const stageCMs = Math.max(1, Date.now() - stageCStarted);

  let markdown = (stageCInteraction.output_text || '').trim();
  // Strip accidental outer ```markdown ... ``` fence if emitted
  if (markdown.startsWith('```')) {
    markdown = markdown.replace(/^```(?:markdown|md)?\s*\n?/i, '').replace(/\n?```\s*$/, '').trim();
  }
  if (!markdown.includes('Vari(AI)ntLens')) {
    markdown = `${reportTitle}\n\n${markdown}`;
  }
  if (fallbackVariants.length > 0 && !markdown.includes('fallback_no_key')) {
    markdown += `\n\n### AlphaGenome Mode Limitation\n\nVariants using \`fallback_no_key\` (${fallbackVariants.join(', ')}): \`ALPHAGENOME_API_KEY\` was not configured, so AlphaGenome computational evidence was treated as unavailable and not fabricated.`;
  }

  trace.push({
    step: nextStep(),
    stage: 'Stage C · Tumor Board Report Generation',
    agent: `gemini_stage_c (${activeModel})`,
    variantKey: allVariantKeys,
    mode: 'live',
    elapsedSeconds: roundSeconds(stageCMs),
    durationMs: stageCMs,
    status: 'live',
    summary: `Generated Vari(AI)ntLens Markdown Tumor Board Dossier (Summary Table, Per-Variant Evidence Matrix, Tier, Rationale, Limitations) in ${roundSeconds(stageCMs).toFixed(2)}s.`,
    details: `Case ${caseId} · ${markdown.length} chars · fallback_no_key variants: ${fallbackVariants.length > 0 ? fallbackVariants.join(', ') : 'none'}`,
  });

  return {
    ok: true,
    isPlaceholder: false,
    model: activeModel,
    ingestionMode: 'live',
    sourceFile: filename,
    assembly,
    analyzedAt,
    summary: {
      totalVariants: classifications.length,
      pathogenicOrLikely: pathogenicCount,
      vus: vusCount,
      benignOrLikely: benignCount,
      meanConfidence,
      pipelineMode: `${activeModel} · AG: ${agModeSummary}`,
    },
    evidence,
    agentTrace: trace,
    classifications,
    tumorBoardReport: {
      caseId,
      headline: `Vari(AI)ntLens — ${primary.gene} ${primary.variant} (${primary.tier})`,
      disclaimer: '',
      executiveSummary,
      keyFindings,
      recommendations,
      limitations,
      markdown,
    },
  };
}
