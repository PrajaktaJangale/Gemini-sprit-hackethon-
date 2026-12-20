export type AlphaGenomeMode = 'live' | 'cache' | 'fallback_no_key';

export interface ParsedVariant {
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
  variantKey?: string;
  chrom: string;
  pos: number;
  ref: string;
  alt: string;
  clinvar: ClinVarEvidence;
  gnomad: GnomadEvidence;
  alphaGenome?: AlphaGenomeScoreResult;
}

export interface CachedVariantInfo {
  variantKey: string;
  max_abs_score: number;
  score_type: string;
  topEffectsCount: number;
  updatedAt: string;
}

export interface TraceVariantMode {
  variant: string;
  variantKey?: string;
  mode: AlphaGenomeMode;
  maxAbsScore: number;
  scoreType: string;
}

export interface AgentTraceStep {
  step: number;
  stage: string;
  agent: string;
  variantKey?: string;
  mode?: string;
  elapsedSeconds?: number;
  durationMs: number;
  status: string;
  summary: string;
  details: string;
  variantModes?: TraceVariantMode[];
}

export interface EvidenceItem {
  code: string;
  summary: string;
}

export interface VariantClassification {
  id: string;
  variant: string;
  assembly: string;
  gene: string;
  hgvs: string;
  consequence: string;
  tierNumber?: number;
  tier: string;
  classification?: string;
  previousStatus: string;
  acmgCodes: string[];
  confidence: number;
  alphaGenomeMode: AlphaGenomeMode;
  alphaGenome: AlphaGenomeScoreResult;
  gnomadAf: string;
  rationale: string;
  evidenceBreakdown: EvidenceItem[];
}

export interface TumorBoardReport {
  caseId: string;
  headline: string;
  disclaimer: string;
  executiveSummary: string;
  keyFindings: string[];
  recommendations: string[];
  limitations: string;
  markdown: string;
}

export interface AnalysisSummary {
  totalVariants: number;
  pathogenicOrLikely: number;
  vus: number;
  benignOrLikely: number;
  meanConfidence: number;
  pipelineMode: string;
}

export interface AnalyzeResponse {
  ok: boolean;
  isPlaceholder: boolean;
  model?: string;
  ingestionMode?: string;
  sourceFile: string;
  assembly: string;
  analyzedAt: string;
  summary: AnalysisSummary;
  evidence: VariantEvidenceEntry[];
  agentTrace: AgentTraceStep[];
  classifications: VariantClassification[];
  tumorBoardReport: TumorBoardReport;
}

export interface SpecialistPerspective {
  verdict: string;
  keyPoints: string[];
  recommendedNextStep: string;
}

export interface SpecialistBoardData {
  consensusHeadline: string;
  consensusAction: string;
  specialists: {
    molecularGeneticist: SpecialistPerspective;
    medicalOncologist: SpecialistPerspective;
    geneticCounselor: SpecialistPerspective;
  };
  patientSummary: {
    headline: string;
    plainExplanation: string;
    whatThisMeansForYou: string;
    questionsForYourDoctor: string[];
  };
  audioScript: string;
}

export interface TherapyReference {
  gene: string;
  drugClass: string;
  agents: string[];
  indication: string;
  evidenceLevel: string;
  mechanism: string;
}

export interface ClinicalTrialMatch {
  gene: string;
  nctId: string;
  url: string;
  title: string;
  status: string;
  phases: string[];
  conditions: string[];
  sponsor: string;
  interventions: string[];
}

export interface WatchlistVariantDiff {
  variant: string;
  hasChanged: boolean;
  upgradeAlert: boolean;
  previousClinvarSig: string;
  currentClinvarSig: string;
  currentAccession?: string;
  previousClinvarCount: number;
  currentClinvarCount: number;
  previousGnomadAf: string;
  currentGnomadAf: string;
  note: string;
}

export interface WatchlistRecheckResponse {
  ok: boolean;
  checkedAt: string;
  anyAlerts: boolean;
  anyChanges: boolean;
  diffs: WatchlistVariantDiff[];
}

export interface PubMedArticle {
  pmid: string;
  url: string;
  title: string;
  journal: string;
  pubDate: string;
  firstAuthor: string;
  abstractSnippet: string;
}

export interface LiteratureEvidenceItem {
  pmid: string;
  url: string;
  acmgCriterion: string;
  strength: string;
  assayOrCohort: string;
  evidenceSummary: string;
}

export interface PubMedEvidenceResponse {
  ok: boolean;
  gene: string;
  queryUsed: string;
  articles: PubMedArticle[];
  synthesizedEvidence: LiteratureEvidenceItem[];
  overallTakeaway: string;
}

export interface VoiceQaTurn {
  id: string;
  question: string;
  answer: string;
  audioUrl?: string | null;
  createdAt: string;
  fromVoice?: boolean;
}

