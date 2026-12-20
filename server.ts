import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runPipeline} from './server/pipeline.ts';
import {registerStudioRoutes} from './server/studioRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function extractMultipartVcf(
  bodyText: string,
  contentType: string,
): {filename: string; content: string} | null {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) return null;
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const parts = bodyText.split(`--${boundary}`);

  for (const part of parts) {
    if (!part.includes('Content-Disposition')) continue;
    const filenameMatch = part.match(/filename="([^"]*)"/i);
    if (!filenameMatch) continue;
    const headerSplit = part.indexOf('\r\n\r\n');
    const lfSplit = part.indexOf('\n\n');
    const splitIndex = headerSplit !== -1 ? headerSplit + 4 : lfSplit !== -1 ? lfSplit + 2 : -1;
    if (splitIndex === -1) continue;
    const content = part.slice(splitIndex).replace(/\r?\n$/, '');
    return {
      filename: filenameMatch[1] || 'uploaded.vcf',
      content,
    };
  }
  return null;
}

const app = express();

app.use(express.json({limit: '5mb'}));
app.use(express.text({type: ['text/*', 'application/octet-stream'], limit: '5mb'}));

app.use((req, res, next) => {
  const ct = req.headers['content-type'] || '';
  if (ct.includes('multipart/form-data')) {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const extracted = extractMultipartVcf(raw, ct);
      req.body = extracted || {filename: 'uploaded.vcf', content: ''};
      next();
    });
    return;
  }
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ok: true});
});

const ALPHAGENOME_CACHE_DIR = path.resolve(__dirname, 'samples', 'cache');
const VARIANT_KEY_RE = /^(?:chr)?([1-9]|1[0-9]|2[0-2]|X|Y|M|MT)-(\d+)-([ACGT]{1,50})-([ACGT]{1,50})$/i;
const MAX_CACHE_UPLOAD_VARIANTS = 20;
const MAX_TOP_EFFECTS = 25;

function normalizeAndValidateVariantKey(rawKey: string): string | null {
  const cleaned = rawKey
    .trim()
    .replace(/\.json$/i, '')
    .replace(/:/g, '-')
    .replace(/\s+/g, '-')
    .replace(/>/g, '-');
  const match = cleaned.match(VARIANT_KEY_RE);
  if (!match) return null;
  const chrom = match[1].toUpperCase();
  const pos = Number.parseInt(match[2], 10);
  if (!Number.isInteger(pos) || pos <= 0 || pos > 300_000_000) return null;
  const ref = match[3].toUpperCase();
  const alt = match[4].toUpperCase();
  return `chr${chrom}-${pos}-${ref}-${alt}`;
}

function sanitizeCacheText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}

interface SanitizedAlphaGenomeCachePayload {
  mode: 'cache';
  max_abs_score: number;
  score_type: string;
  note?: string;
  top_effects: Array<{
    output_type?: string;
    gene_symbol?: string;
    track_name?: string;
    ontology_curie?: string;
    raw_score: number | null;
    quantile_score: number | null;
  }>;
}

function sanitizeAlphaGenomePayload(raw: unknown): SanitizedAlphaGenomeCachePayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const rawEffects = Array.isArray(obj.top_effects) ? obj.top_effects.slice(0, MAX_TOP_EFFECTS) : [];
  const topEffects = rawEffects
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((eff) => {
      const rawScore =
        typeof eff.raw_score === 'number' && Number.isFinite(eff.raw_score) ? eff.raw_score : null;
      const quantileScore =
        typeof eff.quantile_score === 'number' && Number.isFinite(eff.quantile_score)
          ? eff.quantile_score
          : null;
      return {
        output_type: sanitizeCacheText(eff.output_type, 80) || undefined,
        gene_symbol: sanitizeCacheText(eff.gene_symbol, 64) || undefined,
        track_name: sanitizeCacheText(eff.track_name, 160) || undefined,
        ontology_curie: sanitizeCacheText(eff.ontology_curie, 64) || undefined,
        raw_score: rawScore,
        quantile_score: quantileScore,
      };
    });

  let maxAbsScore: number | null =
    typeof obj.max_abs_score === 'number' && Number.isFinite(obj.max_abs_score)
      ? Math.abs(obj.max_abs_score)
      : null;

  if (maxAbsScore === null) {
    const computed = topEffects.reduce((acc, eff) => {
      const candidate =
        typeof eff.quantile_score === 'number'
          ? Math.abs(eff.quantile_score)
          : typeof eff.raw_score === 'number'
            ? Math.abs(eff.raw_score)
            : 0;
      return Math.max(acc, candidate);
    }, 0);
    if (topEffects.length === 0) return null;
    maxAbsScore = computed;
  }

  const scoreType = sanitizeCacheText(obj.score_type, 64) || 'raw_score';
  const note = sanitizeCacheText(obj.note, 240);

  return {
    mode: 'cache',
    max_abs_score: Math.round(maxAbsScore * 1_000_000) / 1_000_000,
    score_type: scoreType,
    ...(note ? {note} : {}),
    top_effects: topEffects,
  };
}

function listCachedVariants() {
  if (!fs.existsSync(ALPHAGENOME_CACHE_DIR)) return [];
  const entries = fs.readdirSync(ALPHAGENOME_CACHE_DIR);
  const items: Array<{
    variantKey: string;
    max_abs_score: number;
    score_type: string;
    topEffectsCount: number;
    updatedAt: string;
  }> = [];

  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const normalized = normalizeAndValidateVariantKey(name);
    if (!normalized) continue;
    const resolved = path.resolve(ALPHAGENOME_CACHE_DIR, name);
    if (!resolved.startsWith(ALPHAGENOME_CACHE_DIR + path.sep)) continue;
    try {
      const stat = fs.statSync(resolved);
      const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Record<string, unknown>;
      items.push({
        variantKey: normalized,
        max_abs_score:
          typeof parsed.max_abs_score === 'number' && Number.isFinite(parsed.max_abs_score)
            ? parsed.max_abs_score
            : 0,
        score_type: typeof parsed.score_type === 'string' ? parsed.score_type : 'cached',
        topEffectsCount: Array.isArray(parsed.top_effects) ? parsed.top_effects.length : 0,
        updatedAt: stat.mtime.toISOString(),
      });
    } catch {
      continue;
    }
  }

  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return items;
}

app.get('/api/cache', (_req, res) => {
  try {
    const items = listCachedVariants();
    res.status(200).json({ok: true, items});
  } catch {
    res.status(500).json({ok: false, error: 'Unable to read AlphaGenome cache directory.'});
  }
});

app.post('/api/cache', (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ok: false, error: 'Expected a JSON object payload.'});
      return;
    }

    const body = req.body as Record<string, unknown>;
    const toWrite: Array<{variantKey: string; payload: SanitizedAlphaGenomeCachePayload}> = [];

    // Format A: Explicit single variant with variantKey or chrom/pos/ref/alt
    const explicitKeyRaw =
      typeof body.variantKey === 'string' && body.variantKey.trim()
        ? body.variantKey
        : typeof body.chrom === 'string' &&
            (typeof body.pos === 'number' || typeof body.pos === 'string') &&
            typeof body.ref === 'string' &&
            typeof body.alt === 'string'
          ? `${body.chrom}-${body.pos}-${body.ref}-${body.alt}`
          : '';

    if (explicitKeyRaw) {
      const variantKey = normalizeAndValidateVariantKey(explicitKeyRaw);
      if (!variantKey) {
        res.status(400).json({
          ok: false,
          error: 'Invalid variant key. Expected GRCh38 format like chr17-7675088-C-T.',
        });
        return;
      }
      const sourcePayload =
        body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? body.payload
          : body;
      const sanitized = sanitizeAlphaGenomePayload(sourcePayload);
      if (!sanitized) {
        res.status(400).json({
          ok: false,
          error: 'Invalid AlphaGenome score JSON. Include numeric max_abs_score or top_effects.',
        });
        return;
      }
      toWrite.push({variantKey, payload: sanitized});
    } else {
      // Format B: Multi-variant map { "chr17-7675088-C-T": { ... }, ... } or { variants: { ... } }
      const mapSource =
        body.variants && typeof body.variants === 'object' && !Array.isArray(body.variants)
          ? (body.variants as Record<string, unknown>)
          : body;
      const entries = Object.entries(mapSource);
      if (entries.length === 0 || entries.length > MAX_CACHE_UPLOAD_VARIANTS) {
        res.status(400).json({
          ok: false,
          error: `Provide between 1 and ${MAX_CACHE_UPLOAD_VARIANTS} variant entries per upload.`,
        });
        return;
      }
      for (const [rawKey, rawVal] of entries) {
        const variantKey = normalizeAndValidateVariantKey(rawKey);
        if (!variantKey) {
          res.status(400).json({
            ok: false,
            error: `Invalid variant key "${rawKey.slice(0, 64)}". Expected format like chr17-7675088-C-T.`,
          });
          return;
        }
        const sanitized = sanitizeAlphaGenomePayload(rawVal);
        if (!sanitized) {
          res.status(400).json({
            ok: false,
            error: `Invalid AlphaGenome score object for ${variantKey}.`,
          });
          return;
        }
        toWrite.push({variantKey, payload: sanitized});
      }
    }

    fs.mkdirSync(ALPHAGENOME_CACHE_DIR, {recursive: true});
    const savedKeys: string[] = [];

    for (const item of toWrite) {
      const targetPath = path.resolve(ALPHAGENOME_CACHE_DIR, `${item.variantKey}.json`);
      if (!targetPath.startsWith(ALPHAGENOME_CACHE_DIR + path.sep)) {
        res.status(400).json({ok: false, error: 'Rejected unsafe cache path.'});
        return;
      }
      fs.writeFileSync(targetPath, `${JSON.stringify(item.payload, null, 2)}\n`, 'utf8');
      savedKeys.push(item.variantKey);
    }

    res.status(200).json({
      ok: true,
      saved: savedKeys,
      items: listCachedVariants(),
    });
  } catch {
    res.status(500).json({ok: false, error: 'Failed to save AlphaGenome cache entry.'});
  }
});

app.post('/api/analyze', async (req, res) => {
  try {
    let filename = 'demo.vcf';
    let content = '';

    if (typeof req.body === 'string') {
      content = req.body;
      filename = 'uploaded.vcf';
    } else if (req.body && typeof req.body === 'object') {
      const bodyObj = req.body as Record<string, unknown>;
      if (typeof bodyObj.filename === 'string' && bodyObj.filename.trim()) {
        filename = bodyObj.filename.trim().slice(0, 128);
      }
      if (typeof bodyObj.content === 'string') {
        content = bodyObj.content;
      } else if (typeof bodyObj.vcfText === 'string') {
        content = bodyObj.vcfText;
      } else if (typeof bodyObj.vcf === 'string') {
        content = bodyObj.vcf;
      }
    }

    const responsePayload = await runPipeline(content, filename);
    res.status(200).json(responsePayload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ok: false, error: message});
  }
});

registerStudioRoutes(app);

async function startServer() {
  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
