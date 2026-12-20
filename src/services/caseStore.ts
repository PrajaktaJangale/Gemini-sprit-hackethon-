import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {auth, db, handleFirestoreError, OperationType} from '../firebase';
import type {AnalyzeResponse} from '../types';

export type ReviewStatus = 'pending_review' | 'in_review' | 'signed_off';

export interface AcmgVariantOverride {
  confirmedCodes: string[];
  tierNumber: number;
  tierLabel: string;
  note: string;
}

export type AcmgOverridesMap = Record<string, AcmgVariantOverride>;

export interface SavedCaseRecord {
  id: string;
  ownerId: string;
  caseId: string;
  sourceFile: string;
  assembly: string;
  model: string;
  totalVariants: number;
  pathogenicOrLikely: number;
  vus: number;
  benignOrLikely: number;
  meanConfidence: number;
  pipelineMode: string;
  headline: string;
  reportMarkdown: string;
  analysisPayload: AnalyzeResponse;
  reviewStatus: ReviewStatus;
  reviewerName: string;
  reviewerNotes: string;
  acmgOverrides: AcmgOverridesMap;
  createdAtMs: number;
  updatedAtMs: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

function sanitizeCaseId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  if (cleaned && VALID_ID_RE.test(cleaned)) {
    return cleaned;
  }
  return `VL-${Date.now()}`;
}

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as {toMillis: () => number}).toMillis === 'function') {
    return (ts as {toMillis: () => number}).toMillis();
  }
  return Date.now();
}

export async function listSavedCases(): Promise<SavedCaseRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'cases';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snapshot = await getDocs(q);
    const items: SavedCaseRecord[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      items.push({
        id: docSnap.id,
        ownerId: String(data.ownerId || ''),
        caseId: String(data.caseId || docSnap.id),
        sourceFile: String(data.sourceFile || 'uploaded.vcf'),
        assembly: String(data.assembly || 'GRCh38'),
        model: String(data.model || ''),
        totalVariants: Number(data.totalVariants || 0),
        pathogenicOrLikely: Number(data.pathogenicOrLikely || 0),
        vus: Number(data.vus || 0),
        benignOrLikely: Number(data.benignOrLikely || 0),
        meanConfidence: Number(data.meanConfidence || 0),
        pipelineMode: String(data.pipelineMode || ''),
        headline: String(data.headline || ''),
        reportMarkdown: String(data.reportMarkdown || ''),
        analysisPayload: data.analysisPayload as AnalyzeResponse,
        reviewStatus: (data.reviewStatus as ReviewStatus) || 'pending_review',
        reviewerName: String(data.reviewerName || ''),
        reviewerNotes: String(data.reviewerNotes || ''),
        acmgOverrides: (data.acmgOverrides as AcmgOverridesMap) || {},
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      });
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewCase(
  analysis: AnalyzeResponse,
  review: {
    reviewerName: string;
    reviewerNotes: string;
    acmgOverrides: AcmgOverridesMap;
    reviewStatus: 'pending_review' | 'in_review';
  },
): Promise<string> {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new Error('Sign in with Google to save cases to Case History.');
  }

  const caseId = sanitizeCaseId(
    `${analysis.tumorBoardReport.caseId}-${Date.now().toString(36).slice(-4)}`,
  );
  const path = `cases/${caseId}`;

  const docPayload = {
    ownerId: clampString(user.uid, 128),
    caseId,
    sourceFile: clampString(analysis.sourceFile || 'uploaded.vcf', 128) || 'uploaded.vcf',
    assembly: clampString(analysis.assembly || 'GRCh38', 32) || 'GRCh38',
    model: clampString(analysis.model || 'gemini', 64) || 'gemini',
    totalVariants: clampNumber(analysis.summary.totalVariants, 0, 100),
    pathogenicOrLikely: clampNumber(analysis.summary.pathogenicOrLikely, 0, 100),
    vus: clampNumber(analysis.summary.vus, 0, 100),
    benignOrLikely: clampNumber(analysis.summary.benignOrLikely, 0, 100),
    meanConfidence: clampNumber(analysis.summary.meanConfidence, 0, 1),
    pipelineMode: clampString(analysis.summary.pipelineMode || '', 128),
    headline: clampString(analysis.tumorBoardReport.headline || caseId, 240),
    reportMarkdown: clampString(analysis.tumorBoardReport.markdown || '', 50000),
    analysisPayload: stripUndefined(analysis),
    reviewStatus: review.reviewStatus,
    reviewerName: clampString(review.reviewerName || user.displayName || '', 120),
    reviewerNotes: clampString(review.reviewerNotes || '', 4000),
    acmgOverrides: stripUndefined(review.acmgOverrides),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'cases', caseId), docPayload);
    return caseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavedCaseReview(
  caseId: string,
  review: {
    reviewStatus: ReviewStatus;
    reviewerName: string;
    reviewerNotes: string;
    acmgOverrides: AcmgOverridesMap;
  },
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new Error('Sign in with Google to update saved review state.');
  }
  const safeId = sanitizeCaseId(caseId);
  const path = `cases/${safeId}`;
  try {
    await updateDoc(doc(db, 'cases', safeId), {
      reviewStatus: review.reviewStatus,
      reviewerName: clampString(review.reviewerName || user.displayName || '', 120),
      reviewerNotes: clampString(review.reviewerNotes || '', 4000),
      acmgOverrides: stripUndefined(review.acmgOverrides),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedCase(caseId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new Error('Sign in with Google to delete saved cases.');
  }
  const safeId = sanitizeCaseId(caseId);
  const path = `cases/${safeId}`;
  try {
    await deleteDoc(doc(db, 'cases', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
