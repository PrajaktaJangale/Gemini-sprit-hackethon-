import type {ParsedVariant} from '../types';

export const DEMO_VCF_FILENAME = 'demo.vcf';

export const DEMO_VCF_CONTENT = `##fileformat=VCFv4.2
##fileDate=20261218
##source=VariAIntLens-Demo
##reference=GRCh38
##contig=<ID=chr17,length=83257441>
##INFO=<ID=SYMBOL,Number=1,Type=String,Description="HGNC gene symbol">
##INFO=<ID=GENOME,Number=1,Type=String,Description="Reference genome build">
##INFO=<ID=NOTE,Number=1,Type=String,Description="Research demo annotation">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
#CHROM	POS	ID	REF	ALT	QUAL	FILTER	INFO	FORMAT	SAMPLE_01
chr17	7675088	.	C	T	.	PASS	GENOME=GRCh38;SYMBOL=TP53;NOTE=Sample_demo_locus	GT	0/1
`;

export function parseVcfPreview(rawText: string): {
  assembly: string;
  headerLines: number;
  variants: ParsedVariant[];
} {
  const lines = rawText.split(/\r?\n/);
  let assembly = 'Unknown';
  let headerLines = 0;
  const variants: ParsedVariant[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('##')) {
      headerLines += 1;
      const refMatch = line.match(/##reference=.*?(GRCh3[78]|hg(?:19|38))/i);
      if (refMatch) {
        const token = refMatch[1].toUpperCase();
        assembly = token === 'HG19' ? 'GRCh37' : token === 'HG38' ? 'GRCh38' : refMatch[1];
      }
      continue;
    }

    if (line.startsWith('#')) {
      headerLines += 1;
      continue;
    }

    const cols = line.split(/\t|\s+/);
    if (cols.length < 5) continue;

    const pos = Number.parseInt(cols[1], 10);
    if (!Number.isFinite(pos)) continue;

    const alts = cols[4].split(',').map((a) => a.trim().toUpperCase()).filter(Boolean);
    for (const alt of alts) {
      variants.push({
        chrom: cols[0],
        pos,
        id: cols[2] || '.',
        ref: cols[3].toUpperCase(),
        alt,
        qual: cols[5] || '.',
        filter: cols[6] || '.',
        info: cols[7] || '.',
      });
    }
  }

  return {assembly, headerLines, variants};
}
