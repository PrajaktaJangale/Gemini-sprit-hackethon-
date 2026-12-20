import {GoogleGenAI} from '@google/genai';
import type {Express} from 'express';

const CLINVAR_ESEARCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi';
const CLINVAR_ESUMMARY_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi';
const PUBMED_EFETCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi';
const GNOMAD_API_URL = 'https://gnomad.broadinstitute.org/api';
const CLINICAL_TRIALS_URL = 'https://clinicaltrials.gov/api/v2/studies';
const UPSTREAM_TIMEOUT_MS = 9000;

const VALID_GENE_RE = /^[A-Z0-9-]{2,16}$/;
const VALID_CHROM_RE = /^(?:[1-9]|1[0-9]|2[0-2]|X|Y|M|MT)$/i;
const VALID_ALLELE_RE = /^[ACGT]{1,50}$/i;
const VALID_NCT_RE = /^NCT\d{6,10}$/i;
const VALID_PMID_RE = /^\d{5,10}$/;
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
]);

const GNOMAD_QUERY = `
query VariantEvidence($variantId: String!) {
  variant(variantId: $variantId, dataset: gnomad_r4) {
    variant_id
    genome { ac an af }
    exome { ac an af }
  }
}
`;

// Shared text client and dedicated v1beta audio client (module scope)
let sharedTextAi: GoogleGenAI | null = null;
function getTextAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!sharedTextAi) {
    sharedTextAi = new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  }
  return sharedTextAi;
}

let sharedAudioAi: GoogleGenAI | null = null;
function getAudioAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!sharedAudioAi) {
    sharedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  }
  return sharedAudioAi;
}

function clampText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

interface TherapyReference {
  gene: string;
  drugClass: string;
  agents: string[];
  indication: string;
  evidenceLevel: string;
  mechanism: string;
}

const BIOMARKER_THERAPY_DB: Record<string, TherapyReference[]> = {
  TP53: [
    {
      gene: 'TP53',
      drugClass: 'p53 Reactivator / Synthetic Lethality (Investigational)',
      agents: ['Rezatapopt (PC14586, Y220C)', 'Adavosertib (WEE1i)', 'Eprenetapopt'],
      indication: 'Solid tumors & hematologic malignancies with TP53 loss-of-function or Y220C missense mutation',
      evidenceLevel: 'Clinical Trial / Biomarker-Selected',
      mechanism: 'Targets G2/M checkpoint vulnerability or stabilizes mutant p53 DNA-binding conformation.',
    },
  ],
  BRCA1: [
    {
      gene: 'BRCA1',
      drugClass: 'PARP Inhibitor (FDA-Approved)',
      agents: ['Olaparib', 'Talazoparib', 'Rucaparib', 'Niraparib'],
      indication: 'HER2-negative breast, ovarian, pancreatic, and mCRPC prostate cancer with deleterious BRCA1',
      evidenceLevel: 'FDA Level 1 Biomarker',
      mechanism: 'Synthetic lethality via impaired homologous recombination DNA repair (HRD).',
    },
  ],
  BRCA2: [
    {
      gene: 'BRCA2',
      drugClass: 'PARP Inhibitor (FDA-Approved)',
      agents: ['Olaparib', 'Talazoparib', 'Rucaparib', 'Niraparib'],
      indication: 'Breast, ovarian, pancreatic, and mCRPC prostate cancer with deleterious BRCA2',
      evidenceLevel: 'FDA Level 1 Biomarker',
      mechanism: 'Synthetic lethality via homologous recombination deficiency.',
    },
  ],
  EGFR: [
    {
      gene: 'EGFR',
      drugClass: 'EGFR Tyrosine Kinase Inhibitor (FDA-Approved)',
      agents: ['Osimertinib', 'Amivantamab', 'Lazertinib', 'Afatinib'],
      indication: 'Non-small cell lung cancer (NSCLC) with sensitizing EGFR exon 19 del / L858R / exon 20 ins',
      evidenceLevel: 'FDA Level 1 Biomarker',
      mechanism: 'Selectively inhibits mutant EGFR kinase signaling and downstream MAPK/PI3K pathways.',
    },
  ],
  KRAS: [
    {
      gene: 'KRAS',
      drugClass: 'KRAS G12C / Pan-RAS Inhibitor',
      agents: ['Sotorasib (G12C)', 'Adagrasib (G12C)', 'RMC-6236 (Investigational)'],
      indication: 'NSCLC and colorectal cancer harboring KRAS G12C (or pan-RAS trials for G12D/G12V)',
      evidenceLevel: 'FDA Level 1 (G12C) / Clinical Trial',
      mechanism: 'Locks KRAS in its inactive GDP-bound state to halt RAF-MEK-ERK signaling.',
    },
  ],
  BRAF: [
    {
      gene: 'BRAF',
      drugClass: 'BRAF + MEK Inhibitor (FDA-Approved)',
      agents: ['Dabrafenib + Trametinib', 'Encorafenib + Binimetinib', 'Vemurafenib'],
      indication: 'Tumor-agnostic solid tumors (melanoma, NSCLC, thyroid, CRC, glioma) with BRAF V600E',
      evidenceLevel: 'FDA Level 1 Tumor-Agnostic',
      mechanism: 'Dual vertical blockade of oncogenic BRAF kinase and downstream MEK1/2.',
    },
  ],
  PIK3CA: [
    {
      gene: 'PIK3CA',
      drugClass: 'PI3Kα Selective Inhibitor (FDA-Approved)',
      agents: ['Alpelisib + Fulvestrant', 'Inavolisib', 'Capivasertib (AKT)'],
      indication: 'HR+/HER2- advanced breast cancer with activating PIK3CA mutations',
      evidenceLevel: 'FDA Level 1 Biomarker',
      mechanism: 'Inhibits hyperactive p110α catalytic subunit of PI3K.',
    },
  ],
  ERBB2: [
    {
      gene: 'ERBB2',
      drugClass: 'HER2 ADC / TKI (FDA-Approved)',
      agents: ['Trastuzumab deruxtecan (T-DXd)', 'Tucatinib', 'Neratinib'],
      indication: 'HER2-mutant NSCLC and HER2-positive solid tumors',
      evidenceLevel: 'FDA Level 1 Biomarker',
      mechanism: 'Targeted antibody-drug conjugate payload delivery and HER2 kinase inhibition.',
    },
  ],
  ATM: [
    {
      gene: 'ATM',
      drugClass: 'PARP / ATR Inhibitor',
      agents: ['Olaparib (mCRPC)', 'Ceralasertib (ATR, Trial)', 'Camonsertib (Trial)'],
      indication: 'HRR-mutated mCRPC and solid tumors with biallelic ATM loss',
      evidenceLevel: 'FDA Level 1 (mCRPC) / Clinical Trial',
      mechanism: 'Exploits DNA damage response checkpoint dependency.',
    },
  ],
  CHEK2: [
    {
      gene: 'CHEK2',
      drugClass: 'HRR-Directed Therapy / Enhanced Screening',
      agents: ['Olaparib (mCRPC HRR panel)', 'NCCN High-Risk Surveillance'],
      indication: 'HRR-mutated prostate cancer and hereditary breast/colorectal risk management',
      evidenceLevel: 'FDA Panel / NCCN Guideline',
      mechanism: 'Checkpoint kinase 2 mediates DNA double-strand break signaling to p53 and BRCA1.',
    },
  ],
  PALB2: [
    {
      gene: 'PALB2',
      drugClass: 'PARP Inhibitor (FDA-Approved / NCCN)',
      agents: ['Olaparib', 'Talazoparib'],
      indication: 'HRR-mutated mCRPC, metastatic breast, and pancreatic cancer with PALB2 loss',
      evidenceLevel: 'FDA Level 1 (mCRPC) / NCCN 2A',
      mechanism: 'PALB2 bridges BRCA1 and BRCA2 in homologous recombination repair.',
    },
  ],
  MLH1: [
    {
      gene: 'MLH1',
      drugClass: 'PD-1 Immune Checkpoint Inhibitor (FDA-Approved)',
      agents: ['Pembrolizumab', 'Dostarlimab', 'Nivolumab'],
      indication: 'Tumor-agnostic MSI-H / dMMR solid tumors & Lynch syndrome surveillance',
      evidenceLevel: 'FDA Level 1 Tumor-Agnostic',
      mechanism: 'Mismatch repair deficiency produces high neoantigen burden sensitive to PD-1 blockade.',
    },
  ],
  MSH2: [
    {
      gene: 'MSH2',
      drugClass: 'PD-1 Immune Checkpoint Inhibitor (FDA-Approved)',
      agents: ['Pembrolizumab', 'Dostarlimab', 'Nivolumab'],
      indication: 'Tumor-agnostic MSI-H / dMMR solid tumors & Lynch syndrome surveillance',
      evidenceLevel: 'FDA Level 1 Tumor-Agnostic',
      mechanism: 'Mismatch repair deficiency confers high sensitivity to checkpoint immunotherapy.',
    },
  ],
};

const SPECIALIST_BOARD_SCHEMA = {
  type: 'object',
  properties: {
    consensusHeadline: {
      type: 'string',
      description: 'Concise 1-sentence multidisciplinary Molecular Tumor Board consensus headline.',
    },
    consensusAction: {
      type: 'string',
      description: 'Concrete unified next step agreed by the three specialists.',
    },
    specialists: {
      type: 'object',
      properties: {
        molecularGeneticist: {
          type: 'object',
          properties: {
            verdict: {type: 'string'},
            keyPoints: {type: 'array', items: {type: 'string'}},
            recommendedNextStep: {type: 'string'},
          },
          required: ['verdict', 'keyPoints', 'recommendedNextStep'],
        },
        medicalOncologist: {
          type: 'object',
          properties: {
            verdict: {type: 'string'},
            keyPoints: {type: 'array', items: {type: 'string'}},
            recommendedNextStep: {type: 'string'},
          },
          required: ['verdict', 'keyPoints', 'recommendedNextStep'],
        },
        geneticCounselor: {
          type: 'object',
          properties: {
            verdict: {type: 'string'},
            keyPoints: {type: 'array', items: {type: 'string'}},
            recommendedNextStep: {type: 'string'},
          },
          required: ['verdict', 'keyPoints', 'recommendedNextStep'],
        },
      },
      required: ['molecularGeneticist', 'medicalOncologist', 'geneticCounselor'],
    },
    patientSummary: {
      type: 'object',
      properties: {
        headline: {type: 'string'},
        plainExplanation: {type: 'string'},
        whatThisMeansForYou: {type: 'string'},
        questionsForYourDoctor: {type: 'array', items: {type: 'string'}},
      },
      required: ['headline', 'plainExplanation', 'whatThisMeansForYou', 'questionsForYourDoctor'],
    },
    audioScript: {
      type: 'string',
      description:
        'A crisp, natural 85-115 word spoken executive briefing script suitable for a Molecular Tumor Board audio summary. No markdown, bullets, or special symbols.',
    },
  },
  required: [
    'consensusHeadline',
    'consensusAction',
    'specialists',
    'patientSummary',
    'audioScript',
  ],
};

const PUBMED_SYNTHESIS_SCHEMA = {
  type: 'object',
  properties: {
    overallTakeaway: {
      type: 'string',
      description: 'Concise 1-2 sentence synthesis of what the fetched PubMed articles show for ACMG curation.',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          pmid: {type: 'string'},
          acmgCriterion: {
            type: 'string',
            description: 'One of PS3, PS4, PM1, PP3, BS3, or Context',
          },
          strength: {
            type: 'string',
            description: 'Strong, Moderate, Supporting, or Informational',
          },
          assayOrCohort: {
            type: 'string',
            description: 'Short label for the functional assay, case-control cohort, or clinical study type.',
          },
          evidenceSummary: {
            type: 'string',
            description: '1-2 concise sentences strictly grounded in the provided abstract.',
          },
        },
        required: ['pmid', 'acmgCriterion', 'strength', 'assayOrCohort', 'evidenceSummary'],
      },
    },
  },
  required: ['overallTakeaway', 'items'],
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePubmedAbstracts(xml: string): Record<string, string> {
  const abstracts: Record<string, string> = {};
  const articleBlocks = xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) || [];
  for (const block of articleBlocks) {
    const pmidMatch = block.match(/<PMID[^>]*>(\d+)<\/PMID>/);
    if (!pmidMatch) continue;
    const pmid = pmidMatch[1];
    const absMatches = Array.from(block.matchAll(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/g));
    if (absMatches.length > 0) {
      const joined = absMatches.map((m) => decodeXmlEntities(m[1])).join(' ');
      abstracts[pmid] = joined.slice(0, 950);
    }
  }
  return abstracts;
}

function extractProteinTerm(hgvs: string): string | null {
  const match = hgvs.match(/p\.\(?([A-Za-z]{1,3}\d+[A-Za-z*=]{1,3})\)?/);
  if (!match) return null;
  const clean = match[1].replace(/[^A-Za-z0-9]/g, '');
  return clean.length >= 3 && clean.length <= 16 ? clean : null;
}

async function fetchLiveClinvarTop(chrom: string, pos: number): Promise<{
  count: number;
  topSignificance: string;
  topAccession: string;
  error: string | null;
}> {
  const bare = chrom.toLowerCase().startsWith('chr') ? chrom.slice(3).toUpperCase() : chrom.toUpperCase();
  const queryTerm = `${bare}[chr] AND ${pos}[chrpos38]`;
  try {
    const searchUrl = new URL(CLINVAR_ESEARCH_URL);
    searchUrl.searchParams.set('db', 'clinvar');
    searchUrl.searchParams.set('term', queryTerm);
    searchUrl.searchParams.set('retmode', 'json');
    searchUrl.searchParams.set('retmax', '5');

    const sResp = await fetch(searchUrl, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {Accept: 'application/json'},
    });
    if (!sResp.ok) throw new Error(`esearch HTTP ${sResp.status}`);
    const sData = (await sResp.json()) as {esearchresult?: {idlist?: string[]; count?: string}};
    const ids = (sData.esearchresult?.idlist || []).filter((id) => /^\d+$/.test(String(id)));
    const count = Number.parseInt(sData.esearchresult?.count || String(ids.length), 10) || 0;
    if (ids.length === 0) {
      return {count: 0, topSignificance: 'No ClinVar record', topAccession: '', error: null};
    }

    const sumUrl = new URL(CLINVAR_ESUMMARY_URL);
    sumUrl.searchParams.set('db', 'clinvar');
    sumUrl.searchParams.set('id', ids.join(','));
    sumUrl.searchParams.set('retmode', 'json');
    const sumResp = await fetch(sumUrl, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {Accept: 'application/json'},
    });
    if (!sumResp.ok) throw new Error(`esummary HTTP ${sumResp.status}`);
    const sumData = (await sumResp.json()) as {result?: Record<string, Record<string, unknown>>};
    const first = sumData.result?.[ids[0]];
    const germline = (first?.germline_classification || {}) as {description?: string};
    return {
      count,
      topSignificance: germline.description || 'Not provided',
      topAccession: String(first?.accession_version || first?.accession || ''),
      error: null,
    };
  } catch (err) {
    return {
      count: 0,
      topSignificance: 'Unavailable',
      topAccession: '',
      error: err instanceof Error ? err.message : 'ClinVar lookup failed',
    };
  }
}

async function fetchLiveGnomadAf(chrom: string, pos: number, ref: string, alt: string): Promise<{
  found: boolean;
  afSummary: string;
  error: string | null;
}> {
  const bare = chrom.toLowerCase().startsWith('chr') ? chrom.slice(3).toUpperCase() : chrom.toUpperCase();
  const variantId = `${bare}-${pos}-${ref.toUpperCase()}-${alt.toUpperCase()}`;
  try {
    const resp = await fetch(GNOMAD_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify({query: GNOMAD_QUERY, variables: {variantId}}),
    });
    if (!resp.ok) throw new Error(`gnomAD HTTP ${resp.status}`);
    const payload = (await resp.json()) as {
      data?: {
        variant?: {
          genome?: {ac?: number | null; an?: number | null; af?: number | null} | null;
          exome?: {ac?: number | null; an?: number | null; af?: number | null} | null;
        } | null;
      };
    };
    const v = payload.data?.variant;
    if (!v) return {found: false, afSummary: 'Not present in gnomAD r4', error: null};
    const parts: string[] = [];
    if (v.genome && typeof v.genome.af === 'number') {
      parts.push(`Genome AF ${v.genome.af < 0.0001 ? v.genome.af.toExponential(2) : v.genome.af.toFixed(6)}`);
    }
    if (v.exome && typeof v.exome.af === 'number') {
      parts.push(`Exome AF ${v.exome.af < 0.0001 ? v.exome.af.toExponential(2) : v.exome.af.toFixed(6)}`);
    }
    return {
      found: true,
      afSummary: parts.length > 0 ? parts.join(' · ') : 'Present (no AF)',
      error: null,
    };
  } catch (err) {
    return {
      found: false,
      afSummary: 'Unavailable',
      error: err instanceof Error ? err.message : 'gnomAD lookup failed',
    };
  }
}

export function registerStudioRoutes(app: Express) {
  // 1. Multi-Specialist Virtual Tumor Board + Patient Plain-Language Summary + Audio Script
  app.post('/api/studio/specialist-board', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const caseId = clampText(body.caseId, 64) || 'MTB-CASE';
      const assembly = clampText(body.assembly, 32) || 'GRCh38';
      const sourceFile = clampText(body.sourceFile, 128) || 'uploaded.vcf';
      const rawVariants = Array.isArray(body.variants) ? body.variants.slice(0, 10) : [];

      if (rawVariants.length === 0) {
        res.status(400).json({ok: false, error: 'At least one classified variant is required.'});
        return;
      }

      const cleanVariants = rawVariants.map((v) => {
        const item = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
        return {
          variant: clampText(item.variant, 80),
          gene: clampText(item.gene, 32),
          hgvs: clampText(item.hgvs, 140),
          tier: clampText(item.tier, 64),
          acmgCodes: Array.isArray(item.acmgCodes)
            ? item.acmgCodes.slice(0, 12).map((c) => clampText(c, 16)).filter(Boolean)
            : [],
          confidence:
            typeof item.confidence === 'number' && Number.isFinite(item.confidence)
              ? Math.min(1, Math.max(0, item.confidence))
              : 0.5,
          alphaGenomeMode: clampText(item.alphaGenomeMode, 32),
          gnomadAf: clampText(item.gnomadAf, 120),
          rationale: clampText(item.rationale, 600),
          reviewerNote: clampText(item.reviewerNote, 300),
        };
      });

      const prompt = [
        `Generate a structured Virtual Molecular Tumor Board multidisciplinary panel review AND a compassionate, jargon-free Patient Summary for Case ${caseId} (${sourceFile}, ${assembly}).`,
        'Ground every point strictly in the supplied variant evidence. Never fabricate clinical trial results or unsupported scores.',
        'Include three distinct specialist perspectives:',
        '1. Molecular Geneticist: ACMG/AMP evidence rigor, missing criteria that would shift VUS status, orthogonal assays (RNA splicing, functional studies).',
        '2. Medical Oncologist: Therapeutic actionability, biomarker relevance, germline vs. somatic confirmation considerations.',
        '3. Genetic Counselor: Hereditary cancer implications, cascade family testing considerations, empathetic communication points.',
        'Also generate a Patient-Friendly Summary written at an accessible 8th-grade reading level with 3-4 practical questions the patient can ask their physician, and a natural 95-word spoken audioScript for the Tumor Board executive briefing (plain spoken prose, no markdown).',
        '',
        'Classified Variants:',
        JSON.stringify(cleanVariants, null, 2),
      ].join('\n');

      const ai = getTextAi();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a multidisciplinary clinical-genomics Molecular Tumor Board synthesizer. Be precise, balanced, empathetic in the patient section, and strictly grounded in the provided ACMG evidence.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SPECIALIST_BOARD_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.status(200).json({ok: true, model: 'gemini-helium', board: parsed});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate specialist board.';
      res.status(500).json({ok: false, error: message});
    }
  });

  // 2. Spoken Audio Tumor Board Briefing via Gemini TTS (v1beta audioAi)
  app.post('/api/studio/audio-briefing', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const script = clampText(body.script, 1400);
      if (!script || script.length < 15) {
        res.status(400).json({ok: false, error: 'A valid briefing script is required.'});
        return;
      }

      const audioAi = getAudioAi();
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: script,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Calm, authoritative clinical genomics Tumor Board chair presenting a concise case briefing',
              },
            ],
          },
        ],
        response_format: {type: 'audio'},
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ok: false, error: 'Gemini TTS did not return audio data.'});
        return;
      }

      res.status(200).json({
        ok: true,
        model: 'gemini-3.8-flash-lite-tts',
        mimeType: audio.mime_type || 'audio/wav',
        audioBase64: audio.data,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to synthesize audio briefing.';
      res.status(500).json({ok: false, error: message});
    }
  });

  // 3. Targeted Therapy Biomarker Reference & Live Recruiting ClinicalTrials.gov v2 Search
  app.post('/api/studio/trials', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawGenes = Array.isArray(body.genes) ? body.genes : [];
      const genes = Array.from(
        new Set(
          rawGenes
            .map((g) => String(g || '').trim().toUpperCase())
            .filter((g) => VALID_GENE_RE.test(g) && g !== 'UNKNOWN'),
        ),
      ).slice(0, 5);

      if (genes.length === 0) {
        res.status(200).json({ok: true, therapies: [], trials: []});
        return;
      }

      const therapies: TherapyReference[] = [];
      for (const gene of genes) {
        if (BIOMARKER_THERAPY_DB[gene]) {
          therapies.push(...BIOMARKER_THERAPY_DB[gene]);
        }
      }

      const trialResults = await Promise.all(
        genes.map(async (gene) => {
          try {
            const url = new URL(CLINICAL_TRIALS_URL);
            url.searchParams.set('query.term', `${gene} mutation cancer`);
            url.searchParams.set('filter.overallStatus', 'RECRUITING');
            url.searchParams.set('pageSize', '4');
            url.searchParams.set('format', 'json');

            const resp = await fetch(url, {
              signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
              headers: {Accept: 'application/json'},
            });
            if (!resp.ok) return [];
            const data = (await resp.json()) as {
              studies?: Array<{
                protocolSection?: {
                  identificationModule?: {nctId?: string; briefTitle?: string};
                  statusModule?: {overallStatus?: string};
                  designModule?: {phases?: string[]};
                  conditionsModule?: {conditions?: string[]};
                  sponsorCollaboratorsModule?: {leadSponsor?: {name?: string}};
                  armsInterventionsModule?: {
                    interventions?: Array<{name?: string; type?: string}>;
                  };
                };
              }>;
            };

            return (data.studies || [])
              .map((study) => {
                const proto = study.protocolSection || {};
                const nctId = String(proto.identificationModule?.nctId || '').trim().toUpperCase();
                if (!VALID_NCT_RE.test(nctId)) return null;
                return {
                  gene,
                  nctId,
                  url: `https://clinicaltrials.gov/study/${nctId}`,
                  title: clampText(proto.identificationModule?.briefTitle || nctId, 240),
                  status: clampText(proto.statusModule?.overallStatus || 'RECRUITING', 40),
                  phases: Array.isArray(proto.designModule?.phases)
                    ? proto.designModule!.phases!.slice(0, 3).map((p) => clampText(p, 24))
                    : [],
                  conditions: Array.isArray(proto.conditionsModule?.conditions)
                    ? proto.conditionsModule!.conditions!.slice(0, 3).map((c) => clampText(c, 80))
                    : [],
                  sponsor: clampText(proto.sponsorCollaboratorsModule?.leadSponsor?.name || '', 120),
                  interventions: Array.isArray(proto.armsInterventionsModule?.interventions)
                    ? proto.armsInterventionsModule!.interventions!
                        .slice(0, 4)
                        .map((i) => clampText(i.name || '', 80))
                        .filter(Boolean)
                    : [],
                };
              })
              .filter(Boolean);
          } catch {
            return [];
          }
        }),
      );

      // Deduplicate trials by NCT ID
      const seen = new Set<string>();
      const uniqueTrials = trialResults.flat().filter((t) => {
        if (!t || seen.has(t.nctId)) return false;
        seen.add(t.nctId);
        return true;
      });

      res.status(200).json({
        ok: true,
        queriedGenes: genes,
        therapies,
        trials: uniqueTrials,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch clinical trials.';
      res.status(500).json({ok: false, error: message});
    }
  });

  // 4. VUS Re-Analysis Watchlist ("VUS Upgrade Alert") — Live ClinVar + gnomAD Diff
  app.post('/api/studio/recheck', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawItems = Array.isArray(body.variants) ? body.variants.slice(0, 10) : [];
      if (rawItems.length === 0) {
        res.status(400).json({ok: false, error: 'Provide at least one variant to re-check.'});
        return;
      }

      const diffs = await Promise.all(
        rawItems.map(async (raw) => {
          const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
          const chromRaw = clampText(item.chrom, 16);
          const bare = chromRaw.toLowerCase().startsWith('chr') ? chromRaw.slice(3) : chromRaw;
          const pos = typeof item.pos === 'number' ? Math.trunc(item.pos) : Number.parseInt(String(item.pos ?? ''), 10);
          const ref = clampText(item.ref, 50).toUpperCase();
          const alt = clampText(item.alt, 50).toUpperCase();
          const variant = clampText(item.variant, 80) || `${chromRaw}:${pos} ${ref}>${alt}`;
          const prevSig = clampText(item.previousClinvarSig, 120) || 'No ClinVar record';
          const prevCount =
            typeof item.previousClinvarCount === 'number' && Number.isFinite(item.previousClinvarCount)
              ? item.previousClinvarCount
              : 0;
          const prevGnomad = clampText(item.previousGnomadAf, 160) || 'Unknown';

          if (
            !VALID_CHROM_RE.test(bare) ||
            !Number.isInteger(pos) ||
            pos <= 0 ||
            !VALID_ALLELE_RE.test(ref) ||
            !VALID_ALLELE_RE.test(alt)
          ) {
            return {
              variant,
              hasChanged: false,
              upgradeAlert: false,
              previousClinvarSig: prevSig,
              currentClinvarSig: 'Invalid coordinates',
              previousClinvarCount: prevCount,
              currentClinvarCount: prevCount,
              previousGnomadAf: prevGnomad,
              currentGnomadAf: prevGnomad,
              note: 'Skipped invalid GRCh38 coordinates.',
            };
          }

          const [clinvar, gnomad] = await Promise.all([
            fetchLiveClinvarTop(`chr${bare.toUpperCase()}`, pos),
            fetchLiveGnomadAf(`chr${bare.toUpperCase()}`, pos, ref, alt),
          ]);

          const sigChanged =
            !clinvar.error &&
            clinvar.topSignificance.toLowerCase().trim() !== prevSig.toLowerCase().trim();
          const countChanged = !clinvar.error && clinvar.count !== prevCount;
          const gnomadChanged =
            !gnomad.error &&
            gnomad.afSummary.toLowerCase().trim() !== prevGnomad.toLowerCase().trim();

          const upgradeAlert =
            sigChanged &&
            (/pathogenic|benign/i.test(clinvar.topSignificance) ||
              /uncertain|vus|conflicting/i.test(prevSig));

          return {
            variant,
            hasChanged: sigChanged || countChanged || gnomadChanged,
            upgradeAlert,
            previousClinvarSig: prevSig,
            currentClinvarSig: clinvar.topSignificance,
            currentAccession: clinvar.topAccession,
            previousClinvarCount: prevCount,
            currentClinvarCount: clinvar.count,
            previousGnomadAf: prevGnomad,
            currentGnomadAf: gnomad.afSummary,
            note: clinvar.error || gnomad.error || (sigChanged ? 'ClinVar assertion changed since original run.' : countChanged ? 'ClinVar submission count updated.' : 'Live evidence matches saved snapshot.'),
          };
        }),
      );

      res.status(200).json({
        ok: true,
        checkedAt: new Date().toISOString(),
        anyAlerts: diffs.some((d) => d.upgradeAlert),
        anyChanges: diffs.some((d) => d.hasChanged),
        diffs,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to re-check live evidence.';
      res.status(500).json({ok: false, error: message});
    }
  });

  // 5. Live PubMed Literature & Case-Report ACMG (PS3/PS4) Evidence Synthesizer
  app.post('/api/studio/pubmed-evidence', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const gene = clampText(body.gene, 24).toUpperCase();
      const hgvs = clampText(body.hgvs, 140);
      const variant = clampText(body.variant, 80);

      if (!VALID_GENE_RE.test(gene) || gene === 'UNKNOWN') {
        res.status(400).json({ok: false, error: 'A valid HGNC gene symbol is required for PubMed search.'});
        return;
      }

      const proteinTerm = extractProteinTerm(hgvs);
      const primaryQuery = proteinTerm
        ? `${gene}[Title/Abstract] AND (${proteinTerm}[Title/Abstract] OR "${hgvs}"[Title/Abstract])`
        : `${gene}[Title/Abstract] AND ("variant of uncertain significance"[Title/Abstract] OR "functional assay"[Title/Abstract] OR pathogenicity[Title/Abstract])`;
      const fallbackQuery = `${gene}[Title/Abstract] AND ("functional assay"[Title/Abstract] OR "ACMG"[Title/Abstract] OR "pathogenicity"[Title/Abstract]) AND cancer[Title/Abstract]`;

      const runSearch = async (term: string): Promise<string[]> => {
        const searchUrl = new URL(CLINVAR_ESEARCH_URL);
        searchUrl.searchParams.set('db', 'pubmed');
        searchUrl.searchParams.set('term', term);
        searchUrl.searchParams.set('retmode', 'json');
        searchUrl.searchParams.set('retmax', '5');
        searchUrl.searchParams.set('sort', 'relevance');
        const resp = await fetch(searchUrl, {
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          headers: {Accept: 'application/json'},
        });
        if (!resp.ok) throw new Error(`PubMed esearch HTTP ${resp.status}`);
        const data = (await resp.json()) as {esearchresult?: {idlist?: string[]}};
        return (data.esearchresult?.idlist || []).filter((id) => VALID_PMID_RE.test(String(id)));
      };

      let queryUsed = primaryQuery;
      let pmids = await runSearch(primaryQuery);
      if (pmids.length === 0 && proteinTerm) {
        queryUsed = fallbackQuery;
        pmids = await runSearch(fallbackQuery);
      }

      if (pmids.length === 0) {
        res.status(200).json({
          ok: true,
          gene,
          queryUsed,
          articles: [],
          synthesizedEvidence: [],
          overallTakeaway: `No PubMed abstracts matched ${gene}${proteinTerm ? ` ${proteinTerm}` : ''}.`,
        });
        return;
      }

      const sumUrl = new URL(CLINVAR_ESUMMARY_URL);
      sumUrl.searchParams.set('db', 'pubmed');
      sumUrl.searchParams.set('id', pmids.join(','));
      sumUrl.searchParams.set('retmode', 'json');

      const fetchUrl = new URL(PUBMED_EFETCH_URL);
      fetchUrl.searchParams.set('db', 'pubmed');
      fetchUrl.searchParams.set('id', pmids.join(','));
      fetchUrl.searchParams.set('retmode', 'xml');

      const [sumResp, xmlResp] = await Promise.all([
        fetch(sumUrl, {signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: {Accept: 'application/json'}}),
        fetch(fetchUrl, {signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)}),
      ]);

      const sumData = sumResp.ok
        ? ((await sumResp.json()) as {result?: Record<string, Record<string, unknown>>})
        : {result: {}};
      const xmlText = xmlResp.ok ? await xmlResp.text() : '';
      const abstractsMap = parsePubmedAbstracts(xmlText);

      const articles = pmids.map((pmid) => {
        const meta = sumData.result?.[pmid] || {};
        const authors = Array.isArray(meta.authors)
          ? (meta.authors as Array<{name?: string}>)
          : [];
        return {
          pmid,
          url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
          title: clampText(meta.title || `PMID ${pmid}`, 260),
          journal: clampText(meta.source || meta.fulljournalname || 'PubMed', 90),
          pubDate: clampText(meta.pubdate || '', 40),
          firstAuthor: clampText(authors[0]?.name || '', 60),
          abstractSnippet: abstractsMap[pmid] || '',
        };
      });

      const allowedPmids = new Set(articles.map((a) => a.pmid));
      let synthesizedEvidence: Array<{
        pmid: string;
        url: string;
        acmgCriterion: string;
        strength: string;
        assayOrCohort: string;
        evidenceSummary: string;
      }> = [];
      let overallTakeaway = `Retrieved ${articles.length} PubMed publication(s) relevant to ${gene}.`;

      try {
        const ai = getTextAi();
        const litPrompt = [
          `Extract structured ACMG/AMP literature evidence (focusing on PS3 functional assays, PS4 case-control/patient cohorts, PM1 mutational hotspots, or BS3 benign functional data) for ${gene} (${variant || hgvs || 'variant'}).`,
          'STRICT GROUNDING RULE: Only cite PMIDs from the supplied list below. Never fabricate experimental findings, sample sizes, or PMIDs.',
          '',
          JSON.stringify(articles, null, 2),
        ].join('\n');

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: litPrompt,
          system_instruction:
            'You are a clinical genomics literature curator. Extract concise, strictly grounded PS3/PS4/PM1/BS3 evidence snippets exclusively from the provided PubMed abstracts.',
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: PUBMED_SYNTHESIS_SCHEMA,
          },
        });

        const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
          overallTakeaway?: string;
          items?: Array<{
            pmid?: string;
            acmgCriterion?: string;
            strength?: string;
            assayOrCohort?: string;
            evidenceSummary?: string;
          }>;
        };

        if (parsed.overallTakeaway) {
          overallTakeaway = clampText(parsed.overallTakeaway, 500);
        }
        if (Array.isArray(parsed.items)) {
          synthesizedEvidence = parsed.items
            .map((it) => {
              const cleanPmid = String(it.pmid || '').replace(/\D/g, '');
              if (!allowedPmids.has(cleanPmid)) return null;
              return {
                pmid: cleanPmid,
                url: `https://pubmed.ncbi.nlm.nih.gov/${cleanPmid}/`,
                acmgCriterion: clampText(it.acmgCriterion || 'Context', 16),
                strength: clampText(it.strength || 'Supporting', 24),
                assayOrCohort: clampText(it.assayOrCohort || 'Published study', 120),
                evidenceSummary: clampText(it.evidenceSummary || '', 420),
              };
            })
            .filter((item): item is NonNullable<typeof item> => Boolean(item));
        }
      } catch {
        // Still return verified live PubMed articles if synthesis fails
      }

      res.status(200).json({
        ok: true,
        gene,
        queryUsed,
        articles,
        synthesizedEvidence,
        overallTakeaway,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch PubMed literature.';
      res.status(500).json({ok: false, error: message});
    }
  });

  // 6. Interactive Voice Q&A with the Molecular Tumor Board (Transcribe + Answer + TTS)
  app.post('/api/studio/voice-qa', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawQuestion = clampText(body.question, 600);
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = clampText(body.mimeType, 40).split(';')[0].toLowerCase();
      const speakResponse = body.speakResponse !== false;
      const caseContext = (body.caseContext && typeof body.caseContext === 'object'
        ? body.caseContext
        : {}) as Record<string, unknown>;
      const rawHistory = Array.isArray(body.history) ? body.history.slice(-6) : [];

      let question = rawQuestion;
      if (!question && audioBase64) {
        if (audioBase64.length > 5_500_000) {
          res.status(413).json({ok: false, error: 'Audio recording is too large. Please keep questions under 30 seconds.'});
          return;
        }
        const safeMime = ALLOWED_AUDIO_MIME_TYPES.has(rawMime) ? rawMime : 'audio/webm';
        const audioAi = getAudioAi();
        const transcribeInteraction = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: safeMime,
            },
            {
              type: 'text',
              text: 'Transcribe this clinical genomics Tumor Board question accurately, preserving gene names (e.g. BRCA1, TP53), HGVS notation, and ACMG criteria codes (e.g. PS3, PM2, PP3). Output only the spoken question text.',
            },
          ],
          store: false,
        });
        question = clampText(transcribeInteraction.output_text || '', 600);
      }

      if (!question || question.length < 3) {
        res.status(400).json({
          ok: false,
          error: 'Could not detect a question. Please speak clearly or type your clinical question.',
        });
        return;
      }

      const historyText = rawHistory
        .map((h) => {
          const item = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>;
          return `Clinician: ${clampText(item.question, 300)}\nTumor Board: ${clampText(item.answer, 400)}`;
        })
        .join('\n\n');

      const prompt = [
        'Case Context (ground all answers strictly in this data):',
        JSON.stringify(caseContext, null, 2).slice(0, 6000),
        historyText ? `\nPrior Conversation:\n${historyText}` : '',
        `\nClinician Follow-Up Question: ${question}`,
        '\nRespond in 2 to 4 crisp, clinically grounded spoken sentences (plain prose, no markdown bullets or asterisks) as the Molecular Tumor Board Chair. Specify exact ACMG codes, assays, or limitations when relevant.',
      ].join('\n');

      const textAi = getTextAi();
      const answerInteraction = await textAi.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are the Molecular Tumor Board Chair answering live follow-up questions from clinicians. Be concise, authoritative, strictly grounded in the provided variant evidence, and avoid markdown formatting so your answer sounds natural when spoken.',
        store: false,
      });

      const answer = clampText(answerInteraction.output_text || '', 1200);
      if (!answer) {
        res.status(502).json({ok: false, error: 'Tumor Board could not generate an answer.'});
        return;
      }

      let responseAudioBase64: string | null = null;
      let responseMimeType = 'audio/wav';
      if (speakResponse) {
        try {
          const audioAi = getAudioAi();
          const ttsInteraction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: answer,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: 'Warm, clear clinical genomics Tumor Board chair answering a colleague',
                  },
                ],
              },
            ],
            response_format: {type: 'audio'},
            generation_config: {
              speech_config: [{language: 'en-US', voice: 'Kore'}],
            },
            store: false,
          });
          if (ttsInteraction.output_audio?.data) {
            responseAudioBase64 = ttsInteraction.output_audio.data;
            responseMimeType = ttsInteraction.output_audio.mime_type || 'audio/wav';
          }
        } catch {
          // Return text answer gracefully even if TTS fails transiently
        }
      }

      res.status(200).json({
        ok: true,
        transcript: question,
        answer,
        mimeType: responseMimeType,
        audioBase64: responseAudioBase64,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to process Tumor Board Q&A.';
      res.status(500).json({ok: false, error: message});
    }
  });
}
